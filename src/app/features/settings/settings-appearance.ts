import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToggleSwitch } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';

import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import {
  AccentValue,
  isPrimary,
  PRIMARY_OPTIONS,
  RadiusKey,
  RADIUS_OPTIONS,
  ThemeMode,
} from '../../core/theme/theme.config';
import { ThemeService } from '../../core/services/theme.service';
import {
  SavedColorRole,
  SavedColorsService,
} from '../../core/services/saved-colors.service';
import { ToastService } from '../../core/services/toast.service';
import { ColorNameDialog, ColorNameDialogData } from './color-name-dialog';
import { SettingsSavedColors } from './settings-saved-colors';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { DialogService } from '../../shared/dialog/dialog.service';
import { PrimaryKey } from '../../core/theme/theme.config';

/** Cheile de mod, în ordinea de afișare; etichetele vin din dicționar. */
const MODE_KEYS: readonly ThemeMode[] = ['light', 'dark', 'system'];

/**
 * Sub-pagina de aspect: modul de culoare, accentele și rotunjirea.
 * Modificările sunt doar de previzualizare până la „Salvează”;
 * „Anulează” revine la ultima configurație salvată.
 */
@Component({
  selector: 'app-settings-appearance',
  imports: [Breadcrumb, TooltipModule, FormsModule, ToggleSwitch, SettingsSavedColors],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .wt-scope {
      display: flex;
      flex-direction: column;
      gap: 0.7rem;
      width: 100%;
    }
    .wt-scope__row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      color: var(--p-text-color);
      cursor: pointer;
    }
  `,
  template: `
    <section class="wt-module wt-settings wt-settings-enter">
      <app-breadcrumb [currentLabel]="ro.settings.appearance.title" />

      <div class="wt-settings__section">
        <h2 class="wt-settings__heading">{{ ro.settings.theme.title }}</h2>

        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.theme.modeLabel }}</span>
            <span class="wt-field__value">{{ modeValue() }}</span>
          </div>
          <div class="wt-segmented wt-segmented--block wt-segmented--scroll" role="group" [attr.aria-label]="ro.settings.theme.modeLabel">
            @for (mode of modes(); track mode.value) {
              <button
                type="button"
                class="wt-segmented__item"
                [class.is-active]="theme.mode() === mode.value"
                [attr.aria-pressed]="theme.mode() === mode.value"
                (click)="theme.previewMode(mode.value)"
              >
                {{ mode.label }}
              </button>
            }
          </div>
        </div>

        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.theme.primaryLabel }}</span>
            <span class="wt-field__value">{{ primaryValue() }}</span>
          </div>
          <div class="wt-swatches" role="group" [attr.aria-label]="ro.settings.theme.primaryLabel">
            @for (option of primaryOptions(); track option.key) {
              <button
                type="button"
                class="wt-swatch"
                [class.is-active]="theme.primary() === option.key"
                [attr.aria-pressed]="theme.primary() === option.key"
                [attr.aria-label]="option.label"
                [pTooltip]="option.label"
                tooltipPosition="bottom"
                [style.background]="option.swatch"
                (click)="theme.previewPrimary(option.key)"
              ></button>
            }
            <span
              class="wt-swatch wt-swatch--custom"
              [class.is-active]="!isPrimary(theme.primary())"
              [attr.aria-label]="ro.settings.theme.customLabel"
              [title]="ro.settings.theme.customLabel"
            >
              <input
                type="color"
                [value]="primaryHex()"
                (input)="onPrimaryCustom($event)"
              />
            </span>
          </div>

          <app-settings-saved-colors
            [colors]="savedPrimary()"
            [isFull]="savedPrimaryFull()"
            [activeValue]="theme.primary()"
            (preview)="previewSaved('primary', $event)"
            (remove)="removeSaved('primary', $event)"
            (addRequest)="openSaveDialog('primary', primaryHex())"
          />
        </div>

        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.theme.secondaryLabel }}</span>
            <span class="wt-field__value">{{ secondaryValue() }}</span>
          </div>
          <div class="wt-swatches" role="group" [attr.aria-label]="ro.settings.theme.secondaryLabel">
            @for (option of primaryOptions(); track option.key) {
              <button
                type="button"
                class="wt-swatch"
                [class.is-active]="theme.secondary() === option.key"
                [attr.aria-pressed]="theme.secondary() === option.key"
                [attr.aria-label]="option.label"
                [pTooltip]="option.label"
                tooltipPosition="bottom"
                [style.background]="option.swatch"
                (click)="theme.previewSecondary(option.key)"
              ></button>
            }
            <span
              class="wt-swatch wt-swatch--custom"
              [class.is-active]="!isPrimary(theme.secondary())"
              [attr.aria-label]="ro.settings.theme.customLabel"
              [title]="ro.settings.theme.customLabel"
            >
              <input
                type="color"
                [value]="secondaryHex()"
                (input)="onSecondaryCustom($event)"
              />
            </span>
          </div>

          <app-settings-saved-colors
            [colors]="savedSecondary()"
            [isFull]="savedSecondaryFull()"
            [activeValue]="theme.secondary()"
            (preview)="previewSaved('secondary', $event)"
            (remove)="removeSaved('secondary', $event)"
            (addRequest)="openSaveDialog('secondary', secondaryHex())"
          />
        </div>

        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.theme.secondaryScopeLabel }}</span>
          </div>
          <div class="wt-scope">
            <label class="wt-scope__row" for="wt-sec-chrome">
              <p-toggleswitch
                inputId="wt-sec-chrome"
                [ngModel]="theme.secondaryChrome()"
                (ngModelChange)="theme.previewSecondaryChrome($event)"
              ></p-toggleswitch>
              <span>{{ ro.settings.theme.secondaryChromeLabel }}</span>
            </label>
            <label class="wt-scope__row" for="wt-sec-ui">
              <p-toggleswitch
                inputId="wt-sec-ui"
                [ngModel]="theme.secondaryUi()"
                (ngModelChange)="theme.previewSecondaryUi($event)"
              ></p-toggleswitch>
              <span>{{ ro.settings.theme.secondaryUiLabel }}</span>
            </label>
          </div>
        </div>

        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.theme.radiusLabel }}</span>
            <span class="wt-field__value">{{ radiusValue() }}</span>
          </div>
          <div class="wt-segmented wt-segmented--block wt-segmented--scroll" role="group" [attr.aria-label]="ro.settings.theme.radiusLabel">
            @for (option of radiusOptions(); track option.key) {
              <button
                type="button"
                class="wt-segmented__item"
                [class.is-active]="theme.radius() === option.key"
                [attr.aria-pressed]="theme.radius() === option.key"
                (click)="theme.previewRadius(option.key)"
              >
                {{ option.label }}
              </button>
            }
          </div>
        </div>

        <p class="wt-settings__hint">{{ ro.settings.theme.unsavedHint }}</p>

        <div class="wt-settings__actions">
          <button
            type="button"
            class="wt-button wt-button--ghost"
            [disabled]="!theme.isDirty()"
            (click)="reset()"
          >
            <i class="pi pi-times" aria-hidden="true"></i>
            {{ ro.settings.theme.reset }}
          </button>
          <button
            type="button"
            class="wt-button wt-button--primary"
            [disabled]="!theme.isDirty()"
            (click)="save()"
          >
            <i class="pi pi-check" aria-hidden="true"></i>
            {{ ro.settings.theme.save }}
          </button>
        </div>
      </div>
    </section>
  `,
})
export class SettingsAppearance {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly theme: ThemeService = inject(ThemeService);
  protected readonly isPrimary = isPrimary;
  private readonly saved: SavedColorsService = inject(SavedColorsService);
  private readonly dialogs: DialogService = inject(DialogService);

  /** Culorile salvate pentru accentul principal. */
  protected readonly savedPrimary = this.saved.colors('primary');

  /** Culorile salvate pentru accentul secundar. */
  protected readonly savedSecondary = this.saved.colors('secondary');

  /** Lista de accent principal este plină (limita maximă atinsă). */
  protected readonly savedPrimaryFull = this.saved.isFull('primary');

  /** Lista de accent secundar este plină (limita maximă atinsă). */
  protected readonly savedSecondaryFull = this.saved.isFull('secondary');

  /** Opțiunile de mod, cu etichete în limba activă. */
  protected readonly modes = computed<readonly { value: ThemeMode; label: string }[]>(() => {
    const labels = this.ro.settings.theme;
    return MODE_KEYS.map((value: ThemeMode) => ({
      value,
      label: value === 'light' ? labels.modeLight : value === 'dark' ? labels.modeDark : labels.modeSystem,
    }));
  });

  /** Opțiunile de accent, cu etichete în limba activă. */
  protected readonly primaryOptions = computed<readonly { key: PrimaryKey; label: string; swatch: string }[]>(
    () => {
      const accents = this.ro.settings.theme.accents;
      return PRIMARY_OPTIONS.map((option) => ({ ...option, label: accents[option.key] }));
    },
  );

  /** Opțiunile de rotunjire, cu etichete în limba activă. */
  protected readonly radiusOptions = computed<readonly { key: RadiusKey; label: string }[]>(() => {
    const labels = this.ro.settings.theme.radius;
    return RADIUS_OPTIONS.map((option) => ({ ...option, label: labels[option.key] }));
  });

  /** Eticheta modului de culoare selectat. */
  protected readonly modeValue = computed<string>(
    () => this.modes().find((mode) => mode.value === this.theme.mode())?.label ?? '',
  );

  /** Eticheta accentului principal (nume presetat sau hex personalizat). */
  protected readonly primaryValue = computed<string>(() => this.accentLabel(this.theme.primary()));

  /** Eticheta accentului secundar (nume presetat sau hex personalizat). */
  protected readonly secondaryValue = computed<string>(() =>
    this.accentLabel(this.theme.secondary()),
  );

  /** Valoarea hex afișată în selectorul nativ pentru accentul principal. */
  protected readonly primaryHex = computed<string>(() => this.accentHex(this.theme.primary()));

  /** Valoarea hex afișată în selectorul nativ pentru accentul secundar. */
  protected readonly secondaryHex = computed<string>(() => this.accentHex(this.theme.secondary()));

  /** Eticheta rotunjirii selectate. */
  protected readonly radiusValue = computed<string>(
    () => this.radiusOptions().find((option) => option.key === this.theme.radius())?.label ?? '',
  );

  /** Alege culoarea personalizată a accentului principal din selectorul nativ. */
  protected onPrimaryCustom(event: Event): void {
    this.theme.previewPrimary((event.target as HTMLInputElement).value as AccentValue);
  }

  /** Alege culoarea personalizată a accentului secundar din selectorul nativ. */
  protected onSecondaryCustom(event: Event): void {
    this.theme.previewSecondary((event.target as HTMLInputElement).value as AccentValue);
  }

  /** Deschide foia de numire pentru a salva culoarea curentă în rolul dat. */
  protected openSaveDialog(role: SavedColorRole, value: string): void {
    void this.dialogs.open<boolean, ColorNameDialogData>(ColorNameDialog, {
      heading: this.ro.settings.theme.saveColor,
      data: { role, value },
    });
  }

  /** Elimină o culoare salvată din rolul dat. */
  protected removeSaved(role: SavedColorRole, value: string): void {
    void this.saved.remove(role, value);
  }

  /** Previzualizează o culoare salvată pe rolul ei de accent. */
  protected previewSaved(role: SavedColorRole, value: string): void {
    if (role === 'primary') {
      this.theme.previewPrimary(value as AccentValue);
    } else {
      this.theme.previewSecondary(value as AccentValue);
    }
  }

  /** Întoarce eticheta prietenoasă a unui accent (presetat sau hex). */
  private accentLabel(value: AccentValue): string {
    if (isPrimary(value)) {
      return this.primaryOptions().find((option) => option.key === value)?.label ?? '';
    }
    return value.toUpperCase();
  }

  /** Întoarce hex-ul afișat în selectorul nativ pentru un accent dat. */
  private accentHex(value: AccentValue): string {
    if (isPrimary(value)) {
      return PRIMARY_OPTIONS.find((option) => option.key === value)?.swatch ?? '#000000';
    }
    return value;
  }

  private readonly toast: ToastService = inject(ToastService);

  /** Salvează preferințele curente și anunță utilizatorul doar dacă scrierea reușește. */
  protected async save(): Promise<void> {
    const saved: boolean = await this.theme.save();
    if (saved) {
      this.toast.success(this.ro.settings.theme.savedToast);
    } else {
      this.toast.error(this.ro.settings.theme.saveFailed);
    }
  }

  /** Anulează previzualizarea și revine la ultima salvare. */
  protected reset(): void {
    this.theme.reset();
  }
}
