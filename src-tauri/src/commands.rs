use tauri::State;

use crate::db::{DataImportReport, Db};
use crate::error::AppError;
use crate::models::{
  Event, EventDeleteOutcome, EventPatch, Expense, ExpenseFilter, ExpensePayment,
  ExpensePaymentPatch, ExpensePatch, ExpenseTotals, Gift, GiftFilter, GiftPatch, GiftSummary,
  Guest, GuestFilter, GuestPatch, Household, Invitation, InvitationPatch, ItineraryItem,
  ItineraryItemPatch, MenuItem, MenuItemPatch, MenuSummary, NewEvent, NewExpense,
  NewExpensePayment, NewGift, NewGuest, NewHousehold, NewItineraryItem, NewMenuItem,
  NewNomenclature, NewSeatingTable, NewTask, NewVendor, Nomenclature, NomenclaturePatch,
  SeatChange, SeatingGroupResult, SeatingGuest, SeatingResult, SeatingSummary, SeatingTable,
  SeatingTablePatch, Task, TaskFilter, TaskPatch, TaskSummary, Vendor, VendorPatch,
};
use crate::repos::{
  EventRepo, ExpenseRepo, GiftRepo, GuestRepo, HouseholdRepo, InvitationRepo, ItineraryRepo,
  MenuRepo, NomenclatureRepo, SeatingRepo, SettingsRepo, SqliteEventRepo, SqliteExpenseRepo,
  SqliteGiftRepo, SqliteGuestRepo, SqliteHouseholdRepo, SqliteInvitationRepo,
  SqliteItineraryRepo, SqliteMenuRepo, SqliteNomenclatureRepo, SqliteSeatingRepo,
  SqliteSettingsRepo, SqliteTaskRepo, SqliteVendorRepo, TaskRepo, VendorRepo,
};
use crate::validation::validate_file_path;

/// Listează valorile de nomenclator active, opțional filtrate după tip.
#[tauri::command]
pub fn nomenclature_list(
  state: State<'_, Db>,
  kind: Option<String>,
) -> Result<Vec<Nomenclature>, AppError> {
  SqliteNomenclatureRepo::new(&state).list(kind.as_deref())
}

/// Creează o valoare de nomenclator (validarea se face în repository).
#[tauri::command]
pub fn nomenclature_create(
  state: State<'_, Db>,
  input: NewNomenclature,
) -> Result<Nomenclature, AppError> {
  SqliteNomenclatureRepo::new(&state).create(&input)
}

/// Modifică o valoare de nomenclator (rândurile de sistem pot fi doar redenumite).
#[tauri::command]
pub fn nomenclature_update(
  state: State<'_, Db>,
  id: i64,
  patch: NomenclaturePatch,
) -> Result<Nomenclature, AppError> {
  SqliteNomenclatureRepo::new(&state).update(id, &patch)
}

/// Șterge logic o valoare de nomenclator (blocat pentru rândurile de sistem sau cele folosite).
#[tauri::command]
pub fn nomenclature_soft_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteNomenclatureRepo::new(&state).soft_delete(id)
}

/// Mută o valoare de nomenclator cu o poziție în sus sau în jos.
#[tauri::command]
pub fn nomenclature_move(
  state: State<'_, Db>,
  id: i64,
  direction: String,
) -> Result<(), AppError> {
  SqliteNomenclatureRepo::new(&state).move_value(id, &direction)
}

/// Rescrie ordinea valorilor active ale unui tip de nomenclator.
#[tauri::command]
pub fn nomenclature_reorder(
  state: State<'_, Db>,
  kind: String,
  ordered_ids: Vec<i64>,
) -> Result<Vec<Nomenclature>, AppError> {
  SqliteNomenclatureRepo::new(&state).reorder(&kind, &ordered_ids)
}

/// Reasignează referințele pe altă valoare și șterge logic valoarea sursă.
#[tauri::command]
pub fn nomenclature_reassign_delete(
  state: State<'_, Db>,
  id: i64,
  target_id: i64,
) -> Result<(), AppError> {
  SqliteNomenclatureRepo::new(&state).reassign_delete(id, target_id)
}

/// Listează evenimentele nunții.
#[tauri::command]
pub fn events_list(state: State<'_, Db>) -> Result<Vec<Event>, AppError> {
  SqliteEventRepo::new(&state).list()
}

