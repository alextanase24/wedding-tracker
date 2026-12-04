pub mod events;
pub mod expenses;
pub mod guests;
pub mod households;
pub mod invitations;
pub mod itinerary;
pub mod nomenclature;
pub mod settings;
pub mod tasks;
pub mod vendors;
pub mod gifts;
pub mod menu;
pub mod seating;

pub use events::SqliteEventRepo;
pub use expenses::SqliteExpenseRepo;
pub use gifts::SqliteGiftRepo;
pub use guests::SqliteGuestRepo;
pub use households::SqliteHouseholdRepo;
pub use invitations::SqliteInvitationRepo;
pub use itinerary::SqliteItineraryRepo;
pub use menu::SqliteMenuRepo;
pub use nomenclature::SqliteNomenclatureRepo;
pub use seating::SqliteSeatingRepo;
pub use settings::SqliteSettingsRepo;
pub use tasks::SqliteTaskRepo;
pub use vendors::SqliteVendorRepo;

use rusqlite::Connection;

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

/// Tabelele care pot referenția valori de nomenclator, ca perechi (tabel, coloană).
/// Se completează pe măsură ce apar tabele cu chei străine către `nomenclature`.
/// Tabelele obișnuite trebuie să aibă coloana `deleted_at`; tabelele de legătură
/// sunt verificate prin rândul-părinte, vezi `JOIN_PARENTS`.
pub const REFERENCING_TABLES: &[(&str, &str)] = &[
    ("guests", "guest_type_id"),
    ("guests", "side_id"),
    ("invitations", "status_id"),
    ("invitations", "channel_id"),
    ("expenses", "category_id"),
    ("expenses", "payer_id"),
    ("vendors", "vendor_type_id"),
    ("tasks", "category_id"),
    ("gifts", "gift_type_id"),
    ("guest_dietary_tags", "tag_id"),
    ("menu_item_tags", "tag_id"),
];

/// Tabelele de legătură și părintele care le dă viața: (tabel, cheie străină, părinte).
const JOIN_PARENTS: &[(&str, &str, &str)] = &[
    ("guest_dietary_tags", "guest_id", "guests"),
    ("menu_item_tags", "item_id", "menu_items"),
];

/// Întoarce cheia străină și tabelul-părinte pentru o tabelă de legătură.
pub(crate) fn join_parent(table: &str) -> Option<(&'static str, &'static str)> {
  JOIN_PARENTS
    .iter()
    .find(|(name, _, _)| *name == table)
    .map(|(_, foreign_key, parent)| (*foreign_key, *parent))
}

/// Numără doar referințele active (nesterșe logic) către identificatorul dat.
pub fn count_live_references(
  connection: &Connection,
  referencing: &[(&str, &str)],
  id: i64,
) -> Result<i64, AppError> {
  let mut total = 0;
  for (table, column) in referencing {
    // Rândurile de legătură sunt active doar cât timp părintele lor este activ.
    let count: i64 = match join_parent(table) {
      Some((foreign_key, parent)) => connection.query_row(
        &format!(
          "SELECT COUNT(*) FROM {table} j JOIN {parent} p ON p.id = j.{foreign_key} \
           WHERE j.{column} = ?1 AND p.deleted_at IS NULL"
        ),
        [id],
        |row| row.get(0),
      )?,
      None => connection.query_row(
        &format!("SELECT COUNT(*) FROM {table} WHERE {column} = ?1 AND deleted_at IS NULL"),
        [id],
        |row| row.get(0),
      )?,
    };
    total += count;
  }
  Ok(total)
}

/// Operații pe valorile de nomenclator.
pub trait NomenclatureRepo {
  /// Listează valorile active, opțional filtrate după tip.
  fn list(&self, kind: Option<&str>) -> Result<Vec<Nomenclature>, AppError>;

  /// Creează o valoare nouă, validând eticheta, codul și culoarea.
  fn create(&self, input: &NewNomenclature) -> Result<Nomenclature, AppError>;

  /// Modifică parțial o valoare existentă.
  fn update(&self, id: i64, patch: &NomenclaturePatch) -> Result<Nomenclature, AppError>;

