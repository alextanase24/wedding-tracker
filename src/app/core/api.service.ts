import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';

import {
  DataImportReport,
  Event,
  EventDeleteOutcome,
  EventPatch,
  Expense,
  ExpenseFilter,
  ExpensePayment,
  ExpensePaymentPatch,
  ExpensePatch,
  ExpenseTotals,
  Gift,
  GiftFilter,
  GiftPatch,
  GiftSummary,
  Guest,
  GuestFilter,
  GuestPatch,
  Household,
  Invitation,
  InvitationPatch,
  ItineraryItem,
  ItineraryItemPatch,
  MenuItem,
  MenuItemPatch,
  MenuSummary,
  NewEvent,
  NewExpense,
  NewExpensePayment,
  NewGift,
  NewGuest,
  NewHousehold,
  NewItineraryItem,
  NewMenuItem,
  NewNomenclature,
  NewSeatingTable,
  NewTask,
  NewVendor,
  Nomenclature,
  NomenclatureMoveDirection,
  NomenclaturePatch,
  SeatChange,
  SeatingGroupResult,
  SeatingGuest,
  SeatingResult,
  SeatingSummary,
  SeatingTable,
  SeatingTablePatch,
  Task,
  TaskFilter,
  TaskPatch,
  TaskSummary,
  Vendor,
  VendorPatch,
} from './models';