/// Creează un eveniment (validarea se face în repository).
#[tauri::command]
pub fn events_create(state: State<'_, Db>, input: NewEvent) -> Result<Event, AppError> {
  SqliteEventRepo::new(&state).create(&input)
}

/// Modifică un eveniment (nume, data, locația, statutul de estimare).
#[tauri::command]
pub fn events_update(
  state: State<'_, Db>,
  id: i64,
  patch: EventPatch,
) -> Result<Event, AppError> {
  SqliteEventRepo::new(&state).update(id, &patch)
}

/// Șterge logic un eveniment, deconectându-i invitațiile active și punctele din program.
#[tauri::command]
pub fn events_delete(state: State<'_, Db>, id: i64) -> Result<EventDeleteOutcome, AppError> {
  SqliteEventRepo::new(&state).soft_delete(id)
}

/// Citește o setare a aplicației.
#[tauri::command]
pub fn settings_get(state: State<'_, Db>, key: String) -> Result<Option<String>, AppError> {
  SqliteSettingsRepo::new(&state).get(&key)
}

/// Scrie o setare a aplicației.
#[tauri::command]
pub fn settings_set(state: State<'_, Db>, key: String, value: String) -> Result<(), AppError> {
  SqliteSettingsRepo::new(&state).set(&key, &value)
}

/// Exportă o copie completă a bazei de date la calea dată.
#[tauri::command]
pub fn data_export(state: State<'_, Db>, path: String) -> Result<(), AppError> {
  let destination = validate_file_path(&path)?;
  state.export_to(std::path::Path::new(&destination))
}

/// Importă un fișier de copie de siguranță peste baza de date curentă.
#[tauri::command]
pub fn data_import(state: State<'_, Db>, path: String) -> Result<DataImportReport, AppError> {
  let source = validate_file_path(&path)?;
  state.replace_from(std::path::Path::new(&source))
}

/// Listează invitații, cu filtre și sortare.
#[tauri::command]
pub fn guests_list(state: State<'_, Db>, filter: GuestFilter) -> Result<Vec<Guest>, AppError> {
  SqliteGuestRepo::new(&state).list(&filter)
}

/// Citește un invitat după identificator.
#[tauri::command]
pub fn guests_get(state: State<'_, Db>, id: i64) -> Result<Guest, AppError> {
  SqliteGuestRepo::new(&state).get(id)
}

/// Creează un invitat, cu invitațiile pentru evenimentele date.
#[tauri::command]
pub fn guests_create(state: State<'_, Db>, input: NewGuest) -> Result<Guest, AppError> {
  SqliteGuestRepo::new(&state).create(&input)
}

/// Modifică parțial un invitat.
#[tauri::command]
pub fn guests_update(
  state: State<'_, Db>,
  id: i64,
  patch: GuestPatch,
) -> Result<Guest, AppError> {
  SqliteGuestRepo::new(&state).update(id, &patch)
}

/// Șterge logic un invitat (și însoțitorul, dacă există).
#[tauri::command]
pub fn guests_soft_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteGuestRepo::new(&state).soft_delete(id)
}

/// Restaurează un invitat șters (și însoțitorul, dacă există).
#[tauri::command]
pub fn guests_restore(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteGuestRepo::new(&state).restore(id)
}

/// Șterge logic mai mulți invitați deodată.
#[tauri::command]
pub fn guests_bulk_soft_delete(state: State<'_, Db>, ids: Vec<i64>) -> Result<(), AppError> {
  SqliteGuestRepo::new(&state).bulk_soft_delete(&ids)
}

/// Creează un însoțitor pentru invitatul dat.
#[tauri::command]
pub fn guests_create_plus_one(
  state: State<'_, Db>,
  guest_id: i64,
  name: Option<String>,
) -> Result<Guest, AppError> {
  SqliteGuestRepo::new(&state).create_plus_one(guest_id, name.as_deref())
}

/// Listează gospodăriile, cu numărul de membri.
#[tauri::command]
pub fn households_list(state: State<'_, Db>) -> Result<Vec<Household>, AppError> {
  SqliteHouseholdRepo::new(&state).list()
}

/// Creează o gospodărie.
#[tauri::command]
pub fn households_create(
  state: State<'_, Db>,
  input: NewHousehold,
) -> Result<Household, AppError> {
  SqliteHouseholdRepo::new(&state).create(&input)
}

