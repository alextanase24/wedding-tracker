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
import { BudgetStore } from '../../../core/budget.store';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Event, Expense, ExpensePatch, NewExpense, Nomenclature } from '../../../core/models';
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
import { MoneyInput } from '../../../shared/ui/money-input/money-input';
import {
  MAX_EXPENSE_NOTES_LENGTH,
  MAX_EXPENSE_TITLE_LENGTH,
  MAX_VENDOR_NAME_LENGTH,
} from '../../../core/validation-limits';
import { VendorsStore } from '../../../core/vendors.store';

/** Datele foii de cheltuială: cheltuiala editată (sau `null` la creare) și evenimentul implicit. */
export interface ExpenseDialogData {
  /** Cheltuiala editată; `null` la creare. */
  readonly expense: Expense | null;
  /** Evenimentul implicit la creare; `null` înseamnă General. */
  readonly defaultEventId: number | null;
  /** Furnizorul preselectat la creare; `null` înseamnă niciunul. */
  readonly defaultVendorId?: number | null;
}

/** Valoarea salvată a formularului de cheltuială (payload-ul promisiunii). */
export interface ExpenseFormValue {
  /** Identificatorul cheltuieli editate; `null` la creare. */
  readonly id: number | null;
  /** Titlul. */
  readonly title: string;
  /** Categoria. */
  readonly categoryId: number | null;
  /** Furnizorul. */
  readonly vendorId: number | null;
  /** Evenimentul; `null` pentru General. */
  readonly eventId: number | null;
  /** Cine plătește. */
  readonly payerId: number | null;
  /** Suma estimată, în subunități. */
  readonly estimated: number | null;
  /** Suma reală, în subunități; `null` cât timp lipsește. */
  readonly actual: number | null;
  /** Notele. */
  readonly notes: string;
}

/** Valoarea implicită a formularului, folosită la creare. */
const EMPTY_FORM: ExpenseFormValue = {
  id: null,
  title: '',
  categoryId: null,
  vendorId: null,
  eventId: null,
  payerId: null,
  estimated: null,
  actual: null,
  notes: '',
};

