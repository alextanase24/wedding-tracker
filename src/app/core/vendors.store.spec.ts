import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { CurrencyService } from './currency.service';
import { VendorsStore } from './vendors.store';
import { ToastService } from './services/toast.service';
import { EventContextService } from './services/event-context.service';
import { Expense, ExpenseTotals, Nomenclature, Vendor } from './models';

interface ApiMock {
  vendorsList: ReturnType<typeof vi.fn>;
  vendorsCreate: ReturnType<typeof vi.fn>;
  vendorsUpdate: ReturnType<typeof vi.fn>;
  vendorsDelete: ReturnType<typeof vi.fn>;
  expensesList: ReturnType<typeof vi.fn>;
  expensesTotals: ReturnType<typeof vi.fn>;
  nomenclatureList: ReturnType<typeof vi.fn>;
}

/** Construiește un furnizor de test. */
function vendorFixture(partial: Partial<Vendor> & Pick<Vendor, 'id'>): Vendor {
  return {
    name: `Furnizor ${partial.id}`,
    vendorTypeId: null,
    phone: null,
    email: null,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...partial,
  };
}

/** Construiește o cheltuială de test cu furnizorul și suma reală date. */
function expenseFixture(vendorId: number | null, actualAmount: number | null): Expense {
  return {
    id: 1,
    title: 'Cheltuială',
    categoryId: 1,
    vendorId,
    eventId: null,
    payerId: null,
    estimatedAmount: 0,
    actualAmount,
    notes: null,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    paidTotal: 0,
    referenceAmount: 0,
    remaining: 0,
    overpaid: false,
    paymentStatus: 'unpaid',
    overdue: false,
    plannedTotal: 0,
    nextDueOn: null,
  };
}

/** Un nomenclator de tip furnizor pentru test. */
function typeFixture(id: number, label: string, color: string | null): Nomenclature {
  return {
    id,
    kind: 'vendor_type',
    code: `type_${id}`,
    label,
    color,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };
}

describe('VendorsStore', () => {
  let api: ApiMock;
  let store: VendorsStore;

  beforeEach(() => {
    api = {
      vendorsList: vi.fn().mockResolvedValue([]),
      vendorsCreate: vi.fn().mockResolvedValue(vendorFixture({ id: 9 })),
      vendorsUpdate: vi.fn().mockResolvedValue(vendorFixture({ id: 1 })),
      vendorsDelete: vi.fn().mockResolvedValue(2),
      expensesList: vi.fn().mockResolvedValue([]),
      expensesTotals: vi.fn().mockResolvedValue({ estimated: 0, actual: 0, paid: 0, remaining: 0 }),
      nomenclatureList: vi.fn().mockResolvedValue([]),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: { undo: vi.fn(), success: vi.fn(), error: vi.fn() } },
        { provide: EventContextService, useValue: { selectedId: () => 5 } },
        CurrencyService,
      ],
    });
    store = TestBed.inject(VendorsStore);
  });

  it('oferă opțiuni sortate după nume, cu valoarea și eticheta', async () => {
    api.vendorsList.mockResolvedValue([
      vendorFixture({ id: 2, name: 'Catering' }),
      vendorFixture({ id: 1, name: 'Locație' }),
    ]);
    await store.load();

    expect(store.options()).toEqual([
      { value: 2, label: 'Catering' },
      { value: 1, label: 'Locație' },
    ]);
  });

  it('agregă numărul de cheltuieli active și totalurile pe furnizor', async () => {
    api.vendorsList.mockResolvedValue([vendorFixture({ id: 1, name: 'Foto' })]);
    api.expensesList.mockResolvedValue([
      expenseFixture(1, 10000),
      expenseFixture(1, 5000),
      expenseFixture(1, null),
      expenseFixture(null, 99000),
    ]);
    await store.load();

    const summary = store.summaries()[0];
    expect(summary.liveExpenseCount).toBe(3);
    expect(summary.actualTotal).toBe(15000);
    expect(summary.actualText).toBe('150,00 RON');
    expect(summary.paidText).toBe('0,00 RON');
    expect(summary.remainingText).toBe('0,00 RON');
  });

  it('încarcă cheltuielile și totalurile furnizorului cu filtrul de furnizor și eveniment', async () => {
    const totals: ExpenseTotals = { estimated: 30000, actual: 25000, paid: 10000, remaining: 15000 };
    api.expensesList.mockResolvedValue([expenseFixture(7, 25000)]);
    api.expensesTotals.mockResolvedValue(totals);
    await store.loadDetail(7);

    expect(api.expensesList).toHaveBeenCalledWith({ vendorId: 7, eventId: 5 });
    expect(api.expensesTotals).toHaveBeenCalledWith({ vendorId: 7, eventId: 5 });
    expect(store.detailExpenses().length).toBe(1);
    expect(store.detailTotals()).toEqual(totals);
    expect(store.detailError()).toBeNull();
  });

  it('golește detaliul la închiderea foii', async () => {
    api.expensesList.mockResolvedValue([expenseFixture(7, 25000)]);
    await store.loadDetail(7);
    store.clearDetail();
    expect(store.detailExpenses()).toEqual([]);
    expect(store.detailTotals()).toEqual({ estimated: 0, actual: 0, paid: 0, remaining: 0 });
  });

  it('reîncarcă opțiunile după o creare', async () => {
    api.vendorsList
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([vendorFixture({ id: 9, name: 'Foto' })]);
    await store.load();
    expect(store.options()).toEqual([]);

    await store.create({ name: ' Foto ' });
    expect(api.vendorsCreate).toHaveBeenCalledWith({ name: 'Foto' });
    expect(store.options()).toEqual([{ value: 9, label: 'Foto' }]);
  });

  it('întoarce numărul de cheltuieli deconectate la ștergere', async () => {
    await store.load();
    await expect(store.remove(4)).resolves.toBe(2);
    expect(api.vendorsDelete).toHaveBeenCalledWith(4);
    expect(api.vendorsList).toHaveBeenCalledTimes(2);
  });

  it('rezolvă eticheta și culoarea tipului după identificator', async () => {
    api.vendorsList.mockResolvedValue([vendorFixture({ id: 1, vendorTypeId: 7 })]);
    api.nomenclatureList.mockResolvedValue([typeFixture(7, 'Catering', '#ff0000')]);
    await store.load();

    expect(store.typeLabel(7)).toBe('Catering');
    expect(store.typeColor(7)).toBe('#ff0000');
    expect(store.typeLabel(null)).toBe('');
  });

  it('măsoară erorile de încărcare în mesaje românești', async () => {
    api.vendorsList.mockRejectedValue({ kind: 'database', message: 'x' });
    await store.load();
    expect(store.error()).toBe('Eroare internă. Încearcă din nou.');
  });
});