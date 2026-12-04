import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  Signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { Tag } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { ApiService } from '../../../core/api.service';
import { appErrorMessage } from '../../../core/app-error';
import { BudgetStore } from '../../../core/budget.store';
import { CurrencyService } from '../../../core/currency.service';
import { Dict } from '../../../core/i18n/dict';
import { I18nService } from '../../../core/i18n/i18n.service';
import { Expense, ExpensePayment } from '../../../core/models';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ToastService } from '../../../core/services/toast.service';
import { injectDialogData } from '../../../shared/dialog/dialog-ref';
import { Field } from '../../../shared/ui/field/field';
import { MoneyInput } from '../../../shared/ui/money-input/money-input';
import { daysUntil, formatDate, parseIsoDate, toIsoDate } from '../../../shared/util/date.util';
import { formatMoney } from '../../../shared/util/money.util';
import { MAX_EXPENSE_NOTES_LENGTH } from '../../../core/validation-limits';

/** Datele foii de plăți: cheltuiala vizată. */
export interface PaymentsDialogData {
  /** Identificatorul cheltuieli. */
  readonly expenseId: number;
}

/** Starea formularului de plată din foaie. */
interface PaymentForm {
  readonly amount: number | null;
  readonly dueOn: string;
  readonly paidOn: string;
  readonly note: string;
}

/** Valoarea implicită a formularului de plată. */
const EMPTY_PAYMENT: PaymentForm = { amount: null, dueOn: '', paidOn: '', note: '' };

