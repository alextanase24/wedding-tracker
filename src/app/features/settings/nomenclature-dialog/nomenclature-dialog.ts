import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';

import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Nomenclature } from '../../../core/models';
import { NomenclatureStore } from '../../../core/nomenclature.store';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { ToastService } from '../../../core/services/toast.service';
import { contrastOn } from '../../../core/theme/theme.config';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';

/** Culorile predefinite, oferite sub formă de mostre. */
const PRESET_COLORS: readonly string[] = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#16a34a',
  '#0ea5e9',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#0f766e',
  '#334155',
];

/** Formatul acceptat pentru culoarea hexazecimală. */
const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** Datele foii de valoare: tipul listei și valoarea editată (`null` la creare). */
export interface NomenclatureDialogData {
  readonly kind: string;
  readonly value: Nomenclature | null;
}

/** Conținutul foii de creare/editare valoare de nomenclator. */
@Component({
  selector: 'app-nomenclature-dialog',
  imports: [Field, FormsModule, InputText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nomenclature-dialog.html',
  styleUrl: './nomenclature-dialog.css',
})
export class NomenclatureDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: NomenclatureStore = inject(NomenclatureStore);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<boolean> = injectDialogRef<boolean>();
  private readonly data: NomenclatureDialogData = injectDialogData<NomenclatureDialogData>() ?? {
    kind: '',
    value: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  protected readonly presets: readonly string[] = PRESET_COLORS;
  protected readonly editing: boolean = this.data.value !== null;

  protected readonly label = signal<string>(this.data.value?.label ?? '');
  protected readonly color = signal<string>(this.data.value?.color ?? '');
  protected readonly hexDraft = signal<string>(this.data.value?.color ?? '');
  protected readonly labelError = signal<string>('');
  protected readonly colorError = signal<string>('');
  protected readonly error = signal<string>('');
  protected readonly saving = signal<boolean>(false);

  /** `true` cât timp eticheta e completată. */
  readonly valid = computed<boolean>(() => this.label().trim().length > 0);

  /** `true` când culoarea curentă nu e printre mostrele predefinite. */
  protected readonly isCustom = computed<boolean>(
    () => this.color() !== '' && !PRESET_COLORS.includes(this.color()),
  );

  /** Culoarea textului din previzualizare, aleasă pentru contrast. */
  protected readonly previewFg = computed<string>(() =>
    HEX_PATTERN.test(this.color()) ? contrastOn(this.color()) : '#ffffff',
  );

  constructor() {
    this.unsaved.markClean();
  }

  /** Alege o culoare din mostră sau din selectorul nativ. */
  protected pickColor(hex: string): void {
    this.color.set(hex);
    this.hexDraft.set(hex);
    this.colorError.set('');
    this.unsaved.markDirty();
  }

  /** Culoarea din selectorul nativ, deja în format `#rrggbb`. */
  protected onCustomColor(event: Event): void {
    const input: HTMLInputElement = event.target as HTMLInputElement;
    this.pickColor(input.value);
  }

  /** Culoarea tastată, citită din evenimentul de input. */
  protected onHexInputEvent(event: Event): void {
    const input: HTMLInputElement = event.target as HTMLInputElement;
    this.onHexInput(input.value);
  }

  /** Culoarea tastată: validă aplică, goală curăță, invalidă doar avertizează. */
  protected onHexInput(value: string): void {
    const trimmed: string = value.trim();
    this.hexDraft.set(trimmed);
    this.unsaved.markDirty();
    if (trimmed === '') {
      this.color.set('');
      this.colorError.set('');
      return;
    }
    if (HEX_PATTERN.test(trimmed)) {
      this.pickColor(trimmed.toLowerCase());
    } else {
      this.colorError.set(this.ro.settings.nomenclature.colorInvalid);
    }
  }

  /** Schimbă eticheta și marchează foaia ca modificată. */
  protected onLabelInput(value: string): void {
    this.label.set(value);
    this.unsaved.markDirty();
  }

  /** Validează și salvează; închide foaia doar la succes. */
  async submit(): Promise<void> {
    if (this.saving()) {
      return;
    }
    const label: string = this.label().trim();
    if (label === '') {
      this.labelError.set(this.ro.settings.nomenclature.labelRequired);
      return;
    }
    this.labelError.set('');
    this.error.set('');
    this.saving.set(true);
    const color: string | null = this.color() || null;
    const saved: boolean =
      this.data.value === null
        ? await this.store.create(this.data.kind, { label, color })
        : await this.store.update(this.data.value.id, { label, color });
    this.saving.set(false);
    if (!saved) {
      this.error.set(this.store.error() ?? this.ro.settings.nomenclature.saveFailed);
      return;
    }
    this.toast.success(this.ro.settings.nomenclature.savedToast);
    this.unsaved.markClean();
    await this.ref.close(true);
  }
}
