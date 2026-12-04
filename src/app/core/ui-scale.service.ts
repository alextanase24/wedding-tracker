import { DOCUMENT } from '@angular/common';
import { Injectable, Signal, inject, signal } from '@angular/core';

import { ApiService } from './api.service';

/** Cheia sub care se persistă scala interfeței în setările aplicației. */
const STORAGE_KEY = 'scale';

/** Scala implicită a interfeței, ca procent. */
const SCALE_DEFAULT = 100;

/** Limita minimă a scalei, ca procent. */
export const SCALE_MIN = 50;

/** Limita maximă a scalei, ca procent. */
export const SCALE_MAX = 200;

/** Pasul de ajustare a scalei, ca procent. */
export const SCALE_STEP = 10;

/** Limitează scala în intervalul acceptat. */
export function clampScale(value: number): number {
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(value)));
}

/**
 * Ține scala interfeței și o aplică prin dimensiunea fontului din rădăcina
 * documentului; toate dimensiunile în `rem` o urmăresc. Se încarcă la pornire
 * prin app initializer, înainte de prima randare.
 */
@Injectable({ providedIn: 'root' })
export class UiScaleService {
  private readonly api: ApiService = inject(ApiService);
  private readonly document: Document = inject(DOCUMENT);

  private readonly scaleState = signal<number>(SCALE_DEFAULT);

  /** Scala curentă a interfeței, ca procent. */
  readonly scale: Signal<number> = this.scaleState.asReadonly();

  /** Citește scala salvată și o aplică înainte de prima randare. */
  async load(): Promise<void> {
    try {
      const raw: string | null = await this.api.settingsGet(STORAGE_KEY);
      const parsed: unknown = raw === null ? null : JSON.parse(raw);
      this.scaleState.set(this.readScale(parsed));
    } catch {
      // Preferința indisponibilă: se rămâne pe scala implicită.
    }
    this.apply();
  }

  /** Aplică scala imediat și o persistă sub cheia `scale`. */
  setScale(value: number): void {
    const scale: number = clampScale(value);
    this.scaleState.set(scale);
    this.apply();
    void this.api.settingsSet(STORAGE_KEY, JSON.stringify(scale)).catch(() => undefined);
  }

  /** Revine la scala implicită (100%). */
  reset(): void {
    this.setScale(SCALE_DEFAULT);
  }

  /** Rotunjește scala la cel mai apropiat multiplu de 10, în limite. */
  snapScale(value: number): number {
    return clampScale(Math.round(value / SCALE_STEP) * SCALE_STEP);
  }

  /** Normalizează valoarea salvată: număr sau text numeric, altfel 100. */
  private readScale(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return clampScale(value);
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed: number = Number(value);
      return Number.isFinite(parsed) ? clampScale(parsed) : SCALE_DEFAULT;
    }
    return SCALE_DEFAULT;
  }

  private apply(): void {
    const value: number = this.scaleState();
    // 100% lasă dimensiunea din browser (fără stil inline).
    this.document.documentElement.style.fontSize = value === SCALE_DEFAULT ? '' : `${value}%`;
  }
}
