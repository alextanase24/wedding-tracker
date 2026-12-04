import { TestBed } from '@angular/core/testing';

import { ApiService } from './api.service';
import { EventContextService } from './services/event-context.service';
import { ToastService } from './services/toast.service';
import {
  SeatChange,
  SeatingGuest,
  SeatingSummary,
  SeatingTable,
} from './models';
import { SeatingSegment, SeatingStore } from './seating.store';
import { I18nService } from './i18n/i18n.service';
import { SeatingDragPayload, SeatingDropTarget } from '../shared/util/seating-drop.util';
import { autoArrangePositions } from '../shared/util/plan-arrange.util';

interface ApiMock {
  seatingTablesList: ReturnType<typeof vi.fn>;
  seatingGuests: ReturnType<typeof vi.fn>;
  seatingSummary: ReturnType<typeof vi.fn>;
  seatingMove: ReturnType<typeof vi.fn>;
  seatingUnseat: ReturnType<typeof vi.fn>;
  seatingSeatFirstFree: ReturnType<typeof vi.fn>;
  seatingSeatGroup: ReturnType<typeof vi.fn>;
  seatingApply: ReturnType<typeof vi.fn>;
  seatingLayoutSides: ReturnType<typeof vi.fn>;
  seatingSetSeatPosition: ReturnType<typeof vi.fn>;
  seatingResetLayout: ReturnType<typeof vi.fn>;
  seatingSetTablePosition: ReturnType<typeof vi.fn>;
  seatingTablesCreate: ReturnType<typeof vi.fn>;
  seatingDuplicateTable: ReturnType<typeof vi.fn>;
  seatingTablesDelete: ReturnType<typeof vi.fn>;
  seatingTablesRestore: ReturnType<typeof vi.fn>;
  eventsList: ReturnType<typeof vi.fn>;
  settingsGet: ReturnType<typeof vi.fn>;
  settingsSet: ReturnType<typeof vi.fn>;
}

