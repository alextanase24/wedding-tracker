import { DOCUMENT } from '@angular/common';
import { Injectable, Signal, inject, signal } from '@angular/core';
import { updatePreset } from '@primeuix/styled';

import { ApiService } from '../api.service';
import { ConfirmService } from './confirm.service';
import { I18nService } from '../i18n/i18n.service';
import {
  AccentValue,
  buildPreset,
  DEFAULT_SECONDARY,
  PrimaryKey,
  PRIMARY_OPTIONS,
  RadiusKey,
  radiusPx,
  RADIUS_OPTIONS,
  SECONDARY_OPTIONS,
  ThemeMode,
} from '../theme/theme.config';

/** Cheia sub care se persistă tema în setările aplicației. */
const STORAGE_KEY = 'theme';

/** Clasa de mod întunecat aplicată pe rădăcina documentului. */
const DARK_CLASS = 'wt-dark';

/** Forma persistată a preferințelor de temă. */
interface PersistedTheme {
  mode: ThemeMode;
  primary: AccentValue;
  secondary: AccentValue;
  radius: RadiusKey;
  secondaryChrome: boolean;
  secondaryUi: boolean;
}

/** Valorile implicite, folosite când nu există setări salvate. */
const DEFAULTS: PersistedTheme = {
  mode: 'system',
  primary: 'blue',
  secondary: DEFAULT_SECONDARY,
  radius: 'md',
  secondaryChrome: true,
  secondaryUi: true,
};