/// Redenumește o gospodărie.
#[tauri::command]
pub fn households_rename(
  state: State<'_, Db>,
  id: i64,
  name: String,
) -> Result<Household, AppError> {
  SqliteHouseholdRepo::new(&state).rename(id, &name)
}

/// Șterge logic o gospodărie; membrii devin neasociați.
#[tauri::command]
pub fn households_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteHouseholdRepo::new(&state).delete(id)
}

/// Listează invitațiile unui invitat.
#[tauri::command]
pub fn invitations_list_for_guest(
  state: State<'_, Db>,
  guest_id: i64,
) -> Result<Vec<Invitation>, AppError> {
  SqliteInvitationRepo::new(&state).list_for_guest(guest_id)
}

/// Setează evenimentele la care este invitat un invitat.
#[tauri::command]
pub fn invitations_set_events(
  state: State<'_, Db>,
  guest_id: i64,
  event_ids: Vec<i64>,
) -> Result<Vec<Invitation>, AppError> {
  SqliteInvitationRepo::new(&state).set_events(guest_id, &event_ids)
}

/// Modifică parțial o invitație (status, canal, date, note).
#[tauri::command]
pub fn invitations_update(
  state: State<'_, Db>,
  id: i64,
  patch: InvitationPatch,
) -> Result<Invitation, AppError> {
  SqliteInvitationRepo::new(&state).update(id, &patch)
}

/// Modifică invitațiile pentru toți membrii unei gospodării.
#[tauri::command]
pub fn invitations_bulk_update_by_household(
  state: State<'_, Db>,
  household_id: i64,
  patch: InvitationPatch,
) -> Result<Vec<Invitation>, AppError> {
  SqliteInvitationRepo::new(&state).bulk_update_by_household(household_id, &patch)
}

/// Listează punctele din programul unui eveniment.
#[tauri::command]
pub fn itinerary_list(state: State<'_, Db>, event_id: i64) -> Result<Vec<ItineraryItem>, AppError> {
  SqliteItineraryRepo::new(&state).list(event_id)
}

/// Creează un punct în programul unui eveniment, la finalul listei.
#[tauri::command]
pub fn itinerary_create(
  state: State<'_, Db>,
  event_id: i64,
  title: String,
  start_time: Option<String>,
  day_date: Option<String>,
  location: Option<String>,
  responsible: Option<String>,
  notes: Option<String>,
) -> Result<ItineraryItem, AppError> {
  SqliteItineraryRepo::new(&state).create(&NewItineraryItem {
    event_id,
    title,
    start_time,
    day_date,
    location,
    responsible,
    notes,
  })
}

/// Modifică parțial un punct din program.
#[tauri::command]
pub fn itinerary_update(
  state: State<'_, Db>,
  id: i64,
  patch: ItineraryItemPatch,
) -> Result<ItineraryItem, AppError> {
  SqliteItineraryRepo::new(&state).update(id, &patch)
}

/// Șterge logic un punct din program.
#[tauri::command]
pub fn itinerary_soft_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteItineraryRepo::new(&state).soft_delete(id)
}

/// Restaurează un punct din program, la poziția avută.
#[tauri::command]
pub fn itinerary_restore(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteItineraryRepo::new(&state).restore(id)
}

/// Rescrie ordinea punctelor active ale unui eveniment.
#[tauri::command]
pub fn itinerary_reorder(
  state: State<'_, Db>,
  event_id: i64,
  ordered_ids: Vec<i64>,
) -> Result<Vec<ItineraryItem>, AppError> {
  SqliteItineraryRepo::new(&state).reorder(event_id, &ordered_ids)
}

/// Sortează programul după zi și oră; punctele fără zi sau fără oră rămân la final.
#[tauri::command]
pub fn itinerary_sort_by_time(
  state: State<'_, Db>,
  event_id: i64,
) -> Result<Vec<ItineraryItem>, AppError> {
  SqliteItineraryRepo::new(&state).sort_by_time(event_id)
}


/// Listează furnizorii activi.
#[tauri::command]
pub fn vendors_list(state: State<'_, Db>) -> Result<Vec<Vendor>, AppError> {
  SqliteVendorRepo::new(&state).list()
}

