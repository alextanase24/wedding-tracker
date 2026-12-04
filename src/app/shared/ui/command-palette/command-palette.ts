import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { NavModule, navModules } from '../../../core/nav';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DialogRef, injectDialogRef } from '../../dialog/dialog-ref';

/**
 * Conținutul paletei de comenzi (mod+K): un câmp de căutare care filtrează
 * comenzile de navigare către cele doisprezece module.
 */
@Component({
  selector: 'app-command-palette',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wt-palette__search">
      <i class="pi pi-search" aria-hidden="true"></i>
      <input
        #search
        type="text"
        class="wt-palette__input"
        [placeholder]="ro.palette.placeholder"
        [attr.aria-label]="ro.palette.searchLabel"
        [value]="query()"
        (input)="query.set(search.value)"
      />
    </div>
    <ul class="wt-palette__list">
      @for (item of filtered(); track item.id) {
        <li>
          <button type="button" class="wt-palette__item" (click)="go(item.path)">
            <i [class]="item.icon" aria-hidden="true"></i>
            <span>{{ item.label }}</span>
          </button>
        </li>
      } @empty {
        <li class="wt-palette__empty">{{ ro.palette.empty }}</li>
      }
    </ul>
  `,
})
export class CommandPalette {
  /** Textul căutat în paletă. */
  protected readonly query = signal('');

  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  private readonly router: Router = inject(Router);
  private readonly ref: DialogRef<null> = injectDialogRef<null>();

  /** Comenzile de navigare filtrate după textul căutat, în limba activă. */
  protected readonly filtered = computed<readonly NavModule[]>(() => {
    const term: string = this.query().trim().toLowerCase();
    const modules: readonly NavModule[] = navModules(this.ro);
    if (!term) {
      return modules;
    }
    return modules.filter((item: NavModule) => item.label.toLowerCase().includes(term));
  });

  /** Navighează la modulul ales și închide paleta. */
  protected go(path: string): void {
    void this.router.navigate([path]);
    this.query.set('');
    void this.ref.close(null);
  }
}