  /// Șterge logic o valoare, dacă nu este rând de sistem și nu este folosită.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Mută o valoare cu o poziție în sus sau în jos, în cadrul tipului ei.
  fn move_value(&self, id: i64, direction: &str) -> Result<(), AppError>;

  /// Rescrie ordinea valorilor active ale unui tip; lista trebuie să acopere exact mulțimea lor.
  fn reorder(&self, kind: &str, ordered_ids: &[i64]) -> Result<Vec<Nomenclature>, AppError>;

  /// Mută toate referințele pe altă valoare și șterge logic valoarea sursă.
  fn reassign_delete(&self, id: i64, target_id: i64) -> Result<(), AppError>;

  /// Numără referințele active către valoarea dată.
  fn usage_count(&self, id: i64) -> Result<i64, AppError>;
}

/// Operații pe evenimentele nunții.
pub trait EventRepo {
  /// Listează evenimentele active.
  fn list(&self) -> Result<Vec<Event>, AppError>;

  /// Creează un eveniment, validând numele, data și locația.
  fn create(&self, input: &NewEvent) -> Result<Event, AppError>;

  /// Modifică parțial un eveniment (nume, data, locația, statutul de estimare).
  fn update(&self, id: i64, patch: &EventPatch) -> Result<Event, AppError>;

  /// Șterge logic un eveniment, deconectându-i invitațiile active, cheltuielile,
  /// sarcinile și punctele din program; întoarce numărul deconectat și punctele eliminate.
  fn soft_delete(&self, id: i64) -> Result<EventDeleteOutcome, AppError>;

  /// Numără invitațiile active atașate evenimentului dat.
  fn usage_count(&self, id: i64) -> Result<i64, AppError>;
}

/// Operații pe setările aplicației (cheie/valoare).
pub trait SettingsRepo {
  /// Citește o setare; `None` dacă nu există.
  fn get(&self, key: &str) -> Result<Option<String>, AppError>;

  /// Scrie (sau suprascrie) o setare.
  fn set(&self, key: &str, value: &str) -> Result<(), AppError>;
}

/// Operații pe invitați (inclusiv însoțitori).
pub trait GuestRepo {
  /// Listează invitații activi, aplicați filtrul dat.
  fn list(&self, filter: &GuestFilter) -> Result<Vec<Guest>, AppError>;

  /// Citește un invitat activ după identificator.
  fn get(&self, id: i64) -> Result<Guest, AppError>;

  /// Creează un invitat, cu invitațiile pentru evenimentele date.
  fn create(&self, input: &NewGuest) -> Result<Guest, AppError>;

  /// Modifică parțial un invitat.
  fn update(&self, id: i64, patch: &GuestPatch) -> Result<Guest, AppError>;

  /// Șterge logic un invitat; șterge și însoțitorul, dacă există.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Restaurează un invitat șters; restaurează și însoțitorul, dacă există.
  fn restore(&self, id: i64) -> Result<(), AppError>;

  /// Șterge logic mai mulți invitați deodată.
  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError>;

  /// Creează un însoțitor pentru invitatul dat, copiind partea și tipul.
  fn create_plus_one(&self, guest_id: i64, name: Option<&str>) -> Result<Guest, AppError>;

  /// Înlocuiește restricțiile alimentare ale invitatului.
  fn set_tags(&self, guest_id: i64, tag_ids: &[i64]) -> Result<Vec<i64>, AppError>;
}

/// Operații pe gospodării.
pub trait HouseholdRepo {
  /// Listează gospodăriile active, cu numărul de membri.
  fn list(&self) -> Result<Vec<Household>, AppError>;

  /// Creează o gospodărie.
  fn create(&self, input: &NewHousehold) -> Result<Household, AppError>;

  /// Redenumește o gospodărie.
  fn rename(&self, id: i64, name: &str) -> Result<Household, AppError>;

  /// Șterge logic o gospodărie; membrii devin neasociați.
  fn delete(&self, id: i64) -> Result<(), AppError>;
}

/// Operații pe invitații (invitatul la un eveniment).
pub trait InvitationRepo {
  /// Listează invitațiile active pentru un invitat.
  fn list_for_guest(&self, guest_id: i64) -> Result<Vec<Invitation>, AppError>;

