import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';
import { MAX_HOUSEHOLD_NAME_LENGTH } from '../../core/validation-limits';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../shared/dialog/dialog-ref';
import { Field } from '../../shared/ui/field/field';

/** Datele foii de redenumire a unui grup de invitați. */
export interface HouseholdNameDialogData {
  /** Numele curent al grupului. */
  readonly name: string;
}

/** Foia de redenumire a unui grup de invitați; validarea și închiderea stau aici. */
@Component({
  selector: 'app-household-name-dialog',
  imports: [Field, FormsModule, InputText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .wt-hhd {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .wt-hhd__error {
      margin: 0.35rem 0 0;
      font-size: 0.85rem;
      font-weight: 550;
      color: var(--p-red-500, #ef4444);
    }
  `,
  template: `
    <div class="wt-hhd">
      <wt-field [label]="ro.guests.householdNameLabel" forId="wt-hhd-name">
        <input
          id="wt-hhd-name"
          type="text"
          class="wt-input"
          pInputText
          [attr.maxlength]="maxLength"
          [value]="name()"
          [attr.aria-invalid]="error() !== ''"
          [attr.aria-describedby]="error() ? 'wt-hhd-name-error' : null"
          (input)="onInput(asInput($event))"
        />
      </wt-field>
      @if (error(); as message) {
        <p id="wt-hhd-name-error" class="wt-hhd__error" role="alert">{{ message }}</p>
      }
    </div>
  `,
})
export class HouseholdNameDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<string> = injectDialogRef<string>();
  private readonly data: HouseholdNameDialogData = injectDialogData<HouseholdNameDialogData>() ?? {
    name: '',
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Valoarea editată, preluată din numele curent. */
  protected readonly name = signal<string>(this.data.name);
  /** Mesajul de validare afișat sub câmp. */
  protected readonly error = signal<string>('');
  /** Limita numelui, sincronă cu backend-ul. */
  protected readonly maxLength: number = MAX_HOUSEHOLD_NAME_LENGTH;

  /** `true` cât timp numele nu e gol. */
  readonly valid = computed<boolean>(() => this.name().trim().length > 0);

  /** Reține numele tastat și marchează foaia ca modificată. */
  protected onInput(value: string): void {
    this.name.set(value);
    this.error.set('');
    this.unsaved.markDirty();
  }

  /** Extrage valoarea dintr-un eveniment de input. */
  protected asInput(event: globalThis.Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Validează și închide cu numele tăiat; gol ține foaia deschisă. */
  submit(): void {
    const name: string = this.name().trim();
    if (name.length === 0) {
      this.error.set(this.ro.guests.nameRequired);
      return;
    }
    this.unsaved.markClean();
    void this.ref.close(name);
  }
}
