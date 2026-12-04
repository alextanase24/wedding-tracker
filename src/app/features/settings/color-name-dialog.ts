import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';

import { Dict } from '../../core/i18n/dict';
import { I18nService } from '../../core/i18n/i18n.service';
import { SavedColorRole, SavedColorsService } from '../../core/services/saved-colors.service';
import { ToastService } from '../../core/services/toast.service';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../shared/dialog/dialog-ref';
import { Field } from '../../shared/ui/field/field';

/** Datele foii de numire: rolul accentului și valoarea hex de salvat. */
export interface ColorNameDialogData {
  readonly role: SavedColorRole;
  readonly value: string;
}

/** Foia „Salvează culoarea”: nume opțional, implicit hex-ul; subsolul îl oferă DialogService. */
@Component({
  selector: 'app-color-name-dialog',
  imports: [Field, FormsModule, InputText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .wt-colord {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .wt-colord__preview {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      margin: 0;
    }
    .wt-colord__dot {
      width: 1.85rem;
      height: 1.85rem;
      flex: 0 0 auto;
      border-radius: 50%;
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);
    }
    .wt-colord__preview code {
      color: var(--p-text-muted-color);
      font-size: 0.85rem;
    }
  `,
  template: `
    <div class="wt-colord">
      <p class="wt-colord__preview">
        <span class="wt-colord__dot" [style.background]="data.value" aria-hidden="true"></span>
        <code>{{ data.value.toUpperCase() }}</code>
      </p>

      <wt-field variant="stacked" [label]="ro.settings.theme.colorName" forId="wt-colord-name">
        <input
          id="wt-colord-name"
          type="text"
          class="wt-input"
          pInputText
          maxlength="40"
          autocomplete="off"
          [placeholder]="ro.settings.theme.colorNamePlaceholder"
          [ngModel]="name()"
          (ngModelChange)="name.set($event)"
        />
      </wt-field>
    </div>
  `,
})
export class ColorNameDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly saved: SavedColorsService = inject(SavedColorsService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly ref: DialogRef<boolean> = injectDialogRef<boolean>();
  protected readonly data: ColorNameDialogData =
    injectDialogData<ColorNameDialogData>() ?? { role: 'primary', value: '#000000' };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly name = signal<string>(this.data.value);
  protected readonly saving = signal<boolean>(false);

  /** Salvează culoarea în rolul dat (numele gol → hex-ul) și închide foia doar la succes. */
  async submit(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    const saved: boolean = await this.saved.add(this.data.role, this.data.value, this.name().trim());
    this.saving.set(false);
    if (!saved) {
      this.toast.warn(this.ro.settings.theme.colorSaveFailed);
      return;
    }
    await this.ref.close(true);
  }
}
