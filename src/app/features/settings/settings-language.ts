import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { Breadcrumb } from '../../shared/ui/breadcrumb/breadcrumb';
import { Dict } from '../../core/i18n/dict';
import { I18nService, Lang } from '../../core/i18n/i18n.service';

/** Limbile disponibile, în ordinea de afișare. */
const LANGS: readonly Lang[] = ['ro', 'en'];

/**
 * Sub-pagina de limbă: alegerea se aplică imediat (fără buton de salvare),
 * toată interfața schimbând dicționarul prin semnalul `lang`.
 */
@Component({
  selector: 'app-settings-language',
  imports: [Breadcrumb],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wt-module wt-settings wt-settings-enter">
      <app-breadcrumb [currentLabel]="ro.settings.language.title" />

      <div class="wt-settings__section">
        <div class="wt-field">
          <div class="wt-field__head">
            <span class="wt-field__label">{{ ro.settings.language.label }}</span>
            <span class="wt-field__value">{{ langValue() }}</span>
          </div>
          <div class="wt-segmented wt-segmented--block wt-segmented--scroll" role="group" [attr.aria-label]="ro.settings.language.label">
            @for (option of langOptions(); track option.value) {
              <button
                type="button"
                class="wt-segmented__item"
                [class.is-active]="i18n.lang() === option.value"
                [attr.aria-pressed]="i18n.lang() === option.value"
                (click)="i18n.setLang(option.value)"
              >
                {{ option.label }}
              </button>
            }
          </div>
        </div>
      </div>
    </section>
  `,
})
export class SettingsLanguage {
  protected readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Opțiunile de limbă, cu denumirile native. */
  protected readonly langOptions = computed<readonly { value: Lang; label: string }[]>(() => {
    const labels = this.ro.settings.language;
    return LANGS.map((value: Lang) => ({
      value,
      label: value === 'ro' ? labels.romanian : labels.english,
    }));
  });

  /** Eticheta limbii active. */
  protected readonly langValue = computed<string>(
    () => this.langOptions().find((option) => option.value === this.i18n.lang())?.label ?? '',
  );
}
