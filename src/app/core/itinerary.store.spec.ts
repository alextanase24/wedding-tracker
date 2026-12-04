import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { ItineraryStore, flagOutOfOrder } from './itinerary.store';
import { ItineraryItem } from './models';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';

interface ApiMock {
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
  itineraryList: ReturnType<typeof vi.fn>;
  itineraryCreate: ReturnType<typeof vi.fn>;
  itineraryUpdate: ReturnType<typeof vi.fn>;
  itinerarySoftDelete: ReturnType<typeof vi.fn>;
  itineraryRestore: ReturnType<typeof vi.fn>;
  itineraryReorder: ReturnType<typeof vi.fn>;
  itinerarySortByTime: ReturnType<typeof vi.fn>;
}

interface ToastMock {
  undo: ReturnType<typeof vi.fn>;
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

/** Creează un punct de program de test. */
function itemFixture(partial: Partial<ItineraryItem> & Pick<ItineraryItem, 'id'>): ItineraryItem {
  return {
    eventId: 1,
    title: `Punct ${partial.id}`,
    startTime: null,
    dayDate: null,
    location: null,
    responsible: null,
    notes: null,
    sortOrder: partial.id,
    deletedAt: null,
    createdAt: '2026-11-30T10:00:00',
    updatedAt: '2026-11-30T10:00:00',
    ...partial,
  };
}

/** Identificatorii punctelor, în ordinea curentă. */
function ids(store: ItineraryStore): number[] {
  return store.items().map((item: ItineraryItem) => item.id);
}

/** Așteaptă microsarcinile acumulate de acțiunile de anulare. */
async function flush(): Promise<void> {
  for (let step: number = 0; step < 5; step += 1) {
    await Promise.resolve();
  }
}

describe('ItineraryStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let context: EventContextService;
  let store: ItineraryStore;

  beforeEach(() => {
    localStorage.clear();
    api = {
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Cununie', date: '2027-09-24', location: null, isEstimated: true },
        { id: 2, name: 'Cununie civilă', date: '2027-09-23', location: null, isEstimated: false },
      ]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
      itineraryList: vi.fn().mockResolvedValue([]),
      itineraryCreate: vi.fn().mockResolvedValue(itemFixture({ id: 99 })),
      itineraryUpdate: vi.fn().mockResolvedValue(itemFixture({ id: 1 })),
      itinerarySoftDelete: vi.fn().mockResolvedValue(undefined),
      itineraryRestore: vi.fn().mockResolvedValue(undefined),
      itineraryReorder: vi
        .fn()
        .mockImplementation((_eventId: number, orderedIds: number[]) =>
          Promise.resolve(orderedIds.map((id: number) => itemFixture({ id }))),
        ),
      itinerarySortByTime: vi.fn().mockResolvedValue([]),
    };
    toast = { undo: vi.fn(), success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
    context = TestBed.inject(EventContextService);
    store = TestBed.inject(ItineraryStore);
  });

  /** Încarcă evenimentele și selectează primul. */
  async function selectFirstEvent(): Promise<void> {
    await context.load();
    context.select(1);
  }

  it('încarcă programul evenimentului selectat și reîncarcă la schimbare', async () => {
    api.itineraryList
      .mockResolvedValueOnce([itemFixture({ id: 1, eventId: 1 })])
      .mockResolvedValueOnce([itemFixture({ id: 7, eventId: 2 })]);
    await selectFirstEvent();
    await store.load();
    expect(api.itineraryList).toHaveBeenLastCalledWith(1);
    expect(ids(store)).toEqual([1]);

    context.select(2);
    await store.load();
    expect(api.itineraryList).toHaveBeenLastCalledWith(2);
    expect(ids(store)).toEqual([7]);
  });

  it('golește lista când nu este selectat niciun eveniment', async () => {
    api.itineraryList.mockResolvedValue([itemFixture({ id: 1 })]);
    await selectFirstEvent();
    await store.load();
    expect(ids(store)).toEqual([1]);

    context.clear();
    await store.load();
    expect(ids(store)).toEqual([]);
    expect(api.itineraryList).toHaveBeenCalledTimes(1);
  });

  it('creează un punct pe evenimentul selectat și reîncarcă', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([itemFixture({ id: 5, startTime: '16:00' })]);
    await store.createItem({ title: 'Cununia', startTime: '16:00' });
    expect(api.itineraryCreate).toHaveBeenCalledWith({
      eventId: 1,
      title: 'Cununia',
      startTime: '16:00',
    });
    expect(api.itineraryList).toHaveBeenCalledWith(1);
    expect(ids(store)).toEqual([5]);
  });

