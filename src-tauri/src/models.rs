use serde::{Deserialize, Serialize};

/// Valoare de nomenclator (listă controlată) folosită în aplicație.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Nomenclature {
  /// Identificatorul rândului.
  pub id: i64,
  /// Tipul listei (ex. `guest_type`).
  pub kind: String,
  /// Codul stabil, în engleză snake_case.
  pub code: String,
  /// Eticheta afișată utilizatorului.
  pub label: String,
  /// Culoarea hexazecimală opțională.
  pub color: Option<String>,
  /// Ordinea de afișare în cadrul tipului.
  pub sort_order: i64,
  /// `true` pentru rândurile livrate cu aplicația.
  pub is_system: bool,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Numărul de referințe active către această valoare.
  pub usage_count: i64,
}

/// Datele necesare creării unei valori de nomenclator.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewNomenclature {
  /// Tipul listei.
  pub kind: String,
  /// Codul unic în cadrul tipului.
  pub code: String,
  /// Eticheta afișată.
  pub label: String,
  /// Culoarea hexazecimală opțională.
  pub color: Option<String>,
  /// Ordinea de afișare; dacă lipsește, se pune la final.
  pub sort_order: Option<i64>,
}

/// Modificările parțiale ale unei valori de nomenclator.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NomenclaturePatch {
  /// Eticheta nouă; `null` este respins, eticheta fiind obligatorie.
  pub label: Option<Option<String>>,
  /// Culoarea nouă; `null` șterge culoarea, absența câmpului o lasă neschimbată.
  pub color: Option<Option<String>>,
  /// Ordinea nouă de afișare; `null` sau absența lasă valoarea neschimbată.
  pub sort_order: Option<i64>,
}

/// Evenimentul principal al nunții (cununie civilă/religioasă, nuntă).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
  /// Identificatorul rândului.
  pub id: i64,
  /// Numele evenimentului.
  pub name: String,
  /// Data în format ISO `YYYY-MM-DD`.
  pub date: Option<String>,
  /// Locația evenimentului.
  pub location: Option<String>,
  /// `true` dacă data este doar estimată.
  pub is_estimated: bool,
}

/// Datele necesare creării unui eveniment.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewEvent {
  /// Numele evenimentului; obligatoriu și unic între evenimentele active.
  pub name: String,
  /// Data în format ISO `YYYY-MM-DD`; `None` înseamnă dată estimată.
  pub date: Option<String>,
  /// Locația evenimentului.
  pub location: Option<String>,
  /// `true` dacă data este doar estimată.
  pub is_estimated: bool,
}

/// Modificările parțiale ale unui eveniment.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EventPatch {
  /// Numele nou; `null` sau absența câmpului lasă valoarea neschimbată.
  pub name: Option<String>,
  /// Data nouă în format ISO; `null` șterge data, absența câmpului o lasă neschimbată.
  pub date: Option<Option<String>>,
  /// Locația nouă; `null` șterge valoarea, absența câmpului o lasă neschimbată.
  pub location: Option<Option<String>>,
  /// Noul statut de estimare; `null` sau absența lasă valoarea neschimbată.
  pub is_estimated: Option<bool>,
}

/// Gospodăria (grupul) din care fac parte invitații.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Household {
  /// Identificatorul rândului.
  pub id: i64,
  /// Numele gospodăriei.
  pub name: String,
  /// Numărul de membri activi ai gospodăriei.
  pub member_count: i64,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
}

/// Datele necesare creării unei gospodării.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewHousehold {
  /// Numele gospodăriei.
  pub name: String,
}

/// Invitatul nunții.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Guest {
  /// Identificatorul rândului.
  pub id: i64,
  /// Numele invitatului; `None` doar pentru însoțitori fără nume.
  pub name: Option<String>,
  /// Numele afișat, calculat (ex. „Însoțitor <nume principal>”).
  pub display_name: String,
  /// Telefonul invitatului.
  pub phone: Option<String>,
  /// Adresa de e-mail a invitatului.
  pub email: Option<String>,
  /// Tipul invitatului (referință la nomenclatorul `guest_type`).
  pub guest_type_id: Option<i64>,
  /// Parte (referință la nomenclatorul `side`).
  pub side_id: Option<i64>,
  /// Grupul invitatului (referință la nomenclatorul `group`).
  pub group_id: Option<i64>,
  /// Numele grupului, calculat din nomenclator.
  pub group_name: Option<String>,
  /// Identificatorul invitatului principal, dacă este însoțitor.
  pub plus_one_of: Option<i64>,
  /// Categoria de vârstă (`adult` sau `child`).
  pub age_category: String,
  /// Note alimentare.
  pub dietary_notes: Option<String>,
  /// Note generale.
  pub notes: Option<String>,
  /// Restricțiile alimentare atașate (referințe la nomenclatorul `dietary_tag`).
  pub dietary_tag_ids: Vec<i64>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
}

