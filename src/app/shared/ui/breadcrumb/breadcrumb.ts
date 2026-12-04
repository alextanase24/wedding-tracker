import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';

/**
 * Titlu de sub-pagină pe o linie: „Setări › [pagina curentă]”, cu tipografie
 * de titlu de modul; legătura „Setări” duce la index, fără săgeată de întoarcere.
 */
@Component({
  selector: 'app-breadcrumb',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './breadcrumb.css',
  template: `
    <nav class="wt-breadcrumb" [attr.aria-label]="ro.settings.breadcrumbLabel">
      <a class="wt-breadcrumb__parent" [routerLink]="parentLink()">{{ ro.nav.settings }}</a>
      <span class="wt-breadcrumb__sep" aria-hidden="true">›</span>
      <h1 class="wt-breadcrumb__current" aria-current="page">{{ currentLabel() }}</h1>
    </nav>
  `,
})
export class Breadcrumb {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Ruta paginii părinte. */
  readonly parentLink = input<string>('/settings');

  /** Eticheta paginii curente. */
  readonly currentLabel = input.required<string>();
}
