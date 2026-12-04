import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { MenuStore } from './menu.store';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import { MenuSummary, MenuItem, Nomenclature } from './models';

interface ApiMock {
  menuList: ReturnType<typeof vi.fn>;
  menuCreate: ReturnType<typeof vi.fn>;
  menuUpdate: ReturnType<typeof vi.fn>;
  menuDelete: ReturnType<typeof vi.fn>;
  menuRestore: ReturnType<typeof vi.fn>;
  menuSetTags: ReturnType<typeof vi.fn>;
  menuReorder: ReturnType<typeof vi.fn>;
  menuSummary: ReturnType<typeof vi.fn>;
  nomenclatureList: ReturnType<typeof vi.fn>;
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
  invitationsListForGuest: ReturnType<typeof vi.fn>;
}

interface ToastMock {
  undo: ReturnType<typeof vi.fn>;
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

/** Un element de meniu minimal pentru test. */
function item(id: number, patch: Partial<MenuItem> = {}): MenuItem {
  return {
    id,
    eventId: 1,
    section: 'food',
    typeId: 10,
    name: `Element ${id}`,
    description: null,
    appliesTo: 'all',
    qtyPerPersonX100: 150,
    unit: null,
    pricePerPerson: 1000,
    sortOrder: id,
    tagIds: [],
    totalQuantityX100: 300,
    totalCost: 2000,
    deletedAt: null,
    createdAt: '2027-01-01',
    updatedAt: '2027-01-01',
    ...patch,
  };
}

/** Un sumar minimal pentru test. */
function summary(patch: Partial<MenuSummary> = {}): MenuSummary {
  return {
    headcount: { all: 2, adults: 1, children: 1 },
    tagGuestCounts: [],
    totalCost: 2000,
    costPerPerson: 1000,
    coverageWarnings: [],
    ...patch,
  };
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

/** Găsește argumentele ultimei apelări `menu_list`. */
function lastListArgs(api: ApiMock): unknown[] {
  const calls: unknown[][] = api.menuList.mock.calls;
  return calls[calls.length - 1] ?? [];
}

/** Găsește argumentul `basis` al ultimei apelări `menu_summary`. */
function lastBasis(api: ApiMock): unknown {
  const calls: unknown[][] = api.menuSummary.mock.calls;
  return calls[calls.length - 1]?.[1];
}

describe('MenuStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let context: EventContextService;
  let store: MenuStore;

  beforeEach(async () => {
    api = {
      menuList: vi.fn().mockResolvedValue([]),
      menuCreate: vi.fn().mockResolvedValue(item(1)),
      menuUpdate: vi.fn().mockResolvedValue(item(1)),
      menuDelete: vi.fn().mockResolvedValue(undefined),
      menuRestore: vi.fn().mockResolvedValue(undefined),
      menuSetTags: vi.fn().mockResolvedValue(item(1)),
      menuReorder: vi.fn().mockResolvedValue([]),
      menuSummary: vi.fn().mockResolvedValue(summary()),
      nomenclatureList: vi.fn().mockResolvedValue([]),
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Nuntă', date: '2027-09-24', location: null, isEstimated: true },
      ]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
      invitationsListForGuest: vi.fn().mockResolvedValue([]),
    };
    toast = { undo: vi.fn(), success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
    context = TestBed.inject(EventContextService);
    await context.load();
    context.select(1);
    store = TestBed.inject(MenuStore);
  });

  it('încarcă ambele secțiuni și nomenclatoarele evenimentului selectat', async () => {
    api.menuList.mockImplementation((_eventId: number, section: string) =>
      Promise.resolve([item(section === 'food' ? 1 : 2, { section: section === 'food' ? 'food' : 'drink' })]),
    );
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'food_type'
          ? [nom(10, kind, 'Fel principal')]
          : kind === 'drink_type'
            ? [nom(20, kind, 'Vin')]
            : [nom(30, kind, 'Vegetarian')],
      ),
    );
    await store.load();

    expect(api.menuList).toHaveBeenCalledWith(1, 'food');
    expect(api.menuList).toHaveBeenCalledWith(1, 'drink');
    expect(lastListArgs(api)).toEqual([1, 'drink']);
    expect(store.nomenclatures().foodTypes).toHaveLength(1);
    expect(store.nomenclatures().drinkTypes).toHaveLength(1);
    expect(store.nomenclatures().tags).toHaveLength(1);
  });

  it('reîncarcă sumarul după create/update/delete/restore și schimbarea bazei', async () => {
    await context.load();
    context.select(1);
    await store.load();
    const before: number = api.menuSummary.mock.calls.length;

    await store.createItem({ section: 'food', typeId: 10, name: 'Ciorbă' });
    await store.updateItem(1, { name: 'Ciorbă de burtă' });
    await store.setItemTags(1, [30]);
    await store.remove(1);
    await store.restore(1);
    expect(api.menuSummary.mock.calls.length).toBe(before + 5);

    await store.setBasis('not_declined');
    expect(lastBasis(api)).toBe('not_declined');
    expect(store.basis()).toBe('not_declined');
  });

  it('aplică ordinea optimist și revine la eroare', async () => {
    api.menuList.mockResolvedValue([item(1), item(2)]);
    await context.load();
    context.select(1);
    await store.load();

    api.menuList.mockResolvedValue([item(1), item(2)]);
    api.menuReorder.mockResolvedValueOnce([item(2), item(1)]);
    await store.reorderOptimistic([2, 1]);
    expect(store.items().map((row: MenuItem) => row.id)).toEqual([2, 1]);

    api.menuReorder.mockRejectedValueOnce({ kind: 'validation', message: 'x' });
    await store.reorderOptimistic([1, 2]);
    expect(store.items().map((row: MenuItem) => row.id)).toEqual([2, 1]);
    expect(toast.error).toHaveBeenCalled();
  });

  it('mută elementele în sus și în jos prin reordonare', async () => {
    api.menuList.mockResolvedValue([item(1), item(2), item(3)]);
    await context.load();
    context.select(1);
    await store.load();

    api.menuReorder.mockImplementation((_eventId: number, _section: string, ids: number[]) =>
      Promise.resolve(ids.map((id: number) => item(id))),
    );
    await store.moveDown(1);
    expect(store.items().map((row: MenuItem) => row.id)).toEqual([2, 1, 3]);
    await store.moveUp(1);
    expect(store.items().map((row: MenuItem) => row.id)).toEqual([1, 2, 3]);
  });

  it('șterge cu restaurare prin acțiunea de anulare a notificării', async () => {
    await context.load();
    context.select(1);
    await store.load();

    await store.remove(7);
    expect(api.menuDelete).toHaveBeenCalledWith(7);
    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.menuRestore).toHaveBeenCalledWith(7));
  });

  it('nu încarcă nimic fără eveniment selectat', async () => {
    context.clear();
    api.menuList.mockClear();
    await store.load();
    expect(api.menuList).not.toHaveBeenCalled();
    expect(store.items()).toEqual([]);
    expect(store.summary().headcount.all).toBe(0);
  });
});