/// Datele necesare creării unui invitat.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewGuest {
  /// Numele invitatului; obligatoriu pentru invitații obișnuite.
  pub name: Option<String>,
  /// Telefonul invitatului.
  pub phone: Option<String>,
  /// Adresa de e-mail.
  pub email: Option<String>,
  /// Tipul invitatului.
  pub guest_type_id: Option<i64>,
  /// Partea invitatului.
  pub side_id: Option<i64>,
  /// Grupul invitatului.
  pub group_id: Option<i64>,
  /// Categoria de vârstă; implicit `adult`.
  pub age_category: Option<String>,
  /// Note alimentare.
  pub dietary_notes: Option<String>,
  /// Note generale.
  pub notes: Option<String>,
  /// Evenimentele la care este invitat; implicit doar „Nuntă”.
  pub event_ids: Vec<i64>,
}

/// Modificările parțiale ale unui invitat.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GuestPatch {
  /// Numele nou; `null` îl șterge (doar pentru însoțitori).
  pub name: Option<Option<String>>,
  /// Telefonul nou; `null` șterge valoarea.
  pub phone: Option<Option<String>>,
  /// E-mailul nou; `null` șterge valoarea.
  pub email: Option<Option<String>>,
  /// Tipul nou; `null` îl șterge.
  pub guest_type_id: Option<Option<i64>>,
  /// Partea nouă; `null` o șterge.
  pub side_id: Option<Option<i64>>,
  /// Grupul nou; `null` îl șterge.
  pub group_id: Option<Option<i64>>,
  /// Categoria de vârstă nouă.
  pub age_category: Option<String>,
  /// Note alimentare noi; `null` șterge valoarea.
  pub dietary_notes: Option<Option<String>>,
  /// Note generale noi; `null` șterge valoarea.
  pub notes: Option<Option<String>>,
}

/// Filtrele pentru listarea invitaților.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GuestFilter {
  /// Filtru după eveniment (doar invitații pentru acel eveniment).
  pub event_id: Option<i64>,
  /// Căutare text în nume/telefon/e-mail.
  pub search: Option<String>,
  /// Filtru după tip.
  pub guest_type_id: Option<i64>,
  /// Filtru după parte.
  pub side_id: Option<i64>,
  /// Filtru după grup.
  pub group_id: Option<i64>,
  /// Filtru după statutul invitației (pentru evenimentul ales).
  pub invitation_status_id: Option<i64>,
  /// Filtru după restricția alimentară.
  pub dietary_tag_id: Option<i64>,
  /// Criteriul de sortare (`name`, `type`, `side`).
  pub sort: Option<String>,
}

/// Rândul de invitație (invitatul la un eveniment).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Invitation {
  /// Identificatorul rândului.
  pub id: i64,
  /// Invitatul.
  pub guest_id: i64,
  /// Evenimentul.
  pub event_id: i64,
  /// Statutul invitației (referință la nomenclatorul `invitation_status`).
  pub status_id: i64,
  /// Canalul de trimitere (referință la nomenclatorul `invitation_channel`).
  pub channel_id: Option<i64>,
  /// Data trimiterii.
  pub sent_on: Option<String>,
  /// Data răspunsului.
  pub responded_on: Option<String>,
  /// Data mementoului.
  pub remind_on: Option<String>,
  /// Note.
  pub notes: Option<String>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
}

/// Modificările parțiale ale unei invitații.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct InvitationPatch {
  /// Statutul nou.
  pub status_id: Option<i64>,
  /// Canalul nou; `null` îl șterge.
  pub channel_id: Option<Option<i64>>,
  /// Data trimiterii noi; `null` o șterge.
  pub sent_on: Option<Option<String>>,
  /// Data răspunsului nouă; `null` o șterge.
  pub responded_on: Option<Option<String>>,
  /// Data mementoului nouă; `null` o șterge.
  pub remind_on: Option<Option<String>>,
  /// Note noi; `null` le șterge.
  pub notes: Option<Option<String>>,
}