/// Citește un furnizor după identificator.
#[tauri::command]
pub fn vendors_get(state: State<'_, Db>, id: i64) -> Result<Vendor, AppError> {
  SqliteVendorRepo::new(&state).get(id)
}

/// Creează un furnizor.
#[tauri::command]
pub fn vendors_create(state: State<'_, Db>, input: NewVendor) -> Result<Vendor, AppError> {
  SqliteVendorRepo::new(&state).create(&input)
}

/// Modifică parțial un furnizor.
#[tauri::command]
pub fn vendors_update(
  state: State<'_, Db>,
  id: i64,
  patch: VendorPatch,
) -> Result<Vendor, AppError> {
  SqliteVendorRepo::new(&state).update(id, &patch)
}

/// Șterge logic un furnizor; întoarce numărul de cheltuieli active deconectate.
#[tauri::command]
pub fn vendors_delete(state: State<'_, Db>, id: i64) -> Result<i64, AppError> {
  SqliteVendorRepo::new(&state).soft_delete(id)
}

/// Listează cheltuielile, cu filtre și sortare.
#[tauri::command]
pub fn expenses_list(
  state: State<'_, Db>,
  filter: ExpenseFilter,
) -> Result<Vec<Expense>, AppError> {
  SqliteExpenseRepo::new(&state).list(&filter)
}

/// Citește o cheltuială după identificator.
#[tauri::command]
pub fn expenses_get(state: State<'_, Db>, id: i64) -> Result<Expense, AppError> {
  SqliteExpenseRepo::new(&state).get(id)
}

/// Creează o cheltuială.
#[tauri::command]
pub fn expenses_create(state: State<'_, Db>, input: NewExpense) -> Result<Expense, AppError> {
  SqliteExpenseRepo::new(&state).create(&input)
}

/// Modifică parțial o cheltuială.
#[tauri::command]
pub fn expenses_update(
  state: State<'_, Db>,
  id: i64,
  patch: ExpensePatch,
) -> Result<Expense, AppError> {
  SqliteExpenseRepo::new(&state).update(id, &patch)
}

/// Șterge logic o cheltuială (și plățile ei).
#[tauri::command]
pub fn expenses_soft_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteExpenseRepo::new(&state).soft_delete(id)
}

/// Restaurează o cheltuială ștersă (și plățile ei).
#[tauri::command]
pub fn expenses_restore(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteExpenseRepo::new(&state).restore(id)
}

/// Șterge logic mai multe cheltuieli deodată.
#[tauri::command]
pub fn expenses_bulk_soft_delete(state: State<'_, Db>, ids: Vec<i64>) -> Result<(), AppError> {
  SqliteExpenseRepo::new(&state).bulk_soft_delete(&ids)
}

/// Totalurile pentru setul vizibil de cheltuieli.
#[tauri::command]
pub fn expenses_totals(
  state: State<'_, Db>,
  filter: ExpenseFilter,
) -> Result<ExpenseTotals, AppError> {
  SqliteExpenseRepo::new(&state).totals(&filter)
}

/// Listează plățile, opțional filtrate după cheltuială.
#[tauri::command]
pub fn expense_payments_list(
  state: State<'_, Db>,
  expense_id: Option<i64>,
) -> Result<Vec<ExpensePayment>, AppError> {
  SqliteExpenseRepo::new(&state).list_payments(expense_id)
}

/// Creează o plată (efectivă sau planificată).
#[tauri::command]
pub fn expense_payments_create(
  state: State<'_, Db>,
  input: NewExpensePayment,
) -> Result<ExpensePayment, AppError> {
  SqliteExpenseRepo::new(&state).create_payment(&input)
}

/// Modifică parțial o plată.
#[tauri::command]
pub fn expense_payments_update(
  state: State<'_, Db>,
  id: i64,
  patch: ExpensePaymentPatch,
) -> Result<ExpensePayment, AppError> {
  SqliteExpenseRepo::new(&state).update_payment(id, &patch)
}

/// Șterge logic o plată.
#[tauri::command]
pub fn expense_payments_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteExpenseRepo::new(&state).delete_payment(id)
}

