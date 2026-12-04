import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { BudgetStore } from './budget.store';
import { CurrencyService } from './currency.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { Expense, ExpenseFilter, ExpenseTotals, Nomenclature } from './models';
import { expenseFixture } from '../shared/testing/fixtures';

interface ApiMock {
  expensesList: ReturnType<typeof vi.fn>;
  expensesTotals: ReturnType<typeof vi.fn>;
  expensesCreate: ReturnType<typeof vi.fn>;
  expensesUpdate: ReturnType<typeof vi.fn>;
  expensesSoftDelete: ReturnType<typeof vi.fn>;
  expensesRestore: ReturnType<typeof vi.fn>;
  expensesBulkSoftDelete: ReturnType<typeof vi.fn>;
  expensePaymentsList: ReturnType<typeof vi.fn>;
  expensePaymentsCreate: ReturnType<typeof vi.fn>;
  expensePaymentsUpdate: ReturnType<typeof vi.fn>;
  expensePaymentsDelete: ReturnType<typeof vi.fn>;
  expensePaymentsMarkPaid: ReturnType<typeof vi.fn>;
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
  nomenclatureList: ReturnType<typeof vi.fn>;
}

interface ToastMock {
  undo: ReturnType<typeof vi.fn>;
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

/** Creează o valoare de nomenclator de test. */
function nom(id: number, kind: string, label: string): Nomenclature {
  return {
    id,
    kind,
    code: `code-${id}`,
    label,
    color: null,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };
}

/** Găsește argumentul `filter` al ultimei apelări `expenses_list`. */
function lastFilter(api: ApiMock): ExpenseFilter {
  const calls: unknown[][] = api.expensesList.mock.calls;
  return calls[calls.length - 1]?.[0] as ExpenseFilter;
}

describe('BudgetStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let context: EventContextService;
  let store: BudgetStore;

  beforeEach(() => {
    localStorage.clear();
    api = {
      expensesList: vi.fn().mockResolvedValue([]),
      expensesTotals: vi.fn().mockResolvedValue({ estimated: 0, actual: 0, paid: 0, remaining: 0 }),
      expensesCreate: vi.fn().mockResolvedValue(expenseFixture({ id: 99 })),
      expensesUpdate: vi.fn().mockResolvedValue(expenseFixture({ id: 1 })),
      expensesSoftDelete: vi.fn().mockResolvedValue(undefined),
      expensesRestore: vi.fn().mockResolvedValue(undefined),
      expensesBulkSoftDelete: vi.fn().mockResolvedValue(undefined),
      expensePaymentsList: vi.fn().mockResolvedValue([]),
      expensePaymentsCreate: vi.fn().mockResolvedValue(undefined),
      expensePaymentsUpdate: vi.fn().mockResolvedValue(undefined),
      expensePaymentsDelete: vi.fn().mockResolvedValue(undefined),
      expensePaymentsMarkPaid: vi.fn().mockResolvedValue(undefined),
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Cununie', date: '2027-09-24', location: null, isEstimated: true },
      ]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
      nomenclatureList: vi.fn().mockResolvedValue([]),
    };
    toast = { undo: vi.fn(), success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
    context = TestBed.inject(EventContextService);
    store = TestBed.inject(BudgetStore);
    TestBed.inject(CurrencyService);
  });

  it('grupează cheltuielile pe categorii, cu grupul fără eveniment la final', async () => {
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(kind === 'expense_category' ? [nom(1, 'expense_category', 'Locație')] : []),
    );
    api.expensesList.mockResolvedValue([
      expenseFixture({ id: 1, categoryId: 1, eventId: 1 }),
      expenseFixture({ id: 2, categoryId: 7, eventId: 1 }),
      expenseFixture({ id: 3, categoryId: 1, eventId: null }),
    ]);
    await store.load();

    const groups = store.groupedView();
    expect(groups.map((group) => group.name)).toEqual(['Locație', 'Fără categorie', 'General']);
    expect(groups[0]?.rows.map((row) => row.expense.id)).toEqual([1]);
    expect(groups[1]?.rows.map((row) => row.expense.id)).toEqual([2]);
    expect(groups[2]?.rows.map((row) => row.expense.id)).toEqual([3]);
  });

  it('ascunde categoriile fără cheltuieli, cu grupul fără eveniment la final', async () => {
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'expense_category'
          ? [nom(1, 'expense_category', 'Locație'), nom(2, 'expense_category', 'Foto')]
          : [],
      ),
    );
    api.expensesList.mockResolvedValue([
      expenseFixture({ id: 1, categoryId: 1, eventId: 1 }),
      expenseFixture({ id: 3, categoryId: 1, eventId: null }),
    ]);
    await store.load();

