import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { resolveDictKey } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';

/**
 * Pagină goală pentru un modul încă neimplementat.
 * Titlul vine din cheia din data rutei, rezolvată în limba activă.
 */
@Component({
  selector: 'app-module-placeholder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="wt-module">
      <h1 class="wt-module__title">{{ title() }}</h1>
      <p class="wt-module__description">{{ description() }}</p>
    </section>
  `,
})
export class ModulePlaceholder {
  /** Cheia punctată din data rutei (ex. `nav.guests`). */
  readonly titleKey = input.required<string>();

  private readonly i18n: I18nService = inject(I18nService);

  /** Titlul modulului, în limba activă. */
  readonly title = computed<string>(() => resolveDictKey(this.i18n.dict(), this.titleKey()));

  /** Textul afișat sub titlu, în limba activă. */
  readonly description = computed<string>(() => this.i18n.dict().module.description);
}
