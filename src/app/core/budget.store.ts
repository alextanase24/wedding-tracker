import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { CurrencyService } from './currency.service';
import { I18nService } from './i18n/i18n.service';
import { NomenclatureStore } from './nomenclature.store';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  Event,
  Expense,
  ExpenseFilter,
  ExpensePatch,
  ExpensePayment,
  ExpensePaymentPatch,
  ExpenseTotals,
  NewExpense,
  NewExpensePayment,
  Nomenclature,
} from './models';
import { formatMoney } from '../shared/util/money.util';

/** Tipurile de nomenclator folosite de modulul bugetului. */
export const BUDGET_NOMENCLATURE_KINDS = {
  category: 'expense_category',
  payer: 'payer',
} as const;

/** Eticheta grupului pentru cheltuielile fără eveniment. */
export const GENERAL_GROUP_LABEL = 'General';

/** Eticheta grupului pentru cheltuielile fără o categorie cunoscută. */
const NO_CATEGORY_LABEL = 'Fără categorie';

/** Severitatea unei stări de plată, pentru badge. */
export type BadgeSeverity = 'success' | 'info' | 'warn' | 'danger';

/** Eticheta și severitatea stării de plată. */
export interface PaymentBadge {
  /** Cheia de traducere a etichetei. */
  readonly labelKey: string;
  /** Severitatea badge-ului. */
  readonly severity: BadgeSeverity;
}

/** O cheltuială din vederea grupată, cu sumele formatate în moneda activă. */
export interface BudgetRow {
  /** Cheltuiala. */
  readonly expense: Expense;
  /** Suma estimată, formatată. */
  readonly estimatedText: string;
  /** Suma efectivă, formatată; `—` când lipsește. */
  readonly actualText: string;
  /** Total plătit, formatat. */
  readonly paidText: string;
  /** Cât mai rămâne de plătit, formatat. */
  readonly remainingText: string;
  /** Starea plății. */
  readonly badge: PaymentBadge;
}

/** Un grup din vederea bugetului (o categorie sau grupul fără categorie). */
export interface BudgetGroup {
  /** Identificatorul categoriei; `null` pentru cheltuielile fără categorie. */
  readonly categoryId: number | null;
  /** Numele afișat al grupului. */
  readonly name: string;
  /** Rândurile grupului, în ordinea cerută de sortare. */
  readonly rows: readonly BudgetRow[];
}

/** Nomenclatoarele de categorie și de plătitor, grupate pe listă. */
export interface BudgetNomenclatures {
  /** Valorile pentru categoria cheltuieli. */
  readonly categories: readonly Nomenclature[];
  /** Valorile pentru cine plătește. */
  readonly payers: readonly Nomenclature[];
}

/** Totalurile curente, cu sumele formatate în moneda activă. */
export interface BudgetTotalsView {
  /** Suma estimatelor. */
  readonly estimated: number;
  /** Suma actualelor, unde există. */
  readonly actual: number;
  /** Suma plăților efective. */
  readonly paid: number;
  /** Suma rămășițelor per cheltuială. */
  readonly remaining: number;
  /** Suma estimată, formatată. */
  readonly estimatedText: string;
  /** Suma actuală, formatată. */
  readonly actualText: string;
  /** Suma plătită, formatată. */
  readonly paidText: string;
  /** Suma rămasă, formatată. */
  readonly remainingText: string;
}

/** Totalurile goale, folosite înainte de prima încărcare. */
const EMPTY_TOTALS: ExpenseTotals = { estimated: 0, actual: 0, paid: 0, remaining: 0 };

/** Cheile de traducere și severitățile fiecărei stări de plată. */
const PAYMENT_BADGES: Readonly<Record<string, PaymentBadge>> = {
  unpaid: { labelKey: 'budget.status.unpaid', severity: 'danger' },
  partial: { labelKey: 'budget.status.partial', severity: 'warn' },
  paid: { labelKey: 'budget.status.paid', severity: 'success' },
  overpaid: { labelKey: 'budget.status.overpaid', severity: 'info' },
};

