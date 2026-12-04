import { Injectable, Signal, computed, effect, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { I18nService } from './i18n/i18n.service';
import { NomenclatureStore } from './nomenclature.store';
import { EventContextService } from './services/event-context.service';
import {
  Event,
  Guest,
  Invitation,
  InvitationPatch,
  Nomenclature,
} from './models';

/** Tipurile de nomenclator folosite de pagina invitațiilor. */
export const INVITATION_KINDS = {
  invitationStatus: 'invitation_status',
  invitationChannel: 'invitation_channel',
} as const;

/** Codurile de status care fac o invitație scadentă la memento. */
const DUE_STATUS_CODES: ReadonlySet<string> = new Set<string>(['sent', 'unconfirmed']);

/** Un rând din pagina invitațiilor: un invitat la un eveniment. */
export interface InvitationRow {
  /** Rândul de invitație. */
  readonly invitation: Invitation;
  /** Invitatul. */
  readonly guest: Guest;
  /** Evenimentul. */
  readonly event: Event;
}

/** Un grup de invitații pentru un eveniment. */
export interface InvitationGroup {
  /** Identificatorul evenimentului. */
  readonly eventId: number;
  /** Numele afișat al evenimentului. */
  readonly name: string;
  /** `true` când evenimentul nu are dată. */
  readonly undated: boolean;
  /** Rândurile grupului. */
  readonly rows: readonly InvitationRow[];
}

/** Nomenclatoarele de status și canal, grupate pe listă. */
export interface InvitationNomenclatures {
  /** Valorile pentru statusul invitației. */
  readonly statuses: readonly Nomenclature[];
  /** Valorile pentru canalul de trimitere. */
  readonly channels: readonly Nomenclature[];
}

/**
 * Starea reacțivă a paginii invitațiilor: construiește rânduri invitat ×
 * eveniment din lista de invitați și invitațiile fiecăruia, le grupează pe
 * evenimente și expune operații de scriere care reîncarcă datele.
 */
@Injectable({ providedIn: 'root' })
export class InvitationsStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly nomenclatureStore: NomenclatureStore = inject(NomenclatureStore);

  private readonly guestsState = signal<readonly Guest[]>([]);
  private readonly eventsState = signal<readonly Event[]>([]);
  private readonly invitationsState = signal<readonly Invitation[]>([]);
  private readonly nomenclaturesState = signal<InvitationNomenclatures>({
    statuses: [],
    channels: [],
  });
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Textul căutat în numele invitatului. */
  private readonly searchState = signal<string>('');
  /** Canalul filtrat; `null` înseamnă orice canal. */
  private readonly channelFilterState = signal<number | null>(null);
  /** `true` păstrează doar invitațiile cu memento scadent. */
  private readonly dueOnlyState = signal<boolean>(false);
  /** Statusurile filtrate; vid înseamnă niciun filtru de status. */
  private readonly statusFilterState = signal<ReadonlySet<number>>(new Set<number>());
  /** Ceasul injectabil, folosit pentru scadența mementourilor. */
  private readonly clockState = signal<() => Date>(() => new Date());

  /** Invitații activi, așa cum au fost încărcați. */
  readonly guests: Signal<readonly Guest[]> = this.guestsState.asReadonly();
  /** Evenimentele active. */
  readonly events: Signal<readonly Event[]> = this.eventsState.asReadonly();
  /** Nomenclatoarele de status și canal. */
  readonly nomenclatures: Signal<InvitationNomenclatures> =
    this.nomenclaturesState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Textul căutat curent. */
  readonly search: Signal<string> = this.searchState.asReadonly();
  /** Canalul filtrat curent. */
  readonly channelFilter: Signal<number | null> = this.channelFilterState.asReadonly();
  /** Starea filtrului „doar reamintiri scadente”. */
  readonly dueOnly: Signal<boolean> = this.dueOnlyState.asReadonly();
  /** Statusurile filtrate curent. */
  readonly statusFilter: Signal<ReadonlySet<number>> = this.statusFilterState.asReadonly();

  /** Rândurile invitat × eveniment, în ordinea afișării. */
  readonly rows: Signal<readonly InvitationRow[]> = computed<readonly InvitationRow[]>(() =>
    this.filterRows(
      this.buildRows(
        this.guestsState(),
        this.eventsState(),
        this.invitationsState(),
      ),
    ),
  );

  /** Grupurile pe evenimente, sortate după dată (fără dată la final). */
  readonly groupedView: Signal<readonly InvitationGroup[]> = computed<readonly InvitationGroup[]>(
    () => {
      const selected: number | null = this.eventContext.selectedId();
      if (selected !== null) {
        return [];
      }
      return this.groupRows(this.rows(), this.eventsState());
    },
  );

  /** Numărul de invitații, unul pentru fiecare status, după filtrele curente. */
  readonly statusCounts: Signal<ReadonlyMap<number, number>> = computed<ReadonlyMap<number, number>>(
    () => {
      const counts = new Map<number, number>();
      for (const row of this.rows()) {
        const id: number = row.invitation.statusId;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      return counts;
    },
  );

  constructor() {
    let primed: boolean = false;
    // Prima rulare e ignorată, fiindcă `load` aduce deja nomenclatoarele.
    effect(() => {
      this.nomenclatureStore.revision();
      if (!primed) {
        primed = true;
        return;
      }
      void this.reloadNomenclatures();
    });
  }

  /** Setează ceasul folosit la calculul scadenței mementourilor. */
  setClock(clock: () => Date): void {
    this.clockState.set(clock);
  }

  /** Schimbă textul căutat. */
  setSearch(value: string): void {
    this.searchState.set(value);
  }

  /** Schimbă filtrul de canal. */
  setChannelFilter(value: number | null): void {
    this.channelFilterState.set(value);
  }

  /** Schimbă filtrul „doar reamintiri scadente”. */
  setDueOnly(value: boolean): void {
    this.dueOnlyState.set(value);
  }

  /** Comută filtrul unui status: activ îl debifează, absent îl adaugă. */
  toggleStatusFilter(id: number): void {
    this.statusFilterState.update((current: ReadonlySet<number>) => {
      const next = new Set<number>(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  /** Golește filtrele de status. */
  clearStatusFilter(): void {
    this.statusFilterState.set(new Set<number>());
  }

  /**
   * Citește invitații (fără filtru de eveniment, ca să acopere toate
   * evenimentele), evenimentele și nomenclatoarele, apoi invitațiile
   * fiecărui invitat.
   */
  async load(): Promise<void> {
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const events: Event[] = await this.api.eventsList();
      this.eventsState.set(events);
      const [guests, statuses, channels] = await Promise.all([
        this.api.guestsList({}),
        this.api.nomenclatureList(INVITATION_KINDS.invitationStatus),
        this.api.nomenclatureList(INVITATION_KINDS.invitationChannel),
      ]);
      this.guestsState.set(guests);
      this.nomenclaturesState.set({ statuses, channels });
      const invitations: Invitation[] = (
        await Promise.all(
          guests.map((guest: Guest) => this.api.invitationsListForGuest(guest.id)),
        )
      ).flat();
      this.invitationsState.set(invitations);
    } catch (cause) {
      this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
    } finally {
      this.loadingState.set(false);
    }
  }

  /** Modifică parțial o invitație și reîncarcă. */
  async updateInvitation(id: number, patch: InvitationPatch): Promise<void> {
    await this.api.invitationsUpdate(id, patch);
    await this.load();
  }

  /** Reîncarcă doar nomenclatoarele, după o modificare făcută în setări. */
  private async reloadNomenclatures(): Promise<void> {
    try {
      const [statuses, channels]: Nomenclature[][] = await Promise.all([
        this.api.nomenclatureList(INVITATION_KINDS.invitationStatus),
        this.api.nomenclatureList(INVITATION_KINDS.invitationChannel),
      ]);
      this.nomenclaturesState.set({ statuses, channels });
    } catch (cause) {
      this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** `true` dacă invitația este scadentă la memento după ceasul injectat. */
  isReminderDue(invitation: Invitation): boolean {
    if (!DUE_STATUS_CODES.has(this.codeFor('status', invitation.statusId))) {
      return false;
    }
    const remindOn: string | null = invitation.remindOn;
    if (remindOn === null || remindOn.trim().length === 0) {
      return false;
    }
    return remindOn <= this.todayIso();
  }

  /** Ziua de azi în format ISO `YYYY-MM-DD`, din ceasul injectat. */
  private todayIso(): string {
    const now: Date = this.clockState()();
    const year: number = now.getFullYear();
    const month: string = String(now.getMonth() + 1).padStart(2, '0');
    const day: string = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /** Codul unui nomenclator după tip și identificator. */
  private codeFor(kind: 'status' | 'channel', id: number): string {
    const list: readonly Nomenclature[] =
      kind === 'status'
        ? this.nomenclaturesState().statuses
        : this.nomenclaturesState().channels;
    return list.find((item: Nomenclature) => item.id === id)?.code ?? '';
  }

  /** Construiește rândurile invitat × eveniment din invitațiile încărcate. */
  private buildRows(
    guests: readonly Guest[],
    events: readonly Event[],
    invitations: readonly Invitation[],
  ): readonly InvitationRow[] {
    const guestById = new Map<number, Guest>(guests.map((guest: Guest) => [guest.id, guest]));
    const eventById = new Map<number, Event>(events.map((event: Event) => [event.id, event]));
    const rows: InvitationRow[] = [];
    for (const invitation of invitations) {
      const guest: Guest | undefined = guestById.get(invitation.guestId);
      const event: Event | undefined = eventById.get(invitation.eventId);
      if (guest && event) {
        rows.push({ invitation, guest, event });
      }
    }
    return rows.sort((a: InvitationRow, b: InvitationRow) => this.compareRows(a, b));
  }

  /** Ordinea implicită: grup crescător, fără grup la final, apoi numele invitatului. */
  private compareRows(a: InvitationRow, b: InvitationRow): number {
    const groupA: string = (a.guest.groupName ?? '').trim();
    const groupB: string = (b.guest.groupName ?? '').trim();
    if (groupA.length === 0 || groupB.length === 0) {
      if (groupA.length !== groupB.length) {
        return groupA.length === 0 ? 1 : -1;
      }
    } else {
      const byGroup: number = groupA.localeCompare(groupB, 'ro', { sensitivity: 'base' });
      if (byGroup !== 0) {
        return byGroup;
      }
    }
    return a.guest.displayName.localeCompare(b.guest.displayName, 'ro', { sensitivity: 'base' });
  }

  /** Aplică filtrele curente (căutare, canal, status, scadență) peste rânduri. */
  private filterRows(rows: readonly InvitationRow[]): readonly InvitationRow[] {
    const search: string = this.searchState().trim().toLowerCase();
    const channel: number | null = this.channelFilterState();
    const statuses: ReadonlySet<number> = this.statusFilterState();
    const dueOnly: boolean = this.dueOnlyState();
    return rows.filter((row: InvitationRow) => {
      if (search.length > 0 && !row.guest.displayName.toLowerCase().includes(search)) {
        return false;
      }
      if (channel !== null && row.invitation.channelId !== channel) {
        return false;
      }
      if (statuses.size > 0 && !statuses.has(row.invitation.statusId)) {
        return false;
      }
      if (dueOnly && !this.isReminderDue(row.invitation)) {
        return false;
      }
      return true;
    });
  }

  /** Grupează rândurile pe eveniment, sortate după dată (fără dată la final). */
  private groupRows(
    rows: readonly InvitationRow[],
    events: readonly Event[],
  ): readonly InvitationGroup[] {
    const byEvent = new Map<number, InvitationRow[]>();
    for (const row of rows) {
      const list: InvitationRow[] = byEvent.get(row.event.id) ?? [];
      list.push(row);
      byEvent.set(row.event.id, list);
    }
    const groups: InvitationGroup[] = [];
    for (const event of events) {
      const eventRows: readonly InvitationRow[] = byEvent.get(event.id) ?? [];
      if (eventRows.length === 0) {
        continue;
      }
      groups.push({
        eventId: event.id,
        name: event.name,
        undated: event.date === null,
        rows: [...eventRows].sort((a: InvitationRow, b: InvitationRow) => this.compareRows(a, b)),
      });
    }
    return groups.sort((a: InvitationGroup, b: InvitationGroup) => {
      if (a.undated !== b.undated) {
        return a.undated ? 1 : -1;
      }
      if (a.undated && b.undated) {
        return 0;
      }
      const dateA: string = this.eventDate(a.eventId);
      const dateB: string = this.eventDate(b.eventId);
      return dateA.localeCompare(dateB);
    });
  }

  /** Data ISO a evenimentului cu identificatorul dat, sau `''` dacă lipsește. */
  private eventDate(eventId: number): string {
    return this.eventsState().find((event: Event) => event.id === eventId)?.date ?? '';
  }
}