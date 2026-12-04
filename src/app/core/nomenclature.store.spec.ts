import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { GuestsStore } from './guests.store';
import { InvitationsStore } from './invitations.store';
import { Nomenclature } from './models';
import { NomenclatureStore } from './nomenclature.store';
import { ToastService } from './services/toast.service';

interface ApiMock {
  nomenclatureList: ReturnType<typeof vi.fn>;
  nomenclatureCreate: ReturnType<typeof vi.fn>;
  nomenclatureUpdate: ReturnType<typeof vi.fn>;
  nomenclatureSoftDelete: ReturnType<typeof vi.fn>;
  nomenclatureMove: ReturnType<typeof vi.fn>;
  nomenclatureReorder: ReturnType<typeof vi.fn>;
  nomenclatureReassignDelete: ReturnType<typeof vi.fn>;
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
  householdsList: ReturnType<typeof vi.fn>;
  guestsList: ReturnType<typeof vi.fn>;
  invitationsListForGuest: ReturnType<typeof vi.fn>;
}

/** Creează o valoare de nomenclator de test. */
function nom(
  id: number,
  kind: string,
  label: string,
  overrides: Partial<Nomenclature> = {},
): Nomenclature {
  return {
    id,
    kind,
    code: `code_${id}`,
    label,
    color: null,
    sortOrder: id,
    isSystem: true,
    deletedAt: null,
    usageCount: 0,
    ...overrides,
  };
}

/** Numărul de cereri `nomenclature_list` făcute pentru tipul dat. */
function listCallsFor(api: ApiMock, kind: string): number {
  const calls: unknown[][] = api.nomenclatureList.mock.calls;
  return calls.filter((call: unknown[]) => call[0] === kind).length;
}

