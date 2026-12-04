import { Injectable, Signal, computed, inject, signal } from '@angular/core';

import { ApiService } from './api.service';
import { appErrorMessage } from './app-error';
import { CurrencyService } from './currency.service';
import { I18nService } from './i18n/i18n.service';
import {
  Expense,
  ExpenseFilter,
  ExpenseTotals,
  NewVendor,
  Nomenclature,
  Vendor,
  VendorPatch,
} from './models';
import { NomenclatureStore } from './nomenclature.store';
import { EventContextService } from './services/event-context.service';
import { formatMoney } from '../shared/util/money.util';

/** Totalurile goale, folosite înainte de prima încărcare a detaliului. */
const EMPTY_TOTALS: ExpenseTotals = { estimated: 0, actual: 0, paid: 0, remaining: 0 };

/** O opțiune de furnizor pentru listele de selecție. */
export interface VendorOption {
  /** Identificatorul furnizorului. */
  readonly value: number;
  /** Eticheta afișată. */
  readonly label: string;
}

/** Un furnizor cu numărul de cheltuieli active și totalurile agregate. */
export interface VendorSummary {
  /** Furnizorul. */
  readonly vendor: Vendor;
  /** Numărul de cheltuieli active (fără șterse) legate de furnizor. */
  readonly liveExpenseCount: number;
  /** Suma reală a cheltuielilor active, în subunități. */
  readonly actualTotal: number;
  /** Suma reală, formatată în moneda activă. */
  readonly actualText: string;
  /** Suma plătită a cheltuielilor active, în subunități. */
  readonly paidTotal: number;
  /** Suma plătită, formatată în moneda activă. */
  readonly paidText: string;
  /** Suma rămasă a cheltuielilor active, în subunități. */
  readonly remainingTotal: number;
  /** Suma rămasă, formatată în moneda activă. */
  readonly remainingText: string;
}

/**
 * Starea reacțivă a furnizorilor: lista activă cu agregate, opțiunile pentru
 * selectoare și operațiile de scriere care reîncarcă lista. Erorile de încărcare
 * ajung în `error`, iar cele de scriere se propagă către pagină.
 */
@Injectable({ providedIn: 'root' })
export class VendorsStore {
  private readonly api: ApiService = inject(ApiService);
  private readonly i18n: I18nService = inject(I18nService);
  private readonly currency: CurrencyService = inject(CurrencyService);
  private readonly nomenclatureStore: NomenclatureStore = inject(NomenclatureStore);
  private readonly eventContext: EventContextService = inject(EventContextService);

  private readonly vendorsState = signal<readonly Vendor[]>([]);
  private readonly expensesState = signal<readonly Expense[]>([]);
  private readonly vendorTypesState = signal<readonly Nomenclature[]>([]);
  private readonly loadingState = signal<boolean>(false);
  private readonly errorState = signal<string | null>(null);

  private readonly detailExpensesState = signal<readonly Expense[]>([]);
  private readonly detailTotalsState = signal<ExpenseTotals>(EMPTY_TOTALS);
  private readonly detailLoadingState = signal<boolean>(false);
  private readonly detailErrorState = signal<string | null>(null);

  /** Furnizorii activi. */
  readonly vendors: Signal<readonly Vendor[]> = this.vendorsState.asReadonly();
  /** `true` în timpul unei încărcări. */
  readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** Mesajul de eroare în română, sau `null`. */
  readonly error: Signal<string | null> = this.errorState.asReadonly();

  /** Cheltuielile active ale furnizorului din foaia de detaliu. */
  readonly detailExpenses: Signal<readonly Expense[]> = this.detailExpensesState.asReadonly();
  /** Totalurile cheltuielilor furnizorului, în moneda activă. */
  readonly detailTotals: Signal<ExpenseTotals> = this.detailTotalsState.asReadonly();
  /** `true` în timpul încărcării detaliului. */
  readonly detailLoading: Signal<boolean> = this.detailLoadingState.asReadonly();
  /** Eroarea încărcării detaliului, în română, sau `null`. */
  readonly detailError: Signal<string | null> = this.detailErrorState.asReadonly();

  /** Tipurile de furnizor (nomenclatorul `vendor_type`). */
  readonly vendorTypes: Signal<readonly Nomenclature[]> = this.vendorTypesState.asReadonly();

