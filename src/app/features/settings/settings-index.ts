import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';

/** O intrare din indexul de setări. */
interface SettingsEntry {
  readonly path: string;
  readonly icon: string;
  readonly title: string;
  readonly description: string;
}

/** Indexul de setări: sub-paginile navigabile, cu descriere pe o linie. */
@Component({
  selector: 'app-settings-index',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wt-module wt-settings wt-settings-enter">
      <h1 class="wt-module__title">{{ ro.settings.title }}</h1>
      <div class="wt-settings__menu">
        @for (entry of entries(); track entry.path) {
          <a class="wt-settings__card" [routerLink]="entry.path">
            <span class="wt-settings__card-icon">
              <i [class]="entry.icon" aria-hidden="true"></i>
            </span>
            <span class="wt-settings__card-text">
              <span class="wt-settings__card-title">{{ entry.title }}</span>
              <span class="wt-settings__card-desc">{{ entry.description }}</span>
            </span>
            <i class="pi pi-angle-right wt-settings__card-arrow" aria-hidden="true"></i>
          </a>
        }
      </div>
    </section>
  `,
})
export class SettingsIndex {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Sub-paginile de setări, cu etichete în limba activă. */
  protected readonly entries = computed<readonly SettingsEntry[]>(() => {
    const dict: Dict = this.ro;
    return [
      {
        path: '/settings/general',
        icon: 'pi pi-sliders-h',
        title: dict.settings.general.title,
        description: dict.settings.general.description,
      },
      {
        path: '/settings/appearance',
        icon: 'pi pi-palette',
        title: dict.settings.appearance.title,
        description: dict.settings.appearance.description,
      },
      {
        path: '/settings/language',
        icon: 'pi pi-globe',
        title: dict.settings.language.title,
        description: dict.settings.language.description,
      },
      {
        path: '/settings/date',
        icon: 'pi pi-database',
        title: dict.settings.date.title,
        description: dict.settings.date.description,
      },
      {
        path: '/settings/nomenclatures',
        icon: 'pi pi-tags',
        title: dict.settings.nomenclature.title,
        description: dict.settings.nomenclature.description,
      },
      {
        path: '/settings/connection',
        icon: 'pi pi-wifi',
        title: dict.settings.connection.title,
        description: dict.settings.connection.description,
      },
    ];
  });
}