/// Marchează o plată ca efectivă, la data dată sau azi.
#[tauri::command]
pub fn expense_payments_mark_paid(
  state: State<'_, Db>,
  id: i64,
  date: Option<String>,
) -> Result<ExpensePayment, AppError> {
  SqliteExpenseRepo::new(&state).mark_payment_paid(id, date.as_deref())
}

/// Listează sarcinile, cu filtre și sortare.
#[tauri::command]
pub fn tasks_list(state: State<'_, Db>, filter: TaskFilter) -> Result<Vec<Task>, AppError> {
  SqliteTaskRepo::new(&state).list(&filter)
}

/// Citește o sarcină după identificator.
#[tauri::command]
pub fn tasks_get(state: State<'_, Db>, id: i64) -> Result<Task, AppError> {
  SqliteTaskRepo::new(&state).get(id)
}

/// Creează o sarcină.
#[tauri::command]
pub fn tasks_create(state: State<'_, Db>, input: NewTask) -> Result<Task, AppError> {
  SqliteTaskRepo::new(&state).create(&input)
}

/// Modifică parțial o sarcină.
#[tauri::command]
pub fn tasks_update(state: State<'_, Db>, id: i64, patch: TaskPatch) -> Result<Task, AppError> {
  SqliteTaskRepo::new(&state).update(id, &patch)
}

/// Marchează sau demontează finalizarea unei sarcini.
#[tauri::command]
pub fn tasks_toggle_done(state: State<'_, Db>, id: i64, done: bool) -> Result<Task, AppError> {
  SqliteTaskRepo::new(&state).toggle_done(id, done)
}

/// Șterge logic o sarcină.
#[tauri::command]
pub fn tasks_soft_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteTaskRepo::new(&state).soft_delete(id)
}

/// Restaurează o sarcină ștearsă.
#[tauri::command]
pub fn tasks_restore(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteTaskRepo::new(&state).restore(id)
}

/// Șterge logic mai multe sarcini deodată.
#[tauri::command]
pub fn tasks_bulk_soft_delete(state: State<'_, Db>, ids: Vec<i64>) -> Result<(), AppError> {
  SqliteTaskRepo::new(&state).bulk_soft_delete(&ids)
}

/// Marchează sau demontează finalizarea pentru mai multe sarcini.
#[tauri::command]
pub fn tasks_bulk_mark_done(
  state: State<'_, Db>,
  ids: Vec<i64>,
  done: bool,
) -> Result<Vec<Task>, AppError> {
  SqliteTaskRepo::new(&state).bulk_mark_done(&ids, done)
}

/// Sumarul sarcinilor pentru scopul ales.
#[tauri::command]
pub fn tasks_summary(state: State<'_, Db>, event_id: Option<i64>) -> Result<TaskSummary, AppError> {
  SqliteTaskRepo::new(&state).summary(event_id)
}

/// Listează cadourile, cu filtre și sortare.
#[tauri::command]
pub fn gifts_list(state: State<'_, Db>, filter: GiftFilter) -> Result<Vec<Gift>, AppError> {
  SqliteGiftRepo::new(&state).list(&filter)
}

/// Citește un cadou după identificator.
#[tauri::command]
pub fn gifts_get(state: State<'_, Db>, id: i64) -> Result<Gift, AppError> {
  SqliteGiftRepo::new(&state).get(id)
}

/// Creează un cadou.
#[tauri::command]
pub fn gifts_create(state: State<'_, Db>, input: NewGift) -> Result<Gift, AppError> {
  SqliteGiftRepo::new(&state).create(&input)
}

/// Modifică parțial un cadou.
#[tauri::command]
pub fn gifts_update(state: State<'_, Db>, id: i64, patch: GiftPatch) -> Result<Gift, AppError> {
  SqliteGiftRepo::new(&state).update(id, &patch)
}

/// Șterge logic un cadou.
#[tauri::command]
pub fn gifts_soft_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteGiftRepo::new(&state).soft_delete(id)
}

/// Restaurează un cadou șters.
#[tauri::command]
pub fn gifts_restore(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteGiftRepo::new(&state).restore(id)
}

/// Șterge logic mai multe cadouri deodată.
#[tauri::command]
pub fn gifts_bulk_soft_delete(state: State<'_, Db>, ids: Vec<i64>) -> Result<(), AppError> {
  SqliteGiftRepo::new(&state).bulk_soft_delete(&ids)
}