/**
 * Înveliș subțire și tipizat peste `invoke` pentru comenzile Tauri.
 * Erorile aruncate de backend au forma `AppError`.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  /** Listează valorile de nomenclator active, opțional filtrate după tip. */
  nomenclatureList(kind?: string): Promise<Nomenclature[]> {
    return invoke<Nomenclature[]>('nomenclature_list', { kind: kind ?? null });
  }

  /** Creează o valoare de nomenclator. */
  nomenclatureCreate(input: NewNomenclature): Promise<Nomenclature> {
    return invoke<Nomenclature>('nomenclature_create', { input });
  }

  /** Modifică parțial o valoare de nomenclator. */
  nomenclatureUpdate(id: number, patch: NomenclaturePatch): Promise<Nomenclature> {
    return invoke<Nomenclature>('nomenclature_update', { id, patch });
  }

  /** Șterge logic o valoare de nomenclator. */
  nomenclatureSoftDelete(id: number): Promise<void> {
    return invoke<void>('nomenclature_soft_delete', { id });
  }

  /** Mută o valoare de nomenclator cu o poziție în sus sau în jos. */
  nomenclatureMove(id: number, direction: NomenclatureMoveDirection): Promise<void> {
    return invoke<void>('nomenclature_move', { id, direction });
  }

  /** Rescrie ordinea valorilor active ale unui tip de nomenclator. */
  nomenclatureReorder(kind: string, orderedIds: number[]): Promise<Nomenclature[]> {
    return invoke<Nomenclature[]>('nomenclature_reorder', { kind, orderedIds });
  }

  /** Reasignează referințele pe altă valoare și șterge valoarea sursă. */
  nomenclatureReassignDelete(id: number, targetId: number): Promise<void> {
    return invoke<void>('nomenclature_reassign_delete', { id, targetId });
  }

  /** Listează evenimentele nunții. */
  eventsList(): Promise<Event[]> {
    return invoke<Event[]>('events_list');
  }

  /** Creează un eveniment. */
  eventsCreate(input: NewEvent): Promise<Event> {
    return invoke<Event>('events_create', { input });
  }

  /** Modifică un eveniment (nume, data, locația, statutul de estimare). */
  eventsUpdate(id: number, patch: EventPatch): Promise<Event> {
    return invoke<Event>('events_update', { id, patch });
  }

  /** Șterge logic un eveniment; întoarce rândurile deconectate și punctele eliminate. */
  eventsDelete(id: number): Promise<EventDeleteOutcome> {
    return invoke<EventDeleteOutcome>('events_delete', { id });
  }

  /** Citește o setare a aplicației; `null` dacă nu există. */
  settingsGet(key: string): Promise<string | null> {
    return invoke<string | null>('settings_get', { key });
  }

  /** Scrie o setare a aplicației. */
  settingsSet(key: string, value: string): Promise<void> {
    return invoke<void>('settings_set', { key, value });
  }

  /** Listează invitații, cu filtre și sortare. */
  guestsList(filter: GuestFilter): Promise<Guest[]> {
    return invoke<Guest[]>('guests_list', { filter });
  }

  /** Citește un invitat după identificator. */
  guestsGet(id: number): Promise<Guest> {
    return invoke<Guest>('guests_get', { id });
  }

  /** Creează un invitat, cu invitațiile pentru evenimentele date. */
  guestsCreate(input: NewGuest): Promise<Guest> {
    return invoke<Guest>('guests_create', { input });
  }

  /** Modifică parțial un invitat. */
  guestsUpdate(id: number, patch: GuestPatch): Promise<Guest> {
    return invoke<Guest>('guests_update', { id, patch });
  }

  /** Șterge logic un invitat (și însoțitorul, dacă există). */
  guestsSoftDelete(id: number): Promise<void> {
    return invoke<void>('guests_soft_delete', { id });
  }

  /** Restaurează un invitat șters (și însoțitorul, dacă există). */
  guestsRestore(id: number): Promise<void> {
    return invoke<void>('guests_restore', { id });
  }

  /** Șterge logic mai mulți invitați deodată. */
  guestsBulkSoftDelete(ids: number[]): Promise<void> {
    return invoke<void>('guests_bulk_soft_delete', { ids });
  }

  /** Creează un însoțitor pentru invitatul dat. */
  guestsCreatePlusOne(guestId: number, name?: string | null): Promise<Guest> {
    return invoke<Guest>('guests_create_plus_one', { guestId, name: name ?? null });
  }

  /** Setează restricțiile alimentare ale unui invitat. */
  guestsSetTags(guestId: number, tagIds: number[]): Promise<number[]> {
    return invoke<number[]>('guests_set_tags', { guestId, tagIds });
  }

  /** Listează gospodăriile, cu numărul de membri. */
  householdsList(): Promise<Household[]> {
    return invoke<Household[]>('households_list');
  }

  /** Creează o gospodărie. */
  householdsCreate(input: NewHousehold): Promise<Household> {
    return invoke<Household>('households_create', { input });
  }

  /** Redenumește o gospodărie. */
  householdsRename(id: number, name: string): Promise<Household> {
    return invoke<Household>('households_rename', { id, name });
  }

  /** Șterge logic o gospodărie; membrii devin neasociați. */
  householdsDelete(id: number): Promise<void> {
    return invoke<void>('households_delete', { id });
  }

  /** Listează invitațiile unui invitat. */
  invitationsListForGuest(guestId: number): Promise<Invitation[]> {
    return invoke<Invitation[]>('invitations_list_for_guest', { guestId });
  }

  /** Setează evenimentele la care este invitat un invitat. */
  invitationsSetEvents(guestId: number, eventIds: number[]): Promise<Invitation[]> {
    return invoke<Invitation[]>('invitations_set_events', { guestId, eventIds });
  }

  /** Modifică parțial o invitație (status, canal, date, note). */
  invitationsUpdate(id: number, patch: InvitationPatch): Promise<Invitation> {
    return invoke<Invitation>('invitations_update', { id, patch });
  }

  /** Modifică invitațiile pentru toți membrii unei gospodării. */
  invitationsBulkUpdateByHousehold(
    householdId: number,
    patch: InvitationPatch,
  ): Promise<Invitation[]> {
    return invoke<Invitation[]>('invitations_bulk_update_by_household', {
      householdId,
      patch,
    });
  }

  /** Listează furnizorii activi. */
  vendorsList(): Promise<Vendor[]> {
    return invoke<Vendor[]>('vendors_list');
  }

  /** Citește un furnizor după identificator. */
  vendorsGet(id: number): Promise<Vendor> {
    return invoke<Vendor>('vendors_get', { id });
  }

  /** Creează un furnizor. */
  vendorsCreate(input: NewVendor): Promise<Vendor> {
    return invoke<Vendor>('vendors_create', { input });
  }

  /** Modifică parțial un furnizor. */
  vendorsUpdate(id: number, patch: VendorPatch): Promise<Vendor> {
    return invoke<Vendor>('vendors_update', { id, patch });
  }

  /** Șterge logic un furnizor; întoarce numărul de cheltuieli active deconectate. */
  vendorsDelete(id: number): Promise<number> {
    return invoke<number>('vendors_delete', { id });
  }

  /** Listează cheltuielile, cu filtre și sortare. */
  expensesList(filter: ExpenseFilter): Promise<Expense[]> {
    return invoke<Expense[]>('expenses_list', { filter });
  }

  /** Citește o cheltuială după identificator. */
  expensesGet(id: number): Promise<Expense> {
    return invoke<Expense>('expenses_get', { id });
  }

  /** Creează o cheltuială. */
  expensesCreate(input: NewExpense): Promise<Expense> {
    return invoke<Expense>('expenses_create', { input });
  }

  /** Modifică parțial o cheltuială. */
  expensesUpdate(id: number, patch: ExpensePatch): Promise<Expense> {
    return invoke<Expense>('expenses_update', { id, patch });
  }

  /** Șterge logic o cheltuială (și plățile ei). */
  expensesSoftDelete(id: number): Promise<void> {
    return invoke<void>('expenses_soft_delete', { id });
  }

  /** Restaurează o cheltuială ștersă (și plățile ei). */
  expensesRestore(id: number): Promise<void> {
    return invoke<void>('expenses_restore', { id });
  }

  /** Șterge logic mai multe cheltuieli deodată. */
  expensesBulkSoftDelete(ids: number[]): Promise<void> {
    return invoke<void>('expenses_bulk_soft_delete', { ids });
  }

  /** Totalurile pentru setul vizibil de cheltuieli. */
  expensesTotals(filter: ExpenseFilter): Promise<ExpenseTotals> {
    return invoke<ExpenseTotals>('expenses_totals', { filter });
  }

  /** Listează plățile, opțional filtrate după cheltuială. */
  expensePaymentsList(expenseId?: number | null): Promise<ExpensePayment[]> {
    return invoke<ExpensePayment[]>('expense_payments_list', {
      expenseId: expenseId ?? null,
    });
  }

  /** Creează o plată (efectivă sau planificată). */
  expensePaymentsCreate(input: NewExpensePayment): Promise<ExpensePayment> {
    return invoke<ExpensePayment>('expense_payments_create', { input });
  }

  /** Modifică parțial o plată. */
  expensePaymentsUpdate(id: number, patch: ExpensePaymentPatch): Promise<ExpensePayment> {
    return invoke<ExpensePayment>('expense_payments_update', { id, patch });
  }

  /** Șterge logic o plată. */
  expensePaymentsDelete(id: number): Promise<void> {
    return invoke<void>('expense_payments_delete', { id });
  }

  /** Marchează o plată ca efectivă, la data dată sau azi. */
  expensePaymentsMarkPaid(id: number, date?: string | null): Promise<ExpensePayment> {
    return invoke<ExpensePayment>('expense_payments_mark_paid', {
      id,
      date: date ?? null,
    });
  }

  /** Listează sarcinile, cu filtre și sortare. */
  tasksList(filter: TaskFilter): Promise<Task[]> {
    return invoke<Task[]>('tasks_list', { filter });
  }

  /** Citește o sarcină după identificator. */
  tasksGet(id: number): Promise<Task> {
    return invoke<Task>('tasks_get', { id });
  }

  /** Creează o sarcină. */
  tasksCreate(input: NewTask): Promise<Task> {
    return invoke<Task>('tasks_create', { input });
  }

  /** Modifică parțial o sarcină. */
  tasksUpdate(id: number, patch: TaskPatch): Promise<Task> {
    return invoke<Task>('tasks_update', { id, patch });
  }

  /** Marchează sau demontează finalizarea unei sarcini. */
  tasksToggleDone(id: number, done: boolean): Promise<Task> {
    return invoke<Task>('tasks_toggle_done', { id, done });
  }

  /** Șterge logic o sarcină. */
  tasksSoftDelete(id: number): Promise<void> {
    return invoke<void>('tasks_soft_delete', { id });
  }

  /** Restaurează o sarcină ștearsă. */
  tasksRestore(id: number): Promise<void> {
    return invoke<void>('tasks_restore', { id });
  }

  /** Șterge logic mai multe sarcini deodată. */
  tasksBulkSoftDelete(ids: number[]): Promise<void> {
    return invoke<void>('tasks_bulk_soft_delete', { ids });
  }

  /** Marchează sau demontează finalizarea pentru mai multe sarcini. */
  tasksBulkMarkDone(ids: number[], done: boolean): Promise<Task[]> {
    return invoke<Task[]>('tasks_bulk_mark_done', { ids, done });
  }

  /** Sumarul sarcinilor pentru scopul ales. */
  tasksSummary(eventId?: number | null): Promise<TaskSummary> {
    return invoke<TaskSummary>('tasks_summary', { eventId: eventId ?? null });
  }
  /** Listează punctele din programul unui eveniment. */
  itineraryList(eventId: number): Promise<ItineraryItem[]> {
    return invoke<ItineraryItem[]>('itinerary_list', { eventId });
  }

  /** Creează un punct în programul unui eveniment, la finalul listei. */
  itineraryCreate(input: NewItineraryItem): Promise<ItineraryItem> {
    return invoke<ItineraryItem>('itinerary_create', {
      eventId: input.eventId,
      title: input.title,
      startTime: input.startTime ?? null,
      dayDate: input.dayDate ?? null,
      location: input.location ?? null,
      responsible: input.responsible ?? null,
      notes: input.notes ?? null,
    });
  }

  /** Modifică parțial un punct din program. */
  itineraryUpdate(id: number, patch: ItineraryItemPatch): Promise<ItineraryItem> {
    return invoke<ItineraryItem>('itinerary_update', { id, patch });
  }

  /** Șterge logic un punct din program. */
  itinerarySoftDelete(id: number): Promise<void> {
    return invoke<void>('itinerary_soft_delete', { id });
  }

  /** Restaurează un punct din program, la poziția avută. */
  itineraryRestore(id: number): Promise<void> {
    return invoke<void>('itinerary_restore', { id });
  }

  /** Rescrie ordinea punctelor active ale unui eveniment. */
  itineraryReorder(eventId: number, orderedIds: number[]): Promise<ItineraryItem[]> {
    return invoke<ItineraryItem[]>('itinerary_reorder', { eventId, orderedIds });
  }

  /** Sortează programul după oră; punctele fără oră rămân la final. */
  itinerarySortByTime(eventId: number): Promise<ItineraryItem[]> {
    return invoke<ItineraryItem[]>('itinerary_sort_by_time', { eventId });
  }

  /** Listează cadourile, cu filtre și sortare. */
  giftsList(filter: GiftFilter): Promise<Gift[]> {
    return invoke<Gift[]>('gifts_list', { filter });
  }

  /** Citește un cadou după identificator. */
  giftsGet(id: number): Promise<Gift> {
    return invoke<Gift>('gifts_get', { id });
  }

  /** Creează un cadou. */
  giftsCreate(input: NewGift): Promise<Gift> {
    return invoke<Gift>('gifts_create', { input });
  }

  /** Modifică parțial un cadou. */
  giftsUpdate(id: number, patch: GiftPatch): Promise<Gift> {
    return invoke<Gift>('gifts_update', { id, patch });
  }

  /** Șterge logic un cadou. */
  giftsSoftDelete(id: number): Promise<void> {
    return invoke<void>('gifts_soft_delete', { id });
  }

  /** Restaurează un cadou șters. */
  giftsRestore(id: number): Promise<void> {
    return invoke<void>('gifts_restore', { id });
  }

  /** Șterge logic mai multe cadouri deodată. */
  giftsBulkSoftDelete(ids: number[]): Promise<void> {
    return invoke<void>('gifts_bulk_soft_delete', { ids });
  }

  /** Sumarul cadourilor pentru scopul ales. */
  giftsSummary(eventId?: number | null): Promise<GiftSummary> {
    return invoke<GiftSummary>('gifts_summary', { eventId: eventId ?? null });
  }

  /** Listează elementele meniului, opțional pe secțiune. */
  menuList(eventId: number, section?: string | null): Promise<MenuItem[]> {
    return invoke<MenuItem[]>('menu_list', { eventId, section: section ?? null });
  }

  /** Creează un element în meniu. */
  menuCreate(input: NewMenuItem): Promise<MenuItem> {
    return invoke<MenuItem>('menu_create', { input });
  }

  /** Modifică parțial un element din meniu. */
  menuUpdate(id: number, patch: MenuItemPatch): Promise<MenuItem> {
    return invoke<MenuItem>('menu_update', { id, patch });
  }

  /** Șterge logic un element din meniu. */
  menuDelete(id: number): Promise<void> {
    return invoke<void>('menu_delete', { id });
  }

  /** Restaurează un element șters din meniu. */
  menuRestore(id: number): Promise<void> {
    return invoke<void>('menu_restore', { id });
  }

  /** Înlocuiește restricțiile alimentare acoperite de un element. */
  menuSetTags(itemId: number, tagIds: number[]): Promise<MenuItem> {
    return invoke<MenuItem>('menu_set_tags', { itemId, tagIds });
  }

  /** Rescrie ordinea elementelor active ale unei secțiuni. */
  menuReorder(eventId: number, section: string, orderedIds: number[]): Promise<MenuItem[]> {
    return invoke<MenuItem[]>('menu_reorder', { eventId, section, orderedIds });
  }

  /** Sumarul meniului: persoane, restricții, costuri și avertismente. */
  menuSummary(eventId: number, basis?: string | null): Promise<MenuSummary> {
    return invoke<MenuSummary>('menu_summary', { eventId, basis: basis ?? null });
  }

  /** Listează mesele evenimentului, cu compoziția așezării. */
  seatingTablesList(eventId: number): Promise<SeatingTable[]> {
    return invoke<SeatingTable[]>('seating_tables_list', { eventId });
  }

  /** Creează o masă în evenimentul dat. */
  seatingTablesCreate(input: NewSeatingTable): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_tables_create', { input });
  }

  /** Duplică o masă la poziția dată, fără invitați. */
  seatingDuplicateTable(
    eventId: number,
    tableId: number,
    x: number,
    y: number,
  ): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_duplicate_table', { eventId, tableId, x, y });
  }

  /** Modifică o masă (nume, formă, locuri). */
  seatingTablesUpdate(id: number, patch: SeatingTablePatch): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_tables_update', { id, patch });
  }

  /** Șterge logic o masă, întorcând așezările pentru anulare. */
  seatingTablesDelete(id: number): Promise<SeatingResult> {
    return invoke<SeatingResult>('seating_tables_delete', { id });
  }

  /** Restaurează o masă și reaplică așezările. */
  seatingTablesRestore(id: number, changes: SeatChange[]): Promise<SeatingResult> {
    return invoke<SeatingResult>('seating_tables_restore', { id, changes });
  }

  /** Listează invitații activi ai evenimentului, cu așezarea lor. */
  seatingGuests(eventId: number): Promise<SeatingGuest[]> {
    return invoke<SeatingGuest[]>('seating_guests', { eventId });
  }

  /** Mută sau așază un invitat la masă. */
  seatingMove(
    eventId: number,
    guestId: number,
    tableId: number,
    seatIndex: number,
  ): Promise<SeatingResult> {
    return invoke<SeatingResult>('seating_move', { eventId, guestId, tableId, seatIndex });
  }

  /** Scoate un invitat de la masă. */
  seatingUnseat(eventId: number, guestId: number): Promise<SeatingResult> {
    return invoke<SeatingResult>('seating_unseat', { eventId, guestId });
  }

  /** Așază un invitat în primul loc liber. */
  seatingSeatFirstFree(eventId: number, guestId: number, tableId: number): Promise<SeatingResult> {
    return invoke<SeatingResult>('seating_seat_first_free', { eventId, guestId, tableId });
  }

  /** Așază membrii neașezați ai unui grup și însoțitorii lor. */
  seatingSeatGroup(eventId: number, groupId: number, tableId: number): Promise<SeatingGroupResult> {
    return invoke<SeatingGroupResult>('seating_seat_group', { eventId, groupId, tableId });
  }

  /** Aplică o listă de așezări, sărind conflictele. */
  seatingApply(eventId: number, changes: SeatChange[]): Promise<SeatingResult> {
    return invoke<SeatingResult>('seating_apply', { eventId, changes });
  }

  /** Sumarul așezării pentru eveniment. */
  seatingSummary(eventId: number): Promise<SeatingSummary> {
    return invoke<SeatingSummary>('seating_summary', { eventId });
  }

  /** Setează distribuția locurilor pe părți și golește pozițiile fixe. */
  seatingLayoutSides(eventId: number, tableId: number, sides: number[]): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_layout_sides', { eventId, tableId, sides });
  }

  /** Fixează poziția unui loc, păstrând distribuția pe părți. */
  seatingSetSeatPosition(
    eventId: number,
    tableId: number,
    seatIndex: number,
    x: number,
    y: number,
  ): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_set_seat_position', {
      eventId,
      tableId,
      seatIndex,
      x,
      y,
    });
  }

  /** Golește pozițiile fixe, păstrând distribuția pe părți. */
  seatingResetLayout(eventId: number, tableId: number): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_reset_layout', { eventId, tableId });
  }

  /** Mută masa pe plan: poziția în procente și rotația în grade. */
  seatingSetTablePosition(
    eventId: number,
    tableId: number,
    x: number,
    y: number,
    rotation: number,
  ): Promise<SeatingTable> {
    return invoke<SeatingTable>('seating_set_table_position', {
      eventId,
      tableId,
      x,
      y,
      rotation,
    });
  }

  /** Exportă întreaga bază de date în fișierul indicat. */
  dataExport(path: string): Promise<void> {
    return invoke<void>('data_export', { path });
  }

  /** Importă baza de date din fișierul indicat, înlocuind toate datele. */
  dataImport(path: string): Promise<DataImportReport> {
    return invoke<DataImportReport>('data_import', { path });
  }
}