  /// Setează evenimentele la care este invitat un invitat (înlocuiește setul existent).
  fn set_events(&self, guest_id: i64, event_ids: &[i64]) -> Result<Vec<Invitation>, AppError>;

  /// Modifică parțial o invitație, aplicând regulile de date.
  fn update(&self, id: i64, patch: &InvitationPatch) -> Result<Invitation, AppError>;

  /// Modifică invitațiile pentru toți membrii unei gospodării.
  fn bulk_update_by_household(
    &self,
    household_id: i64,
    patch: &InvitationPatch,
  ) -> Result<Vec<Invitation>, AppError>;
}

/// Operații pe programul unui eveniment.
pub trait ItineraryRepo {
  /// Listează punctele active ale evenimentului, în ordinea afișării.
  fn list(&self, event_id: i64) -> Result<Vec<ItineraryItem>, AppError>;

  /// Creează un punct la finalul programului evenimentului.
  fn create(&self, input: &NewItineraryItem) -> Result<ItineraryItem, AppError>;

  /// Modifică parțial un punct din program.
  fn update(&self, id: i64, patch: &ItineraryItemPatch) -> Result<ItineraryItem, AppError>;

  /// Șterge logic un punct, păstrându-i ordinea pentru restaurare.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Restaurează un punct șters, la poziția avută.
  fn restore(&self, id: i64) -> Result<(), AppError>;

  /// Rescrie ordinea punctelor active; lista trebuie să acopere exact mulțimea lor.
  fn reorder(&self, event_id: i64, ordered_ids: &[i64]) -> Result<Vec<ItineraryItem>, AppError>;

  /// Sortează stabil după oră: punctele cu oră crescător, cele fără oră la final.
  fn sort_by_time(&self, event_id: i64) -> Result<Vec<ItineraryItem>, AppError>;
}

/// Operații pe furnizorii cheltuielilor.
pub trait VendorRepo {
  /// Listează furnizorii activi.
  fn list(&self) -> Result<Vec<Vendor>, AppError>;

  /// Citește un furnizor activ după identificator.
  fn get(&self, id: i64) -> Result<Vendor, AppError>;

  /// Creează un furnizor, validând numele unic și tipul.
  fn create(&self, input: &NewVendor) -> Result<Vendor, AppError>;

  /// Modifică parțial un furnizor.
  fn update(&self, id: i64, patch: &VendorPatch) -> Result<Vendor, AppError>;

  /// Șterge logic un furnizor, deconectându-i cheltuielile; întoarce numărul celor active.
  fn soft_delete(&self, id: i64) -> Result<i64, AppError>;
}

/// Operații pe cheltuieli și plățile lor.
pub trait ExpenseRepo {
  /// Listează cheltuielile active, cu filtre și sortare.
  fn list(&self, filter: &ExpenseFilter) -> Result<Vec<Expense>, AppError>;

  /// Citește o cheltuială activă după identificator.
  fn get(&self, id: i64) -> Result<Expense, AppError>;

  /// Creează o cheltuială.
  fn create(&self, input: &NewExpense) -> Result<Expense, AppError>;

  /// Modifică parțial o cheltuială.
  fn update(&self, id: i64, patch: &ExpensePatch) -> Result<Expense, AppError>;

  /// Șterge logic o cheltuială și plățile ei.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Restaurează o cheltuială ștersă și plățile ei.
  fn restore(&self, id: i64) -> Result<(), AppError>;

  /// Șterge logic mai multe cheltuieli deodată.
  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError>;

  /// Totalurile pentru setul vizibil, cu aceleași filtre ca listarea.
  fn totals(&self, filter: &ExpenseFilter) -> Result<ExpenseTotals, AppError>;

  /// Listează plățile, opțional filtrate după cheltuială.
  fn list_payments(&self, expense_id: Option<i64>) -> Result<Vec<ExpensePayment>, AppError>;

  /// Creează o plată (efectivă sau planificată).
  fn create_payment(&self, input: &NewExpensePayment) -> Result<ExpensePayment, AppError>;

