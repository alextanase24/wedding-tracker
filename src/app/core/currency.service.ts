import { Injectable, Signal, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { DEFAULT_CURRENCY, normalizeCurrency } from '../shared/util/money.util';

/** Cheia din `app_settings` pentru moneda afișată. */
const CURRENCY_KEY = 'currency';

/**
 * Moneda aleasă în setări, folosită doar la afișarea sumelor. Valoarea
 * persistată se citește la pornire; orice cod invalid revine la `RON`.
 */
@Injectable({ providedIn: 'root' })
export class CurrencyService {
  private readonly api: ApiService = inject(ApiService);

  private readonly currencyState = signal<string>(DEFAULT_CURRENCY);

  /** Codul monedei active (ex. `RON`, `EUR`). */
  readonly currency: Signal<string> = this.currencyState.asReadonly();

  /** Citește moneda salvată; la eșec rămâne pe `RON`. */
  async load(): Promise<void> {
    try {
      const raw: string | null = await this.api.settingsGet(CURRENCY_KEY);
      this.currencyState.set(normalizeCurrency(raw));
    } catch {
      this.currencyState.set(DEFAULT_CURRENCY);
    }
  }

  /** Schimbă moneda afișată, fără a o persista (selectoarea e în alt modul). */
  setCurrency(currency: string): void {
    this.currencyState.set(normalizeCurrency(currency));
  }
}