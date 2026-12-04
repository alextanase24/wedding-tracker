import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputNumber } from 'primeng/inputnumber';
import { Slider } from 'primeng/slider';

import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ThemeService } from '../../core/services/theme.service';
import { ToastService } from '../../core/services/toast.service';
import { UiScaleService } from '../../core/ui-scale.service';

/**
 * Sub-pagina generală: scala interfeței (slider + valoare tastată, aplicată și
 * salvată imediat) și resetarea la valorile implicite, cu confirmare și notificare.
 */
@Component({
  selector: 'app-settings-general',
  imports: [Breadcrumb, FormsModule, Slider, InputNumber],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wt-module wt-settings wt-settings-enter">
      <app-breadcrumb [currentLabel]="ro.settings.general.title" />

      <div class="wt-settings__section">
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.general.scaleLabel }}</span>
            <span class="wt-field__value">{{ scaleDisplay() }}%</span>
          </div>
          <div class="wt-scale">
            <p-slider
              class="wt-scale__slider"
              [min]="50"
              [max]="200"
              [step]="10"
              [ariaLabel]="ro.settings.general.scaleLabel"
              [pt]="sliderPt"
              [ngModel]="scaleDisplay()"
              (ngModelChange)="onScaleValue($event)"
            ></p-slider>
            <p-inputnumber
              #scaleNumber
              inputId="wt-scale-value"
              [ariaLabel]="ro.settings.general.scaleLabel"
              [min]="50"
              [max]="200"
              [useGrouping]="false"
              suffix="%"
              [ngModel]="scaleDraft()"
              (ngModelChange)="onDraftChange($event)"
              (onBlur)="commitDraft($event)"
              (onKeyDown)="onDraftKey($event)"
            ></p-inputnumber>
          </div>
          <p class="wt-settings__hint">{{ ro.settings.general.scaleHint }}</p>
        </div>
      </div>

      <div class="wt-settings__section">
        <h2 class="wt-settings__heading">{{ ro.settings.general.resetTitle }}</h2>
        <p class="wt-settings__hint">{{ ro.settings.general.resetDescription }}</p>
        <div class="wt-settings__actions">
          <button type="button" class="wt-button wt-button--danger" (click)="resetAll()">
            <i class="pi pi-refresh" aria-hidden="true"></i>
            {{ ro.settings.general.resetButton }}
          </button>
        </div>
      </div>
    </section>
  `,
  styleUrl: './settings-general.css',
})
export class SettingsGeneral {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly toast: ToastService = inject(ToastService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly theme: ThemeService = inject(ThemeService);
  protected readonly scale: UiScaleService = inject(UiScaleService);

  /** Referința către câmpul numeric, pentru resincronizarea valorii interne. */
  private readonly numberRef = viewChild.required<InputNumber>('scaleNumber');

  /** Valoarea afișată pe slider, rotunjită la multipli de 10. */
  protected readonly scaleDisplay = computed<number>(() => this.scale.snapScale(this.scale.scale()));

  /** Schița valorii tastate; aplicată doar la blur sau Enter. */
  protected readonly scaleDraft = signal<number | null>(null);

  constructor() {
    // Schița urmărește scala curentă, inclusiv la resetare sau reîncărcare.
    effect(() => {
      this.scaleDraft.set(this.scale.scale());
    });
  }

  /** Textul accesibil al mânerului sliderului (ex. „100%”). */
  protected readonly sliderPt = {
    handle: (): { 'aria-valuetext': string } => ({
      'aria-valuetext': `${this.scaleDisplay()}%`,
    }),
  };

  /** Aplică și salvează imediat scala aleasă pe slider. */
  protected onScaleValue(value: number): void {
    this.scale.setScale(this.scale.snapScale(value));
  }

  /** Reține valoarea tastată, fără a o aplica. */
  protected onDraftChange(value: number | null): void {
    this.scaleDraft.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
  }

  /** Aplică schița la blur sau Enter; valorile invalide se anulează. */
  protected commitDraft(event?: Event): void {
    const draft: number | null = this.scaleDraft();
    if (draft === null) {
      // Valoare invalidă: revine la ultima valoare validă, inclusiv în câmp.
      const value: number = this.scale.scale();
      this.scaleDraft.set(value);
      this.numberRef().writeValue(value);
      const target = event?.target as HTMLInputElement | null;
      if (target) {
        target.value = `${value}%`;
      }
      return;
    }
    this.scale.setScale(draft);
  }

  /** Aplică schița la tasta Enter. */
  protected onDraftKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      this.commitDraft(event);
    }
  }

  /** Confirmă resetarea completă: temă, limba și scala interfeței. */
  protected async resetAll(): Promise<void> {
    const dict: Dict = this.ro;
    const accepted: boolean = await this.confirm.confirm({
      title: dict.settings.general.resetConfirmTitle,
      message: dict.settings.general.resetConfirmMessage,
      okLabel: dict.settings.general.resetConfirmOk,
      danger: true,
    });
    if (!accepted) {
      return;
    }
    this.theme.restoreDefaults();
    this.i18n.setLang('ro');
    this.scale.reset();
    this.toast.success(dict.settings.general.resetToast);
  }
}