/**
 * Starea reacțivă a bugetului: cheltuieli filtrate după evenimentul selectat
 * (plus generale), grupate pe categorii, cu totaluri și operații de scriere
 * care reîncarcă datele. Erorile de încărcare ajung în `error`, iar cele de
 * scriere se propagă către pagină.
 */
@Injectable({ providedIn: 'root' })
export class BudgetStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly eventContext: EventContextService = inject(EventContextService);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly toast: ToastService = inject(ToastService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly nomenclatureStore: NomenclatureStore = inject(NomenclatureStore);

  private readonly expensesState = signal<readonly Expense[]>([]);
  private readonly totalsState = signal<ExpenseTotals>(EMPTY_TOTALS);
  private readonly eventsState = signal<readonly Event[]>([]);
  private readonly categoriesState = signal<readonly Nomenclature[]>([]);
  private readonly payersState = signal<readonly Nomenclature[]>([]);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  /** Tokenul ultimei încărcări, ca un răspuns vechi să nu suprascrie rezultate noi. */
  private loadToken = 0;

  private readonly searchState = signal<string>('');
  private readonly categoryFilterState = signal<number | null>(null);
  private readonly vendorFilterState = signal<number | null>(null);
  private readonly payerFilterState = signal<number | null>(null);
  private readonly statusFilterState = signal<string | null>(null);
  private readonly onlyOverdueState = signal<boolean>(false);
  private readonly sortState = signal<string>('title');

  /** Cheltuielile vizibile, așa cum au fost încărcate. */
  readonly expenses: Signal<readonly Expense[]> = this.expensesState.asReadonly();
  /** Totalurile setului vizibil. */
  readonly totals: Signal<ExpenseTotals> = this.totalsState.asReadonly();
  /** Evenimentele cunoscute, pentru eticheta grupului General. */
  readonly events: Signal<readonly Event[]> = this.eventsState.asReadonly();
  /** Nomenclatoarele de categorie și de plătitor. */
  readonly nomenclatures: Signal<BudgetNomenclatures> = computed<BudgetNomenclatures>(() => ({
    categories: this.categoriesState(),
    payers: this.payersState(),
  }));
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Textul căutat curent. */
  readonly search: Signal<string> = this.searchState.asReadonly();
  /** Filtrul de categorie curent. */
  readonly categoryFilter: Signal<number | null> = this.categoryFilterState.asReadonly();
  /** Filtrul de furnizor curent. */
  readonly vendorFilter: Signal<number | null> = this.vendorFilterState.asReadonly();
  /** Filtrul de plătitor curent. */
  readonly payerFilter: Signal<number | null> = this.payerFilterState.asReadonly();
  /** Filtrul de stare a plății curent. */
  readonly statusFilter: Signal<string | null> = this.statusFilterState.asReadonly();
  /** `true` când se afișează doar scadențele depășite. */
  readonly onlyOverdue: Signal<boolean> = this.onlyOverdueState.asReadonly();
  /** Criteriul de sortare curent. */
  readonly sort: Signal<string> = this.sortState.asReadonly();

  /** Vederea grupată pe categorii, cu grupul fără categorie la final. */
  readonly groupedView: Signal<readonly BudgetGroup[]> = computed<readonly BudgetGroup[]>(() =>
    this.buildGroups(this.expensesState(), this.categoriesState(), this.currency.currency()),
  );

  /** Totalurile setului vizibil, cu sumele formatate în moneda activă. */
  readonly totalsView: Signal<BudgetTotalsView> = computed<BudgetTotalsView>(() => {
    const totals: ExpenseTotals = this.totalsState();
    const code: string = this.currency.currency();
    return {
      ...totals,
      estimatedText: formatMoney(totals.estimated, code),
      actualText: formatMoney(totals.actual, code),
      paidText: formatMoney(totals.paid, code),
      remainingText: formatMoney(totals.remaining, code),
    };
  });

  /** Plățile unei cheltuieli, în ordinea scadenței. */
  async paymentsOf(expenseId: number): Promise<readonly ExpensePayment[]> {
    return this.api.expensePaymentsList(expenseId);
  }

  /** Schimbă textul căutat și reîncarcă. */
  setSearch(value: string): Promise<void> {
    this.searchState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de categorie și reîncarcă. */
  setCategoryFilter(value: number | null): Promise<void> {
    this.categoryFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de furnizor și reîncarcă. */
  setVendorFilter(value: number | null): Promise<void> {
    this.vendorFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de plătitor și reîncarcă. */
  setPayerFilter(value: number | null): Promise<void> {
    this.payerFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul de stare a plății și reîncarcă. */
  setStatusFilter(value: string | null): Promise<void> {
    this.statusFilterState.set(value);
    return this.load();
  }

  /** Schimbă filtrul pentru scadențele depășite și reîncarcă. */
  setOnlyOverdue(value: boolean): Promise<void> {
    this.onlyOverdueState.set(value);
    return this.load();
  }

  /** Schimbă criteriul de sortare și reîncarcă. */
  setSort(value: string): Promise<void> {
    this.sortState.set(value);
    return this.load();
  }

  /**
   * Citește cheltuielile (filtrate după evenimentul selectat și filtrele
   * curente), totalurile, evenimentele și nomenclatoarele.
   */
  async load(): Promise<void> {
    const token: number = ++this.loadToken;
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      // Evenimentele se citesc primele, căci filtrul depinde de selecția lor.
      const events: Event[] = await this.api.eventsList();
      if (token === this.loadToken) {
        this.eventsState.set(events);
      }
      const filter: ExpenseFilter = this.currentFilter();
      const [expenses, totals, categories, payers] = await Promise.all([
        this.api.expensesList(filter),
        this.api.expensesTotals(filter),
        this.api.nomenclatureList(BUDGET_NOMENCLATURE_KINDS.category),
        this.api.nomenclatureList(BUDGET_NOMENCLATURE_KINDS.payer),
      ]);
      if (token !== this.loadToken) {
        return;
      }
      this.expensesState.set(expenses);
      this.totalsState.set(totals);
      this.categoriesState.set(categories);
      this.payersState.set(payers);
    } catch (cause) {
      if (token === this.loadToken) {
        this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
      }
    } finally {
      if (token === this.loadToken) {
        this.loadingState.set(false);
      }
    }
  }

  /** Creează o cheltuială și reîncarcă. */
  async createExpense(input: NewExpense): Promise<void> {
    await this.mutate(() => this.api.expensesCreate(input));
  }

  /** Modifică parțial o cheltuială și reîncarcă. */
  async updateExpense(id: number, patch: ExpensePatch): Promise<void> {
    await this.mutate(() => this.api.expensesUpdate(id, patch));
  }

  /**
   * Șterge logic cheltuielile și afișează o notificare cu acțiune de anulare
   * care le restaurează. Erorile se propagă către pagină.
   */
  async softDelete(ids: readonly number[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    if (ids.length === 1) {
      await this.api.expensesSoftDelete(ids[0]);
    } else {
      await this.api.expensesBulkSoftDelete([...ids]);
    }
    await this.load();
    const targets: readonly number[] = [...ids];
    this.toast.undo(RO_DELETE, () => {
      void this.restore(targets).catch((cause: unknown) =>
        this.toast.error(appErrorMessage(cause, this.i18n.dict())),
      );
    });
  }

  /** Restaurează cheltuielile șterse și reîncarcă. */
  async restore(ids: readonly number[]): Promise<void> {
    await this.mutate(async () => {
      for (const id of ids) {
        await this.api.expensesRestore(id);
      }
    });
  }

  /** Creează o plată (efectivă sau planificată) și reîncarcă. */
  async createPayment(input: NewExpensePayment): Promise<void> {
    await this.mutate(() => this.api.expensePaymentsCreate(input));
  }

  /** Modifică parțial o plată și reîncarcă. */
  async updatePayment(id: number, patch: ExpensePaymentPatch): Promise<void> {
    await this.mutate(() => this.api.expensePaymentsUpdate(id, patch));
  }

  /** Șterge logic o plată și reîncarcă. */
  async deletePayment(id: number): Promise<void> {
    await this.mutate(() => this.api.expensePaymentsDelete(id));
  }

  /** Marchează o plată ca efectivă și reîncarcă. */
  async markPaid(id: number, date?: string | null): Promise<void> {
    await this.mutate(() => this.api.expensePaymentsMarkPaid(id, date ?? null));
  }

  /** Filtrul cererii curente, inclusiv evenimentul selectat. */
  private currentFilter(): ExpenseFilter {
    return {
      eventId: this.eventContext.selectedId(),
      search: this.searchState().trim() || null,
      categoryId: this.categoryFilterState(),
      vendorId: this.vendorFilterState(),
      payerId: this.payerFilterState(),
      paymentStatus: this.statusFilterState(),
      onlyOverdue: this.onlyOverdueState() || null,
      sort: this.sortState(),
    };
  }

  /** Rulează o operație de scriere, reîncarcă la succes și propagă erorile. */
  private async mutate(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.load();
  }

  /** Grupează cheltuielile pe categorii, cu grupul fără eveniment la final. */
  private buildGroups(
    expenses: readonly Expense[],
    categories: readonly Nomenclature[],
    code: string,
  ): readonly BudgetGroup[] {
    const groups: BudgetGroup[] = [];
    const claimed = new Set<number>();
    const general: readonly Expense[] = expenses.filter(
      (expense: Expense) => expense.eventId === null,
    );
    for (const row of general) {
      claimed.add(row.id);
    }
    for (const category of categories) {
      const rows: readonly Expense[] = expenses.filter(
        (expense: Expense) => expense.categoryId === category.id && expense.eventId !== null,
      );
      // Categoriile fără cheltuieli nu se afișează.
      if (rows.length === 0) {
        continue;
      }
      for (const row of rows) {
        claimed.add(row.id);
      }
      groups.push({
        categoryId: category.id,
        name: category.label,
        rows: rows.map((expense: Expense) => this.toRow(expense, code)),
      });
    }
    const rest: readonly Expense[] = expenses.filter((expense: Expense) => !claimed.has(expense.id));
    if (rest.length > 0) {
      groups.push({
        categoryId: null,
        name: NO_CATEGORY_LABEL,
        rows: rest.map((expense: Expense) => this.toRow(expense, code)),
      });
    }
    if (general.length > 0) {
      groups.push({
        categoryId: null,
        name: GENERAL_GROUP_LABEL,
        rows: general.map((expense: Expense) => this.toRow(expense, code)),
      });
    }
    return groups;
  }

  /** Transformă o cheltuială într-un rând cu sumele formatate. */
  private toRow(expense: Expense, code: string): BudgetRow {
    return {
      expense,
      estimatedText: formatMoney(expense.estimatedAmount, code),
      actualText: expense.actualAmount === null ? '—' : formatMoney(expense.actualAmount, code),
      paidText: formatMoney(expense.paidTotal, code),
      remainingText: formatMoney(expense.remaining, code),
      badge: this.badgeOf(expense.paymentStatus),
    };
  }

  /** Mapează starea plății pe eticheta și severitatea badge-ului. */
  private badgeOf(status: string): PaymentBadge {
    return PAYMENT_BADGES[status] ?? PAYMENT_BADGES['unpaid'];
  }
}

/** Textul notificării de ștergere cu acțiune de anulare. */
const RO_DELETE = 'Cheltuiala a fost ștearsă.';