/// Punct din programul unui eveniment.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItineraryItem {
  /// Identificatorul rândului.
  pub id: i64,
  /// Evenimentul din care face parte punctul.
  pub event_id: i64,
  /// Titlul punctului din program.
  pub title: String,
  /// Ora de start în format „HH:mm”, 24h; opțională.
  pub start_time: Option<String>,
  /// Ziua calendaristică în format ISO „AAAA-LL-ZZ”; opțională.
  pub day_date: Option<String>,
  /// Locul desfășurării.
  pub location: Option<String>,
  /// Persoana responsabilă.
  pub responsible: Option<String>,
  /// Note.
  pub notes: Option<String>,
  /// Ordinea de afișare în cadrul evenimentului.
  pub sort_order: i64,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
}

/// Datele necesare creării unui punct din program.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewItineraryItem {
  /// Evenimentul din care face parte punctul.
  pub event_id: i64,
  /// Titlul punctului; obligatoriu.
  pub title: String,
  /// Ora de start în format „HH:mm”.
  pub start_time: Option<String>,
  /// Ziua calendaristică în format ISO „AAAA-LL-ZZ”.
  pub day_date: Option<String>,
  /// Locul desfășurării.
  pub location: Option<String>,
  /// Persoana responsabilă.
  pub responsible: Option<String>,
  /// Note.
  pub notes: Option<String>,
}

/// Modificările parțiale ale unui punct din program.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ItineraryItemPatch {
  /// Titlul nou.
  pub title: Option<String>,
  /// Ora nouă; `null` o șterge.
  pub start_time: Option<Option<String>>,
  /// Ziua nouă; `null` o șterge.
  pub day_date: Option<Option<String>>,
  /// Locul nou; `null` îl șterge.
  pub location: Option<Option<String>>,
  /// Responsabilul nou; `null` îl șterge.
  pub responsible: Option<Option<String>>,
  /// Note noi; `null` le șterge.
  pub notes: Option<Option<String>>,
}

/// Rezultatul ștergerii unui eveniment.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EventDeleteOutcome {
  /// Rândurile deconectate (invitații, cheltuieli, sarcini).
  pub unlinked: i64,
  /// Punctele din program eliminate logic.
  pub itinerary_items: i64,
  /// Elementele din meniu eliminate logic.
  pub menu_items: i64,
  /// Mesele eliminate logic.
  pub tables: i64,
}

/// Furnizorul unei cheltuieli (locație, catering, foto etc.).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Vendor {
  /// Identificatorul rândului.
  pub id: i64,
  /// Numele furnizorului.
  pub name: String,
  /// Tipul furnizorului (referință la nomenclatorul `vendor_type`).
  pub vendor_type_id: Option<i64>,
  /// Telefonul.
  pub phone: Option<String>,
  /// Adresa de e-mail.
  pub email: Option<String>,
  /// Note.
  pub notes: Option<String>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
}

/// Datele necesare creării unui furnizor.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewVendor {
  /// Numele furnizorului.
  pub name: String,
  /// Tipul furnizorului.
  pub vendor_type_id: Option<i64>,
  /// Telefonul.
  pub phone: Option<String>,
  /// Adresa de e-mail.
  pub email: Option<String>,
  /// Note.
  pub notes: Option<String>,
}

/// Modificările parțiale ale unui furnizor.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VendorPatch {
  /// Numele nou.
  pub name: Option<String>,
  /// Tipul nou; `null` îl șterge.
  pub vendor_type_id: Option<Option<i64>>,
  /// Telefonul nou; `null` îl șterge.
  pub phone: Option<Option<String>>,
  /// E-mailul nou; `null` îl șterge.
  pub email: Option<Option<String>>,
  /// Note noi; `null` le șterge.
  pub notes: Option<Option<String>>,
}