  /** Furnizorii cu numărul de cheltuieli active și totalurile, sortați după nume. */
  readonly summaries: Signal<readonly VendorSummary[]> = computed<readonly VendorSummary[]>(() => {
    const code: string = this.currency.currency();
    const counts = new Map<number, number>();
    const actuals = new Map<number, number>();
    const paids = new Map<number, number>();
    const remainings = new Map<number, number>();
    for (const expense of this.expensesState()) {
      const id: number | null = expense.vendorId;
      if (id === null) {
        continue;
      }
      counts.set(id, (counts.get(id) ?? 0) + 1);
      if (expense.actualAmount !== null) {
        actuals.set(id, (actuals.get(id) ?? 0) + expense.actualAmount);
      }
      paids.set(id, (paids.get(id) ?? 0) + expense.paidTotal);
      remainings.set(id, (remainings.get(id) ?? 0) + expense.remaining);
    }
    return [...this.vendorsState()]
      .sort((a: Vendor, b: Vendor) => a.name.localeCompare(b.name, 'ro'))
      .map((vendor: Vendor) => {
        const actualTotal: number = actuals.get(vendor.id) ?? 0;
        const paidTotal: number = paids.get(vendor.id) ?? 0;
        const remainingTotal: number = remainings.get(vendor.id) ?? 0;
        return {
          vendor,
          liveExpenseCount: counts.get(vendor.id) ?? 0,
          actualTotal,
          actualText: formatMoney(actualTotal, code),
          paidTotal,
          paidText: formatMoney(paidTotal, code),
          remainingTotal,
          remainingText: formatMoney(remainingTotal, code),
        };
      });
  });

  /** Opțiunile pentru selectoare, sortate după nume. */
  readonly options: Signal<readonly VendorOption[]> = computed<readonly VendorOption[]>(() =>
    this.summaries().map((entry: VendorSummary) => ({
      value: entry.vendor.id,
      label: entry.vendor.name,
    })),
  );

  /** Citește furnizorii, cheltuielile și tipurile de furnizor. */
  async load(): Promise<void> {
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const [vendors, expenses, types] = await Promise.all([
        this.api.vendorsList(),
        this.api.expensesList({}),
        this.api.nomenclatureList('vendor_type'),
      ]);
      this.vendorsState.set(vendors);
      this.expensesState.set(expenses);
      this.vendorTypesState.set(types);
    } catch (cause) {
      this.errorState.set(appErrorMessage(cause, this.i18n.dict()));
    } finally {
      this.loadingState.set(false);
    }
  }

  /** Citește cheltuielile și totalurile unui furnizor, filtrate după evenimentul selectat. */
  async loadDetail(vendorId: number): Promise<void> {
    this.detailLoadingState.set(true);
    this.detailErrorState.set(null);
    const filter: ExpenseFilter = {
      vendorId,
      eventId: this.eventContext.selectedId(),
    };
    try {
      const [expenses, totals] = await Promise.all([
        this.api.expensesList(filter),
        this.api.expensesTotals(filter),
      ]);
      this.detailExpensesState.set(expenses);
      this.detailTotalsState.set(totals);
    } catch (cause) {
      this.detailErrorState.set(appErrorMessage(cause, this.i18n.dict()));
    } finally {
      this.detailLoadingState.set(false);
    }
  }

  /** Golește starea detaliului la închiderea foii. */
  clearDetail(): void {
    this.detailExpensesState.set([]);
    this.detailTotalsState.set(EMPTY_TOTALS);
    this.detailErrorState.set(null);
  }

  /** Creează un furnizor și reîncarcă. */
  async create(input: NewVendor): Promise<void> {
    await this.mutate(() => this.api.vendorsCreate({ ...input, name: input.name.trim() }));
  }

  /** Modifică parțial un furnizor și reîncarcă. */
  async update(id: number, patch: VendorPatch): Promise<void> {
    await this.mutate(() => this.api.vendorsUpdate(id, patch));
  }

  /**
   * Șterge logic un furnizor; backend-ul întoarce numărul de cheltuieli
   * deconectate, iar eroarea se propagă către pagină.
   */
  async remove(id: number): Promise<number> {
    const detached: number = await this.api.vendorsDelete(id);
    await this.load();
    return detached;
  }

  /** Tipul furnizorului după identificator. */
  typeLabel(id: number | null): string {
    if (id === null) {
      return '';
    }
    return this.vendorTypesState().find((item: Nomenclature) => item.id === id)?.label ?? '';
  }

  /** Culoarea tipului furnizorului după identificator. */
  typeColor(id: number | null): string | null {
    if (id === null) {
      return null;
    }
    return this.vendorTypesState().find((item: Nomenclature) => item.id === id)?.color ?? null;
  }

  /** Rulează o operație de scriere și reîncarcă la succes. */
  private async mutate(action: () => Promise<unknown>): Promise<void> {
    await action();
    await this.load();
  }
}