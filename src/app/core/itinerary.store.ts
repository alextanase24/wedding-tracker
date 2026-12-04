import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { I18nService } from './i18n/i18n.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { ItineraryItem, ItineraryItemPatch, NewItineraryItem } from './models';
import { hhmmToDate } from '../shared/util/date.util';

/** Datele de creare a unui punct, fără evenimentul care vine din context. */
export type ItineraryDraft = Omit<NewItineraryItem, 'eventId'>;

/** Un rând din program, cu indiciul de ordine cronologică. */
export interface ItineraryRow {
  /** Punctul din program. */
  readonly item: ItineraryItem;
  /** `true` când ora este mai mică decât a unui punct anterior. */
  readonly outOfOrder: boolean;
}

/** Zilele cu puncte și câte puncte are fiecare. */
export interface ItineraryDay {
  /** Data ISO „AAAA-LL-ZZ”. */
  readonly date: string;
  /** Numărul de puncte din zi. */
  readonly count: number;
}

/** Minutele de la miezul nopții pentru o oră „HH:mm”; `null` când lipsește. */
function minutesOf(value: string | null): number | null {
  const date: Date = hhmmToDate(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Marchează punctele cu oră mai mică decât ora maximă văzută anterior.
 * Punctele fără oră nu sunt marcate și nu schimbă reperul.
 */
export function flagOutOfOrder(items: readonly ItineraryItem[]): readonly ItineraryRow[] {
  let baseline: number | null = null;
  return items.map((item: ItineraryItem) => {
    const minutes: number | null = minutesOf(item.startTime);
    if (minutes === null) {
      return { item, outOfOrder: false };
    }
    const outOfOrder: boolean = baseline !== null && minutes < baseline;
    baseline = baseline === null || minutes > baseline ? minutes : baseline;
    return { item, outOfOrder };
  });
}

/**
 * Starea reacțivă a programului evenimentului selectat: încărcare, creare și
 * modificare cu reîncărcare, reordonare optimistă cu revenire la eroare,
 * sortare după oră cu anulare, ștergere cu restaurare și indiciul de ordine.
 */
@Injectable({ providedIn: 'root' })
export class ItineraryStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);

  private readonly itemsState = signal<readonly ItineraryItem[]>([]);
  private readonly loadingState = signal<boolean>(false);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  /** Punctele evenimentului selectat, în ordinea de afișare. */
  readonly items: Signal<readonly ItineraryItem[]> = this.itemsState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();

  /** Rândurile programului, fiecare cu indiciul de ordine cronologică. */
  readonly rows: Signal<readonly ItineraryRow[]> = computed<readonly ItineraryRow[]>(() =>
    flagOutOfOrder(this.itemsState()),
  );

  /** Numărul de puncte pe zi (doar zilele cu puncte), crescător după dată. */
  readonly dayCounts: Signal<ReadonlyMap<string, number>> = computed<ReadonlyMap<string, number>>(
    () => {
      const counts = new Map<string, number>();
      for (const item of this.itemsState()) {
        if (item.dayDate) {
          counts.set(item.dayDate, (counts.get(item.dayDate) ?? 0) + 1);
        }
      }
      return new Map([...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
    },
  );

  /** Prima zi cu puncte; `null` când toate punctele sunt fără zi. */
  readonly firstDayDate: Signal<string | null> = computed<string | null>(
    () => this.dayCounts().keys().next().value ?? null,
  );

  /** Punctele fără zi, în ordinea de afișare. */
  readonly undatedItems: Signal<readonly ItineraryItem[]> = computed<readonly ItineraryItem[]>(() =>
    this.itemsState().filter((item: ItineraryItem) => item.dayDate === null),
  );

  /** Punctele unei zile, în ordinea de afișare; lista completă rămâne neatinsă. */
  itemsForDay(day: string): readonly ItineraryItem[] {
    return this.itemsState().filter((item: ItineraryItem) => item.dayDate === day);
  }

  /**
   * Reordonează submulțimea vizibilă (o zi sau punctele fără zi), păstrând
   * pozițiile celorlalte puncte, căci backend-ul cere setul complet de id-uri.
   */
  async reorderVisible(orderedVisibleIds: readonly number[]): Promise<void> {
    const full: number[] = this.itemsState().map((item: ItineraryItem) => item.id);
    const visible = new Set<number>(orderedVisibleIds);
    const positions: number[] = [];
    full.forEach((id: number, index: number) => {
      if (visible.has(id)) {
        positions.push(index);
      }
    });
    const next: number[] = [...full];
    orderedVisibleIds.forEach((id: number, index: number) => {
      const position: number | undefined = positions[index];
      if (position !== undefined) {
        next[position] = id;
      }
    });
    await this.reorderOptimistic(next);
  }

  /** Încarcă programul evenimentului selectat; fără selecție lista se golește. */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      this.itemsState.set([]);
      this.loadingState.set(false);
      return;
    }
    this.loadingState.set(true);
    try {
      const items: ItineraryItem[] = await this.api.itineraryList(eventId);
      if (token !== this.loadToken) {
        return;
      }
      this.itemsState.set(items);
    } finally {
      if (token === this.loadToken) {
        this.loadingState.set(false);
      }
    }
  }

  /** Creează un punct la finalul programului evenimentului selectat. */
  async createItem(input: ItineraryDraft): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    await this.api.itineraryCreate({ ...input, eventId });
    await this.load();
  }

  /** Modifică parțial un punct și reîncarcă lista. */
  async updateItem(id: number, patch: ItineraryItemPatch): Promise<void> {
    await this.api.itineraryUpdate(id, patch);
    await this.load();
  }

  /**
   * Aplică imediat ordinea dată, apoi o salvează; la eroare revine la ordinea
   * anterioară și afișează notificarea de eroare.
   */
  async reorderOptimistic(orderedIds: readonly number[]): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previous: readonly ItineraryItem[] = this.itemsState();
    const remaining = new Map<number, ItineraryItem>(
      previous.map((item: ItineraryItem) => [item.id, item]),
    );
    const next: ItineraryItem[] = [];
    for (const id of orderedIds) {
      const item: ItineraryItem | undefined = remaining.get(id);
      if (item) {
        next.push(item);
        remaining.delete(id);
      }
    }
    next.push(...remaining.values());
    this.itemsState.set(next);
    try {
      const saved: ItineraryItem[] = await this.api.itineraryReorder(eventId, [...orderedIds]);
      this.itemsState.set(saved);
    } catch (cause) {
      this.itemsState.set(previous);
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** Mută punctul cu o poziție mai sus; ignorat la începutul listei. */
  async moveUp(id: number): Promise<void> {
    await this.move(id, -1);
  }

  /** Mută punctul cu o poziție mai jos; ignorat la finalul listei. */
  async moveDown(id: number): Promise<void> {
    await this.move(id, 1);
  }

  /** Sortează programul după oră și oferă anularea către ordinea anterioară. */
  async sortByTime(): Promise<void> {
    const eventId: number | null = this.eventContext.selectedId();
    if (eventId === null) {
      return;
    }
    const previousIds: readonly number[] = this.itemsState().map((item: ItineraryItem) => item.id);
    try {
      const sorted: ItineraryItem[] = await this.api.itinerarySortByTime(eventId);
      this.itemsState.set(sorted);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
      return;
    }
    this.toast.undo(this.i18n.dict().itinerary.sortedToast, () => {
      void this.reorderOptimistic(previousIds);
    });
  }

  /** Șterge logic un punct și oferă restaurarea, care păstrează poziția. */
  async remove(id: number): Promise<void> {
    if (this.eventContext.selectedId() === null) {
      return;
    }
    await this.api.itinerarySoftDelete(id);
    await this.load();
    this.toast.undo(this.i18n.dict().itinerary.deletedToast, () => {
      void this.restore(id);
    });
  }

  /** Restaurează un punct șters, la poziția avută, și reîncarcă lista. */
  async restore(id: number): Promise<void> {
    try {
      await this.api.itineraryRestore(id);
      await this.load();
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.i18n.dict()));
    }
  }

  /** Mută punctul cu o poziție, fără efect la capetele listei. */
  private async move(id: number, delta: number): Promise<void> {
    const items: ItineraryItem[] = [...this.itemsState()];
    const index: number = items.findIndex((item: ItineraryItem) => item.id === id);
    const target: number = index + delta;
    if (index < 0 || target < 0 || target >= items.length) {
      return;
    }
    const [moved] = items.splice(index, 1);
    items.splice(target, 0, moved);
    await this.reorderOptimistic(items.map((item: ItineraryItem) => item.id));  }
}