/// Cheltuiala nunții, cu sumele în subunități (zecimi de leu).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Expense {
  /// Identificatorul rândului.
  pub id: i64,
  /// Titlul cheltuieli.
  pub title: String,
  /// Categoria (referință la nomenclatorul `expense_category`).
  pub category_id: i64,
  /// Furnizorul, dacă există.
  pub vendor_id: Option<i64>,
  /// Evenimentul; `None` înseamnă cheltuială generală.
  pub event_id: Option<i64>,
  /// Cine plătește (referință la nomenclatorul `payer`).
  pub payer_id: Option<i64>,
  /// Suma estimată, în subunități.
  pub estimated_amount: i64,
  /// Suma efectivă, în subunități; `None` cât timp nu este cunoscută.
  pub actual_amount: Option<i64>,
  /// Note.
  pub notes: Option<String>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
  /// Total plătit (plăți efective), calculat.
  pub paid_total: i64,
  /// Suma de referință: actuală dacă există, altfel estimată.
  pub reference_amount: i64,
  /// Cât mai rămâne de plătit, fără valori negative.
  pub remaining: i64,
  /// `true` dacă s-a plătit mai mult decât suma de referință.
  pub overpaid: bool,
  /// Starea plății: `unpaid`, `partial`, `paid`.
  pub payment_status: String,
  /// `true` dacă există o plată planificată scadentă înainte de azi.
  pub overdue: bool,
  /// Suma totală planificată (plăți fără `paid_on`).
  pub planned_total: i64,
  /// Cea mai apropiată scadență dintre plățile neachitate.
  pub next_due_on: Option<String>,
}

/// Datele necesare creării unei cheltuieli.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewExpense {
  /// Titlul cheltuieli.
  pub title: String,
  /// Categoria.
  pub category_id: i64,
  /// Furnizorul.
  pub vendor_id: Option<i64>,
  /// Evenimentul; `None` înseamnă cheltuială generală.
  pub event_id: Option<i64>,
  /// Cine plătește.
  pub payer_id: Option<i64>,
  /// Suma estimată, în subunități.
  pub estimated_amount: i64,
  /// Suma efectivă, în subunități.
  pub actual_amount: Option<i64>,
  /// Note.
  pub notes: Option<String>,
}

/// Modificările parțiale ale unei cheltuieli.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExpensePatch {
  /// Titlul nou.
  pub title: Option<String>,
  /// Categoria nouă.
  pub category_id: Option<i64>,
  /// Furnizorul nou; `null` îl șterge.
  pub vendor_id: Option<Option<i64>>,
  /// Evenimentul nou; `null` mută cheltuiala la generale.
  pub event_id: Option<Option<i64>>,
  /// Cine plătește; `null` îl șterge.
  pub payer_id: Option<Option<i64>>,
  /// Suma estimată nouă.
  pub estimated_amount: Option<i64>,
  /// Suma efectivă nouă; `null` o șterge.
  pub actual_amount: Option<Option<i64>>,
  /// Note noi; `null` le șterge.
  pub notes: Option<Option<String>>,
}

/// Filtrele pentru listarea cheltuielilor.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExpenseFilter {
  /// Evenimentul ales; `None` înseamnă toate evenimentele.
  pub event_id: Option<i64>,
  /// Căutare text în titlu și numele furnizorului.
  pub search: Option<String>,
  /// Filtru după categorie.
  pub category_id: Option<i64>,
  /// Filtru după furnizor.
  pub vendor_id: Option<i64>,
  /// Filtru după cine plătește.
  pub payer_id: Option<i64>,
  /// Filtru după starea plății (`unpaid`, `partial`, `paid`, `overpaid`).
  pub payment_status: Option<String>,
  /// Doar cheltuielile cu plăți scadente înainte de azi.
  pub only_overdue: Option<bool>,
  /// Criteriul de sortare (`title`, `category`, `estimated`, `actual`, `paid`, `due`).
  pub sort: Option<String>,
}

/// O plată (efectivă sau planificată) a unei cheltuieli.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpensePayment {
  /// Identificatorul rândului.
  pub id: i64,
  /// Cheltuiala căreia îi aparține.
  pub expense_id: i64,
  /// Suma, în subunități.
  pub amount: i64,
  /// Scadența, pentru plățile planificate.
  pub due_on: Option<String>,
  /// Data plății efective; `None` pentru o plată planificată.
  pub paid_on: Option<String>,
  /// Notă.
  pub note: Option<String>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
}

/// Datele necesare creării unei plăți.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewExpensePayment {
  /// Cheltuiala.
  pub expense_id: i64,
  /// Suma, în subunități.
  pub amount: i64,
  /// Scadența.
  pub due_on: Option<String>,
  /// Data plății efective; `None` pentru plată planificată.
  pub paid_on: Option<String>,
  /// Nota.
  pub note: Option<String>,
}

