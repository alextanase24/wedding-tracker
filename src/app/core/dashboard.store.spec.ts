import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';

import { ApiService } from './api.service';
import { DashboardStore, buildGiftsView } from './dashboard.store';
import { CurrencyService } from './currency.service';
import { EventContextService } from './services/event-context.service';
import { ExpenseTotals, GiftSummary, Invitation, Nomenclature } from './models';
import { expenseFixture, guestFixture, taskFixture } from '../shared/testing/fixtures';

interface ApiMock {
  guestsList: ReturnType<typeof vi.fn>;
  invitationsListForGuest: ReturnType<typeof vi.fn>;
  expensesList: ReturnType<typeof vi.fn>;
  expensesTotals: ReturnType<typeof vi.fn>;
  giftsSummary: ReturnType<typeof vi.fn>;
  expensePaymentsList: ReturnType<typeof vi.fn>;
  tasksSummary: ReturnType<typeof vi.fn>;
  eventsList: ReturnType<typeof vi.fn>;
  nomenclatureList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

/** Creează o valoare de nomenclator de status de test. */
function statusNom(id: number, code: string): Nomenclature {
  return {
    id,
    kind: 'invitation_status',
    code,
    label: code,
    color: null,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };
}

/** Creează o invitație de test pentru un invitat și un status. */
function invitation(guestId: number, statusId: number, remindOn: string | null): Invitation {
  return {
    id: guestId * 10 + statusId,
    guestId,
    eventId: 1,
    statusId,
    channelId: null,
    sentOn: null,
    respondedOn: null,
    remindOn,
    notes: null,
    deletedAt: null,
  };
}

describe('DashboardStore', () => {
  let api: ApiMock;
  let context: EventContextService;
  let store: DashboardStore;

  beforeEach(() => {
    localStorage.clear();
    api = {
      guestsList: vi.fn().mockResolvedValue([]),
      invitationsListForGuest: vi.fn().mockResolvedValue([]),
      expensesList: vi.fn().mockResolvedValue([]),
      expensesTotals: vi.fn().mockResolvedValue({ estimated: 0, actual: 0, paid: 0, remaining: 0 }),
      giftsSummary: vi.fn().mockResolvedValue({ moneyTotal: 0, giftsCount: 0 }),
      expensePaymentsList: vi.fn().mockResolvedValue([]),
      tasksSummary: vi.fn().mockResolvedValue({
        open: 0,
        overdue: 0,
        done: 0,
        dueNext7Days: 0,
        upcoming: [],
      }),
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Nuntă', date: '2027-09-24', location: 'Cluj', isEstimated: false },
      ]),
      nomenclatureList: vi.fn().mockResolvedValue([statusNom(1, 'sent'), statusNom(2, 'confirmed')]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: api }, MessageService],
    });
    context = TestBed.inject(EventContextService);
    store = TestBed.inject(DashboardStore);
    TestBed.inject(CurrencyService);
  });

  it('agregă invitați, buget și sarcini pentru evenimentul selectat', async () => {
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Nuntă', date: '2027-09-24', location: 'Cluj', isEstimated: false },
    ]);
    api.guestsList.mockResolvedValue([guestFixture({ id: 1 }), guestFixture({ id: 2 })]);
    api.invitationsListForGuest.mockImplementation((guestId: number) =>
      Promise.resolve([invitation(guestId, 1, null)]),
    );
    api.expensesTotals.mockResolvedValue({ estimated: 300000, actual: 250000, paid: 100000, remaining: 150000 });
    api.tasksSummary.mockResolvedValue({
      open: 4,
      overdue: 1,
      done: 2,
      dueNext7Days: 3,
      upcoming: [taskFixture({ id: 1 }), taskFixture({ id: 2 }), taskFixture({ id: 3 }), taskFixture({ id: 4 })],
    });
    await context.load();
    context.select(1);
    await store.load();

    const guests = store.guests();
    expect(guests.invited).toBe(2);
    expect(guests.counts.get(1)).toBe(2);
    expect(store.budget().estimatedText).toBe('3.000,00 RON');
    expect(store.budget().remainingText).toBe('1.500,00 RON');
    expect(store.tasks().open).toBe(4);
    expect(store.tasks().overdue).toBe(1);
    expect(store.tasks().done).toBe(2);
    expect(store.tasks().next).toHaveLength(3);
  });

  it('afișează antetul cu dată estimată, locație și zile rămase', async () => {
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Nuntă', date: '2999-01-01', location: 'Cluj', isEstimated: true },
    ]);
    await context.load();
    context.select(1);
    await store.load();

    const header = store.eventHeader();
    expect(header?.name).toBe('Nuntă');
    expect(header?.dateText).toBe('~01.01.2999');
    expect(header?.location).toBe('Cluj');
    expect(header?.undated).toBe(false);
    expect(header?.past).toBe(false);
    expect(header?.daysLeft).toBeGreaterThan(0);
  });

  it('tratează evenimentul fără dată ca nedatat', async () => {
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Nuntă', date: null, location: null, isEstimated: false },
    ]);
    await context.load();
    context.select(1);
    await store.load();

    const header = store.eventHeader();
    expect(header?.undated).toBe(true);
    expect(header?.dateText).toBeNull();
    expect(header?.daysLeft).toBeNull();
    expect(header?.past).toBe(false);
  });

  it('marchează evenimentul cu dată trecută drept „a trecut”', async () => {
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Nuntă', date: '2000-01-01', location: null, isEstimated: false },
    ]);
    await context.load();
    context.select(1);
    await store.load();

    const header = store.eventHeader();
    expect(header?.past).toBe(true);
    expect(header?.daysLeft).toBeLessThan(0);
  });

  it('ridică marcajele de card gol când nu există date', async () => {
    await context.load();
    context.select(1);
    await store.load();

    const flags = store.emptyCards();
    expect(flags.guests).toBe(true);
    expect(flags.budget).toBe(true);
    expect(flags.tasks).toBe(true);
  });

  it('sortează următoarele trei plăți planificate și marchează restanțele', async () => {
    api.eventsList.mockResolvedValue([
      { id: 1, name: 'Nuntă', date: '2999-01-01', location: null, isEstimated: false },
    ]);
    api.expensesList.mockResolvedValue([expenseFixture({ id: 7, eventId: 1 })]);
    const past = new Date();
    past.setDate(past.getDate() - 5);
    const pastIso = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-${String(past.getDate()).padStart(2, '0')}`;
    api.expensePaymentsList.mockResolvedValue([
      { id: 1, expenseId: 7, amount: 10000, dueOn: '2999-05-01', paidOn: null, note: null, deletedAt: null },
      { id: 2, expenseId: 7, amount: 20000, dueOn: pastIso, paidOn: null, note: null, deletedAt: null },
      { id: 3, expenseId: 7, amount: 30000, dueOn: '2999-03-01', paidOn: null, note: null, deletedAt: null },
      { id: 4, expenseId: 7, amount: 40000, dueOn: '2999-04-01', paidOn: null, note: null, deletedAt: null },
      { id: 5, expenseId: 7, amount: 50000, dueOn: null, paidOn: '2999-01-01', note: null, deletedAt: null },
    ]);
    await context.load();
    context.select(1);
    await store.load();

    const next = store.budget().nextPayments;
    expect(next.map((row) => row.payment.id)).toEqual([2, 3, 4]);
    expect(next[0]?.overdue).toBe(true);
    expect(next[1]?.overdue).toBe(false);
    expect(next[0]?.amountText).toBe('200,00 RON');
  });

  it('expune doar primele trei sarcini deschise din sumar', async () => {
    api.tasksSummary.mockResolvedValue({
      open: 5,
      overdue: 0,
      done: 0,
      dueNext7Days: 2,
      upcoming: [
        taskFixture({ id: 1 }),
        taskFixture({ id: 2 }),
        taskFixture({ id: 3 }),
        taskFixture({ id: 4 }),
      ],
    });
    await context.load();
    context.select(1);
    await store.load();

    expect(store.tasks().next.map((task) => task.id)).toEqual([1, 2, 3]);
  });

  it('golește selecția și resetează starea la selector', async () => {
    await context.load();
    context.select(1);
    await store.load();
    expect(store.eventHeader()).not.toBeNull();

    store.clearSelection();
    expect(context.selectedId()).toBeNull();
    expect(store.eventHeader()).toBeNull();
    expect(store.emptyCards()).toEqual({ guests: true, budget: true, tasks: true });
  });

  it('raportează diferența pozitivă și totalul plicurilor pentru evenimentul selectat', async () => {
    api.giftsSummary.mockResolvedValue({ moneyTotal: 400000, giftsCount: 3 });
    api.expensesTotals.mockResolvedValue({ estimated: 300000, actual: 250000, paid: 100000, remaining: 150000 });
    await context.load();
    context.select(1);
    await store.load();

    const gifts = store.gifts();
    expect(gifts.moneyTotal).toBe(400000);
    expect(gifts.moneyTotalText).toBe('4.000,00 RON');
    expect(gifts.giftsCount).toBe(3);
    expect(gifts.difference).toBe(150000);
    expect(gifts.differenceText).toBe('1.500,00 RON');
    expect(gifts.covered).toBe(true);
    expect(gifts.empty).toBe(false);
    expect(gifts.actualText).toBe('2.500,00 RON');
    expect(gifts.paidText).toBe('1.000,00 RON');
    expect(api.giftsSummary).toHaveBeenCalledWith(1);
  });

  it('raportează diferența negativă pentru cheltuieli peste plicuri', async () => {
    api.giftsSummary.mockResolvedValue({ moneyTotal: 100000, giftsCount: 1 });
    api.expensesTotals.mockResolvedValue({ estimated: 0, actual: 250000, paid: 0, remaining: 250000 });
    await context.load();
    context.select(1);
    await store.load();

    const gifts = store.gifts();
    expect(gifts.difference).toBe(-150000);
    expect(gifts.differenceText).toBe('-1.500,00 RON');
    expect(gifts.covered).toBe(false);
  });

  it(' marchează cardul gol fără cadouri', async () => {
    api.giftsSummary.mockResolvedValue({ moneyTotal: 0, giftsCount: 0 });
    await context.load();
    context.select(1);
    await store.load();

    const gifts = store.gifts();
    expect(gifts.empty).toBe(true);
    expect(gifts.giftsCount).toBe(0);
  });
});

describe('buildGiftsView', () => {
  const totals = (partial: Partial<ExpenseTotals>): ExpenseTotals => ({
    estimated: 0,
    actual: 0,
    paid: 0,
    remaining: 0,
    ...partial,
  });
  const summary = (partial: Partial<GiftSummary>): GiftSummary => ({
    moneyTotal: 0,
    giftsCount: 0,
    ...partial,
  });

  it('formatează diferența pozitivă în moneda dată', () => {
    const view = buildGiftsView(summary({ moneyTotal: 500000, giftsCount: 2 }), totals({ actual: 200000 }), 'EUR');
    expect(view.difference).toBe(300000);
    expect(view.differenceText).toBe('3.000,00 EUR');
    expect(view.covered).toBe(true);
    expect(view.empty).toBe(false);
  });

  it('tratează diferența zero ca acoperită', () => {
    const view = buildGiftsView(summary({ moneyTotal: 200000 }), totals({ actual: 200000 }));
    expect(view.difference).toBe(0);
    expect(view.differenceText).toBe('0,00 RON');
    expect(view.covered).toBe(true);
  });

  it('formatează diferența negativă cu minus', () => {
    const view = buildGiftsView(summary({ moneyTotal: 100000 }), totals({ actual: 400000 }));
    expect(view.difference).toBe(-300000);
    expect(view.differenceText).toBe('-3.000,00 RON');
    expect(view.covered).toBe(false);
  });

  it('preia cheltuielile reale și plătite din totaluri', () => {
    const view = buildGiftsView(summary({ moneyTotal: 0 }), totals({ actual: 123450, paid: 100000 }));
    expect(view.actual).toBe(123450);
    expect(view.paid).toBe(100000);
    expect(view.actualText).toBe('1.234,50 RON');
    expect(view.paidText).toBe('1.000,00 RON');
  });
});