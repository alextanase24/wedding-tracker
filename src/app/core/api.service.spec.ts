import { TestBed } from '@angular/core/testing';
import { mockIPC, clearMocks } from '@tauri-apps/api/mocks';
import type { InvokeArgs } from '@tauri-apps/api/core';

import { ApiService } from './api.service';

describe('ApiService', () => {
  let service: ApiService;
  // Înregistrăm apelurile IPC pentru a verifica comanda și argumentele.
  let calls: Array<{ cmd: string; args?: InvokeArgs }>;

  beforeEach(() => {
    calls = [];
    mockIPC((cmd: string, args?: InvokeArgs): unknown => {
      calls.push({ cmd, args });
      switch (cmd) {
        case 'nomenclature_list':
          return [];
        case 'nomenclature_reorder':
          return [];
        case 'events_update':
          return {
            id: 1,
            name: 'Cununie',
            date: '2027-09-24',
            location: null,
            isEstimated: true,
          };
        case 'events_create':
          return {
            id: 3,
            name: 'Logodnă',
            date: null,
            location: null,
            isEstimated: true,
          };
        case 'settings_get':
          return '50000';
        case 'events_delete':
          return { unlinked: 2, itineraryItems: 1, menuItems: 0, tables: 1 };
        case 'itinerary_list':
          return [
            { id: 4, eventId: 2, title: 'Intrare', startTime: '16:30', location: null, responsible: null, notes: null, sortOrder: 0, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' },
          ];
        case 'itinerary_create':
          return { id: 4, eventId: 2, title: 'Intrare', startTime: '16:30', location: null, responsible: null, notes: null, sortOrder: 0, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' };
        case 'itinerary_update':
          return { id: 4, eventId: 2, title: 'Intrare mirilor', startTime: null, location: null, responsible: null, notes: null, sortOrder: 0, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' };
        case 'itinerary_reorder':
          return [];
        case 'itinerary_sort_by_time':
          return [];
        case 'gifts_list':
          return [
            { id: 7, guestId: null, giverName: 'Maria', giverDisplayName: 'Maria', eventId: null, giftTypeId: 1, amount: 50000, description: null, receivedOn: '2026-05-10', notes: null, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' },
          ];
        case 'gifts_create':
        case 'gifts_update':
          return { id: 7, guestId: null, giverName: 'Maria', giverDisplayName: 'Maria', eventId: null, giftTypeId: 1, amount: 50000, description: null, receivedOn: '2026-05-10', notes: null, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' };
        case 'gifts_summary':
          return { moneyTotal: 50000, giftsCount: 1 };
        case 'menu_list':
          return [{ id: 9, eventId: 2, section: 'food', typeId: 4, name: 'Fel principal', description: null, appliesTo: 'all', qtyPerPersonX100: 150, unit: null, pricePerPerson: 1000, sortOrder: 0, tagIds: [], totalQuantityX100: 300, totalCost: 2000, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' }];
        case 'menu_create':
        case 'menu_update':
        case 'menu_set_tags':
          return { id: 9, eventId: 2, section: 'food', typeId: 4, name: 'Fel principal', description: null, appliesTo: 'all', qtyPerPersonX100: 150, unit: null, pricePerPerson: 1000, sortOrder: 0, tagIds: [1], totalQuantityX100: 300, totalCost: 2000, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01' };
        case 'menu_reorder':
          return [];
        case 'menu_summary':
          return { headcount: { all: 2, adults: 1, children: 1 }, tagGuestCounts: [], totalCost: 2000, costPerPerson: 1000, coverageWarnings: [] };
        case 'guests_set_tags':
          return [1, 2];
        case 'seating_tables_list':
          return [{ id: 1, eventId: 2, name: 'Masa 1', shape: 'round', seats: 10, seatGap: 3, sortOrder: 0, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01', seatedCount: 2, sides: [], groups: [], declinedSeated: 0, posX: 12, posY: 12, rotation: 0, layout: null }];
        case 'seating_tables_create':
        case 'seating_tables_update':
          return { id: 1, eventId: 2, name: 'Masa 1', shape: 'round', seats: 10, seatGap: 3, sortOrder: 0, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01', seatedCount: 0, sides: [], groups: [], declinedSeated: 0, posX: 12, posY: 12, rotation: 0, layout: null };
        case 'seating_layout_sides':
        case 'seating_set_seat_position':
        case 'seating_reset_layout':
          return { id: 1, eventId: 2, name: 'Masa 1', shape: 'square', seats: 10, seatGap: 3, sortOrder: 0, deletedAt: null, createdAt: '2027-01-01', updatedAt: '2027-01-01', seatedCount: 0, sides: [], groups: [], declinedSeated: 0, posX: 12, posY: 12, rotation: 0, layout: { sides: [3, 2, 3, 2], positions: null } };
        case 'seating_tables_delete':
        case 'seating_tables_restore':
        case 'seating_move':
        case 'seating_unseat':
        case 'seating_seat_first_free':
        case 'seating_apply':
          return { changes: [], skipped: 0 };
        case 'seating_guests':
          return [{ id: 5, displayName: 'Ion', isChild: false, plusOneOf: null, groupId: null, groupName: null, sideId: null, statusCode: 'confirmed', assignment: null }];
        case 'seating_seat_group':
          return { seated: 2, notFit: 0, changes: [] };
        case 'seating_summary':
          return { tablesCount: 1, seatsTotal: 10, seated: 2, unseated: 3, freeSeats: 8, occupancyPercent: 20, missingSeats: 0, declinedSeated: 0 };
        default:
          return null;
      }
    });
    TestBed.configureTestingModule({});
    service = TestBed.inject(ApiService);
  });

  afterEach(() => {
    clearMocks();
  });

  it('listează nomenclatorul prin comanda Tauri', async () => {
    await expect(service.nomenclatureList('side')).resolves.toEqual([]);
    expect(calls).toEqual([{ cmd: 'nomenclature_list', args: { kind: 'side' } }]);
  });

  it('trimite patch-ul de eveniment către backend', async () => {
    const updated = {
      id: 1,
      name: 'Cununie',
      date: '2027-09-24',
      location: null,
      isEstimated: true,
    };
    await expect(service.eventsUpdate(1, { date: '2027-09-24' })).resolves.toEqual(updated);
    expect(calls).toEqual([
      { cmd: 'events_update', args: { id: 1, patch: { date: '2027-09-24' } } },
    ]);
  });

  it('creează un eveniment prin comanda Tauri', async () => {
    const created = {
      id: 3,
      name: 'Logodnă',
      date: null,
      location: null,
      isEstimated: true,
    };
    await expect(
      service.eventsCreate({ name: 'Logodnă', isEstimated: true }),
    ).resolves.toEqual(created);
    expect(calls).toEqual([
      { cmd: 'events_create', args: { input: { name: 'Logodnă', isEstimated: true } } },
    ]);
  });

  it('șterge logic un eveniment prin comanda Tauri', async () => {
    await expect(service.eventsDelete(3)).resolves.toEqual({
      unlinked: 2,
      itineraryItems: 1,
      menuItems: 0,
      tables: 1,
    });
    expect(calls).toEqual([{ cmd: 'events_delete', args: { id: 3 } }]);
  });

  it('citește o setare a aplicației', async () => {
    await expect(service.settingsGet('budget')).resolves.toBe('50000');
    expect(calls).toEqual([{ cmd: 'settings_get', args: { key: 'budget' } }]);
  });

  it('mută o valoare de nomenclator prin comanda Tauri', async () => {
    await expect(service.nomenclatureMove(4, 'up')).resolves.toBeNull();
    expect(calls).toEqual([
      { cmd: 'nomenclature_move', args: { id: 4, direction: 'up' } },
    ]);
  });

  it('reasignează referințele și șterge valoarea de nomenclator', async () => {
    await expect(service.nomenclatureReassignDelete(4, 2)).resolves.toBeNull();
    expect(calls).toEqual([
      { cmd: 'nomenclature_reassign_delete', args: { id: 4, targetId: 2 } },
    ]);
  });

  it('rescrie ordinea valorilor de nomenclator prin comanda Tauri', async () => {
    await expect(service.nomenclatureReorder('side', [3, 1, 2])).resolves.toEqual([]);
    expect(calls).toEqual([
      { cmd: 'nomenclature_reorder', args: { kind: 'side', orderedIds: [3, 1, 2] } },
    ]);
  });
  it('listează programul unui eveniment', async () => {
    await expect(service.itineraryList(2)).resolves.toHaveLength(1);
    expect(calls).toEqual([{ cmd: 'itinerary_list', args: { eventId: 2 } }]);
  });

  it('creează un punct în program cu valorile lipsă trimise ca null', async () => {
    const created = await service.itineraryCreate({
      eventId: 2,
      title: 'Intrare',
      startTime: '16:30',
    });
    expect(created.id).toBe(4);
    expect(calls).toEqual([
      {
        cmd: 'itinerary_create',
        args: {
          eventId: 2,
          title: 'Intrare',
          startTime: '16:30',
          dayDate: null,
          location: null,
          responsible: null,
          notes: null,
        },
      },
    ]);
  });

  it('modifică un punct din program', async () => {
    const updated = await service.itineraryUpdate(4, { startTime: null });
    expect(updated.title).toBe('Intrare mirilor');
    expect(calls).toEqual([
      { cmd: 'itinerary_update', args: { id: 4, patch: { startTime: null } } },
    ]);
  });

  it('șterge și restaurează un punct din program', async () => {
    await service.itinerarySoftDelete(4);
    await service.itineraryRestore(4);
    expect(calls).toEqual([
      { cmd: 'itinerary_soft_delete', args: { id: 4 } },
      { cmd: 'itinerary_restore', args: { id: 4 } },
    ]);
  });

  it('reordonează programul cu lista dată', async () => {
    await expect(service.itineraryReorder(2, [4, 5])).resolves.toEqual([]);
    expect(calls).toEqual([
      { cmd: 'itinerary_reorder', args: { eventId: 2, orderedIds: [4, 5] } },
    ]);
  });

  it('sortează programul după oră', async () => {
    await expect(service.itinerarySortByTime(2)).resolves.toEqual([]);
    expect(calls).toEqual([
      { cmd: 'itinerary_sort_by_time', args: { eventId: 2 } },
    ]);
  });

  it('listează cadourile cu filtrul dat', async () => {
    const gifts = await service.giftsList({ eventId: 2, giftTypeId: 3 });
    expect(gifts).toHaveLength(1);
    expect(calls).toEqual([
      { cmd: 'gifts_list', args: { filter: { eventId: 2, giftTypeId: 3 } } },
    ]);
  });

  it('creează și modifică un cadou prin comanda Tauri', async () => {
    const created = await service.giftsCreate({ giftTypeId: 1, giverName: 'Maria', amount: 50000 });
    expect(created.id).toBe(7);
    await service.giftsUpdate(7, { amount: 60000 });
    expect(calls).toEqual([
      { cmd: 'gifts_create', args: { input: { giftTypeId: 1, giverName: 'Maria', amount: 50000 } } },
      { cmd: 'gifts_update', args: { id: 7, patch: { amount: 60000 } } },
    ]);
  });

  it('șterge, restaurează și șterge în bloc cadouri', async () => {
    await service.giftsSoftDelete(7);
    await service.giftsRestore(7);
    await service.giftsBulkSoftDelete([7, 8]);
    expect(calls).toEqual([
      { cmd: 'gifts_soft_delete', args: { id: 7 } },
      { cmd: 'gifts_restore', args: { id: 7 } },
      { cmd: 'gifts_bulk_soft_delete', args: { ids: [7, 8] } },
    ]);
  });

  it('citește sumarul cadourilor', async () => {
    await expect(service.giftsSummary(2)).resolves.toEqual({
      moneyTotal: 50000,
      giftsCount: 1,
    });
    expect(calls).toEqual([{ cmd: 'gifts_summary', args: { eventId: 2 } }]);
  });

  it('listează meniul, cu sau fără secțiune', async () => {
    const items = await service.menuList(2, 'food');
    expect(items).toHaveLength(1);
    await service.menuList(2);
    expect(calls).toEqual([
      { cmd: 'menu_list', args: { eventId: 2, section: 'food' } },
      { cmd: 'menu_list', args: { eventId: 2, section: null } },
    ]);
  });

  it('creează și modifică un element din meniu', async () => {
    const created = await service.menuCreate({
      eventId: 2,
      section: 'food',
      typeId: 4,
      name: 'Fel principal',
    });
    expect(created.id).toBe(9);
    await service.menuUpdate(9, { appliesTo: 'children' });
    expect(calls).toEqual([
      {
        cmd: 'menu_create',
        args: {
          input: { eventId: 2, section: 'food', typeId: 4, name: 'Fel principal' },
        },
      },
      { cmd: 'menu_update', args: { id: 9, patch: { appliesTo: 'children' } } },
    ]);
  });

  it('șterge și restaurează un element din meniu', async () => {
    await service.menuDelete(9);
    await service.menuRestore(9);
    expect(calls).toEqual([
      { cmd: 'menu_delete', args: { id: 9 } },
      { cmd: 'menu_restore', args: { id: 9 } },
    ]);
  });

  it('setează restricțiile și reordonează meniul', async () => {
    const tagged = await service.menuSetTags(9, [1, 2]);
    expect(tagged.tagIds).toEqual([1]);
    await expect(service.menuReorder(2, 'food', [9, 10])).resolves.toEqual([]);
    expect(calls).toEqual([
      { cmd: 'menu_set_tags', args: { itemId: 9, tagIds: [1, 2] } },
      { cmd: 'menu_reorder', args: { eventId: 2, section: 'food', orderedIds: [9, 10] } },
    ]);
  });

  it('citește sumarul meniului, cu baza implicită trimisă ca null', async () => {
    const summary = await service.menuSummary(2);
    expect(summary.headcount.all).toBe(2);
    await service.menuSummary(2, 'not_declined');
    expect(calls).toEqual([
      { cmd: 'menu_summary', args: { eventId: 2, basis: null } },
      { cmd: 'menu_summary', args: { eventId: 2, basis: 'not_declined' } },
    ]);
  });

  it('setează restricțiile alimentare ale unui invitat', async () => {
    await expect(service.guestsSetTags(5, [1, 2])).resolves.toEqual([1, 2]);
    expect(calls).toEqual([
      { cmd: 'guests_set_tags', args: { guestId: 5, tagIds: [1, 2] } },
    ]);
  });

  it('listează mesele evenimentului', async () => {
    const tables = await service.seatingTablesList(2);
    expect(tables).toHaveLength(1);
    expect(tables[0].seatedCount).toBe(2);
    expect(calls).toEqual([{ cmd: 'seating_tables_list', args: { eventId: 2 } }]);
  });

  it('creează și modifică o masă', async () => {
    const created = await service.seatingTablesCreate({ eventId: 2, shape: 'round' });
    expect(created.id).toBe(1);
    await service.seatingTablesUpdate(1, { seats: 8, seatGap: 5, confirmRemoval: true });
    expect(calls).toEqual([
      { cmd: 'seating_tables_create', args: { input: { eventId: 2, shape: 'round' } } },
      { cmd: 'seating_tables_update', args: { id: 1, patch: { seats: 8, seatGap: 5, confirmRemoval: true } } },
    ]);
  });

  it('șterge și restaurează o masă', async () => {
    await expect(service.seatingTablesDelete(1)).resolves.toEqual({ changes: [], skipped: 0 });
    await service.seatingTablesRestore(1, [{ guestId: 5, from: null, to: { tableId: 1, seatIndex: 0 } }]);
    expect(calls).toEqual([
      { cmd: 'seating_tables_delete', args: { id: 1 } },
      {
        cmd: 'seating_tables_restore',
        args: { id: 1, changes: [{ guestId: 5, from: null, to: { tableId: 1, seatIndex: 0 } }] },
      },
    ]);
  });

  it('listează invitații cu așezarea lor', async () => {
    const guests = await service.seatingGuests(2);
    expect(guests[0].statusCode).toBe('confirmed');
    expect(calls).toEqual([{ cmd: 'seating_guests', args: { eventId: 2 } }]);
  });

  it('mută, scoate și așază un invitat', async () => {
    await service.seatingMove(2, 5, 1, 0);
    await service.seatingUnseat(2, 5);
    await service.seatingSeatFirstFree(2, 5, 1);
    expect(calls).toEqual([
      { cmd: 'seating_move', args: { eventId: 2, guestId: 5, tableId: 1, seatIndex: 0 } },
      { cmd: 'seating_unseat', args: { eventId: 2, guestId: 5 } },
      { cmd: 'seating_seat_first_free', args: { eventId: 2, guestId: 5, tableId: 1 } },
    ]);
  });

  it('așază un grup și aplică o listă de așezări', async () => {
    await expect(service.seatingSeatGroup(2, 3, 1)).resolves.toEqual({
      seated: 2,
      notFit: 0,
      changes: [],
    });
    await expect(service.seatingApply(2, [])).resolves.toEqual({ changes: [], skipped: 0 });
    expect(calls).toEqual([
      { cmd: 'seating_seat_group', args: { eventId: 2, groupId: 3, tableId: 1 } },
      { cmd: 'seating_apply', args: { eventId: 2, changes: [] } },
    ]);
  });

  it('citește sumarul așezării', async () => {
    await expect(service.seatingSummary(2)).resolves.toEqual({
      tablesCount: 1,
      seatsTotal: 10,
      seated: 2,
      unseated: 3,
      freeSeats: 8,
      occupancyPercent: 20,
      missingSeats: 0,
      declinedSeated: 0,
    });
    expect(calls).toEqual([{ cmd: 'seating_summary', args: { eventId: 2 } }]);
  });

  it('setează părțile, poziția unui loc și resetează layout-ul', async () => {
    const table = await service.seatingLayoutSides(2, 1, [3, 2, 3, 2]);
    expect(table.layout?.sides).toEqual([3, 2, 3, 2]);
    await service.seatingSetSeatPosition(2, 1, 0, 40, 60);
    await service.seatingResetLayout(2, 1);
    expect(calls).toEqual([
      { cmd: 'seating_layout_sides', args: { eventId: 2, tableId: 1, sides: [3, 2, 3, 2] } },
      {
        cmd: 'seating_set_seat_position',
        args: { eventId: 2, tableId: 1, seatIndex: 0, x: 40, y: 60 },
      },
      { cmd: 'seating_reset_layout', args: { eventId: 2, tableId: 1 } },
    ]);
  });
});
