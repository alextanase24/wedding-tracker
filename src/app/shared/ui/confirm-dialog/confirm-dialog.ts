import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Dialog } from 'primeng/dialog';

import { ConfirmService } from '../../../core/services/confirm.service';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';

/**
 * Dialog de confirmare generic, condus de `ConfirmService`.
 * Butonul de confirmare poate primi stilul de pericol.
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirm.current(); as state) {
      <p-dialog
        [visible]="true"
        [header]="state.title"
        [modal]="true"
        [closable]="true"
        [closeAriaLabel]="ro.dialog.close"
        (visibleChange)="confirm.resolve(false)"
        [closeOnEscape]="false"
        [dismissableMask]="false"
        [draggable]="false"
        [resizable]="false"
        [focusTrap]="true"
        styleClass="wt-sheet"
        appendTo="body"
      >
        <ng-template pTemplate="closeicon">
          <i class="pi pi-times" aria-hidden="true"></i>
        </ng-template>
        <p class="wt-sheet__message">{{ state.message }}</p>
        <div class="wt-sheet__actions">
          <button
            type="button"
            class="wt-button wt-button--text"
            (click)="confirm.resolve(false)"
          >
            <i class="pi pi-times" aria-hidden="true"></i>
            {{ state.cancelLabel }}
          </button>
          <button
            type="button"
            class="wt-button"
            [class.wt-button--danger]="state.danger"
            (click)="confirm.resolve(true)"
          >
            <i class="pi" [class.pi-trash]="state.danger" [class.pi-check]="!state.danger" aria-hidden="true"></i>
            {{ state.okLabel }}
          </button>
        </div>
      </p-dialog>
    }
  `,
})
export class ConfirmDialog {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly confirm: ConfirmService = inject(ConfirmService);
}