/// Mută mai multe cadouri la evenimentul dat; `None` înseamnă generale.
#[tauri::command]
pub fn gifts_bulk_set_event(
  state: State<'_, Db>,
  ids: Vec<i64>,
  event_id: Option<i64>,
) -> Result<(), AppError> {
  SqliteGiftRepo::new(&state).bulk_set_event(&ids, event_id)
}

/// Sumarul cadourilor pentru scopul ales.
#[tauri::command]
pub fn gifts_summary(
  state: State<'_, Db>,
  event_id: Option<i64>,
) -> Result<GiftSummary, AppError> {
  SqliteGiftRepo::new(&state).summary(event_id)
}

/// Setează restricțiile alimentare ale unui invitat.
#[tauri::command]
pub fn guests_set_tags(
  state: State<'_, Db>,
  guest_id: i64,
  tag_ids: Vec<i64>,
) -> Result<Vec<i64>, AppError> {
  SqliteGuestRepo::new(&state).set_tags(guest_id, &tag_ids)
}

/// Listează elementele meniului unui eveniment, opțional pe secțiune.
#[tauri::command]
pub fn menu_list(
  state: State<'_, Db>,
  event_id: i64,
  section: Option<String>,
) -> Result<Vec<MenuItem>, AppError> {
  SqliteMenuRepo::new(&state).list(event_id, section.as_deref())
}

/// Creează un element în meniul evenimentului.
#[tauri::command]
pub fn menu_create(state: State<'_, Db>, input: NewMenuItem) -> Result<MenuItem, AppError> {
  SqliteMenuRepo::new(&state).create(&input)
}

/// Modifică parțial un element din meniu.
#[tauri::command]
pub fn menu_update(
  state: State<'_, Db>,
  id: i64,
  patch: MenuItemPatch,
) -> Result<MenuItem, AppError> {
  SqliteMenuRepo::new(&state).update(id, &patch)
}

/// Șterge logic un element din meniu.
#[tauri::command]
pub fn menu_delete(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteMenuRepo::new(&state).soft_delete(id)
}

/// Restaurează un element șters din meniu.
#[tauri::command]
pub fn menu_restore(state: State<'_, Db>, id: i64) -> Result<(), AppError> {
  SqliteMenuRepo::new(&state).restore(id)
}

/// Înlocuiește restricțiile alimentare acoperite de un element.
#[tauri::command]
pub fn menu_set_tags(
  state: State<'_, Db>,
  item_id: i64,
  tag_ids: Vec<i64>,
) -> Result<MenuItem, AppError> {
  SqliteMenuRepo::new(&state).set_item_tags(item_id, &tag_ids)
}

/// Rescrie ordinea elementelor active ale unei secțiuni.
#[tauri::command]
pub fn menu_reorder(
  state: State<'_, Db>,
  event_id: i64,
  section: String,
  ordered_ids: Vec<i64>,
) -> Result<Vec<MenuItem>, AppError> {
  SqliteMenuRepo::new(&state).reorder(event_id, &section, &ordered_ids)
}

/// Sumarul meniului: persoane, restricții, costuri și avertismente.
#[tauri::command]
pub fn menu_summary(
  state: State<'_, Db>,
  event_id: i64,
  basis: Option<String>,
) -> Result<MenuSummary, AppError> {
  SqliteMenuRepo::new(&state).summary(event_id, basis.as_deref())
}

/// Listează mesele evenimentului, cu compoziția așezării.
#[tauri::command]
pub fn seating_tables_list(state: State<'_, Db>, event_id: i64) -> Result<Vec<SeatingTable>, AppError> {
  SqliteSeatingRepo::new(&state).list(event_id)
}

/// Creează o masă în evenimentul dat.
#[tauri::command]
pub fn seating_tables_create(
  state: State<'_, Db>,
  input: NewSeatingTable,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).create(&input)
}

/// Duplică o masă la poziția dată, fără invitați.
#[tauri::command]
pub fn seating_duplicate_table(
  state: State<'_, Db>,
  event_id: i64,
  table_id: i64,
  x: f64,
  y: f64,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).duplicate(event_id, table_id, x, y)
}

/// Modifică o masă (nume, formă, locuri).
#[tauri::command]
pub fn seating_tables_update(
  state: State<'_, Db>,
  id: i64,
  patch: SeatingTablePatch,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).update(id, &patch)
}

