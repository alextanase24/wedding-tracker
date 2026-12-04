import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from '../api.service';
import { Event } from '../models';

/** Cheia din `app_settings` pentru evenimentul selectat. */
const LAST_EVENT_KEY = 'last_event_id';

/** Cheia din `app_settings` care marchează o închidere normală a aplicației. */
const CLEAN_EXIT_KEY = 'clean_exit';

/**
 * Ține lista de evenimente gestionate și evenimentul selectat, după
 * identificator. Când nu este selectat nimic, `selectedId` este `null` și
 * aplicația afișează ecranul de bun venit. Selecția persistă în `app_settings`
 * sub cheia `last_event_id` și se restaurează doar după o închidere anormală.
 */
@Injectable({ providedIn: 'root' })
export class EventContextService {
  private readonly api = inject(ApiService);
  private readonly eventsState = signal<Event[]>([]);
  private readonly selectedIdState = signal<number | null>(null);

  /** Evenimentele active încărcate din backend. */
  readonly events: Signal<Event[]> = this.eventsState.asReadonly();

  /** Evenimentul selectat după identificator, sau `null` când nu este nimic selectat. */
  readonly selectedId: Signal<number | null> = this.selectedIdState.asReadonly();

  /** `true` când există un eveniment selectat. */
  readonly hasSelection: Signal<boolean> = computed(() => this.selectedIdState() !== null);

  /**
   * Încarcă evenimentele și validează selecția: se restaurează ultimul
   * eveniment doar după o închidere anormală și doar dacă încă există; altfel
   * selecția se golește.
   */
  async load(): Promise<void> {
    const events: Event[] = await this.api.eventsList();
    this.eventsState.set(events);
    await this.reconcileSelection();
  }

  /**
   * Selectează evenimentul cu identificatorul dat și îl persistă în
   * `app_settings`. Un identificator absent din lista încărcată este ignorat.
   */
  select(id: number): void {
    if (!this.exists(id)) {
      return;
    }
    this.selectedIdState.set(id);
    void this.api.settingsSet(LAST_EVENT_KEY, String(id)).catch(() => undefined);
  }

  /** Golește selecția, ștergând și cheia persistată. */
  clear(): void {
    this.selectedIdState.set(null);
    void this.api.settingsSet(LAST_EVENT_KEY, '').catch(() => undefined);
  }

  /**
   * Păstrează selecția curentă dacă mai există în listă; altfel, doar după o
   * închidere anormală, încearcă restaurarea din `app_settings`. Un
   * identificator inexistent (ex. eveniment șters) duce la selecție goală.
   */
  private async reconcileSelection(): Promise<void> {
    const cleanExit: boolean = (await this.api.settingsGet(CLEAN_EXIT_KEY)) === 'true';
    // Consumăm markerul: până la următoarea ieșire normală pornirea e „curată”.
    await this.api.settingsSet(CLEAN_EXIT_KEY, 'false');

    const current: number | null = this.selectedIdState();
    if (current !== null) {
      if (this.exists(current)) {
        return;
      }
      this.selectedIdState.set(null);
    }

    if (cleanExit) {
      return;
    }

    const stored: number | null = this.parseId(await this.api.settingsGet(LAST_EVENT_KEY));
    if (stored !== null && this.exists(stored)) {
      this.selectedIdState.set(stored);
    }
  }

  /** Verifică dacă evenimentul cu identificatorul dat există în lista încărcată. */
  private exists(id: number): boolean {
    return this.eventsState().some((event: Event) => event.id === id);
  }

  /** Convertește valoarea persistată într-un întreg pozitiv; `null` altfel. */
  private parseId(raw: string | null): number | null {
    if (raw === null || raw === '') {
      return null;
    }
    const id: number = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
  }
}
