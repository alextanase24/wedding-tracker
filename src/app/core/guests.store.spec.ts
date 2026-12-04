import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { Guest, GuestFilter, Nomenclature } from './models';
import { GuestsStore } from './guests.store';
import { guestFixture } from '../shared/testing/fixtures';

interface ApiMock {
  guestsList: ReturnType<typeof vi.fn>;
  guestsCreate: ReturnType<typeof vi.fn>;
  guestsUpdate: ReturnType<typeof vi.fn>;
  guestsSoftDelete: ReturnType<typeof vi.fn>;
  guestsRestore: ReturnType<typeof vi.fn>;
  guestsBulkSoftDelete: ReturnType<typeof vi.fn>;
  guestsSetTags: ReturnType<typeof vi.fn>;
  nomenclatureUpdate: ReturnType<typeof vi.fn>;
  nomenclatureSoftDelete: ReturnType<typeof vi.fn>;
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

/** Găsește argumentul `filter` al ultimei apelări `guests_list`. */
function lastFilter(api: ApiMock): GuestFilter {
  const calls: unknown[][] = api.guestsList.mock.calls;
  return calls[calls.length - 1]?.[0] as GuestFilter;
}

describe('GuestsStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let eventContext: EventContextService;
  let store: GuestsStore;

  beforeEach(() => {
    // Selecția persistată nu trebuie să se scurgă între teste.
    localStorage.clear();
    api = {
      guestsList: vi.fn().mockResolvedValue([]),
      guestsCreate: vi.fn().mockResolvedValue(guestFixture({ id: 99 })),
      guestsUpdate: vi.fn().mockResolvedValue(guestFixture({ id: 1 })),
      guestsSoftDelete: vi.fn().mockResolvedValue(undefined),
      guestsRestore: vi.fn().mockResolvedValue(undefined),
      guestsBulkSoftDelete: vi.fn().mockResolvedValue(undefined),
      guestsSetTags: vi.fn().mockResolvedValue([]),
      nomenclatureUpdate: vi.fn().mockResolvedValue(nom(5, 'group', 'Popa')),
      nomenclatureSoftDelete: vi.fn().mockResolvedValue(undefined),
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
    eventContext = TestBed.inject(EventContextService);
    store = TestBed.inject(GuestsStore);
  });

  it('grupează după grupul invitatului, sortat, „Fără grup” la final, plus-one sub invitatul principal', async () => {
    const guests: Guest[] = [
      guestFixture({ id: 10, name: 'Ana', displayName: 'Ana', groupId: 2, groupName: 'Popescu' }),
      guestFixture({ id: 11, name: 'Maria', displayName: 'Maria', groupId: 1, groupName: 'Ionescu' }),
      guestFixture({ id: 12, name: 'Ana +1', displayName: 'Însoțitor Ana', groupId: 2, groupName: 'Popescu', plusOneOf: 10 }),
      guestFixture({ id: 13, name: 'Florin', displayName: 'Florin', groupId: null }),
    ];
    api.guestsList.mockResolvedValue(guests);
    await store.load();

    const groups = store.groupedView();
    expect(groups.map((group) => group.name)).toEqual(['Ionescu', 'Popescu', 'Fără grup']);
    expect(groups[1]?.rows[0]?.plusOnes.map((plus) => plus.id)).toEqual([12]);
  });

  it('trimite eventId din evenimentul selectat și omite filtrul fără selecție', async () => {
    await eventContext.load();
    // Fără eveniment selectat: filtrul omite complet eventId.
    await store.load();
    expect(lastFilter(api)).toEqual({
      eventId: null,
      search: null,
      guestTypeId: null,
      sideId: null,
      invitationStatusId: null,
      dietaryTagId: null,
      sort: 'name',
    });

    eventContext.select(1);
    await store.load();
    expect(api.guestsList.mock.calls.length).toBe(2);
    expect(lastFilter(api).eventId).toBe(1);

    eventContext.select(2);
    await store.load();
    expect(lastFilter(api).eventId).toBe(2);

    eventContext.clear();
    await store.setSearch('popa');
    await store.setGuestTypeFilter(7);
    await store.setSideFilter(8);
    await store.setStatusFilter(3);
    await store.setDietaryTagFilter(11);
    await store.setSort('type');
    expect(lastFilter(api)).toEqual({
      eventId: null,
      search: 'popa',
      guestTypeId: 7,
      sideId: 8,
      invitationStatusId: 3,
      dietaryTagId: 11,
      sort: 'type',
    });
  });

  it('un răspuns vechi de căutare nu suprascrie rezultatele unei cereri mai noi', async () => {
    let resolveOld: (value: Guest[]) => void = () => undefined;
    let resolveNew: (value: Guest[]) => void = () => undefined;
    api.guestsList
      .mockImplementationOnce(
        () =>
          new Promise<Guest[]>((resolve) => {
            resolveOld = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Guest[]>((resolve) => {
            resolveNew = resolve;
          }),
      );

    const oldLoad: Promise<void> = store.setSearch('a');
    const newLoad: Promise<void> = store.setSearch('an');
    await vi.waitFor(() => expect(api.guestsList).toHaveBeenCalledTimes(2));

    resolveNew([guestFixture({ id: 2, name: 'Ana' })]);
    await newLoad;
    resolveOld([guestFixture({ id: 1, name: 'An' })]);
    await oldLoad;

    expect(store.guests().map((item: Guest) => item.id)).toEqual([2]);
    expect(store.loading()).toBe(false);
  });

  it('quick-add folosește evenimentul selectat, filtrul de parte și tipul implicit', async () => {
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(kind === 'guest_type' ? [nom(4, 'guest_type', 'Familie')] : []),
    );
    await eventContext.load();
    eventContext.select(1);
    await store.setSideFilter(8);
    await store.quickAdd('Ion');

    expect(api.guestsCreate).toHaveBeenCalledWith({
      name: 'Ion',
      sideId: 8,
      guestTypeId: 4,
      eventIds: [1],
    });
  });

  it('quick-add nu implică niciun eveniment fără selecție', async () => {
    await eventContext.load();
    eventContext.clear();
    await store.quickAdd('Dan');

    expect(api.guestsCreate).toHaveBeenCalledWith({
      name: 'Dan',
      sideId: null,
      guestTypeId: null,
      eventIds: [],
    });
  });

  it('șterge și restaurează prin acțiunea de anulare a notificării', async () => {
    api.guestsList.mockResolvedValue([guestFixture({ id: 1 }), guestFixture({ id: 2 })]);
    await store.load();

    await store.softDelete([1]);
    expect(api.guestsSoftDelete).toHaveBeenCalledWith(1);
    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.guestsRestore).toHaveBeenCalledWith(1));

    await store.softDelete([1, 2]);
    expect(api.guestsBulkSoftDelete).toHaveBeenCalledWith([1, 2]);
  });

  it('grup: rename/delete prin nomenclator și atribuire în bloc la nivel de store', async () => {
    api.guestsList.mockResolvedValue([guestFixture({ id: 1 }), guestFixture({ id: 2 })]);
    await store.load();

    await store.renameGroup(5, 'Ionescu');
    expect(api.nomenclatureUpdate).toHaveBeenCalledWith(5, { label: 'Ionescu' });

    await store.deleteGroup(5);
    expect(api.nomenclatureSoftDelete).toHaveBeenCalledWith(5);

    await store.bulkAssignGroup([1, 2], 5);
    expect(api.guestsUpdate).toHaveBeenCalledWith(1, { groupId: 5 });
    expect(api.guestsUpdate).toHaveBeenCalledWith(2, { groupId: 5 });

    await store.bulkUpdateType([1, 2], 7);
    expect(api.guestsUpdate).toHaveBeenCalledWith(1, { guestTypeId: 7 });

    await store.bulkUpdateSide([1, 2], 8);
    expect(api.guestsUpdate).toHaveBeenCalledWith(2, { sideId: 8 });
  });

  it('salvează restricțiile alimentare la editare și le trimite pe filtru', async () => {
    api.guestsList.mockResolvedValue([guestFixture({ id: 1, dietaryTagIds: [3, 4] })]);
    await store.load();

    await store.setGuestDietaryTags(1, [3]);
    expect(api.guestsSetTags).toHaveBeenCalledWith(1, [3]);
    expect(lastFilter(api).dietaryTagId).toBeNull();

    await store.setDietaryTagFilter(4);
    expect(lastFilter(api).dietaryTagId).toBe(4);
  });

  it('înlocuiește restricțiile în bloc pentru fiecare invitat selectat', async () => {
    api.guestsList.mockResolvedValue([guestFixture({ id: 1 }), guestFixture({ id: 2 })]);
    await store.load();

    await store.bulkSetDietaryTags([1, 2], [5, 6]);
    expect(api.guestsSetTags).toHaveBeenCalledWith(1, [5, 6]);
    expect(api.guestsSetTags).toHaveBeenCalledWith(2, [5, 6]);
    expect(api.guestsSetTags).toHaveBeenCalledTimes(2);
  });

  it('mapează erorile de backend în mesaje românești', async () => {
    api.guestsList.mockRejectedValue({ kind: 'not_found', message: 'x' });
    await store.load();
    expect(store.error()).toBe('Elementul cerut nu a fost găsit.');
  });
});