/// Modificările parțiale ale unei plăți.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExpensePaymentPatch {
  /// Suma nouă.
  pub amount: Option<i64>,
  /// Scadența nouă; `null` o șterge.
  pub due_on: Option<Option<String>>,
  /// Data plății noi; `null` o șterge.
  pub paid_on: Option<Option<String>>,
  /// Nota nouă; `null` o șterge.
  pub note: Option<Option<String>>,
}

/// Totalurile pentru setul vizibil de cheltuieli.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ExpenseTotals {
  /// Suma estimatelor.
  pub estimated: i64,
  /// Suma actualelor, unde există.
  pub actual: i64,
  /// Suma plăților efective.
  pub paid: i64,
  /// Suma rămășițelor per cheltuială.
  pub remaining: i64,
}

/// Sarcina din lista de lucru, cu finalizare derivată din `done_on`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
  /// Identificatorul rândului.
  pub id: i64,
  /// Titlul sarcinii.
  pub title: String,
  /// Note.
  pub notes: Option<String>,
  /// Categoria (referință la nomenclatorul `task_category`).
  pub category_id: Option<i64>,
  /// Evenimentul; `None` înseamnă sarcină generală.
  pub event_id: Option<i64>,
  /// Scadența, dată calendaristică ISO.
  pub due_on: Option<String>,
  /// Data finalizării; `None` înseamnă sarcină deschisă.
  pub done_on: Option<String>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
  /// `true` dacă sarcina este finalizată.
  pub done: bool,
  /// `true` dacă nu este finalizată și scadența este înainte de azi.
  pub overdue: bool,
}

/// Datele necesare creării unei sarcini.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewTask {
  /// Titlul sarcinii.
  pub title: String,
  /// Note.
  pub notes: Option<String>,
  /// Categoria.
  pub category_id: Option<i64>,
  /// Evenimentul; `None` înseamnă sarcină generală.
  pub event_id: Option<i64>,
  /// Scadența.
  pub due_on: Option<String>,
}

/// Modificările parțiale ale unei sarcini.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TaskPatch {
  /// Titlul nou.
  pub title: Option<String>,
  /// Note noi; `null` le șterge.
  pub notes: Option<Option<String>>,
  /// Categoria nouă; `null` o șterge.
  pub category_id: Option<Option<i64>>,
  /// Evenimentul nou; `null` o mută la generale.
  pub event_id: Option<Option<i64>>,
  /// Scadența nouă; `null` o șterge.
  pub due_on: Option<Option<String>>,
}

/// Filtrele pentru listarea sarcinilor.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TaskFilter {
  /// Evenimentul ales; `None` înseamnă toate evenimentele.
  pub event_id: Option<i64>,
  /// Căutare text în titlu și note.
  pub search: Option<String>,
  /// Filtru după categorie.
  pub category_id: Option<i64>,
  /// Starea: `open`, `done` sau `all`.
  pub status: Option<String>,
  /// Doar sarcinile deschise cu scadența înainte de azi.
  pub only_overdue: Option<bool>,
  /// Criteriul de sortare (`due`, `title`, `category`).
  pub sort: Option<String>,
}

/// Sumarul sarcinilor pentru scopul ales.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TaskSummary {
  /// Sarcini deschise.
  pub open: i64,
  /// Sarcini deschise cu scadența înainte de azi.
  pub overdue: i64,
  /// Sarcini finalizate.
  pub done: i64,
  /// Sarcini deschise cu scadența în următoarele 7 zile (azi inclus).
  pub due_next_7_days: i64,
  /// Următoarele 3 sarcini deschise după scadență.
  pub upcoming: Vec<Task>,
}

/// Cadoul oferit de un invitat sau de un donator liber.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gift {
  /// Identificatorul rândului.
  pub id: i64,
  /// Invitatul care a oferit cadoul; `None` pentru donator liber.
  pub guest_id: Option<i64>,
  /// Numele donatorului liber; `None` când există invitat.
  pub giver_name: Option<String>,
  /// Numele afișat al donatorului, chiar și pentru invitați șterși logic.
  pub giver_display_name: String,
  /// Evenimentul; `None` înseamnă cadou general.
  pub event_id: Option<i64>,
  /// Tipul cadoului (referință la nomenclatorul `gift_type`).
  pub gift_type_id: i64,
  /// Suma în subunități; `None` pentru tipurile ne-monetare.
  pub amount: Option<i64>,
  /// Descrierea cadoului.
  pub description: Option<String>,
  /// Data primirii, în format ISO `YYYY-MM-DD`.
  pub received_on: Option<String>,
  /// Note.
  pub notes: Option<String>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
}

