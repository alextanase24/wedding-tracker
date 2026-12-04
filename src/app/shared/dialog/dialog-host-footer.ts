import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { injectDialogRef } from './dialog-ref';

/** Subsol cu Închide + Salvează pentru `form: true` (clasele `wt-sheet__actions` existente). */
@Component({
  selector: 'app-dialog-host-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wt-sheet__actions">
      <button type="button" class="wt-button wt-button--text" (click)="close()">
        <i class="pi pi-times" aria-hidden="true"></i>
        {{ ro.dialog.close }}
      </button>
      <button
        type="button"
        class="wt-button wt-button--primary"
        [disabled]="!ref.canSave()"
        (click)="save()"
      >
        <i class="pi pi-check" aria-hidden="true"></i>
        {{ ro.dialog.save }}
      </button>
    </div>
  `,
})
export class DialogHostFooter {
  private readonly i18n: I18nService = inject(I18nService);
  protected readonly ref = injectDialogRef<unknown>();

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Închide dialogul prin garda de modificări nesalvate. */
  protected close(): void {
    void this.ref.cancel();
  }

  /** Cere conținutului să valideze și să salveze. */
  protected save(): void {
    this.ref.requestSave();
  }
}