/** Verifică dacă un șir este o culoare hex validă de forma `#rrggbb`. */
function isHex(value: unknown): value is `#${string}` {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

/**
 * Ține preferințele de temă (mod, accent, rotunjire), le aplică la runtime prin
 * `updatePreset` și le persistă în setările aplicației sub cheia `theme`.
 *
 * Modificările din pagina de setări sunt doar de previzualizare până la
 * `save()`; `reset()` revine la ultima configurație salvată.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly api: ApiService = inject(ApiService);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly i18n: I18nService = inject(I18nService);

  private readonly modeState = signal<ThemeMode>(DEFAULTS.mode);
  private readonly primaryState = signal<AccentValue>(DEFAULTS.primary);
  private readonly secondaryState = signal<AccentValue>(DEFAULTS.secondary);
  private readonly radiusState = signal<RadiusKey>(DEFAULTS.radius);
  private readonly secondaryChromeState = signal<boolean>(DEFAULTS.secondaryChrome);
  private readonly secondaryUiState = signal<boolean>(DEFAULTS.secondaryUi);

  /** Ultima configurație salvată, folosită pentru reset și detectarea modificărilor. */
  private readonly savedState = signal<PersistedTheme>(DEFAULTS);

  /** Modul de culoare selectat (previzualizare inclusivă). */
  readonly mode: Signal<ThemeMode> = this.modeState.asReadonly();
  /** Accentul principal selectat (previzualizare inclusivă). */
  readonly primary: Signal<AccentValue> = this.primaryState.asReadonly();
  /** Accentul secundar selectat (previzualizare inclusivă). */
  readonly secondary: Signal<AccentValue> = this.secondaryState.asReadonly();
  /** Rotunjirea selectată (previzualizare inclusivă). */
  readonly radius: Signal<RadiusKey> = this.radiusState.asReadonly();
  /** `true` când accentul secundar se aplică în sidebar și banner. */
  readonly secondaryChrome: Signal<boolean> = this.secondaryChromeState.asReadonly();
  /** `true` când accentul secundar se aplică în elementele de interfață. */
  readonly secondaryUi: Signal<boolean> = this.secondaryUiState.asReadonly();

  private readonly dirtyState = signal<boolean>(false);
  /** `true` când există modificări de temă nesalvate față de ultima salvare. */
  readonly isDirty: Signal<boolean> = this.dirtyState.asReadonly();

  private readonly media: MediaQueryList | null =
    this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
  private readonly systemListener = (): void => this.applyColorScheme();

  /** `true` când modul efectiv afișat este cel întunecat. */
  private darkState = signal<boolean>(false);
  /** Modul efectiv (rezolvat din `system` prin media query). */
  readonly effectiveDark: Signal<boolean> = this.darkState.asReadonly();

  constructor() {
    this.media?.addEventListener?.('change', this.systemListener);
  }

  /** Citește preferințele salvate și le aplică; se apelează la pornirea aplicației. */
  async load(): Promise<void> {
    let stored: PersistedTheme = DEFAULTS;
    try {
      const raw: string | null = await this.api.settingsGet(STORAGE_KEY);
      if (raw) {
        stored = this.parse(raw);
      }
    } catch {
      stored = DEFAULTS;
    }

    this.savedState.set(stored);
    this.modeState.set(stored.mode);
    this.primaryState.set(stored.primary);
    this.secondaryState.set(stored.secondary);
    this.radiusState.set(stored.radius);
    this.secondaryChromeState.set(stored.secondaryChrome);
    this.secondaryUiState.set(stored.secondaryUi);
    this.dirtyState.set(false);
    this.apply();
  }

  /** Schimbă modul de culoare ca previzualizare (nu persistă). */
  previewMode(mode: ThemeMode): void {
    this.modeState.set(mode);
    this.apply();
    this.refreshDirty();
  }

  /** Schimbă accentul principal ca previzualizare (nu persistă). */
  previewPrimary(primary: AccentValue): void {
    this.primaryState.set(primary);
    this.apply();
    this.refreshDirty();
  }

  /** Schimbă accentul secundar ca previzualizare (nu persistă). */
  previewSecondary(secondary: AccentValue): void {
    this.secondaryState.set(secondary);
    this.apply();
    this.refreshDirty();
  }

  /** Schimbă rotunjirea ca previzualizare (nu persistă). */
  previewRadius(radius: RadiusKey): void {
    this.radiusState.set(radius);
    this.apply();
    this.refreshDirty();
  }

  /** Activează sau dezactivează accentul secundar în sidebar și banner (previzualizare). */
  previewSecondaryChrome(value: boolean): void {
    this.secondaryChromeState.set(value);
    this.apply();
    this.refreshDirty();
  }

  /** Activează sau dezactivează accentul secundar în elementele de interfață (previzualizare). */
  previewSecondaryUi(value: boolean): void {
    this.secondaryUiState.set(value);
    this.apply();
    this.refreshDirty();
  }

  /** Persistă configurația curentă sub cheia `theme`; `false` dacă scrierea a eșuat. */
  async save(): Promise<boolean> {
    const value: PersistedTheme = {
      mode: this.modeState(),
      primary: this.primaryState(),
      secondary: this.secondaryState(),
      radius: this.radiusState(),
      secondaryChrome: this.secondaryChromeState(),
      secondaryUi: this.secondaryUiState(),
    };
    this.dirtyState.set(false);
    try {
      await this.api.settingsSet(STORAGE_KEY, JSON.stringify(value));
    } catch {
      this.dirtyState.set(true);
      return false;
    }
    this.savedState.set(value);
    return true;
  }

  /** Revine la ultima configurație salvată, anulând previzualizarea. */
  reset(): void {
    const saved: PersistedTheme = this.savedState();
    this.modeState.set(saved.mode);
    this.primaryState.set(saved.primary);
    this.secondaryState.set(saved.secondary);
    this.radiusState.set(saved.radius);
    this.secondaryChromeState.set(saved.secondaryChrome);
    this.secondaryUiState.set(saved.secondaryUi);
    this.dirtyState.set(false);
    this.apply();
  }

  /** Restaurează tema implicită (mod system, accente implicite), o salvează și o aplică. */
  restoreDefaults(): void {
    this.modeState.set(DEFAULTS.mode);
    this.primaryState.set(DEFAULTS.primary);
    this.secondaryState.set(DEFAULTS.secondary);
    this.radiusState.set(DEFAULTS.radius);
    this.secondaryChromeState.set(DEFAULTS.secondaryChrome);
    this.secondaryUiState.set(DEFAULTS.secondaryUi);
    void this.save();
    this.apply();
  }

  /**
   * Cere confirmarea înainte de a părăsi pagina cu modificări nesalvate.
   * Întoarce `true` dacă utilizatorul acceptă să renunțe la ele.
   */
  async confirmDiscard(): Promise<boolean> {
    if (!this.dirtyState()) {
      return true;
    }
    const discard: boolean = await this.confirm.confirm({
      title: this.i18n.dict().dialog.unsavedTitle,
      message: this.i18n.dict().settings.theme.unsavedMessage,
    });
    if (discard) {
      this.reset();
    }
    return discard;
  }

  /** Aplică presetul și modul de culoare în document. */
  apply(): void {
    updatePreset(
      buildPreset(this.primaryState(), this.secondaryState(), this.radiusState()),
    );
    // Variabila unică de rotunjire, consumată de CSS pentru meniu, segmente și comutatoare.
    this.document.documentElement.style.setProperty(
      '--wt-radius',
      `${radiusPx(this.radiusState())}px`,
    );
    // Accentul secundar rezolvat, plus domeniile în care CSS îl folosește.
    this.document.documentElement.style.setProperty('--wt-secondary', this.resolvedSecondary());
    this.document.documentElement.classList.toggle(
      'wt-sec-chrome',
      this.secondaryChromeState(),
    );
    this.document.documentElement.classList.toggle('wt-sec-ui', this.secondaryUiState());
    this.applyColorScheme();
  }

  private applyColorScheme(): void {
    const mode: ThemeMode = this.modeState();
    const dark: boolean =
      mode === 'dark' || (mode === 'system' && this.media?.matches === true);

    this.darkState.set(dark);
    this.document.documentElement.classList.toggle(DARK_CLASS, dark);
    this.document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }

  private refreshDirty(): void {
    const current: PersistedTheme = {
      mode: this.modeState(),
      primary: this.primaryState(),
      secondary: this.secondaryState(),
      radius: this.radiusState(),
      secondaryChrome: this.secondaryChromeState(),
      secondaryUi: this.secondaryUiState(),
    };
    const saved: PersistedTheme = this.savedState();
    this.dirtyState.set(
      current.mode !== saved.mode ||
        current.primary !== saved.primary ||
        current.secondary !== saved.secondary ||
        current.radius !== saved.radius ||
        current.secondaryChrome !== saved.secondaryChrome ||
        current.secondaryUi !== saved.secondaryUi,
    );
  }

  private parse(raw: string): PersistedTheme {
    const data: unknown = JSON.parse(raw) as unknown;
    if (typeof data !== 'object' || data === null) {
      return DEFAULTS;
    }

    const record: Record<string, unknown> = data as Record<string, unknown>;
    return {
      mode: this.pickMode(record['mode']),
      primary: this.pickAccent(record['primary'], DEFAULTS.primary),
      secondary: this.pickSecondary(record['secondary']),
      radius: this.pickRadius(record['radius']),
      secondaryChrome: this.pickBoolean(record['secondaryChrome']),
      secondaryUi: this.pickBoolean(record['secondaryUi']),
    };
  }

  private pickMode(value: unknown): ThemeMode {
    return value === 'light' || value === 'dark' || value === 'system' ? value : DEFAULTS.mode;
  }

  /** Acceptă o cheie de paletă presetată sau un hex; altfel revine la implicit. */
  private pickAccent(value: unknown, fallback: AccentValue): AccentValue {
    if (isHex(value)) {
      return value;
    }
    return PRIMARY_OPTIONS.some((option) => option.key === value)
      ? (value as PrimaryKey)
      : fallback;
  }

  private pickRadius(value: unknown): RadiusKey {
    return RADIUS_OPTIONS.some((option) => option.key === value)
      ? (value as RadiusKey)
      : DEFAULTS.radius;
  }

  /** Acceptă orice hex valid sau o cheie de accent veche, mapată la complementul ei. */
  private pickSecondary(value: unknown): AccentValue {
    if (isHex(value)) {
      return value;
    }
    return SECONDARY_OPTIONS.find((option) => option.key === value)?.hex ?? DEFAULT_SECONDARY;
  }

  private pickBoolean(value: unknown): boolean {
    return typeof value === 'boolean' ? value : true;
  }

  /** Hex-ul efectiv al accentului secundar curent. */
  private resolvedSecondary(): string {
    const value: AccentValue = this.secondaryState();
    if (isHex(value)) {
      return value.toLowerCase();
    }
    return SECONDARY_OPTIONS.find((option) => option.key === value)?.hex ?? DEFAULT_SECONDARY;
  }
}