/** Conținutul foii de creare/editare cheltuială; validarea, persistența și închiderea stau aici. */
@Component({
  selector: 'app-expense-dialog',
  imports: [FormsModule, Field, InputText, MoneyInput, Select],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './expense-dialog.html',
  styleUrl: './expense-dialog.css',
})
export class ExpenseDialog implements FormDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly store: BudgetStore = inject(BudgetStore);
  private readonly vendors: VendorsStore = inject(VendorsStore);
  private readonly toast: ToastService = inject(ToastService);
  private readonly unsaved: UnsavedChangesService = inject(UnsavedChangesService);
  private readonly ref: DialogRef<ExpenseFormValue> = injectDialogRef<ExpenseFormValue>();
  private readonly data: ExpenseDialogData = injectDialogData<ExpenseDialogData>() ?? {
    expense: null,
    defaultEventId: null,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Starea formularului foii. */
  protected readonly form = signal<ExpenseFormValue>({ ...EMPTY_FORM });
  /** Mesajul de validare afișat sub titlu. */
  protected readonly error = signal<string>('');
  /** `true` după ce câmpul obligatoriu a fost părăsit, ca eroarea să apară la invalid+atingere. */
  protected readonly touched = signal<boolean>(false);
  /** Textul câmpului de creare rapidă a unui furnizor. */
  protected readonly newVendorName = signal<string>('');
  /** Limitele de lungime, sincronă cu backend-ul. */
  protected readonly maxTitle: number = MAX_EXPENSE_TITLE_LENGTH;
  protected readonly maxNotes: number = MAX_EXPENSE_NOTES_LENGTH;
  protected readonly maxVendorName: number = MAX_VENDOR_NAME_LENGTH;

  /** `true` cât timp formularul are titlu, categorie și sumă estimată. */
  readonly valid = computed<boolean>(() => {
    const current: ExpenseFormValue = this.form();
    return (
      current.title.trim().length > 0 &&
      current.categoryId !== null &&
      current.estimated !== null
    );
  });

  /** Opțiunile de categorie și de plătitor pentru selectoare. */
  protected readonly categoryOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().categories),
  );
  protected readonly payerOptions: Signal<readonly SelectOption[]> = computed(() =>
    this.toOptions(this.store.nomenclatures().payers),
  );
  protected readonly vendorOptions: Signal<readonly SelectOption[]> = computed(
    () => this.vendors.options(),
  );

  /** Opțiunile de eveniment, cu intrarea General (valoare `null`) la final. */
  protected readonly eventOptions: Signal<readonly SelectOption[]> = computed(() => {
    const events: readonly Event[] = this.store.events();
    const options: SelectOption[] = events.map((event: Event) => ({
      value: event.id,
      label: event.name,
    }));
    options.push({ value: null, label: this.ro.budget.generalGroup });
    return options;
  });

  private saving = false;

  constructor() {
    const expense: Expense | null = this.data.expense;
    if (expense === null) {
      this.form.set({
        ...EMPTY_FORM,
        eventId: this.data.defaultEventId,
        vendorId: this.data.defaultVendorId ?? null,
      });
    } else {
      this.form.set({
        id: expense.id,
        title: expense.title,
        categoryId: expense.categoryId,
        vendorId: expense.vendorId,
        eventId: expense.eventId,
        payerId: expense.payerId,
        estimated: expense.estimatedAmount,
        actual: expense.actualAmount,
        notes: expense.notes ?? '',
      });
    }
    this.unsaved.markClean();
  }

  /** Actualizează un câmp al formularului și marchează starea „modificat”. */
  protected patchForm(patch: Partial<ExpenseFormValue>): void {
    this.form.update((current: ExpenseFormValue) => ({ ...current, ...patch }));
    this.unsaved.markDirty();
  }

  /** Creează un furnizor nou din formular și îl selectează. */
  protected async createInlineVendor(): Promise<void> {
    const name: string = this.newVendorName().trim();
    if (name.length === 0) {
      return;
    }
    try {
      await this.vendors.create({ name });
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
      return;
    }
    const created = this.vendors
      .vendors()
      .find((vendor) => vendor.name === name);
    if (created) {
      this.patchForm({ vendorId: created.id });
    }
    this.newVendorName.set('');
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
    const current: ExpenseFormValue = this.form();
    const title: string = current.title.trim();
    if (title.length === 0) {
      this.error.set(this.ro.budget.titleRequired);
      this.saving = false;
      return;
    }
    this.error.set('');
    try {
      if (current.id === null) {
        const input: NewExpense = {
          title,
          categoryId: current.categoryId as number,
          vendorId: current.vendorId,
          eventId: current.eventId,
          payerId: current.payerId,
          estimatedAmount: current.estimated as number,
          actualAmount: current.actual,
          notes: trimOrNull(current.notes),
        };
        await this.store.createExpense(input);
        this.toast.success(this.ro.budget.createdToast);
      } else {
        const patch: ExpensePatch = {
          title,
          categoryId: current.categoryId,
          vendorId: current.vendorId,
          eventId: current.eventId,
          payerId: current.payerId,
          estimatedAmount: current.estimated,
          actualAmount: current.actual,
          notes: trimOrNull(current.notes),
        };
        await this.store.updateExpense(current.id, patch);
        this.toast.success(this.ro.budget.updatedToast);
      }
    } catch (cause) {
      // O singură notificare; foaia rămâne deschisă cu datele intacte.
      this.saving = false;
      this.error.set(appErrorMessage(cause, this.ro));
      return;
    }

    this.unsaved.markClean();
    void this.ref.close({ ...this.form(), title });
  }

  /** Transformă o listă de nomenclatoare în opțiuni de select. */
  private toOptions(list: readonly Nomenclature[]): readonly SelectOption[] {
    return list.map((item: Nomenclature) => ({ value: item.id, label: item.label }));
  }
}

/** O opțiune pentru selectoarele PrimeNG (valoare + etichetă). */
interface SelectOption {
  readonly value: number | null;
  readonly label: string;
}