describe('NomenclatureStore', () => {
  let api: ApiMock;
  let toast: { undo: ReturnType<typeof vi.fn>; success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let store: NomenclatureStore;

  beforeEach(() => {
    localStorage.clear();
    api = {
      nomenclatureList: vi.fn().mockResolvedValue([]),
      nomenclatureCreate: vi.fn().mockResolvedValue(nom(10, 'guest_type', 'Nou')),
      nomenclatureUpdate: vi.fn().mockResolvedValue(nom(1, 'guest_type', 'Nou')),
      nomenclatureSoftDelete: vi.fn().mockResolvedValue(undefined),
      nomenclatureMove: vi.fn().mockResolvedValue(undefined),
      nomenclatureReorder: vi.fn().mockResolvedValue([]),
      nomenclatureReassignDelete: vi.fn().mockResolvedValue(undefined),
      eventsList: vi.fn().mockResolvedValue([]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
      householdsList: vi.fn().mockResolvedValue([]),
      guestsList: vi.fn().mockResolvedValue([]),
      invitationsListForGuest: vi.fn().mockResolvedValue([]),
    };
    toast = { undo: vi.fn(), success: vi.fn(), error: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
    store = TestBed.inject(NomenclatureStore);
  });

  it('încarcă valorile unui singur tip', async () => {
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(kind === 'guest_type' ? [nom(1, 'guest_type', 'Familie')] : []),
    );

    await store.load('guest_type');

    expect(store.values('guest_type')().map((row: Nomenclature) => row.label)).toEqual(['Familie']);
    expect(store.values('side')()).toEqual([]);
    expect(store.loading()).toBe(false);
  });

  it('încarcă toate tipurile din registru', async () => {
    await store.loadAll();

    expect(api.nomenclatureList.mock.calls.length).toBe(14);
    expect(store.byKind()['drink_type']).toEqual([]);
  });

  it('creează cu codul dedus din etichetă și sufix la coliziune', async () => {
    api.nomenclatureList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === 'guest_type' ? [nom(1, 'guest_type', 'Familie', { code: 'familie' })] : [],
      ),
    );
    await store.load('guest_type');

    const created: boolean = await store.create('guest_type', { label: '  Familie  ' });

    expect(created).toBe(true);
    expect(api.nomenclatureCreate).toHaveBeenCalledWith({
      kind: 'guest_type',
      code: 'familie_2',
      label: 'Familie',
      color: null,
    });
  });

  it('transmite patch-ul mai departe, iar respingerea de sistem devine mesaj', async () => {
    api.nomenclatureList.mockResolvedValue([nom(1, 'guest_type', 'Familie')]);
    await store.load('guest_type');
    api.nomenclatureUpdate.mockRejectedValue({ kind: 'system_row', message: 'x' });

    const updated: boolean = await store.update(1, { label: ' Prieteni ', color: '#fff' });

    expect(api.nomenclatureUpdate).toHaveBeenCalledWith(1, { label: 'Prieteni', color: '#fff' });
    expect(updated).toBe(false);
    expect(store.error()).toBe('Elementul este implicit și nu poate fi modificat.');
  });

  it('mutarea recitește tipul atins, în noua ordine', async () => {
    api.nomenclatureList
      .mockResolvedValueOnce([nom(1, 'side', 'Mireasă'), nom(2, 'side', 'Mire')])
      .mockResolvedValue([nom(2, 'side', 'Mire'), nom(1, 'side', 'Mireasă')]);
    await store.load('side');

    const moved: boolean = await store.move(2, 'up');

    expect(moved).toBe(true);
    expect(api.nomenclatureMove).toHaveBeenCalledWith(2, 'up');
    expect(store.values('side')().map((row: Nomenclature) => row.id)).toEqual([2, 1]);
  });

  it('aplică optimist noua ordine înainte de răspunsul backendului', async () => {
    api.nomenclatureList.mockResolvedValue([
      nom(1, 'side', 'Mireasă'),
      nom(2, 'side', 'Mire'),
      nom(3, 'side', 'Familie'),
    ]);
    await store.load('side');

    let finish: (value: Nomenclature[]) => void = () => undefined;
    api.nomenclatureReorder.mockReturnValue(
      new Promise<Nomenclature[]>((resolve) => {
        finish = resolve;
      }),
    );
    const pending: Promise<boolean> = store.reorderOptimistic('side', [3, 1, 2]);

    expect(store.values('side')().map((row: Nomenclature) => row.id)).toEqual([3, 1, 2]);
    expect(api.nomenclatureReorder).toHaveBeenCalledWith('side', [3, 1, 2]);

    finish([nom(3, 'side', 'Familie'), nom(1, 'side', 'Mireasă'), nom(2, 'side', 'Mire')]);
    await pending;
    expect(store.values('side')().map((row: Nomenclature) => row.id)).toEqual([3, 1, 2]);
  });

  it('revine la ordinea anterioară și afișează eroarea când salvarea eșuează', async () => {
    api.nomenclatureList.mockResolvedValue([
      nom(1, 'side', 'Mireasă'),
      nom(2, 'side', 'Mire'),
      nom(3, 'side', 'Familie'),
    ]);
    await store.load('side');
    api.nomenclatureReorder.mockRejectedValue({ kind: 'database' });

    const reordered: boolean = await store.reorderOptimistic('side', [3, 1, 2]);

    expect(reordered).toBe(false);
    expect(store.values('side')().map((row: Nomenclature) => row.id)).toEqual([1, 2, 3]);
    expect(toast.error).toHaveBeenCalledWith('Ordinea nu a putut fi salvată. Încearcă din nou.');
  });

  it('trimite backendului exact identificatorii primiți', async () => {
    api.nomenclatureList.mockResolvedValue([nom(1, 'side', 'Mireasă'), nom(2, 'side', 'Mire')]);
    await store.load('side');
    api.nomenclatureReorder.mockResolvedValue([nom(2, 'side', 'Mire'), nom(1, 'side', 'Mireasă')]);

    await store.reorderOptimistic('side', [2, 1]);

    expect(api.nomenclatureReorder).toHaveBeenCalledWith('side', [2, 1]);
  });

  it('șterge o valoare fără utilizări și o scoate din listă', async () => {
    api.nomenclatureList
      .mockResolvedValueOnce([nom(1, 'guest_type', 'Familie'), nom(2, 'guest_type', 'Prieteni')])
      .mockResolvedValue([nom(2, 'guest_type', 'Prieteni')]);
    await store.load('guest_type');

    const removed: boolean = await store.remove(1);

    expect(removed).toBe(true);
    expect(api.nomenclatureSoftDelete).toHaveBeenCalledWith(1);
    expect(store.values('guest_type')().map((row: Nomenclature) => row.id)).toEqual([2]);
  });

  it('reasignează și șterge prin comanda dedicată', async () => {
    api.nomenclatureList.mockResolvedValue([nom(1, 'guest_type', 'Familie')]);
    await store.load('guest_type');

    const done: boolean = await store.reassignAndDelete(1, 2);

    expect(done).toBe(true);
    expect(api.nomenclatureReassignDelete).toHaveBeenCalledWith(1, 2);
  });

  it('crește revizia și recitește doar tipul atins', async () => {
    api.nomenclatureList.mockResolvedValue([nom(1, 'guest_type', 'Familie')]);
    await store.load('guest_type');
    const before: number = listCallsFor(api, 'guest_type');
    const otherBefore: number = listCallsFor(api, 'side');
    expect(store.revision()).toBe(0);

    await store.update(1, { label: 'Prieteni' });

    expect(store.revision()).toBe(1);
    expect(listCallsFor(api, 'guest_type')).toBe(before + 1);
    expect(listCallsFor(api, 'side')).toBe(otherBefore);
  });

  it('mapează erorile de backend în mesaje românești și nu crește revizia', async () => {
    api.nomenclatureList.mockResolvedValue([]);
    await store.load('guest_type');
    api.nomenclatureCreate.mockRejectedValue({ kind: 'in_use', message: 'x', count: 3 });

    const created: boolean = await store.create('guest_type', { label: 'Familie' });

    expect(created).toBe(false);
    expect(store.error()).toBe('Elementul este folosit de 3 înregistrări și nu poate fi șters.');
    expect(store.revision()).toBe(0);
    store.clearError();
    expect(store.error()).toBeNull();
  });

  it('consumatorii reîncarcă nomenclatoarele după creșterea reviziei', async () => {
    const guests: GuestsStore = TestBed.inject(GuestsStore);
    const invitations: InvitationsStore = TestBed.inject(InvitationsStore);
    await guests.load();
    await invitations.load();
    // Prima rulare a efectelor este ignorată, ca la pornire.
    TestBed.tick();
    expect(listCallsFor(api, 'side')).toBe(1);
    const sidesBefore: number = listCallsFor(api, 'side');
    const channelsBefore: number = listCallsFor(api, 'invitation_channel');

    await store.create('guest_type', { label: 'Familie' });
    TestBed.tick();

    await vi.waitFor(() => expect(listCallsFor(api, 'side')).toBe(sidesBefore + 1));
    TestBed.tick();
    expect(listCallsFor(api, 'side')).toBe(sidesBefore + 1);
    expect(listCallsFor(api, 'invitation_channel')).toBe(channelsBefore + 1);
  });
});
