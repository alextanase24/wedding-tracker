import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { GiftsStore } from './gifts.store';
import { CurrencyService } from './currency.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { Gift, GiftFilter, GiftSummary, Nomenclature } from './models';
import { giftFixture } from '../shared/testing/fixtures';

interface ApiMock {
  giftsList: ReturnType<typeof vi.fn>;
  giftsSummary: ReturnType<typeof vi.fn>;
  giftsCreate: ReturnType<typeof vi.fn>;
  giftsUpdate: ReturnType<typeof vi.fn>;
  giftsSoftDelete: ReturnType<typeof vi.fn>;
  giftsRestore: ReturnType<typeof vi.fn>;
  giftsBulkSoftDelete: ReturnType<typeof vi.fn>;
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
function nom(id: number, code: string, label: string): Nomenclature {
  return {
    id,
    kind: 'gift_type',
    code,
    label,
    color: null,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
  };
}

/** Găsește argumentul `filter` al ultimei apelări `gifts_list`. */
function lastFilter(api: ApiMock): GiftFilter {
  const calls: unknown[][] = api.giftsList.mock.calls;
  return calls[calls.length - 1]?.[0] as GiftFilter;
}

/** Sumarul gol folosit de mock. */
function emptySummary(): GiftSummary {
  return { moneyTotal: 0, giftsCount: 0 };
}

describe('GiftsStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let context: EventContextService;
  let store: GiftsStore;

  beforeEach(() => {
    localStorage.clear();
    api = {
      giftsList: vi.fn().mockResolvedValue([]),
      giftsSummary: vi.fn().mockResolvedValue(emptySummary()),
      giftsCreate: vi.fn().mockResolvedValue(giftFixture({ id: 99 })),
      giftsUpdate: vi.fn().mockResolvedValue(giftFixture({ id: 1 })),
      giftsSoftDelete: vi.fn().mockResolvedValue(undefined),
      giftsRestore: vi.fn().mockResolvedValue(undefined),
      giftsBulkSoftDelete: vi.fn().mockResolvedValue(undefined),
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Cununie', date: '2027-09-24', location: null, isEstimated: true },
        { id: 2, name: 'Nuntă', date: '2028-09-23', location: null, isEstimated: true },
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
    store = TestBed.inject(GiftsStore);
    TestBed.inject(CurrencyService);
  });

  it('trimite filtrele curente către listare și sumar', async () => {
    await store.setSearch('flori');
    await store.setTypeFilter(3);
    await store.setSort('amount');

    expect(lastFilter(api)).toEqual({
      eventId: null,
      search: 'flori',
      giftTypeId: 3,
      sort: 'amount',
    });
    expect(api.giftsSummary).toHaveBeenCalledWith(null);
  });

  it('adaugă evenimentul selectat la filtru, iar fără selecție renunță la el', async () => {
    await context.load();
    context.select(2);
    await store.load();
    expect(lastFilter(api).eventId).toBe(2);
    expect(api.giftsSummary).toHaveBeenCalledWith(2);

    context.clear();
    await store.load();
    expect(lastFilter(api).eventId).toBeNull();
    expect(api.giftsSummary).toHaveBeenCalledWith(null);
  });

  it('grupează cadourile pe evenimente, cu grupul General la final', async () => {
    api.giftsList.mockResolvedValue([
      giftFixture({ id: 1, eventId: 2, giverName: 'Ana' }),
      giftFixture({ id: 2, eventId: null, giverName: 'Maria' }),
      giftFixture({ id: 3, eventId: 1, giverName: 'Ion' }),
    ]);
    await store.load();

    const groups = store.groupedView();
    expect(groups.map((group) => group.name)).toEqual(['Cununie', 'Nuntă', 'General']);
    expect(groups[0]?.rows.map((row) => row.gift.id)).toEqual([3]);
    expect(groups[1]?.rows.map((row) => row.gift.id)).toEqual([1]);
    expect(groups[2]?.rows.map((row) => row.gift.id)).toEqual([2]);
  });

  it('șterge și restaurează prin acțiunea de anulare a notificării', async () => {
    api.giftsList.mockResolvedValue([giftFixture({ id: 1 }), giftFixture({ id: 2 })]);
    await store.load();

    await store.softDelete([1]);
    expect(api.giftsSoftDelete).toHaveBeenCalledWith(1);
    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.giftsRestore).toHaveBeenCalledWith(1));

    await store.softDelete([1, 2]);
    expect(api.giftsBulkSoftDelete).toHaveBeenCalledWith([1, 2]);
  });

  it('reîncarcă totalurile după o mutare, cu suma formatată', async () => {
    const summary: GiftSummary = {
      moneyTotal: 250000,
      giftsCount: 4,
    };
    api.giftsSummary.mockResolvedValue(summary);
    await store.load();

    await store.createGift({ giftTypeId: 1, giverName: 'Ana', amount: 1000 });
    expect(api.giftsCreate).toHaveBeenCalled();
    expect(store.totalsView().moneyTotalText).toBe('2.500,00 RON');
    expect(store.totalsView().giftsCount).toBe(4);
    expect(api.giftsSummary).toHaveBeenCalledTimes(2);
  });

  it('măsoară erorile de backend în mesaje românești', async () => {
    api.giftsList.mockRejectedValue({ kind: 'not_found', message: 'x' });
    await store.load();
    expect(store.error()).toBe('Elementul cerut nu a fost găsit.');
  });
});