/// Datele necesare creării unui cadou.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewGift {
  /// Invitatul care oferă; `None` pentru donator liber.
  pub guest_id: Option<i64>,
  /// Numele donatorului liber.
  pub giver_name: Option<String>,
  /// Evenimentul; `None` înseamnă cadou general.
  pub event_id: Option<i64>,
  /// Tipul cadoului.
  pub gift_type_id: i64,
  /// Suma în subunități.
  pub amount: Option<i64>,
  /// Descrierea.
  pub description: Option<String>,
  /// Data primirii.
  pub received_on: Option<String>,
  /// Note.
  pub notes: Option<String>,
}

/// Modificările parțiale ale unui cadou.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GiftPatch {
  /// Invitatul nou; `null` îl șterge.
  pub guest_id: Option<Option<i64>>,
  /// Numele donatorului liber; `null` îl șterge.
  pub giver_name: Option<Option<String>>,
  /// Evenimentul nou; `null` mută la generale.
  pub event_id: Option<Option<i64>>,
  /// Tipul nou.
  pub gift_type_id: Option<i64>,
  /// Suma nouă; `null` o șterge.
  pub amount: Option<Option<i64>>,
  /// Descrierea nouă; `null` o șterge.
  pub description: Option<Option<String>>,
  /// Data primirii noi; `null` o șterge.
  pub received_on: Option<Option<String>>,
  /// Note noi; `null` le șterge.
  pub notes: Option<Option<String>>,
}

/// Filtrele pentru listarea cadourilor.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GiftFilter {
  /// Evenimentul ales; `None` înseamnă toate evenimentele.
  pub event_id: Option<i64>,
  /// Căutare text în donator, note și descriere.
  pub search: Option<String>,
  /// Filtru după tip.
  pub gift_type_id: Option<i64>,
  /// Criteriul de sortare (`received`, `giver`, `amount`).
  pub sort: Option<String>,
}

/// Sumarul cadourilor pentru scopul ales.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GiftSummary {
  /// Suma cadourilor monetare, în subunități.
  pub money_total: i64,
  /// Numărul cadourilor.
  pub gifts_count: i64,
}

/// Element din meniul unui eveniment (mâncare sau băutură).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MenuItem {
  /// Identificatorul rândului.
  pub id: i64,
  /// Evenimentul din care face parte.
  pub event_id: i64,
  /// Secțiunea: `food` sau `drink`.
  pub section: String,
  /// Tipul elementului (referință la `food_type` sau `drink_type`).
  pub type_id: i64,
  /// Numele afișat.
  pub name: String,
  /// Descrierea.
  pub description: Option<String>,
  /// Cui se aplică: `all`, `adults` sau `children`.
  pub applies_to: String,
  /// Cantitatea pe persoană, în sutimi.
  pub qty_per_person_x100: Option<i64>,
  /// Unitatea de măsură.
  pub unit: Option<String>,
  /// Prețul pe persoană, în subunități.
  pub price_per_person: Option<i64>,
  /// Ordinea de afișare în cadrul secțiunii.
  pub sort_order: i64,
  /// Restricțiile alimentare acoperite (referințe la `dietary_tag`).
  pub tag_ids: Vec<i64>,
  /// Cantitatea totală calculată, în sutimi.
  pub total_quantity_x100: Option<i64>,
  /// Costul total calculat, în subunități.
  pub total_cost: Option<i64>,
  /// Momentul ștergerii logice, dacă rândul a fost șters.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
}

/// Datele necesare creării unui element din meniu.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewMenuItem {
  /// Evenimentul din care face parte.
  pub event_id: i64,
  /// Secțiunea: `food` sau `drink`.
  pub section: String,
  /// Tipul elementului.
  pub type_id: i64,
  /// Numele afișat.
  pub name: String,
  /// Descrierea.
  pub description: Option<String>,
  /// Cui se aplică; implicit `all`.
  pub applies_to: Option<String>,
  /// Cantitatea pe persoană, în sutimi.
  pub qty_per_person_x100: Option<i64>,
  /// Unitatea de măsură.
  pub unit: Option<String>,
  /// Prețul pe persoană, în subunități.
  pub price_per_person: Option<i64>,
}

