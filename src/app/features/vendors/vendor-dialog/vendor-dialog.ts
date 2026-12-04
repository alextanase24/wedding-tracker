import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';

import { appErrorMessage } from '../../../core/app-error';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { NewVendor, Nomenclature, Vendor, VendorPatch } from '../../../core/models';
import { ToastService } from '../../../core/services/toast.service';
import { UnsavedChangesService } from '../../../core/services/unsaved-changes.service';
import { trimOrNull } from '../../../shared/util/text.util';
import {
  DialogRef,
  FormDialog,
  injectDialogData,
  injectDialogRef,
} from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';
import { MAX_VENDOR_NAME_LENGTH } from '../../../core/validation-limits';
import { VendorsStore } from '../../../core/vendors.store';

/** Datele foii de furnizor: furnizorul editat (sau `null` la creare). */
export interface VendorDialogData {
  /** Furnizorul editat; `null` la creare. */
  readonly vendor: Vendor | null;
}

/** Valoarea salvată a formularului de furnizor (payload-ul promisiunii). */
export interface VendorFormValue {
  /** Identificatorul furnizorului editat; `null` la creare. */
  readonly id: number | null;
  /** Numele. */
  readonly name: string;
  /** Tipul. */
  readonly vendorTypeId: number | null;
  /** Telefonul. */
  readonly phone: string;
  /** E-mailul. */
  readonly email: string;
  /** Notele. */
  readonly notes: string;
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: VendorFormValue = {
  id: null,
  name: '',
  vendorTypeId: null,
  phone: '',
  email: '',
  notes: '',
};

/** Conținutul foii de creare/editare furnizor; validarea, persistența și închiderea stau aici. */
@Component({
  selector: 'app-vendor-dialog',
  imports: [FormsModule, Field, InputText, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vendor-dialog.html',
  styleUrl: './vendor-dialog.css',
})
export class VendorDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: VendorsStore = inject(VendorsStore);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<VendorFormValue> = injectDialogRef<VendorFormValue>();
  private readonly data: VendorDialogData = injectDialogData<VendorDialogData>() ?? {
    vendor: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<VendorFormValue>({ ...EMPTY_FORM });
  /** Mesajul de validare afișat sub titlu. */
  protected readonly error = signal<string>('');
  /** `true` după ce câmpul obligatoriu a fost părăsit, ca eroarea să apară la invalid+atingere. */
  protected readonly touched = signal<boolean>(false);
  /** Limita de lungime a numelui, sincronă cu backend-ul. */
  protected readonly maxName: number = MAX_VENDOR_NAME_LENGTH;

  /** `true` cât timp formularul are nume. */
  readonly valid = computed<boolean>(() => this.form().name.trim().length > 0);

  /** Opțiunile de tip pentru selector. */
  protected readonly typeOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.store.vendorTypes().map((item: Nomenclature) => ({ value: item.id, label: item.label })),
  );

  private saving = false;

  constructor() {
    const vendor: Vendor | null = this.data.vendor;
    if (vendor === null) {
      this.form.set({ ...EMPTY_FORM });
    } else {
      this.form.set({
        id: vendor.id,
        name: vendor.name,
        vendorTypeId: vendor.vendorTypeId,
        phone: vendor.phone ?? '',
        email: vendor.email ?? '',
        notes: vendor.notes ?? '',
      });
    }
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<VendorFormValue>): void {
    this.form.update((current: VendorFormValue) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Extrage valoarea dintr-un eveniment de input. */
  protected asInput(event: globalThis.Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Validează și salvează; închide doar la submit valid. */
  async submit(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.saving = true;
    const current: VendorFormValue = this.form();
    const name: string = current.name.trim();
    if (name.length === 0) {
      this.error.set(this.ro.vendors.nameRequired);
      this.saving = false;
      return;
    }
    this.error.set('');
    try {
      if (current.id === null) {
        const input: NewVendor = {
          name,
          vendorTypeId: current.vendorTypeId,
          phone: trimOrNull(current.phone),
          email: trimOrNull(current.email),
          notes: trimOrNull(current.notes),
        };
        await this.store.create(input);
        this.toast.success(this.ro.vendors.createdToast);
      } else {
        const patch: VendorPatch = {
          name,
          vendorTypeId: current.vendorTypeId,
          phone: trimOrNull(current.phone),
          email: trimOrNull(current.email),
          notes: trimOrNull(current.notes),
        };
        await this.store.update(current.id, patch);
        this.toast.success(this.ro.vendors.updatedToast);
      }
    } catch (cause) {
      // O singură notificare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      this.error.set(appErrorMessage(cause, this.ro));
      return;
    }

    this.unsaved.markClean();
    void this.ref.close({ ...this.form(), name });
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number;
  readonly label: string;
}