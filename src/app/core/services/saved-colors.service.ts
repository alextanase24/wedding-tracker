import { Injectable, Signal, WritableSignal, computed, inject, signal } from '@angular/core';

import { ApiService } from '../api.service';

/** O culoare salvată de utilizator: valoare hex și etichetă. */
export type SavedColor = { name: string; value: string };

/** Rolul accentului căruia îi aparține o culoare salvată. */
export type SavedColorRole = 'primary' | 'secondary';

/** Numărul maxim de culori salvate pentru un rol. */
export const MAX_SAVED = 20;

/** Cheile de setări ale aplicației, separate pe rol. */
const KEYS: Record<SavedColorRole, string> = {
  primary: 'custom_colors_primary',
  secondary: 'custom_colors_secondary',
};

/** Forma validă a unei valori de culoare. */
const HEX = /^#[0-9a-f]{6}$/;

/** Normalizează o valoare hex (fără spații, litere mici). */
function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/** Validează o intrare citită din stocare; `null` dacă e invalidă. */
function sanitize(entry: unknown): SavedColor | null {
  if (typeof entry !== 'object' || entry === null) {
    return null;
  }
  const record: Record<string, unknown> = entry as Record<string, unknown>;
  const rawValue: unknown = record['value'];
  if (typeof rawValue !== 'string') {
    return null;
  }
  const value: string = normalize(rawValue);
  if (!HEX.test(value)) {
    return null;
  }
  const rawName: unknown = record['name'];
  const name: string = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : value;
  return { name, value };
}

/**
 * Ține listele de culori personalizate salvate, separate pe rolul de accent,
 * și le persistă în setările aplicației sub câte o cheie pentru fiecare rol.
 */
@Injectable({ providedIn: 'root' })
export class SavedColorsService {
  private readonly api: ApiService = inject(ApiService);
  private readonly primaryState = signal<SavedColor[]>([]);
  private readonly secondaryState = signal<SavedColor[]>([]);

  /** Culorile salvate pentru rolul dat. */
  colors(role: SavedColorRole): Signal<SavedColor[]> {
    return this.stateFor(role).asReadonly();
  }

  /** `true` când rolul dat are deja numărul maxim de culori salvate. */
  isFull(role: SavedColorRole): Signal<boolean> {
    return computed((): boolean => this.stateFor(role)().length >= MAX_SAVED);
  }

  /** Citește ambele liste din setări, tolerant la date invalide. */
  async load(): Promise<void> {
    const [primary, secondary]: [SavedColor[], SavedColor[]] = await Promise.all([
      this.read('primary'),
      this.read('secondary'),
    ]);
    this.primaryState.set(primary);
    this.secondaryState.set(secondary);
  }

  /** Adaugă o culoare în rolul dat; întoarce `false` dacă e invalidă, duplicată sau lista e plină. */
  async add(role: SavedColorRole, value: string, name?: string): Promise<boolean> {
    const normalized: string = normalize(value);
    if (!HEX.test(normalized)) {
      return false;
    }
    const current: SavedColor[] = this.stateFor(role)();
    if (current.length >= MAX_SAVED || current.some((color) => color.value === normalized)) {
      return false;
    }
    const label: string = (name ?? '').trim() || normalized;
    this.stateFor(role).set([...current, { name: label, value: normalized }]);
    await this.persist(role);
    return true;
  }

  /** Elimină o culoare din rolul dat și persistă lista rămasă. */
  async remove(role: SavedColorRole, value: string): Promise<void> {
    const normalized: string = normalize(value);
    this.stateFor(role).set(
      this.stateFor(role)().filter((color) => color.value !== normalized),
    );
    await this.persist(role);
  }

  private stateFor(role: SavedColorRole): WritableSignal<SavedColor[]> {
    return role === 'primary' ? this.primaryState : this.secondaryState;
  }

  /** Scrie lista rolului în setări; o eroare de scriere nu blochează UI-ul. */
  private async persist(role: SavedColorRole): Promise<void> {
    await this.api
      .settingsSet(KEYS[role], JSON.stringify(this.stateFor(role)()))
      .catch(() => undefined);
  }

  /** Parsează tolerant lista persistată, eliminând intrările invalide și duplicatele. */
  private async read(role: SavedColorRole): Promise<SavedColor[]> {
    let raw: string | null = null;
    try {
      raw = await this.api.settingsGet(KEYS[role]);
    } catch {
      return [];
    }
    if (!raw) {
      return [];
    }

    let data: unknown;
    try {
      data = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
    if (!Array.isArray(data)) {
      return [];
    }

    const seen: Set<string> = new Set<string>();
    const result: SavedColor[] = [];
    for (const entry of data) {
      const color: SavedColor | null = sanitize(entry);
      if (!color || seen.has(color.value)) {
        continue;
      }
      seen.add(color.value);
      result.push(color);
      if (result.length >= MAX_SAVED) {
        break;
      }
    }
    return result;
  }
}
