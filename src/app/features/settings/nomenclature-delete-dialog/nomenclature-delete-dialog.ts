import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Select } from 'primeng/select';

import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Nomenclature } from '../../../core/models';
import { NomenclatureStore } from '../../../core/nomenclature.store';
import { DialogRef, injectDialogData, injectDialogRef } from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';

/** Datele foii de ștergere cu reasignare: rândul sursă și celelalte valori din tip. */
export interface NomenclatureDeleteDialogData {
  readonly row: Nomenclature;
  readonly others: readonly Nomenclature[];
}

/** Opțiunea selectorului de destinație. */
interface TargetOption {
  readonly label: string;
  readonly value: number;
}

/** Foaea „Mută și șterge”: reasignează referințele pe o altă valoare, apoi șterge. */
@Component({
  selector: 'app-nomenclature-delete-dialog',
  imports: [Field, FormsModule, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .wt-nomdel {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .wt-nomdel__error {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
      padding: 0.6rem 0.85rem;
      border: 1px solid color-mix(in srgb, var(--p-red-500, #ef4444) 45%, transparent);
      border-radius: var(--p-border-radius-md);
      background: color-mix(in srgb, var(--p-red-500, #ef4444) 12%, transparent);
      color: var(--p-text-color);
      font-weight: 550;
    }
    .wt-nomdel__message {
      margin: 0;
      color: var(--p-text-color);
    }
    .wt-nomdel__actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }
  `,
  template: `
    <div class="wt-nomdel">
      @if (error(); as message) {
        <p class="wt-nomdel__error" role="alert">
          <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
          {{ message }}
        </p>
      }

      <p class="wt-nomdel__message">{{ usageText() }}</p>

      <wt-field
        variant="stacked"
        [label]="ro.settings.nomenclature.reassignLabel"
        forId="wt-nomdel-target"
      >
        <p-select
          [filter]="true"
          [resetFilterOnHide]="true"
          appendTo="body"
          inputId="wt-nomdel-target"
          fluid
          [ngModel]="target()"
          (ngModelChange)="target.set($event)"
          [options]="options()"
          optionLabel="label"
          optionValue="value"
          [placeholder]="ro.settings.nomenclature.reassignPlaceholder"
        />
      </wt-field>

      <div class="wt-nomdel__actions">
        <button type="button" class="wt-button wt-button--text" (click)="cancel()">
          <i class="pi pi-times" aria-hidden="true"></i>
          {{ ro.dialog.cancel }}
        </button>
        <button
          type="button"
          class="wt-button wt-button--danger"
          [disabled]="target() === null || saving()"
          (click)="confirmDelete()"
        >
          <i class="pi pi-trash" aria-hidden="true"></i>
          {{ ro.settings.nomenclature.reassignButton }}
        </button>
      </div>
    </div>
  `,
})
export class NomenclatureDeleteDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: NomenclatureStore = inject(NomenclatureStore);
  private readonly ref: DialogRef<boolean> = injectDialogRef<boolean>();
  private readonly data: NomenclatureDeleteDialogData =
    injectDialogData<NomenclatureDeleteDialogData>() ?? { row: null as unknown as Nomenclature, others: [] };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly target = signal<number | null>(null);
  protected readonly error = signal<string>('');
  protected readonly saving = signal<boolean>(false);

  /** Valorile destinație disponibile. */
  protected readonly options = computed<readonly TargetOption[]>(() =>
    this.data.others.map((other: Nomenclature) => ({ label: other.label, value: other.id })),
  );

  /** Textul de utilizare, cu numărul de referințe ale rândului sursă. */
  protected usageText(): string {
    return this.ro.settings.nomenclature.usageText.replace(
      '{n}',
      String(this.data.row.usageCount),
    );
  }

  /** Închide fără nicio modificare. */
  protected cancel(): void {
    void this.ref.cancel();
  }

  /** Reasignează și șterge; eroarea rămâne afișată inline. */
  protected async confirmDelete(): Promise<void> {
    const target: number | null = this.target();
    if (target === null || this.saving()) {
      return;
    }
    this.error.set('');
    this.saving.set(true);
    const done: boolean = await this.store.reassignAndDelete(this.data.row.id, target);
    this.saving.set(false);
    if (!done) {
      this.error.set(this.store.error() ?? '');
      return;
    }
    await this.ref.close(true);
  }
}