/// Șterge logic o masă, întorcând așezările pentru anulare.
#[tauri::command]
pub fn seating_tables_delete(state: State<'_, Db>, id: i64) -> Result<SeatingResult, AppError> {
  SqliteSeatingRepo::new(&state).soft_delete(id)
}

/// Restaurează o masă și reaplică așezările.
#[tauri::command]
pub fn seating_tables_restore(
  state: State<'_, Db>,
  id: i64,
  changes: Vec<SeatChange>,
) -> Result<SeatingResult, AppError> {
  SqliteSeatingRepo::new(&state).restore(id, &changes)
}

/// Listează invitații activi ai evenimentului, cu așezarea lor.
#[tauri::command]
pub fn seating_guests(state: State<'_, Db>, event_id: i64) -> Result<Vec<SeatingGuest>, AppError> {
  SqliteSeatingRepo::new(&state).seating_guests(event_id)
}

/// Mută sau așază un invitat la masă.
#[tauri::command]
pub fn seating_move(
  state: State<'_, Db>,
  event_id: i64,
  guest_id: i64,
  table_id: i64,
  seat_index: i64,
) -> Result<SeatingResult, AppError> {
  SqliteSeatingRepo::new(&state).seating_move(event_id, guest_id, table_id, seat_index)
}

/// Scoate un invitat de la masă.
#[tauri::command]
pub fn seating_unseat(
  state: State<'_, Db>,
  event_id: i64,
  guest_id: i64,
) -> Result<SeatingResult, AppError> {
  SqliteSeatingRepo::new(&state).seating_unseat(event_id, guest_id)
}

/// Așază un invitat în primul loc liber.
#[tauri::command]
pub fn seating_seat_first_free(
  state: State<'_, Db>,
  event_id: i64,
  guest_id: i64,
  table_id: i64,
) -> Result<SeatingResult, AppError> {
  SqliteSeatingRepo::new(&state).seating_seat_first_free(event_id, guest_id, table_id)
}

/// Așază membrii neașezați ai unui grup și însoțitorii lor.
#[tauri::command]
pub fn seating_seat_group(
  state: State<'_, Db>,
  event_id: i64,
  group_id: i64,
  table_id: i64,
) -> Result<SeatingGroupResult, AppError> {
  SqliteSeatingRepo::new(&state).seating_seat_group(event_id, group_id, table_id)
}

/// Aplică o listă de așezări, sărind conflictele.
#[tauri::command]
pub fn seating_apply(
  state: State<'_, Db>,
  event_id: i64,
  changes: Vec<SeatChange>,
) -> Result<SeatingResult, AppError> {
  SqliteSeatingRepo::new(&state).seating_apply(event_id, &changes)
}

/// Sumarul așezării pentru eveniment.
#[tauri::command]
pub fn seating_summary(state: State<'_, Db>, event_id: i64) -> Result<SeatingSummary, AppError> {
  SqliteSeatingRepo::new(&state).seating_summary(event_id)
}

/// Setează distribuția locurilor pe părți și golește pozițiile fixe.
#[tauri::command]
pub fn seating_layout_sides(
  state: State<'_, Db>,
  event_id: i64,
  table_id: i64,
  sides: Vec<i64>,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).layout_set_sides(event_id, table_id, &sides)
}

/// Fixează poziția unui loc, păstrând distribuția pe părți.
#[tauri::command]
pub fn seating_set_seat_position(
  state: State<'_, Db>,
  event_id: i64,
  table_id: i64,
  seat_index: i64,
  x: f64,
  y: f64,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).layout_set_seat_position(event_id, table_id, seat_index, x, y)
}

/// Golește pozițiile fixe, păstrând distribuția pe părți.
#[tauri::command]
pub fn seating_reset_layout(
  state: State<'_, Db>,
  event_id: i64,
  table_id: i64,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).layout_reset(event_id, table_id)
}

/// Mută masa pe planul de sală (poziție în procente și rotație în grade).
#[tauri::command]
pub fn seating_set_table_position(
  state: State<'_, Db>,
  event_id: i64,
  table_id: i64,
  x: f64,
  y: f64,
  rotation: i64,
) -> Result<SeatingTable, AppError> {
  SqliteSeatingRepo::new(&state).set_position(event_id, table_id, x, y, rotation)
}