interface ToastMock {
  undo: ReturnType<typeof vi.fn>;
  info: ReturnType<typeof vi.fn>;
  success: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

/** Construiește un invitat de așezare de test. */
function guestFixture(partial: Partial<SeatingGuest> & Pick<SeatingGuest, 'id'>): SeatingGuest {
  return {
    displayName: `Invitat ${partial.id}`,
    isChild: false,
    plusOneOf: null,
    groupId: null,
    groupName: null,
    sideId: null,
    statusCode: 'confirmed',
    assignment: null,
    ...partial,
  };
}

/** Construiește o masă de test. */
function tableFixture(partial: Partial<SeatingTable> & Pick<SeatingTable, 'id'>): SeatingTable {
  return {
    eventId: 1,
    name: `Masa ${partial.id}`,
    shape: 'round',
    seats: 10,
    seatGap: 3,
    sortOrder: partial.id,
    deletedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    seatedCount: 0,
    sides: [],
    groups: [],
    declinedSeated: 0,
    layout: null,
    posX: 12,
    posY: 12,
    rotation: 0,
    ...partial,
  };
}

/** Construiește un sumar de așezare de test. */
function summaryFixture(partial: Partial<SeatingSummary>): SeatingSummary {
  return {
    tablesCount: 1,
    seatsTotal: 10,
    seated: 0,
    unseated: 0,
    freeSeats: 10,
    occupancyPercent: 0,
    missingSeats: 0,
    declinedSeated: 0,
    ...partial,
  };
}

describe('SeatingStore', () => {
  let api: ApiMock;
  let toast: ToastMock;
  let eventContext: EventContextService;
  let store: SeatingStore;

  beforeEach(() => {
    localStorage.clear();
    api = {
      seatingTablesList: vi.fn().mockResolvedValue([]),
      seatingGuests: vi.fn().mockResolvedValue([]),
      seatingSummary: vi.fn().mockResolvedValue(summaryFixture({})),
      seatingMove: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
      seatingUnseat: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
      seatingSeatFirstFree: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
      seatingSeatGroup: vi.fn().mockResolvedValue({ seated: 0, notFit: 0, changes: [] }),
      seatingApply: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
      seatingLayoutSides: vi.fn().mockResolvedValue(tableFixture({ id: 3 })),
      seatingSetSeatPosition: vi.fn().mockResolvedValue(tableFixture({ id: 3 })),
      seatingResetLayout: vi.fn().mockResolvedValue(tableFixture({ id: 3 })),
      seatingSetTablePosition: vi.fn().mockResolvedValue(tableFixture({ id: 3 })),
      seatingTablesCreate: vi.fn().mockResolvedValue(tableFixture({ id: 9 })),
      seatingDuplicateTable: vi.fn().mockResolvedValue(tableFixture({ id: 9 })),
      seatingTablesDelete: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
      seatingTablesRestore: vi.fn().mockResolvedValue({ changes: [], skipped: 0 }),
      eventsList: vi.fn().mockResolvedValue([
        { id: 1, name: 'Nuntă', date: null, location: null, isEstimated: true },
      ]),
      settingsGet: vi.fn().mockResolvedValue(null),
      settingsSet: vi.fn().mockResolvedValue(undefined),
    };
    toast = {
      undo: vi.fn(),
      info: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    });
    eventContext = TestBed.inject(EventContextService);
    store = TestBed.inject(SeatingStore);
  });

  it('fără eveniment concret expune starea goală și nu apelează backend-ul', async () => {
    await store.load();
    expect(store.empty()).toBe(true);
    expect(api.seatingTablesList).not.toHaveBeenCalled();
    expect(store.counterLabel()).toBe('0 neașezați din 0');
  });

  it('încarcă mesele, invitații și sumarul evenimentului selectat', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 1 })]);
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1 })]);
    api.seatingSummary.mockResolvedValue(summaryFixture({ seated: 1, unseated: 0 }));
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    expect(store.empty()).toBe(false);
    expect(store.tables().map((table: SeatingTable) => table.id)).toEqual([1]);
    expect(store.summary()?.seated).toBe(1);
    expect(api.seatingSummary).toHaveBeenCalledWith(1);
  });

  it('reîmprospătează sumarul după fiecare modificare', async () => {
    await eventContext.load();
    eventContext.select(1);
    await store.load();
    const before: number = api.seatingSummary.mock.calls.length;

    await store.createTable({ eventId: 1, shape: 'round', seats: 10 });
    expect(api.seatingTablesCreate).toHaveBeenCalled();
    expect(api.seatingSummary.mock.calls.length).toBeGreaterThan(before);
  });

  it('mută optimist și afișează anularea cu modificări inverse și săriți', async () => {
    const changes: SeatChange[] = [
      { guestId: 1, from: { tableId: 1, seatIndex: 0 }, to: { tableId: 2, seatIndex: 3 } },
    ];
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1 })]);
    api.seatingMove.mockResolvedValue({ changes, skipped: 2 });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await store.move(1, 2, 3);
    const detail: string = toast.undo.mock.calls[0]?.[0] as string;
    expect(detail).toContain('2');

    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.seatingApply).toHaveBeenCalled());
    const applied: SeatChange[] = api.seatingApply.mock.calls[0]?.[1] as SeatChange[];
    expect(applied).toEqual([
      { guestId: 1, from: { tableId: 2, seatIndex: 3 }, to: { tableId: 1, seatIndex: 0 } },
    ]);
  });

  it('rollback la eroare de backend și propagă eroarea către apelant', async () => {
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1, assignment: null })]);
    api.seatingMove.mockRejectedValue({ kind: 'validation', message: 'x' });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await expect(store.move(1, 2, 3)).rejects.toBeTruthy();
    expect(store.allGuests()[0]?.assignment).toBeNull();
    expect(toast.undo).not.toHaveBeenCalled();
  });

  it('filtrează pe segment, căutare și afișează contorul fără refuzați', async () => {
    api.seatingGuests.mockResolvedValue([
      guestFixture({ id: 1, displayName: 'Ana', assignment: null }),
      guestFixture({ id: 2, displayName: 'Maria', assignment: { tableId: 1, tableName: 'Masa 1', seatIndex: 0 } }),
      guestFixture({ id: 3, displayName: 'Ion', statusCode: 'declined', assignment: null }),
    ]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    expect(store.totalCount()).toBe(2);
    expect(store.unseatedCount()).toBe(1);
    expect(store.counterLabel()).toBe('1 neașezați din 2');

    store.setSegment('unseated' satisfies SeatingSegment);
    expect(store.guests().map((guest: SeatingGuest) => guest.id)).toEqual([1]);

    store.setSegment('all');
    store.setSearch('maria');
    expect(store.guests().map((guest: SeatingGuest) => guest.id)).toEqual([2]);
  });

  it('așază în primul loc liber cu argumentele corecte', async () => {
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await store.seatFirstFree(7, 3);
    expect(api.seatingSeatFirstFree).toHaveBeenCalledWith(1, 7, 3);
    expect(toast.undo).toHaveBeenCalled();
  });

  it('așază un grup și raportează așezați / nu au încăput', async () => {
    api.seatingSeatGroup.mockResolvedValue({ seated: 3, notFit: 1, changes: [] });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await store.seatGroup(5, 2);
    expect(api.seatingSeatGroup).toHaveBeenCalledWith(1, 5, 2);
    const detail: string = toast.info.mock.calls[0]?.[0] as string;
    expect(detail).toBe('3 așezați, 1 nu au încăpuit');
  });

  const PAYLOAD: SeatingDragPayload = { guestId: 1 };

  it('drop pe loc liber → move, anunță „așezat la Masa 3, loc 4”', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, seats: 10 })]);
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1, displayName: 'Ana' })]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const ok: boolean = await store.dropOn({ kind: 'seat', tableId: 3, seatIndex: 3 }, PAYLOAD);
    expect(ok).toBe(true);
    expect(api.seatingMove).toHaveBeenCalledWith(1, 1, 3, 3);
    expect(store.announcement()).toBe('Ana așezat la Masa 3, loc 4');
  });

  it('drop pe loc ocupat → tot move (swap/replace la backend)', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, seats: 10 })]);
    api.seatingGuests.mockResolvedValue([
      guestFixture({ id: 1, displayName: 'Ana' }),
      guestFixture({ id: 2, displayName: 'Ion', assignment: { tableId: 3, tableName: 'Masa 3', seatIndex: 1 } }),
    ]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await store.dropOn({ kind: 'seat', tableId: 3, seatIndex: 1 }, PAYLOAD);
    expect(api.seatingMove).toHaveBeenCalledWith(1, 1, 3, 1);
  });

  it('drop pe card → first_free, anunță așezarea', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, seats: 10 })]);
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1, displayName: 'Ana' })]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const ok: boolean = await store.dropOn({ kind: 'table_card', tableId: 3 }, PAYLOAD);
    expect(ok).toBe(true);
    expect(api.seatingSeatFirstFree).toHaveBeenCalledWith(1, 1, 3);
    expect(store.announcement()).toBe('Ana așezat la Masa 3');
  });

  it('drop pe panoul invitaților → unseat, anunță scoaterea', async () => {
    api.seatingGuests.mockResolvedValue([
      guestFixture({ id: 1, displayName: 'Ana', assignment: { tableId: 3, tableName: 'Masa 3', seatIndex: 0 } }),
    ]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const ok: boolean = await store.dropOn({ kind: 'guest_panel' }, PAYLOAD);
    expect(ok).toBe(true);
    expect(api.seatingUnseat).toHaveBeenCalledWith(1, 1);
    expect(store.announcement()).toBe('Ana scos de la masă');
  });

  it('drop pe masă plină → eroare, fără apel de așezare', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, seats: 2 })]);
    api.seatingGuests.mockResolvedValue([
      guestFixture({ id: 1, assignment: { tableId: 3, tableName: 'Masa 3', seatIndex: 0 } }),
      guestFixture({ id: 2, assignment: { tableId: 3, tableName: 'Masa 3', seatIndex: 1 } }),
    ]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const ok: boolean = await store.dropOn({ kind: 'table_card', tableId: 3 }, PAYLOAD);
    expect(ok).toBe(false);
    expect(api.seatingSeatFirstFree).not.toHaveBeenCalled();
    const detail: string = toast.error.mock.calls[0]?.[0] as string;
    expect(detail).toContain('Masa 3');
  });

  it('rollback la eroare pe fiecare tip de țintă', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, seats: 10 })]);
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1, assignment: null })]);
    api.seatingMove.mockRejectedValue({ kind: 'validation', message: 'x' });
    api.seatingUnseat.mockRejectedValue({ kind: 'validation', message: 'x' });
    api.seatingSeatFirstFree.mockRejectedValue({ kind: 'validation', message: 'x' });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await expect(store.dropOn({ kind: 'seat', tableId: 3, seatIndex: 0 }, PAYLOAD)).rejects.toBeTruthy();
    expect(store.allGuests()[0]?.assignment).toBeNull();

    await expect(store.dropOn({ kind: 'table_card', tableId: 3 }, PAYLOAD)).rejects.toBeTruthy();
    expect(store.allGuests()[0]?.assignment).toBeNull();

    api.seatingGuests.mockResolvedValue([
      guestFixture({ id: 1, assignment: { tableId: 3, tableName: 'Masa 3', seatIndex: 0 } }),
    ]);
    await store.load();
    await expect(store.dropOn({ kind: 'guest_panel' }, PAYLOAD)).rejects.toBeTruthy();
    expect(store.allGuests()[0]?.assignment).toEqual({ tableId: 3, tableName: 'Masa 3', seatIndex: 0 });
  });

  it('drop invalid → no-op, fără apel de backend', async () => {
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const invalid: SeatingDropTarget = { kind: 'nope' } as unknown as SeatingDropTarget;
    const ok: boolean = await store.dropOn(invalid, PAYLOAD);
    expect(ok).toBe(false);
    expect(api.seatingMove).not.toHaveBeenCalled();
    expect(api.seatingSeatFirstFree).not.toHaveBeenCalled();
  });

  it('anunțul respectă limba engleză', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, name: 'Table 3', seats: 10 })]);
    api.seatingGuests.mockResolvedValue([guestFixture({ id: 1, displayName: 'Ana' })]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    TestBed.inject(I18nService).setLang('en');
    await store.dropOn({ kind: 'seat', tableId: 3, seatIndex: 0 }, PAYLOAD);
    expect(store.announcement()).toBe('Ana seated at Table 3, seat 1');
  });

  it('setSides trimite părțile și actualizează optimist layout-ul', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3, shape: 'square', seats: 10 })]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const pending: Promise<void> = store.setSides(3, [3, 2, 3, 2]);
    expect(store.tables()[0]?.layout).toEqual({ sides: [3, 2, 3, 2], positions: null });
    await pending;
    expect(api.seatingLayoutSides).toHaveBeenCalledWith(1, 3, [3, 2, 3, 2]);
  });

  it('moveSeat trimite poziția și păstrează părțile', async () => {
    api.seatingTablesList.mockResolvedValue([
      tableFixture({ id: 3, shape: 'rectangle', layout: { sides: [5, 5], positions: null } }),
    ]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const pending: Promise<void> = store.moveSeat(3, 2, 40, 60);
    expect(store.tables()[0]?.layout).toEqual({
      sides: [5, 5],
      positions: [{ seatIndex: 2, x: 40, y: 60 }],
    });
    await pending;
    expect(api.seatingSetSeatPosition).toHaveBeenCalledWith(1, 3, 2, 40, 60);
  });

  it('resetLayout golește pozițiile și păstrează părțile', async () => {
    api.seatingTablesList.mockResolvedValue([
      tableFixture({
        id: 3,
        shape: 'square',
        layout: { sides: [3, 2, 3, 2], positions: [{ seatIndex: 1, x: 10, y: 20 }] },
      }),
    ]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const pending: Promise<void> = store.resetLayout(3);
    expect(store.tables()[0]?.layout).toEqual({ sides: [3, 2, 3, 2], positions: null });
    await pending;
    expect(api.seatingResetLayout).toHaveBeenCalledWith(1, 3);
  });

  it('rollback la eroare pe setSides și moveSeat', async () => {
    api.seatingTablesList.mockResolvedValue([
      tableFixture({ id: 3, shape: 'square', layout: { sides: [3, 2, 3, 2], positions: null } }),
    ]);
    api.seatingLayoutSides.mockRejectedValue({ kind: 'validation', message: 'x' });
    api.seatingSetSeatPosition.mockRejectedValue({ kind: 'validation', message: 'x' });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await expect(store.setSides(3, [1, 1, 1, 1])).rejects.toBeTruthy();
    expect(store.tables()[0]?.layout?.sides).toEqual([3, 2, 3, 2]);

    await expect(store.moveSeat(3, 0, 5, 5)).rejects.toBeTruthy();
    expect(store.tables()[0]?.layout?.positions).toBeNull();
  });

  it('setTablePosition actualizează optimist poziția mesei', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3 })]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const pending: Promise<void> = store.setTablePosition(3, 40, 60, 45);
    expect(store.tables()[0]).toMatchObject({ posX: 40, posY: 60, rotation: 45 });
    await pending;
    expect(api.seatingSetTablePosition).toHaveBeenCalledWith(1, 3, 40, 60, 45);
  });

  it('setTablePosition face rollback și afișează eroarea la eșec', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3 })]);
    api.seatingSetTablePosition.mockRejectedValue({ kind: 'validation', message: 'x' });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await expect(store.setTablePosition(3, 90, 90, 0)).rejects.toBeTruthy();
    expect(store.tables()[0]).toMatchObject({ posX: 12, posY: 12, rotation: 0 });
    expect(toast.error).toHaveBeenCalled();
  });

  it('duplicateTable adaugă masa nouă o singură dată și întoarce id-ul', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3 })]);
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    const id: number | null = await store.duplicateTable(3, 20, 30);

    expect(id).toBe(9);
    expect(store.tables().filter((table: SeatingTable) => table.id === 9)).toHaveLength(1);
    expect(toast.undo).toHaveBeenCalled();

    const onUndo: () => void = toast.undo.mock.calls[0]?.[1] as () => void;
    onUndo();
    await vi.waitFor(() => expect(api.seatingTablesDelete).toHaveBeenCalledWith(9));
  });

  it('duplicateTable apelează API-ul cu argumentele corecte', async () => {
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await store.duplicateTable(3, 42, 58);

    expect(api.seatingDuplicateTable).toHaveBeenCalledWith(1, 3, 42, 58);
  });

  it('duplicateTable face rollback și afișează eroarea la eșec', async () => {
    api.seatingTablesList.mockResolvedValue([tableFixture({ id: 3 })]);
    api.seatingDuplicateTable.mockRejectedValue({ kind: 'validation', message: 'x' });
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await expect(store.duplicateTable(3, 20, 30)).rejects.toBeTruthy();
    expect(store.tables().map((table: SeatingTable) => table.id)).toEqual([3]);
    expect(toast.error).toHaveBeenCalled();
  });

  it('arrangeTables așază fiecare masă și reîncarcă o singură dată', async () => {
    const tables: SeatingTable[] = [
      tableFixture({ id: 1 }),
      tableFixture({ id: 2 }),
      tableFixture({ id: 3 }),
    ];
    api.seatingTablesList.mockImplementation(() => Promise.resolve(tables));
    api.seatingSetTablePosition.mockImplementation(
      async (_eventId: number, tableId: number, x: number, y: number) => {
        const at: number = tables.findIndex((table: SeatingTable) => table.id === tableId);
        tables[at] = { ...tables[at], posX: x, posY: y };
        return tables[at];
      },
    );
    await eventContext.load();
    eventContext.select(1);
    await store.load();
    const loads: number = api.seatingTablesList.mock.calls.length;

    await store.arrangeTables();

    const expected = autoArrangePositions(tables.length);
    expect(api.seatingSetTablePosition).toHaveBeenCalledTimes(tables.length);
    expected.forEach((position, index: number) => {
      expect(api.seatingSetTablePosition).toHaveBeenNthCalledWith(
        index + 1,
        1,
        index + 1,
        position.x,
        position.y,
        0,
      );
    });
    expect(api.seatingTablesList.mock.calls.length).toBe(loads + 1);
    expect(store.tables().map((table: SeatingTable) => [table.posX, table.posY])).toEqual(
      expected.map((position) => [position.x, position.y]),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('arrangeTables readuce toate pozițiile și afișează o singură eroare', async () => {
    api.seatingTablesList.mockResolvedValue([
      tableFixture({ id: 1 }),
      tableFixture({ id: 2 }),
      tableFixture({ id: 3 }),
    ]);
    api.seatingSetTablePosition.mockImplementation(
      (_eventId: number, tableId: number) =>
        tableId === 2
          ? Promise.reject({ kind: 'validation', message: 'x' })
          : Promise.resolve(tableFixture({ id: tableId })),
    );
    await eventContext.load();
    eventContext.select(1);
    await store.load();

    await store.arrangeTables();

    expect(store.tables().map((table: SeatingTable) => [table.posX, table.posY])).toEqual([
      [12, 12],
      [12, 12],
      [12, 12],
    ]);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});