  /// Modifică parțial o plată.
  fn update_payment(
    &self,
    id: i64,
    patch: &ExpensePaymentPatch,
  ) -> Result<ExpensePayment, AppError>;

  /// Șterge logic o plată.
  fn delete_payment(&self, id: i64) -> Result<(), AppError>;

  /// Marchează o plată ca efectivă, la data dată sau azi.
  fn mark_payment_paid(&self, id: i64, date: Option<&str>) -> Result<ExpensePayment, AppError>;
}

/// Operații pe sarcini.
pub trait TaskRepo {
  /// Listează sarcinile active, cu filtre și sortare.
  fn list(&self, filter: &TaskFilter) -> Result<Vec<Task>, AppError>;

  /// Citește o sarcină activă după identificator.
  fn get(&self, id: i64) -> Result<Task, AppError>;

  /// Creează o sarcină.
  fn create(&self, input: &NewTask) -> Result<Task, AppError>;

  /// Modifică parțial o sarcină.
  fn update(&self, id: i64, patch: &TaskPatch) -> Result<Task, AppError>;

  /// Marchează sau demontează finalizarea, setând `done_on`.
  fn toggle_done(&self, id: i64, done: bool) -> Result<Task, AppError>;

  /// Șterge logic o sarcină.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Restaurează o sarcină ștearsă.
  fn restore(&self, id: i64) -> Result<(), AppError>;

  /// Șterge logic mai multe sarcini deodată.
  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError>;

  /// Marchează sau demontează finalizarea pentru mai multe sarcini.
  fn bulk_mark_done(&self, ids: &[i64], done: bool) -> Result<Vec<Task>, AppError>;

  /// Sumarul sarcinilor pentru scopul ales (eveniment plus generale).
  fn summary(&self, event_id: Option<i64>) -> Result<TaskSummary, AppError>;
}

/// Operații pe cadouri.
pub trait GiftRepo {
  /// Listează cadourile active, cu filtre și sortare.
  fn list(&self, filter: &GiftFilter) -> Result<Vec<Gift>, AppError>;

  /// Citește un cadou activ după identificator.
  fn get(&self, id: i64) -> Result<Gift, AppError>;

  /// Creează un cadou.
  fn create(&self, input: &NewGift) -> Result<Gift, AppError>;

  /// Modifică parțial un cadou.
  fn update(&self, id: i64, patch: &GiftPatch) -> Result<Gift, AppError>;

  /// Șterge logic un cadou.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Restaurează un cadou șters.
  fn restore(&self, id: i64) -> Result<(), AppError>;

  /// Șterge logic mai multe cadouri deodată.
  fn bulk_soft_delete(&self, ids: &[i64]) -> Result<(), AppError>;

  /// Mută mai multe cadouri la evenimentul dat; `None` înseamnă generale.
  fn bulk_set_event(&self, ids: &[i64], event_id: Option<i64>) -> Result<(), AppError>;

  /// Sumarul cadourilor pentru scopul ales (eveniment plus generale).
  fn summary(&self, event_id: Option<i64>) -> Result<GiftSummary, AppError>;
}

/// Operații pe meniul unui eveniment.
pub trait MenuRepo {
  /// Listează elementele active ale evenimentului, opțional filtrate după secțiune.
  fn list(&self, event_id: i64, section: Option<&str>) -> Result<Vec<MenuItem>, AppError>;

  /// Creează un element la finalul secțiunii, validând tipul și cantitățile.
  fn create(&self, input: &NewMenuItem) -> Result<MenuItem, AppError>;

  /// Modifică parțial un element din meniu.
  fn update(&self, id: i64, patch: &MenuItemPatch) -> Result<MenuItem, AppError>;

  /// Șterge logic un element din meniu.
  fn soft_delete(&self, id: i64) -> Result<(), AppError>;

  /// Restaurează un element șters, la poziția avută.
  fn restore(&self, id: i64) -> Result<(), AppError>;

  /// Înlocuiește restricțiile alimentare acoperite de un element.
  fn set_item_tags(&self, item_id: i64, tag_ids: &[i64]) -> Result<MenuItem, AppError>;

