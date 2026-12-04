import { Injectable, Signal, computed, effect, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { I18nService } from './i18n/i18n.service';
import { NomenclatureStore } from './nomenclature.store';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  Event,
  Guest,
  GuestFilter,
  GuestPatch,
  NewGuest,
  Nomenclature,
} from './models';

/** Tipurile de nomenclator folosite de modulul invitaților. */
export const NOMENCLATURE_KINDS = {
  guestType: 'guest_type',
  side: 'side',
  invitationStatus: 'invitation_status',
  dietaryTag: 'dietary_tag',
  group: 'group',
} as const;

/** Eticheta grupului pentru invitații fără grup. */
const UNASSIGNED_GROUP_LABEL = 'Fără grup';

/** Un rând din vederea grupată: invitatul principal cu însoțitorii săi. */
export interface GuestRow {
  /** Invitatul principal. */
  readonly guest: Guest;
  /** Însoțitorii (+1) grupați sub invitatul principal, sortați după nume. */
  readonly plusOnes: readonly Guest[];
}

/** Un grup din vederea grupată (un grup de nomenclator sau grupul nealocat). */
export interface GuestGroup {
  /** Identificatorul grupului; `null` pentru grupul nealocat. */
  readonly groupId: number | null;
  /** Numele afișat al grupului. */
  readonly name: string;
  /** Rândurile grupului, sortați după numele invitatului principal. */
  readonly rows: readonly GuestRow[];
}

/** Nomenclatoarele de tip, parte și statut, grupate pe listă. */
export interface GuestNomenclatures {
  /** Valorile pentru tipul invitatului. */
  readonly types: readonly Nomenclature[];
  /** Valorile pentru partea invitatului. */
  readonly sides: readonly Nomenclature[];
  /** Valorile pentru statutul invitației. */
  readonly statuses: readonly Nomenclature[];
  /** Valorile pentru restricțiile alimentare. */
  readonly tags: readonly Nomenclature[];
  /** Valorile pentru grupurile de invitați. */
  readonly groups: readonly Nomenclature[];
}

/**
 * Starea reacțivă a listei de invitați: încărcare filtrată după evenimentul
 * selectat, vedere grupată pe gospodării și operații de modificare care
 * reîncarcă datele. Erorile de încărcare ajung în `error` (banner-ul listei),
 * iar cele de scriere se propagă către pagină, care le afișează ca notificare.
 */
