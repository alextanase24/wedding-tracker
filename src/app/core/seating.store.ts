import { Injectable, Signal, computed, effect, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { I18nService } from './i18n/i18n.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  NewSeatingTable,
  SeatChange,
  SeatPosition,
  SeatingGroupResult,
  SeatingGuest,
  SeatingLayout,
  SeatingResult,
  SeatingSummary,
  SeatingTable,
  SeatingTablePatch,
} from './models';
import {
  resolveSeatingDrop,
  SeatingDragPayload,
  SeatingDropCommand,
  SeatingDropTarget,
} from '../shared/util/seating-drop.util';
import { autoArrangePositions } from '../shared/util/plan-arrange.util';
import { TablePosition } from '../shared/util/table-position.util';

/** Segmentele de filtrare a listei de așezare. */
export type SeatingSegment = 'all' | 'unseated' | 'seated';

/** Declined, după codul statutului invitației. */
const DECLINED_STATUS = 'declined';

/**
 * Starea reacțivă a așezării: încărcare per evenimentul selectat (fără opțiune
 * „Toate”), filtre locale, mutări optimiste cu rollback și anulare prin
 * modificările inverse întoarse de backend.
 */
@Injectable({ providedIn: 'root' })
export class SeatingStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);

  private readonly tablesState = signal<readonly SeatingTable[]>([]);
  private readonly guestsState = signal<readonly SeatingGuest[]>([]);
  private readonly summaryState = signal<SeatingSummary | null>(null);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);
  private readonly emptyState = signal<boolean>(true);

  private readonly announcementState = signal<string>('');

  private readonly searchState = signal<string>('');
  private readonly segmentState = signal<SeatingSegment>('all');
  private readonly statusFilterState = signal<string | null>(null);
  private readonly groupFilterState = signal<number | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  /** Mesele evenimentului selectat. */
  readonly tables: Signal<readonly SeatingTable[]> = this.tablesState.asReadonly();
  /** Invitații așezați/ne-așezați, după filtrele curente. */
  readonly guests: Signal<readonly SeatingGuest[]> = computed<readonly SeatingGuest[]>(() =>
    this.applyFilters(this.guestsState()),
  );
  /** Toți invitații încărcați, fără filtre. */
  readonly allGuests: Signal<readonly SeatingGuest[]> = this.guestsState.asReadonly();
  /** Sumarul așezării, reîmprospătat după fiecare modificare. */
  readonly summary: Signal<SeatingSummary | null> = this.summaryState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();
  /** `true` când nu există un eveniment concret selectat. */
  readonly empty: Signal<boolean> = this.emptyState.asReadonly();
  /** Textul regiunii live pentru cititorii de ecran. */
  readonly announcement: Signal<string> = this.announcementState.asReadonly();

  /** Textul căutat curent. */
  readonly search: Signal<string> = this.searchState.asReadonly();
  /** Segmentul curent. */
  readonly segment: Signal<SeatingSegment> = this.segmentState.asReadonly();
  /** Filtrul după statutul invitației. */
  readonly statusFilter: Signal<string | null> = this.statusFilterState.asReadonly();
  /** Filtrul după grup. */
  readonly groupFilter: Signal<number | null> = this.groupFilterState.asReadonly();

  /** Numărul de invitați neașezați (fără refuzați). */
  readonly unseatedCount: Signal<number> = computed<number>(
    () => this.countUnseated(this.guestsState()),
  );
  /** Numărul total de invitați luați în calcul (fără refuzați). */
  readonly totalCount: Signal<number> = computed<number>(() =>
    this.guestsState().filter((guest: SeatingGuest) => guest.statusCode !== DECLINED_STATUS).length,
  );
  /** Eticheta contorului „N neașezați din M”. */
  readonly counterLabel: Signal<string> = computed<string>(() =>
    this.i18n
      .dict()
      .seating.guestList.counter.replace('{N}', String(this.unseatedCount()))
      .replace('{M}', String(this.totalCount())),
  );

  constructor() {
    let primed: boolean = false;
    // Prima rulare e ignorată; `load` e apelat explicit de pagină.
    effect(() => {
      this.eventContext.selectedId();
      if (!primed) {
        primed = true;
        return;
      }
      void this.load();
    });
  }

  /** Schimbă textul căutat (filtru local). */
  setSearch(value: string): void {
    this.searchState.set(value);
  }

  /** Schimbă segmentul (filtru local). */
  setSegment(value: SeatingSegment): void {
    this.segmentState.set(value);
  }

  /** Schimbă filtrul după statutul invitației (filtru local). */
  setStatusFilter(value: string | null): void {
    this.statusFilterState.set(value);
  }

  /** Schimbă filtrul după grup (filtru local). */
  setGroupFilter(value: number | null): void {
    this.groupFilterState.set(value);
  }

  /**
   * Citește mesele, invitații și sumarul evenimentului selectat. Fără un
   * eveniment concret expune starea goală, fără opțiune „Toate”.
   */
  async load(): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      this.emptyState.set(true);
      this.tablesState.set([]);
      this.guestsState.set([]);
      this.summaryState.set(null);
      return;
    }
    this.emptyState.set(false);
    const token: number = ++this.loadToken;
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const [tables, guests, summary]: [SeatingTable[], SeatingGuest[], SeatingSummary] =
        await Promise.all([
          this.api.seatingTablesList(eventId),
          this.api.seatingGuests(eventId),
          this.api.seatingSummary(eventId),
        ]);
      if (token !== this.loadToken) {
        return;
      }
      this.tablesState.set(tables);
      this.guestsState.set(guests);
      this.summaryState.set(summary);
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

  /** Creează o masă și reîncarcă. */
  async createTable(input: NewSeatingTable): Promise<void> {
    await this.api.seatingTablesCreate(input);
    await this.load();
  }

  /** Modifică o masă și reîncarcă. */
  async updateTable(id: number, patch: SeatingTablePatch): Promise<void> {
    await this.api.seatingTablesUpdate(id, patch);
    await this.load();
  }

  /**
   * Șterge logic o masă și afișează o notificare cu acțiune de anulare care
   * restaurează așezările. Erorile se propagă către apelant.
   */
  async deleteTable(id: number): Promise<void> {
    const result: SeatingResult = await this.api.seatingTablesDelete(id);
    await this.load();
    this.toast.undo(this.i18n.dict().seating.toast.deleted, () => {
      void this.api
        .seatingTablesRestore(id, result.changes)
        .then(() => this.load())
        .catch((cause: unknown) => this.toast.error(appErrorMessage(cause, this.i18n.dict())));
    });
  }

  /**
   * Duplică o masă la poziția dată și o adaugă în stare. La eroare face rollback
   * și afișează notificarea; anularea folosește ștergerea logică obișnuită.
   */
  async duplicateTable(tableId: number, x: number, y: number): Promise<number | null> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return null;
    }
    const previous: readonly SeatingTable[] = this.tablesState();
    try {
      const created: SeatingTable = await this.api.seatingDuplicateTable(
        eventId,
        tableId,
        x,
        y,
      );
      this.tablesState.update((tables: readonly SeatingTable[]) =>
        tables.some((table: SeatingTable) => table.id === created.id)
          ? tables
          : [...tables, created],
      );
      this.summaryState.set(await this.api.seatingSummary(eventId));
      this.toast.undo(this.i18n.dict().seating.toast.duplicated, () => {
        void this.deleteTable(created.id).catch((cause: unknown) =>
          this.toast.error(appErrorMessage(cause, this.i18n.dict())),
        );
      });
      return created.id;
    } catch (cause) {
      this.tablesState.set(previous);
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
      throw cause;
    }
  }

  /**
   * Mută un invitat la masă, optimist, cu rollback la eroare. Notificarea de
   * anulare folosește modificările inverse întoarse de backend.
   */
  async move(guestId: number, tableId: number, seatIndex: number): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingGuest[] = this.guestsState();
    this.applyOptimistic(guestId, tableId, seatIndex);
    try {
      const result: SeatingResult = await this.api.seatingMove(eventId, guestId, tableId, seatIndex);
      await this.load();
      this.notifyUndo(result);
    } catch (cause) {
      this.guestsState.set(previous);
      throw cause;
    }
  }

  /** Scoate un invitat de la masă, optimist, cu rollback la eroare. */
  async unseat(guestId: number): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingGuest[] = this.guestsState();
    this.applyUnseatOptimistic(guestId);
    try {
      const result: SeatingResult = await this.api.seatingUnseat(eventId, guestId);
      await this.load();
      this.notifyUndo(result);
    } catch (cause) {
      this.guestsState.set(previous);
      throw cause;
    }
  }

  /** Așază un invitat în primul loc liber al mesei. */
  async seatFirstFree(guestId: number, tableId: number): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const result: SeatingResult = await this.api.seatingSeatFirstFree(eventId, guestId, tableId);
    await this.load();
    this.notifyUndo(result);
  }

  /** Setează distribuția locurilor pe părți, optimist, cu rollback la eroare. */
  async setSides(tableId: number, sides: number[]): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingTable[] = this.tablesState();
    this.patchTableLayout(tableId, { sides, positions: null });
    try {
      await this.api.seatingLayoutSides(eventId, tableId, sides);
      await this.load();
    } catch (cause) {
      this.tablesState.set(previous);
      throw cause;
    }
  }

  /** Fixează poziția unui loc, optimist, cu rollback la eroare. */
  async moveSeat(tableId: number, seatIndex: number, x: number, y: number): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingTable[] = this.tablesState();
    const current: SeatingLayout | null =
      this.tablesState().find((table: SeatingTable) => table.id === tableId)?.layout ?? null;
    const merged: SeatPosition[] = [...(current?.positions ?? [])];
    const entry: SeatPosition = { seatIndex, x, y };
    const at: number = merged.findIndex((item: SeatPosition) => item.seatIndex === seatIndex);
    if (at >= 0) {
      merged[at] = entry;
    } else {
      merged.push(entry);
    }
    this.patchTableLayout(tableId, { sides: current?.sides ?? null, positions: merged });
    try {
      await this.api.seatingSetSeatPosition(eventId, tableId, seatIndex, x, y);
      await this.load();
    } catch (cause) {
      this.tablesState.set(previous);
      throw cause;
    }
  }

  /** Golește pozițiile fixe, păstrând distribuția pe părți, optimist. */
  async resetLayout(tableId: number): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingTable[] = this.tablesState();
    const sides: number[] | null =
      this.tablesState().find((table: SeatingTable) => table.id === tableId)?.layout?.sides ?? null;
    this.patchTableLayout(tableId, { sides, positions: null });
    try {
      await this.api.seatingResetLayout(eventId, tableId);
      await this.load();
    } catch (cause) {
      this.tablesState.set(previous);
      throw cause;
    }
  }

  /** Mută masa pe plan, optimist, cu rollback și notificare de eroare la eșec. */
  async setTablePosition(
    tableId: number,
    x: number,
    y: number,
    rotation: number,
  ): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingTable[] = this.tablesState();
    this.tablesState.update((tables: readonly SeatingTable[]) =>
      tables.map((table: SeatingTable) =>
        table.id === tableId ? { ...table, posX: x, posY: y, rotation } : table,
      ),
    );
    try {
      await this.api.seatingSetTablePosition(eventId, tableId, x, y, rotation);
    } catch (cause) {
      this.tablesState.set(previous);
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
      throw cause;
    }
  }

  /**
   * Așază toate mesele într-o grilă, optimist, cu un singur refresh la final.
   * La eroare readuce toate pozițiile și afișează o singură notificare.
   */
  async arrangeTables(): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly SeatingTable[] = this.tablesState();
    const positions: TablePosition[] = autoArrangePositions(previous.length);
    this.tablesState.update((tables: readonly SeatingTable[]) =>
      tables.map((table: SeatingTable, index: number) => ({
        ...table,
        posX: positions[index].x,
        posY: positions[index].y,
      })),
    );
    try {
      for (const [index, table] of previous.entries()) {
        await this.api.seatingSetTablePosition(
          eventId,
          table.id,
          positions[index].x,
          positions[index].y,
          table.rotation,
        );
      }
      await this.load();
    } catch (cause) {
      this.tablesState.set(previous);
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /**
   * Rezolvă ținta/payload-ul unui drop și execută comanda. `null` la țintă
   * invalidă (no-op); masa plină afișează eroarea și întoarce `false`.
   */
  async dropOn(target: SeatingDropTarget, payload: SeatingDragPayload): Promise<boolean> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return false;
    }
    const tableId: number | null =
      target.kind === 'seat' || target.kind === 'table_card' ? target.tableId : null;
    const ctx = {
      eventId,
      occupiedSeats: this.occupiedSeats(tableId),
      seatsTotal: this.tableSeats(tableId),
    };
    const resolved: SeatingDropCommand | null = resolveSeatingDrop(target, payload, ctx);
    if (resolved === null) {
      if (target.kind === 'table_card' && tableId !== null) {
        const name: string = this.tableName(tableId);
        this.toast.error(
          this.i18n.dict().seating.toast.tableFull.replace('{TABLE}', name),
        );
      }
      return false;
    }
    await this.runDrop(resolved, payload.guestId);
    return true;
  }

  /** Execută comanda rezolvată, anunță în regiunea live și afișează anularea. */
  private async runDrop(command: SeatingDropCommand, guestId: number): Promise<void> {
    switch (command.command) {
      case 'move': {
        await this.move(guestId, command.args.tableId, command.args.seatIndex);
        const name: string = this.tableName(command.args.tableId);
        this.announce(
          this.i18n.dict().seating.announce.seated
            .replace('{NAME}', this.guestName(guestId))
            .replace('{TABLE}', name)
            .replace('{N}', String(command.args.seatIndex + 1)),
        );
        return;
      }
      case 'unseat': {
        await this.unseat(guestId);
        this.announce(
          this.i18n.dict().seating.announce.unseated.replace('{NAME}', this.guestName(guestId)),
        );
        return;
      }
      case 'first_free': {
        await this.seatFirstFree(guestId, command.args.tableId);
        const name: string = this.tableName(command.args.tableId);
        this.announce(
          this.i18n.dict().seating.announce.seatedFirstFree
            .replace('{NAME}', this.guestName(guestId))
            .replace('{TABLE}', name),
        );
        return;
      }
    }
  }

  /** Locurile ocupate pe masă, pentru rezolvarea drop-ului. */
  private occupiedSeats(tableId: number | null): ReadonlySet<number> {
    if (tableId === null) {
      return new Set<number>();
    }
    return new Set(
      this.guestsState()
        .filter((guest: SeatingGuest) => guest.assignment?.tableId === tableId)
        .map((guest: SeatingGuest) => guest.assignment?.seatIndex ?? -1)
        .filter((seat: number) => seat >= 0),
    );
  }

  /** Numărul de locuri al mesei, sau 0 dacă nu există. */
  private tableSeats(tableId: number | null): number {
    if (tableId === null) {
      return 0;
    }
    return this.tablesState().find((table: SeatingTable) => table.id === tableId)?.seats ?? 0;
  }

  /** Numele mesei, sau `''` dacă nu există. */
  private tableName(tableId: number): string {
    return this.tablesState().find((table: SeatingTable) => table.id === tableId)?.name ?? '';
  }

  /** Numele invitatului, sau `''` dacă nu există. */
  private guestName(guestId: number): string {
    return this.guestsState().find((guest: SeatingGuest) => guest.id === guestId)?.displayName ?? '';
  }

  /** Actualizează textul regiunii live. */
  private announce(text: string): void {
    this.announcementState.set(text);
  }

  /**
   * Așază membrii neașezați ai unui grup și însoțitorii lor, apoi afișează
   * cât s-au așezat și câți nu au încăput.
   */
  async seatGroup(groupId: number, tableId: number): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const result: SeatingGroupResult = await this.api.seatingSeatGroup(eventId, groupId, tableId);
    await this.load();
    this.toast.info(
      this.i18n.dict().seating.toast.groupSeated
        .replace('{SEATED}', String(result.seated))
        .replace('{NOTFIT}', String(result.notFit)),
    );
    this.notifyUndo({ changes: result.changes, skipped: 0 });
  }

  /** Aplică filtrele locale peste invitații încărcați. */
  private applyFilters(guests: readonly SeatingGuest[]): readonly SeatingGuest[] {
    const search: string = this.searchState().trim().toLocaleLowerCase();
    const segment: SeatingSegment = this.segmentState();
    const status: string | null = this.statusFilterState();
    const group: number | null = this.groupFilterState();
    const filtered: readonly SeatingGuest[] = guests.filter((guest: SeatingGuest) => {
      if (search.length > 0 && !guest.displayName.toLocaleLowerCase().includes(search)) {
        return false;
      }
      if (segment === 'unseated' && (guest.assignment !== null || guest.statusCode === DECLINED_STATUS)) {
        return false;
      }
      if (segment === 'seated' && guest.assignment === null) {
        return false;
      }
      if (status !== null && guest.statusCode !== status) {
        return false;
      }
      return group === null || guest.groupId === group;
    });
    if (segment !== 'all') {
      return filtered;
    }
    return [
      ...filtered.filter((guest: SeatingGuest) => guest.assignment === null),
      ...filtered.filter((guest: SeatingGuest) => guest.assignment !== null),
    ];
  }

  /** Numără invitații neașezați, excluzând refuzații. */
  private countUnseated(guests: readonly SeatingGuest[]): number {
    return guests.filter(
      (guest: SeatingGuest) =>
        guest.statusCode !== DECLINED_STATUS && guest.assignment === null,
    ).length;
  }

  /** Înlocuiește optimist layout-ul unei mese. */
  private patchTableLayout(tableId: number, layout: SeatingLayout): void {
    this.tablesState.update((tables: readonly SeatingTable[]) =>
      tables.map((table: SeatingTable) =>
        table.id === tableId ? { ...table, layout } : table,
      ),
    );
  }

  /** Actualizează optimist așezarea unui invitat. */
  private applyOptimistic(guestId: number, tableId: number, seatIndex: number): void {
    const tableName: string =
      this.tablesState().find((table: SeatingTable) => table.id === tableId)?.name ?? '';
    this.guestsState.update((guests: readonly SeatingGuest[]) =>
      guests.map((guest: SeatingGuest) =>
        guest.id === guestId
          ? { ...guest, assignment: { tableId, tableName, seatIndex } }
          : guest,
      ),
    );
  }

  /** Scoate optimist așezarea unui invitat. */
  private applyUnseatOptimistic(guestId: number): void {
    this.guestsState.update((guests: readonly SeatingGuest[]) =>
      guests.map((guest: SeatingGuest) =>
        guest.id === guestId ? { ...guest, assignment: null } : guest,
      ),
    );
  }

  /** Afișează notificarea de anulare cu modificările inverse și contorul de săriți. */
  private notifyUndo(result: SeatingResult): void {
    const inverse: SeatChange[] = result.changes.map((change: SeatChange) => ({
      guestId: change.guestId,
      from: change.to,
      to: change.from,
    }));
    const detail: string =
      result.skipped > 0
        ? this.i18n.dict().seating.toast.movedSkipped.replace('{N}', String(result.skipped))
        : this.i18n.dict().seating.toast.moved;
    this.toast.undo(detail, () => {
      void this.applyInverse(inverse);
    });
  }

  /** Reaplică modificările inverse și reîncarcă. */
  private async applyInverse(changes: SeatChange[]): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null || changes.length === 0) {
      return;
    }
    try {
      await this.api.seatingApply(eventId, changes);
      await this.load();
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
    }
  }
}