/// Modificările parțiale ale unui element din meniu.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MenuItemPatch {
  /// Secțiunea nouă.
  pub section: Option<String>,
  /// Tipul nou.
  pub type_id: Option<i64>,
  /// Numele nou.
  pub name: Option<String>,
  /// Descrierea nouă; `null` o șterge.
  pub description: Option<Option<String>>,
  /// Destinația nouă.
  pub applies_to: Option<String>,
  /// Cantitatea nouă; `null` o șterge.
  pub qty_per_person_x100: Option<Option<i64>>,
  /// Unitatea nouă; `null` o șterge.
  pub unit: Option<Option<String>>,
  /// Prețul nou; `null` îl șterge.
  pub price_per_person: Option<Option<i64>>,
}

/// Numărul de persoane luat în calcul, pe categorii.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MenuHeadcount {
  /// Totalul persoanelor.
  pub all: i64,
  /// Adulții.
  pub adults: i64,
  /// Copiii.
  pub children: i64,
}

/// O restricție alimentară cu numărul de invitați care o au.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MenuTagCount {
  /// Restricția alimentară.
  pub tag_id: i64,
  /// Eticheta restricției.
  pub tag_label: String,
  /// Numărul de invitați numărați care o au.
  pub guests: i64,
}

/// Sumarul meniului pentru un eveniment.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MenuSummary {
  /// Numărul de persoane luat în calcul.
  pub headcount: MenuHeadcount,
  /// Numărul de invitați pentru fiecare restricție alimentară.
  pub tag_guest_counts: Vec<MenuTagCount>,
  /// Costul total, în subunități.
  pub total_cost: i64,
  /// Costul pe persoană, în subunități; `None` fără persoane.
  pub cost_per_person: Option<i64>,
  /// Restricții cu invitați dar fără niciun fel de mâncare care le acoperă.
  pub coverage_warnings: Vec<MenuTagCount>,
}

/// Numărul de invitați pe o parte, la o masă.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingSideCount {
  /// Partea (referință la nomenclatorul `side`).
  pub side_id: i64,
  /// Numărul de invitați din partea respectivă.
  pub count: i64,
}

/// Numărul de invitați pe un grup, la o masă.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingGroupCount {
  /// Grupul (gospodăria).
  pub id: i64,
  /// Numele grupului.
  pub name: String,
  /// Numărul de invitați din grup.
  pub count: i64,
}

/// Poziția fixă a unui loc, în procente (0..100) față de container.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatPosition {
  /// Indexul locului, `0..seats-1`.
  pub seat_index: i64,
  /// Poziția pe orizontală, procent 0..100.
  pub x: f64,
  /// Poziția pe verticală, procent 0..100.
  pub y: f64,
}

/// Layout-ul unei mese: locuri pe părți și poziții fixe.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingLayout {
  /// Locurile pe părți (doar pătrat: 4, dreptunghi: 2); `None` pentru rotund/oval/head.
  pub sides: Option<Vec<i64>>,
  /// Pozițiile fixe, indexate după locul ocupat; `None` înseamnă aliniere automată.
  pub positions: Option<Vec<SeatPosition>>,
}

/// O masă a evenimentului, cu compoziția așezării.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeatingTable {
  /// Identificatorul rândului.
  pub id: i64,
  /// Evenimentul din care face parte masa.
  pub event_id: i64,
  /// Numele mesei.
  pub name: String,
  /// Forma mesei (`round`, `oval`, `square`, `rectangle`, `head`).
  pub shape: String,
  /// Numărul de locuri.
  pub seats: i64,
  /// Spațiul minim păstrat între locuri, în procente 0..10.
  pub seat_gap: i64,
  /// Ordinea de afișare în cadrul evenimentului.
  pub sort_order: i64,
  /// Momentul ștergerii logice, dacă masa a fost ștearsă.
  pub deleted_at: Option<String>,
  /// Momentul creării.
  pub created_at: String,
  /// Momentul ultimei modificări.
  pub updated_at: String,
  /// Numărul de invitați așezați la masă.
  pub seated_count: i64,
  /// Compoziția pe părți.
  pub sides: Vec<SeatingSideCount>,
  /// Compoziția pe grupuri.
  pub groups: Vec<SeatingGroupCount>,
  /// Numărul de invitați refuzați care sunt totuși așezați.
  pub declined_seated: i64,
  /// Layout-ul mesei (părți + poziții fixe); `None` înseamnă aliniere automată.
  pub layout: Option<SeatingLayout>,
  /// Poziția pe orizontală pe planul de sală, în procente 0..100.
  pub pos_x: f64,
  /// Poziția pe verticală pe planul de sală, în procente 0..100.
  pub pos_y: f64,
  /// Rotația mesei în grade, multiplu de 15 între 0 și 345.
  pub rotation: i64,
}