@Injectable({ providedIn: 'root' })
export class GuestsStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly nomenclatureStore: NomenclatureStore = inject(NomenclatureStore);

  private readonly guestsState = signal<readonly Guest[]>([]);
  private readonly eventsState = signal<readonly Event[]>([]);
  private readonly nomenclaturesState = signal<GuestNomenclatures>({
    types: [],
    sides: [],
    statuses: [],
    tags: [],
    groups: [],
  });
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate mai noi. */
  private loadToken = 0;

  /** Textul căutat în nume/telefon/e-mail. */
  private readonly searchState = signal<string>('');
  /** Filtrul după tipul invitatului. */
  private readonly guestTypeFilterState = signal<number | null>(null);
  /** Filtrul după partea invitatului. */
  private readonly sideFilterState = signal<number | null>(null);
  /** Filtrul după statutul invitației. */
  private readonly statusFilterState = signal<number | null>(null);
  /** Filtrul după restricția alimentară. */
  private readonly dietaryTagFilterState = signal<number | null>(null);
  /** Criteriul de sortare (`name`, `type`, `side`). */
  private readonly sortState = signal<string>('name');

  /** Invitații activi, așa cum au fost încărcați. */
  readonly guests: Signal<readonly Guest[]> = this.guestsState.asReadonly();
  /** Nomenclatoarele de tip, parte și statut. */
  readonly nomenclatures: Signal<GuestNomenclatures> = this.nomenclaturesState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Textul căutat curent. */
  readonly search: Signal<string> = this.searchState.asReadonly();
  /** Filtrul de tip curent. */
  readonly guestTypeFilter: Signal<number | null> = this.guestTypeFilterState.asReadonly();
  /** Filtrul de parte curent. */
  readonly sideFilter: Signal<number | null> = this.sideFilterState.asReadonly();
  /** Filtrul de statut curent. */
  readonly statusFilter: Signal<number | null> = this.statusFilterState.asReadonly();
  /** Filtrul de restricție alimentară curent. */
  readonly dietaryTagFilter: Signal<number | null> = this.dietaryTagFilterState.asReadonly();
  /** Criteriul de sortare curent. */
  readonly sort: Signal<string> = this.sortState.asReadonly();

  /** Vederea grupată pe grupurile invitaților, cu grupul nealocat la final. */
  readonly groupedView: Signal<readonly GuestGroup[]> = computed<readonly GuestGroup[]>(() =>
    this.buildGroups(this.guestsState()),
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

  /** Schimbă textul căutat și reîncarcă. */
  setSearch(value: string): Promise<void> {
    this.searchState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de tip și reîncarcă. */
  setGuestTypeFilter(value: number | null): Promise<void> {
    this.guestTypeFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de parte și reîncarcă. */
  setSideFilter(value: number | null): Promise<void> {
    this.sideFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de statut și reîncarcă. */
  setStatusFilter(value: number | null): Promise<void> {
    this.statusFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de restricție alimentară. */
  setDietaryTagFilter(value: number | null): Promise<void> {
    this.dietaryTagFilterState.set(value);
    return this.load();
  }

  /** Schimbă criteriul de sortare și reîncarcă. */
  setSort(value: string): Promise<void> {
    this.sortState.set(value);
    return this.load();
  }

  /**
   * Citește invitații (filtrate după evenimentul selectat și filtrele curente),
   * gospodăriile, evenimentele și nomenclatoarele.
   */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      // Evenimentele se citesc primele, căci filtrele depind de identificatorii lor.
      const events: Event[] = await this.api.eventsList();
      if (token === this.loadToken) {
        this.eventsState.set(events);
      }
      const filter: GuestFilter = {
        eventId: this.eventIdForSelection(),
        search: this.searchState().trim() || null,
        guestTypeId: this.guestTypeFilterState(),
        sideId: this.sideFilterState(),
        invitationStatusId: this.statusFilterState(),
        dietaryTagId: this.dietaryTagFilterState(),
        sort: this.sortState(),
      };
      const [guests, types, sides, statuses, tags, groups] = await Promise.all([
        this.api.guestsList(filter),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.guestType),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.side),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.invitationStatus),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.dietaryTag),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.group),
      ]);
      if (token !== this.loadToken) {
        return;
      }
      this.guestsState.set(guests);
      this.nomenclaturesState.set({ types, sides, statuses, tags, groups });
    } catch (cause) {
      if (token === this.loadToken) {
        this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
      }
    } finally {
      if (token === this.loadToken) {
        this.loadingState.set(false);
      }
    }
  }

  /**
   * Adaugă rapid un invitat cu numele dat. Implicit este invitat la evenimentul
   * selectat (sau la niciunul pentru „toate”), preia filtrul de parte și
   * completează tipul/partea doar dacă există valori implicite în nomenclator.
   */
  async quickAdd(name: string): Promise<void> {
    const sideId: number | null = this.sideFilterState();
    const input: NewGuest = {
      name: name.trim(),
      sideId,
      guestTypeId: this.defaultNomenclatureId(NOMENCLATURE_KINDS.guestType),
      eventIds: this.defaultEventIds(),
    };
    await this.mutate(() => this.api.guestsCreate(input));
  }

  /** Creează un invitat cu datele date și reîncarcă. */
  async createGuest(input: NewGuest): Promise<void> {
    await this.mutate(() => this.api.guestsCreate(input));
  }

  /** Modifică parțial un invitat și reîncarcă. */
  async updateGuest(id: number, patch: GuestPatch): Promise<void> {
    await this.mutate(() => this.api.guestsUpdate(id, patch));
  }

  /** Înlocuiește restricțiile alimentare ale unui invitat și reîncarcă. */
  async setGuestDietaryTags(guestId: number, tagIds: readonly number[]): Promise<void> {
    await this.mutate(() => this.api.guestsSetTags(guestId, [...tagIds]));
  }

  /**
   * Șterge logic invitații (sau unul singur) și afișează o notificare cu
   * acțiune de anulare care restaurează invitații. Erorile se propagă, ca
   * pagina să afișeze o singură notificare de eroare.
   */
  async softDelete(ids: readonly number[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    if (ids.length === 1) {
      await this.api.guestsSoftDelete(ids[0]);
    } else {
      await this.api.guestsBulkSoftDelete([...ids]);
    }
    await this.load();
    const targets: readonly number[] = [...ids];
    this.toast.undo(RO_DELETE, () => {
      void this.restore(targets).catch((cause: unknown) => this.toast.error(appErrorMessage(cause, this.i18n.dict())));
    });
  }

  /** Restaurează invitații șterse și reîncarcă. */
  async restore(ids: readonly number[]): Promise<void> {
    await this.mutate(async () => {
      for (const id of ids) {
        await this.api.guestsRestore(id);
      }
    });
  }

  /** Redenumește un grup din nomenclator și reîncarcă. */
  async renameGroup(id: number, label: string): Promise<void> {
    await this.mutate(() => this.api.nomenclatureUpdate(id, { label: label.trim() }));
  }

  /** Șterge logic un grup din nomenclator; invitații rămân fără grup. */
  async deleteGroup(id: number): Promise<void> {
    await this.mutate(() => this.api.nomenclatureSoftDelete(id));
  }

  /**
   * Schimbă tipul invitaților selectați. Tipul este un câmp al invitatului,
   * deci actualizăm fiecare invitat și reîncărcăm.
   */
  async bulkUpdateType(guestIds: readonly number[], guestTypeId: number | null): Promise<void> {
    await this.mutate(async () => {
      for (const id of guestIds) {
        await this.api.guestsUpdate(id, { guestTypeId });
      }
    });
  }

  /**
   * Schimbă partea invitaților selectați. Partea este un câmp al invitatului,
   * deci actualizăm fiecare invitat și reîncărcăm.
   */
  async bulkUpdateSide(guestIds: readonly number[], sideId: number | null): Promise<void> {
    await this.mutate(async () => {
      for (const id of guestIds) {
        await this.api.guestsUpdate(id, { sideId });
      }
    });
  }

  /**
   * Înlocuiește restricțiile alimentare ale invitaților selectați. Comanda
   * există doar per invitat, deci apelăm pentru fiecare și reîncărcăm.
   */
  async bulkSetDietaryTags(
    guestIds: readonly number[],
    tagIds: readonly number[],
  ): Promise<void> {
    await this.mutate(async () => {
      for (const id of guestIds) {
        await this.api.guestsSetTags(id, [...tagIds]);
      }
    });
  }

  /**
   * Atribuie invitații unui grup. Grupul este un câmp al invitatului,
   * deci actualizăm fiecare invitat (`null` îi lasă nealocați) și reîncărcăm.
   */
  async bulkAssignGroup(guestIds: readonly number[], groupId: number | null): Promise<void> {
    await this.mutate(async () => {
      for (const id of guestIds) {
        await this.api.guestsUpdate(id, { groupId });
      }
    });
  }

  /** Încarcă nomenclatoarele la nevoie, ca dialogul să aibă opțiuni din orice punct de intrare. */
  async ensureNomenclatures(): Promise<void> {
    const current = this.nomenclaturesState();
    if (
      current.types.length > 0 ||
      current.sides.length > 0 ||
      current.statuses.length > 0 ||
      current.tags.length > 0 ||
      current.groups.length > 0
    ) {
      return;
    }
    await this.reloadNomenclatures();
  }

  /** Reîncarcă doar nomenclatoarele, după o modificare făcută în setări. */
  private async reloadNomenclatures(): Promise<void> {
    try {
      const [types, sides, statuses, tags, groups]: Nomenclature[][] = await Promise.all([
        this.api.nomenclatureList(NOMENCLATURE_KINDS.guestType),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.side),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.invitationStatus),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.dietaryTag),
        this.api.nomenclatureList(NOMENCLATURE_KINDS.group),
      ]);
      this.nomenclaturesState.set({ types, sides, statuses, tags, groups });
    } catch (cause) {
      this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** Identificatorul evenimentului selectat, sau `null` când nu este nimic selectat. */
  private eventIdForSelection(): number | null {
    return this.eventContext.selectedId();
  }

  /** Evenimentele implicite pentru invitații noi: doar cel selectat, sau niciunul. */
  private defaultEventIds(): number[] {
    const selected: number | null = this.eventContext.selectedId();
    return selected !== null ? [selected] : [];
  }

  /** Prima valoare de nomenclator pentru tipul dat, dacă există. */
  private defaultNomenclatureId(kind: string): number | null {
    const values: readonly Nomenclature[] =
      kind === NOMENCLATURE_KINDS.guestType
        ? this.nomenclaturesState().types
        : this.nomenclaturesState().sides;
    return values[0]?.id ?? null;
  }

  /**
   * Rulează o operație de scriere, reîncarcă la succes și propagă erorile
   * către apelant, care afișează notificarea de eroare.
   */
  private async mutate(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.load();
  }

  /** Construiește grupurile afișate din grupul fiecărui invitat, apoi grupul nealocat. */
  private buildGroups(guests: readonly Guest[]): readonly GuestGroup[] {
    const mainGuests: Guest[] = guests.filter((guest: Guest) => guest.plusOneOf === null);
    const plusOnesByMain = new Map<number, Guest[]>();
    for (const guest of guests) {
      if (guest.plusOneOf !== null) {
        const list: Guest[] = plusOnesByMain.get(guest.plusOneOf) ?? [];
        list.push(guest);
        plusOnesByMain.set(guest.plusOneOf, list);
      }
    }

    const rowsFor = (members: readonly Guest[]): GuestRow[] =>
      members
        .map((guest: Guest) => this.toRow(guest, plusOnesByMain))
        .sort((a: GuestRow, b: GuestRow) =>
          this.compareName(a.guest.displayName, b.guest.displayName),
        );

    const names = new Map<number, string>();
    for (const guest of mainGuests) {
      if (guest.groupId !== null && guest.groupName !== null) {
        names.set(guest.groupId, guest.groupName);
      }
    }
    const sortedIds: number[] = [...names.keys()].sort((a: number, b: number) =>
      this.compareName(names.get(a) ?? '', names.get(b) ?? ''),
    );

    const groups: GuestGroup[] = [];
    for (const groupId of sortedIds) {
      groups.push({
        groupId,
        name: names.get(groupId) ?? '',
        rows: rowsFor(mainGuests.filter((guest: Guest) => guest.groupId === groupId)),
      });
    }

    const unassigned: Guest[] = mainGuests.filter(
      (guest: Guest) => guest.groupId === null || !names.has(guest.groupId),
    );
    groups.push({
      groupId: null,
      name: UNASSIGNED_GROUP_LABEL,
      rows: rowsFor(unassigned),
    });
    return groups;
  }

  /** Transformă un invitat principal într-un rând cu însoțitorii săi sortați. */
  private toRow(guest: Guest, plusOnesByMain: Map<number, Guest[]>): GuestRow {
    const plusOnes: Guest[] = [...(plusOnesByMain.get(guest.id) ?? [])].sort(
      (a: Guest, b: Guest) => this.compareName(a.displayName, b.displayName),
    );
    return { guest, plusOnes };
  }

  /** Compară două nume, tolerând valorile nule. */
  private compareName(a: string | null, b: string | null): number {
    return (a ?? '').localeCompare(b ?? '', 'ro', { sensitivity: 'base' });
  }
}

/** Textul notificării de ștergere cu acțiune de anulare. */
const RO_DELETE = 'Invitatul a fost șters.';