  /// Rescrie ordinea elementelor active ale unei secțiuni; lista trebuie să acopere exact mulțimea lor.
  fn reorder(
    &self,
    event_id: i64,
    section: &str,
    ordered_ids: &[i64],
  ) -> Result<Vec<MenuItem>, AppError>;

  /// Numără persoanele, restricțiile și costurile meniului pentru eveniment.
  fn summary(&self, event_id: i64, basis: Option<&str>) -> Result<MenuSummary, AppError>;
}

/// Operații pe mesele și așezările unui eveniment.
pub trait SeatingRepo {
  /// Listează mesele active ale evenimentului, cu compoziția așezării.
  fn list(&self, event_id: i64) -> Result<Vec<SeatingTable>, AppError>;

  /// Creează o masă, generând numele „Masa N” dacă lipsește.
  fn create(&self, input: &NewSeatingTable) -> Result<SeatingTable, AppError>;

  /// Duplică o masă la poziția dată, fără invitați și cu nume nou generat.
  fn duplicate(
    &self,
    event_id: i64,
    table_id: i64,
    x: f64,
    y: f64,
  ) -> Result<SeatingTable, AppError>;

  /// Modifică o masă; reducerea sub ultimul loc ocupat cere `confirm_removal`.
  fn update(&self, id: i64, patch: &SeatingTablePatch) -> Result<SeatingTable, AppError>;

  /// Șterge logic o masă, eliminând definitiv așezările ei și întorcându-le pentru anulare.
  fn soft_delete(&self, id: i64) -> Result<SeatingResult, AppError>;

  /// Restaurează o masă și reaplică așezările, sărind conflictele.
  fn restore(&self, id: i64, changes: &[SeatChange]) -> Result<SeatingResult, AppError>;

  /// Listează invitații activi ai evenimentului, cu așezarea lor.
  fn seating_guests(&self, event_id: i64) -> Result<Vec<SeatingGuest>, AppError>;

  /// Mută sau așază un invitat, cu interschimbare sau înlocuire.
  fn seating_move(
    &self,
    event_id: i64,
    guest_id: i64,
    table_id: i64,
    seat_index: i64,
  ) -> Result<SeatingResult, AppError>;

  /// Scoate un invitat de la masă.
  fn seating_unseat(&self, event_id: i64, guest_id: i64) -> Result<SeatingResult, AppError>;

  /// Așază un invitat în primul loc liber; eroare dacă masa este plină.
  fn seating_seat_first_free(
    &self,
    event_id: i64,
    guest_id: i64,
    table_id: i64,
  ) -> Result<SeatingResult, AppError>;

  /// Așază membrii neașezați ai unui grup și însoțitorii lor.
  fn seating_seat_group(
    &self,
    event_id: i64,
    group_id: i64,
    table_id: i64,
  ) -> Result<SeatingGroupResult, AppError>;

  /// Aplică o listă de așezări, sărind conflictele.
  fn seating_apply(
    &self,
    event_id: i64,
    changes: &[SeatChange],
  ) -> Result<SeatingResult, AppError>;

  /// Sumarul așezării pentru eveniment.
  fn seating_summary(&self, event_id: i64) -> Result<SeatingSummary, AppError>;

  /// Setează distribuția locurilor pe părți și golește pozițiile fixe.
  fn layout_set_sides(
    &self,
    event_id: i64,
    table_id: i64,
    sides: &[i64],
  ) -> Result<SeatingTable, AppError>;

  /// Fixează poziția unui loc, păstrând distribuția pe părți.
  fn layout_set_seat_position(
    &self,
    event_id: i64,
    table_id: i64,
    seat_index: i64,
    x: f64,
    y: f64,
  ) -> Result<SeatingTable, AppError>;

  /// Golește pozițiile fixe, păstrând distribuția pe părți.
  fn layout_reset(&self, event_id: i64, table_id: i64) -> Result<SeatingTable, AppError>;

  /// Mută masa pe plan: poziția în procente și rotația în grade.
  fn set_position(
    &self,
    event_id: i64,
    table_id: i64,
    x: f64,
    y: f64,
    rotation: i64,
  ) -> Result<SeatingTable, AppError>;
}
