import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Dialog } from 'primeng/dialog';

import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';

/**
 * Dialog de confirmare afișat atunci când utilizatorul încearcă să închidă
 * un formular cu modificări nesalvate.
 */
@Component({
  selector: 'app-unsaved-changes-dialog',
  imports: [Dialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      [visible]="unsavedChanges.confirmationVisible()"
      [header]="ro.dialog.unsavedTitle"
      [modal]="true"
      [closable]="true"
      [closeAriaLabel]="ro.dialog.close"
      (visibleChange)="unsavedChanges.resolveDiscard(false)"
      [closeOnEscape]="false"
      [dismissableMask]="false"
      [draggable]="false"
      [resizable]="false"
      [focusTrap]="true"
      role="alertdialog"
      styleClass="wt-sheet"
      appendTo="body"
    >
      <ng-template pTemplate="closeicon">
        <i class="pi pi-times" aria-hidden="true"></i>
      </ng-template>
      <p class="wt-sheet__message">{{ ro.dialog.unsavedMessage }}</p>
      <div class="wt-sheet__actions">
        <button
          type="button"
          class="wt-button wt-button--text"
          (click)="unsavedChanges.resolveDiscard(false)"
        >
          <i class="pi pi-pencil" aria-hidden="true"></i>
          {{ ro.dialog.keepEditing }}
        </button>
        <button
          type="button"
          class="wt-button wt-button--danger"
          (click)="unsavedChanges.resolveDiscard(true)"
        >
          <i class="pi pi-trash" aria-hidden="true"></i>
          {{ ro.dialog.discard }}
        </button>
      </div>
    </p-dialog>
  `,
})
export class UnsavedChangesDialog {
  private readonly i18n: I18nService = inject(I18nService);

  protected get ro(): Dict {
    return this.i18n.dict();
  }
  protected readonly unsavedChanges: UnsavedChangesService =
    inject(UnsavedChangesService);
}