    const groups = store.groupedView();
    expect(groups.map((group) => group.name)).toEqual(['Locație', 'General']);
  });

  it('formatează sumele în moneda activă și mapează starea plății', async () => {
    TestBed.inject(CurrencyService).setCurrency('EUR');
    api.expensesList.mockResolvedValue([
      expenseFixture({ id: 1, estimatedAmount: 1250050, paidTotal: 500000, paymentStatus: 'partial' }),
      expenseFixture({ id: 2, paidTotal: 100000, estimatedAmount: 100000, paymentStatus: 'paid' }),
      expenseFixture({ id: 3, paidTotal: 150000, estimatedAmount: 100000, paymentStatus: 'overpaid' }),
      expenseFixture({ id: 4, paymentStatus: 'unpaid' }),
    ]);
    await store.load();

    const rows = store.groupedView()[0]?.rows ?? [];
    expect(rows[0]?.estimatedText).toBe('12.500,50 EUR');
    expect(rows.map((row) => row.badge.labelKey)).toEqual([
      'budget.status.partial',
      'budget.status.paid',
      'budget.status.overpaid',
      'budget.status.unpaid',
    ]);
    expect(rows.map((row) => row.badge.severity)).toEqual(['warn', 'success', 'info', 'danger']);
    expect(rows[0]?.actualText).toBe('—');
  });

  it('reîncarcă totalurile după o mutare, cu sumele formatate', async () => {
    const totals: ExpenseTotals = { estimated: 300000, actual: 250000, paid: 290000, remaining: 60000 };
    api.expensesTotals.mockResolvedValue(totals);
    await store.load();

    await store.createExpense({ title: 'Nuntă', categoryId: 1, estimatedAmount: 1000 });
    expect(api.expensesCreate).toHaveBeenCalled();
    expect(store.totalsView().estimatedText).toBe('3.000,00 RON');
    expect(store.totalsView().remainingText).toBe('600,00 RON');
    expect(api.expensesTotals).toHaveBeenCalledTimes(2);
  });

  it('trimite filtrele curente către listare și totaluri', async () => {
    await store.setSearch('flori');
    await store.setCategoryFilter(3);
    await store.setVendorFilter(4);
    await store.setPayerFilter(5);
    await store.setStatusFilter('partial');
    await store.setOnlyOverdue(true);
    await store.setSort('due');

    expect(lastFilter(api)).toEqual({
      eventId: null,
      search: 'flori',
      categoryId: 3,
      vendorId: 4,
      payerId: 5,
      paymentStatus: 'partial',
      onlyOverdue: true,
      sort: 'due',
    });
  });

  it('adaugă evenimentul selectat la filtru, iar toate evenimentele renunță la el', async () => {
    await context.load();
    context.select(1);
    await store.load();
    expect(lastFilter(api).eventId).toBe(1);

    // Fără selecție, filtrul nu restrânge evenimentul.
    context.clear();
    await store.load();
    expect(lastFilter(api).eventId).toBeNull();
  });

  it('șterge și restaurează prin acțiunea de anulare a notificării', async () => {
    api.expensesList.mockResolvedValue([expenseFixture({ id: 1 }), expenseFixture({ id: 2 })]);
    await store.load();

    await store.softDelete([1]);
    expect(api.expensesSoftDelete).toHaveBeenCalledWith(1);
    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.expensesRestore).toHaveBeenCalledWith(1));

    await store.softDelete([1, 2]);
    expect(api.expensesBulkSoftDelete).toHaveBeenCalledWith([1, 2]);
  });

  it('rulează fluxul de plăți: creare, marcare ca plătită, ștergere', async () => {
    await store.load();
    await store.createPayment({ expenseId: 1, amount: 50000, dueOn: '2027-03-01' });
    expect(api.expensePaymentsCreate).toHaveBeenCalledWith({
      expenseId: 1,
      amount: 50000,
      dueOn: '2027-03-01',
    });

    await store.markPaid(9, '2027-02-20');
    expect(api.expensePaymentsMarkPaid).toHaveBeenCalledWith(9, '2027-02-20');

    await store.deletePayment(9);
    expect(api.expensePaymentsDelete).toHaveBeenCalledWith(9);
    expect(api.expensesTotals).toHaveBeenCalledTimes(4);
  });

  it('citește plățile unei cheltuieli în ordinea scadenței', async () => {
    api.expensePaymentsList.mockResolvedValue([
      { id: 2, expenseId: 1, amount: 1, dueOn: '2027-01-01', paidOn: null, note: null, deletedAt: null },
    ]);
    await expect(store.paymentsOf(1)).resolves.toHaveLength(1);
    expect(api.expensePaymentsList).toHaveBeenCalledWith(1);
  });

  it('măsoară erorile de backend în mesaje românești', async () => {
    api.expensesList.mockRejectedValue({ kind: 'not_found', message: 'x' });
    await store.load();
    expect(store.error()).toBe('Elementul cerut nu a fost găsit.');
  });
});
