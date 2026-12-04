import { ChangeDetectionStrategy, Component, computed, inject, signal, Signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MultiSelect } from 'primeng/multiselect';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { Nomenclature } from '../../core/models';
import { GuestsStore } from '../../core/guests.store';
import { DialogRef, FormDialog, injectDialogData, injectDialogRef } from '../../shared/dialog/dialog-ref';
import { Field } from '../../shared/ui/field/field';

/** Datele foii de restricții în bloc: invitații vizați. */
export interface DietaryTagsDialogData {
  /** Invitații cărora li se înlocuiesc restricțiile. */
  readonly guestIds: readonly number[];
}

/** O opțiune pentru selecția restricțiilor (valoare + etichetă). */
interface SelectOption {
  readonly value: number;
  readonly label: string;
}

/** Conținutul foii de restricții în bloc: selecție multiplă și salvare. */
@Component({
  selector: 'app-dietary-tags-dialog',
  imports: [FormsModule, Field, MultiSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dietary-tags-dialog.html',
  styleUrl: './dietary-tags-dialog.css',
})
export class DietaryTagsDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: GuestsStore = inject(GuestsStore);
  private readonly ref: DialogRef<readonly number[]> = injectDialogRef<readonly number[]>();
  private readonly data: DietaryTagsDialogData = injectDialogData<DietaryTagsDialogData>() ?? {
    guestIds: [],
  };

  /** Restricțiile alese pentru toți invitații selectați. */
  protected readonly tagIds = signal<readonly number[]>([]);
  /** `true` cât timp există cel puțin o restricție alesă. */
  readonly valid = signal<boolean>(false);
  private saving = false;

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Opțiunile restricțiilor alimentare, în limba activă. */
  protected readonly tagOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.store.nomenclatures().tags.map((tag: Nomenclature) => ({
      value: tag.id,
      label: tag.label,
    })),
  );

  constructor() {
    void this.store.ensureNomenclatures();
  }

  /** Actualizează restricțiile alese. */
  protected patchTags(tagIds: readonly number[]): void {
    this.tagIds.set(tagIds);
    this.valid.set(tagIds.length > 0);
  }

  /** Închide foaia cu restricțiile alese. */
  submit(): void {
    if (this.saving || !this.valid()) {
      return;
    }
    this.saving = true;
    void this.ref.close([...this.tagIds()]);
  }
}