  it('modifică un punct și reîncarcă lista', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([itemFixture({ id: 5, title: 'Nou' })]);
    await store.updateItem(5, { title: 'Nou' });
    expect(api.itineraryUpdate).toHaveBeenCalledWith(5, { title: 'Nou' });
    expect(api.itineraryList).toHaveBeenCalledWith(1);
    expect(store.items()[0]?.title).toBe('Nou');
  });

  it('creează un punct cu ziua dată și reîncarcă', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([itemFixture({ id: 5, dayDate: '2027-09-24' })]);
    await store.createItem({ title: 'Cununia', dayDate: '2027-09-24' });
    expect(api.itineraryCreate).toHaveBeenCalledWith({
      eventId: 1,
      title: 'Cununia',
      dayDate: '2027-09-24',
    });
    expect(ids(store)).toEqual([5]);
  });

  it('expune punctele pe zile și pe cele fără zi, fără a schimba lista completă', async () => {
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1, dayDate: '2027-09-24' }),
      itemFixture({ id: 2, dayDate: '2027-09-23', startTime: '09:00' }),
      itemFixture({ id: 3, dayDate: '2027-09-24', startTime: '10:00' }),
      itemFixture({ id: 4, dayDate: null }),
    ]);
    await selectFirstEvent();
    await store.load();

    expect([...store.dayCounts().entries()]).toEqual([
      ['2027-09-23', 1],
      ['2027-09-24', 2],
    ]);
    expect(store.firstDayDate()).toBe('2027-09-23');
    expect(store.itemsForDay('2027-09-24').map((item) => item.id)).toEqual([1, 3]);
    expect(store.undatedItems().map((item) => item.id)).toEqual([4]);
    expect(ids(store)).toEqual([1, 2, 3, 4]);
  });

  it('reinserază submulțimea vizibilă la pozițiile ei în ordinea completă', async () => {
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1, dayDate: '2027-09-24' }),
      itemFixture({ id: 2, dayDate: '2027-09-23' }),
      itemFixture({ id: 3, dayDate: '2027-09-24', startTime: '10:00' }),
      itemFixture({ id: 4, dayDate: null }),
    ]);
    await selectFirstEvent();
    await store.load();

    await store.reorderVisible([3, 1]);
    expect(api.itineraryReorder).toHaveBeenLastCalledWith(1, [3, 2, 1, 4]);
    expect(ids(store)).toEqual([3, 2, 1, 4]);
  });

  it('aplică optimist noua ordine înainte de răspunsul backendului', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1 }),
      itemFixture({ id: 2 }),
      itemFixture({ id: 3 }),
    ]);
    await store.load();

    let finish: (value: ItineraryItem[]) => void = () => undefined;
    api.itineraryReorder.mockReturnValue(
      new Promise<ItineraryItem[]>((resolve) => {
        finish = resolve;
      }),
    );
    const pending: Promise<void> = store.reorderOptimistic([3, 1, 2]);
    expect(ids(store)).toEqual([3, 1, 2]);
    expect(api.itineraryReorder).toHaveBeenCalledWith(1, [3, 1, 2]);

    finish([itemFixture({ id: 3 }), itemFixture({ id: 1 }), itemFixture({ id: 2 })]);
    await pending;
    expect(ids(store)).toEqual([3, 1, 2]);
  });

  it('revine la ordinea anterioară și afișează eroarea când salvarea eșuează', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1 }),
      itemFixture({ id: 2 }),
      itemFixture({ id: 3 }),
    ]);
    await store.load();

    api.itineraryReorder.mockRejectedValue({ kind: 'database' });
    await store.reorderOptimistic([3, 1, 2]);
    expect(ids(store)).toEqual([1, 2, 3]);
    expect(toast.error).toHaveBeenCalledWith('Eroare internă. Încearcă din nou.');
  });

  it('mută în sus și în jos, fără efect la capetele listei', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1 }),
      itemFixture({ id: 2 }),
      itemFixture({ id: 3 }),
    ]);
    await store.load();

    await store.moveUp(2);
    expect(api.itineraryReorder).toHaveBeenLastCalledWith(1, [2, 1, 3]);
    expect(ids(store)).toEqual([2, 1, 3]);

    api.itineraryReorder.mockClear();
    await store.moveUp(2);
    expect(api.itineraryReorder).not.toHaveBeenCalled();

    await store.moveDown(3);
    expect(api.itineraryReorder).not.toHaveBeenCalled();

    await store.moveDown(1);
    expect(api.itineraryReorder).toHaveBeenLastCalledWith(1, [2, 3, 1]);
    expect(ids(store)).toEqual([2, 3, 1]);
  });

  it('sortează după oră și anulează către ordinea anterioară', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1, startTime: '18:00' }),
      itemFixture({ id: 2, startTime: '10:00' }),
    ]);
    await store.load();
    api.itinerarySortByTime.mockResolvedValue([
      itemFixture({ id: 2, startTime: '10:00' }),
      itemFixture({ id: 1, startTime: '18:00' }),
    ]);

    await store.sortByTime();
    expect(api.itinerarySortByTime).toHaveBeenCalledWith(1);
    expect(ids(store)).toEqual([2, 1]);
    expect(toast.undo).toHaveBeenCalledWith(
      'Programul a fost sortat după oră.',
      expect.any(Function),
    );

    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    expect(api.itineraryReorder).toHaveBeenCalledWith(1, [1, 2]);
  });

  it('șterge și restaurează prin anulare, păstrând poziția', async () => {
    await selectFirstEvent();
    const original: ItineraryItem[] = [
      itemFixture({ id: 1, startTime: '10:00' }),
      itemFixture({ id: 2, startTime: '12:00' }),
      itemFixture({ id: 3, startTime: '14:00' }),
    ];
    api.itineraryList
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce([original[0], original[2]])
      .mockResolvedValueOnce(original);
    await store.load();

    await store.remove(2);
    expect(api.itinerarySoftDelete).toHaveBeenCalledWith(2);
    expect(ids(store)).toEqual([1, 3]);
    expect(toast.undo).toHaveBeenCalledWith(
      'Punctul din program a fost șters.',
      expect.any(Function),
    );

    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await flush();
    expect(api.itineraryRestore).toHaveBeenCalledWith(2);
    expect(ids(store)).toEqual([1, 2, 3]);
  });

  it('marchează orele mai mici decât un punct anterior', () => {
    const rows = flagOutOfOrder([
      itemFixture({ id: 1, startTime: '10:00' }),
      itemFixture({ id: 2, startTime: '09:00' }),
      itemFixture({ id: 3, startTime: '11:00' }),
    ]);
    expect(rows.map((row) => row.outOfOrder)).toEqual([false, true, false]);
  });

  it('nu marchează punctele fără oră și nu le folosește ca reper', () => {
    const rows = flagOutOfOrder([
      itemFixture({ id: 1, startTime: null }),
      itemFixture({ id: 2, startTime: '10:00' }),
      itemFixture({ id: 3, startTime: null }),
      itemFixture({ id: 4, startTime: '09:00' }),
    ]);
    expect(rows.map((row) => row.outOfOrder)).toEqual([false, false, false, true]);
  });

  it('nu marchează orele egale', () => {
    const rows = flagOutOfOrder([
      itemFixture({ id: 1, startTime: '10:00' }),
      itemFixture({ id: 2, startTime: '10:00' }),
    ]);
    expect(rows.map((row) => row.outOfOrder)).toEqual([false, false]);
  });

  it('expune indiciul de ordine pe rândurile din store', async () => {
    await selectFirstEvent();
    api.itineraryList.mockResolvedValue([
      itemFixture({ id: 1, startTime: '18:00' }),
      itemFixture({ id: 2, startTime: '10:00' }),
    ]);
    await store.load();
    expect(store.rows().map((row) => row.outOfOrder)).toEqual([false, true]);
  });
});