/** Conținutul foii de plăți: lista plăților, adăugare/editare/ștergere și marcarea ca plătită. */
@Component({
  selector: 'app-payments-dialog',
  imports: [FormsModule, DatePicker, Field, MoneyInput, Tag, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './payments-dialog.html',
  styleUrl: './payments-dialog.css',
})
export class PaymentsDialog {
  private readonly i18n: I18nService = inject(I18nService);
  private readonly api: ApiService = inject(ApiService);
  private readonly store: BudgetStore = inject(BudgetStore);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly confirm: ConfirmService = inject(ConfirmService);
  private readonly data: PaymentsDialogData = injectDialogData<PaymentsDialogData>() ?? {
    expenseId: 0,
  };

  protected get ro(): Dict {
    return this.i18n.dict();
  }

  /** Cheltuiala vizată, cu totalurile actualizate. */
  protected readonly expense = signal<Expense | null>(null);
  /** Plățile cheltuieli, în ordinea scadenței. */
  protected readonly payments = signal<readonly ExpensePayment[]>([]);
  /** `true` în timpul unei încărcări. */
  protected readonly loading = signal<boolean>(false);
  /** Mesajul de eroare, sau `null`. */
  protected readonly error = signal<string | null>(null);

  /** Formularul de plată; `null` când nu se adaugă/editează nimic. */
  protected readonly form = signal<PaymentForm | null>(null);
  /** `true` când formularul editează o plată existentă (nu una nouă). */
  protected readonly editingId = signal<number | null>(null);
  /** Limita notelor, sincronă cu backend-ul. */
  protected readonly maxNotes: number = MAX_EXPENSE_NOTES_LENGTH;

  /** `true` când există o cheltuială încărcată. */
  protected readonly hasExpense: Signal<boolean> = computed(() => this.expense() !== null);

  /** Suma plătită, formatată. */
  protected readonly paidText: Signal<string> = computed(() => {
    const current: Expense | null = this.expense();
    return current === null ? '' : formatMoney(current.paidTotal, this.currency.currency());
  });

  /** Suma rămasă, formatată. */
  protected readonly remainingText: Signal<string> = computed(() => {
    const current: Expense | null = this.expense();
    return current === null ? '' : formatMoney(current.remaining, this.currency.currency());
  });

  /** `true` când s-a plătit mai mult decât suma de referință. */
  protected readonly overpaid: Signal<boolean> = computed(
    () => this.expense()?.overpaid === true,
  );

  constructor() {
    void this.load();
  }

  /** Citește cheltuiala și plățile ei de la backend. */
  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [expense, payments]: [Expense, readonly ExpensePayment[]] = await Promise.all([
        this.api.expensesGet(this.data.expenseId),
        this.store.paymentsOf(this.data.expenseId),
      ]);
      this.expense.set(expense);
      this.payments.set(payments);
    } catch (cause) {
      this.error.set(appErrorMessage(cause, this.ro));
    } finally {
      this.loading.set(false);
    }
  }

  /** Deschide formularul pentru o plată nouă. */
  protected openNew(): void {
    this.editingId.set(null);
    this.form.set({ ...EMPTY_PAYMENT });
  }

  /** Deschide formularul precompletat pentru editarea unei plăți. */
  protected openEdit(payment: ExpensePayment): void {
    this.editingId.set(payment.id);
    this.form.set({
      amount: payment.amount,
      dueOn: payment.dueOn ?? '',
      paidOn: payment.paidOn ?? '',
      note: payment.note ?? '',
    });
  }

  /** Închide formularul fără a salva. */
  protected cancelForm(): void {
    this.form.set(null);
    this.editingId.set(null);
  }

  /** Actualizează un câmp al formularului de plată. */
  protected patchForm(patch: Partial<PaymentForm>): void {
    this.form.update((current: PaymentForm | null) =>
      current === null ? current : { ...current, ...patch },
    );
  }

  /** Salvează plata (nouă sau editată) și reîncarcă. */
  protected async save(): Promise<void> {
    const current: PaymentForm | null = this.form();
    if (current === null || current.amount === null) {
      return;
    }
    const note: string | null = current.note.trim() === '' ? null : current.note.trim();
    try {
      const id: number | null = this.editingId();
      if (id === null) {
        await this.store.createPayment({
          expenseId: this.data.expenseId,
          amount: current.amount,
          dueOn: current.dueOn === '' ? null : current.dueOn,
          paidOn: current.paidOn === '' ? null : current.paidOn,
          note,
        });
        this.toast.success(this.ro.budget.paymentCreated);
      } else {
        await this.store.updatePayment(id, {
          amount: current.amount,
          dueOn: current.dueOn === '' ? null : current.dueOn,
          paidOn: current.paidOn === '' ? null : current.paidOn,
          note,
        });
        this.toast.success(this.ro.budget.paymentUpdated);
      }
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
      return;
    }
    this.cancelForm();
    await this.load();
  }

  /** Șterge o plată după confirmare și reîncarcă. */
  protected async remove(payment: ExpensePayment): Promise<void> {
    const ok: boolean = await this.confirm.confirm({
      message: this.ro.budget.paymentDeleteMessage,
      danger: true,
    });
    if (!ok) {
      return;
    }
    try {
      await this.store.deletePayment(payment.id);
      this.toast.success(this.ro.budget.paymentDeleted);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
      return;
    }
    await this.load();
  }

  /** Marchează o plată ca efectivă, cu data de azi, și reîncarcă. */
  protected async markPaidToday(payment: ExpensePayment): Promise<void> {
    try {
      await this.store.markPaid(payment.id, toIsoDate(new Date()));
      this.toast.success(this.ro.budget.paymentMarked);
    } catch (cause) {
      this.toast.error(appErrorMessage(cause, this.ro));
      return;
    }
    await this.load();
  }

  /** Extrage valoarea dintr-un eveniment de input. */
  protected asInput(event: globalThis.Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** Valoarea unei sume, formatată în moneda activă. */
  protected amountText(subunits: number): string {
    return formatMoney(subunits, this.currency.currency());
  }

  /** O dată ISO afișată `dd.MM.yyyy`; textul gol rămâne gol. */
  protected dateText(iso: string | null): string {
    return iso === null ? '' : formatDate(iso);
  }

  /** Data calendaristică pentru afișarea în datepicker. */
  protected dateValue(iso: string): Date | null {
    return parseIsoDate(iso);
  }

  /** Serializează data aleasă în datepicker ca ISO. */
  protected isoOf(value: Date | null): string {
    return toIsoDate(value);
  }

  /** Eticheta stării unei plăți: plătită, restantă sau planificată. */
  protected statusOf(payment: ExpensePayment): string {
    if (payment.paidOn !== null) {
      return this.ro.budget.paymentPaid;
    }
    if (payment.dueOn !== null && (daysUntil(payment.dueOn) ?? 0) < 0) {
      return this.ro.budget.paymentOverdue;
    }
    return this.ro.budget.paymentPlanned;
  }

  /** Severitatea badge-ului stării unei plăți. */
  protected severityOf(payment: ExpensePayment): 'success' | 'warn' | 'danger' {
    if (payment.paidOn !== null) {
      return 'success';
    }
    if (payment.dueOn !== null && (daysUntil(payment.dueOn) ?? 0) < 0) {
      return 'danger';
    }
    return 'warn';
  }
}