/// Datele necesare creării unei mese.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct NewSeatingTable {
  /// Evenimentul din care face parte masa.
  pub event_id: i64,
  /// Numele mesei; dacă lipsește, se generează „Masa N”.
  pub name: Option<String>,
  /// Forma mesei.
  pub shape: String,
  /// Numărul de locuri; implicit 10.
  pub seats: Option<i64>,
}

/// Modificările unei mese; `confirm_removal` acceptă reducerea sub ultimul loc ocupat.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingTablePatch {
  /// Numele nou.
  pub name: Option<String>,
  /// Forma nouă.
  pub shape: Option<String>,
  /// Numărul nou de locuri.
  pub seats: Option<i64>,
  /// Spațiul nou între locuri, în procente 0..10.
  pub seat_gap: Option<i64>,
  /// `true` pentru a accepta reducerea sub ultimul loc ocupat.
  pub confirm_removal: bool,
}

/// Referința la un loc (masă + index).
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatRef {
  /// Masă.
  pub table_id: i64,
  /// Indexul locului, `0..seats-1`.
  pub seat_index: i64,
}

/// O modificare de așezare, folosită pentru anulare.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatChange {
  /// Invitatul.
  pub guest_id: i64,
  /// Locul de dinainte, dacă exista.
  pub from: Option<SeatRef>,
  /// Locul nou, dacă s-a așezat.
  pub to: Option<SeatRef>,
}

/// Rezultatul unei comenzi de așezare.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingResult {
  /// Modificările aplicate.
  pub changes: Vec<SeatChange>,
  /// Numărul de intrări sărite la aplicare.
  pub skipped: i64,
}

/// Rezultatul așezării unui grup.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingGroupResult {
  /// Numărul de persoane așezate.
  pub seated: i64,
  /// Numărul de persoane care nu au încăput.
  pub not_fit: i64,
  /// Modificările aplicate.
  pub changes: Vec<SeatChange>,
}

/// Așezarea unui invitat (masă + loc).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingGuestAssignment {
  /// Masă.
  pub table_id: i64,
  /// Numele mesei.
  pub table_name: String,
  /// Indexul locului.
  pub seat_index: i64,
}

/// Invitatul în lista de așezare, cu invitația și așezarea sa.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingGuest {
  /// Identificatorul invitatului.
  pub id: i64,
  /// Numele afișat.
  pub display_name: String,
  /// `true` pentru copii.
  pub is_child: bool,
  /// Identificatorul invitatului principal, dacă este însoțitor.
  pub plus_one_of: Option<i64>,
  /// Grupul (gospodăria).
  pub group_id: Option<i64>,
  /// Numele grupului.
  pub group_name: Option<String>,
  /// Partea.
  pub side_id: Option<i64>,
  /// Codul statutului invitației.
  pub status_code: String,
  /// Așezarea, dacă există.
  pub assignment: Option<SeatingGuestAssignment>,
}

/// Sumarul așezării pentru un eveniment.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeatingSummary {
  /// Numărul de mese active.
  pub tables_count: i64,
  /// Totalul locurilor pe mesele active.
  pub seats_total: i64,
  /// Numărul de invitați așezați.
  pub seated: i64,
  /// Numărul de invitați neașezați (fără refuzați).
  pub unseated: i64,
  /// Numărul de locuri libere.
  pub free_seats: i64,
  /// Gradul de ocupare, procent întreg rotunjit half-up.
  pub occupancy_percent: i64,
  /// Numărul de locuri care lipsesc (fără valori negative).
  pub missing_seats: i64,
  /// Numărul de invitați refuzați care sunt așezați.
  pub declined_seated: i64,
}
