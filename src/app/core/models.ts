/**
 * DTO-urile partajate cu backend-ul Rust (serde camelCase).
 */

/** Valoare de nomenclator (listă controlată). */
export interface Nomenclature {
  /** Identificatorul rândului. */
  id: number;
  /** Tipul listei (ex. `guest_type`). */
  kind: string;
  /** Codul stabil, în engleză snake_case. */
  code: string;
  /** Eticheta afișată utilizatorului. */
  label: string;
  /** Culoarea hexazecimală opțională. */
  color: string | null;
  /** Ordinea de afișare în cadrul tipului. */
  sortOrder: number;
  /** `true` pentru rândurile livrate cu aplicația. */
  isSystem: boolean;
  /** Momentul ștergerii logice, dacă rândul a fost șters. */
  deletedAt: string | null;
  /** Numărul de referințe active către această valoare. */
  usageCount: number;
}

/** Direcția de mutare a unei valori de nomenclator. */
export type NomenclatureMoveDirection = 'up' | 'down';

/** Datele necesare creării unei valori de nomenclator. */
export interface NewNomenclature {
  /** Tipul listei. */
  kind: string;
  /** Codul unic în cadrul tipului. */
  code: string;
  /** Eticheta afișată. */
  label: string;
  /** Culoarea hexazecimală opțională. */
  color?: string | null;
  /** Ordinea de afișare; dacă lipsește, se pune la final. */
  sortOrder?: number | null;
}

/** Modificările parțiale ale unei valori de nomenclator. */
export interface NomenclaturePatch {
  /** Eticheta nouă; `null` este respins, eticheta fiind obligatorie. */
  label?: string | null;
  /** Culoarea nouă; `null` șterge culoarea, absența câmpului o lasă neschimbată. */
  color?: string | null;
  /** Ordinea nouă de afișare; `null` sau absența lasă valoarea neschimbată. */
  sortOrder?: number | null;
}

/** Evenimentul principal al nunții (cununie, nuntă). */
export interface Event {
  /** Identificatorul rândului. */
  id: number;
  /** Numele evenimentului. */
  name: string;
  /** Data în format ISO `YYYY-MM-DD`. */
  date: string | null;
  /** Locația evenimentului. */
  location: string | null;
  /** `true` dacă data este doar estimată. */
  isEstimated: boolean;
}

/** Datele necesare creării unui eveniment. */
export interface NewEvent {
  /** Numele evenimentului; obligatoriu și unic între evenimentele active. */
  name: string;
  /** Data în format ISO `YYYY-MM-DD`; `null` înseamnă dată estimată. */
  date?: string | null;
  /** Locația evenimentului. */
  location?: string | null;
  /** `true` dacă data este doar estimată. */
  isEstimated?: boolean;
}

/** Modificările parțiale ale unui eveniment. */
export interface EventPatch {
  /** Numele nou; `null` sau absența câmpului lasă valoarea neschimbată. */
  name?: string | null;
  /** Data nouă în format ISO; `null` șterge data, absența câmpului o lasă neschimbată. */
  date?: string | null;
  /** Locația nouă; `null` sau textul vid șterge valoarea, absența o lasă neschimbată. */
  location?: string | null;
  /** Noul statut de estimare; `null` sau absența lasă valoarea neschimbată. */
  isEstimated?: boolean | null;
}

/** Eroarea tipizată întoarsă de comenzile Tauri. */
export type AppError =
  | { kind: 'validation'; message: string }
  | { kind: 'not_found'; message: string }
  | { kind: 'in_use'; message: string; count: number }
  | { kind: 'system_row'; message: string }
  | { kind: 'database'; message: string };

/** Gospodăria (grupul) din care fac parte invitații. */
export interface Household {
  /** Identificatorul rândului. */
  id: number;
  /** Numele gospodăriei. */
  name: string;
  /** Numărul de membri activi. */
  memberCount: number;
  /** Momentul ștergerii logice, dacă rândul a fost șters. */
  deletedAt: string | null;
}

/** Datele necesare creării unei gospodării. */
export interface NewHousehold {
  /** Numele gospodăriei. */
  name: string;
}

/** Invitatul nunții. */
export interface Guest {
  /** Identificatorul rândului. */
  id: number;
  /** Numele invitatului; `null` doar pentru însoțitori fără nume. */
  name: string | null;
  /** Numele afișat, calculat (ex. „Însoțitor <nume principal>”). */
  displayName: string;
  /** Telefonul invitatului. */
  phone: string | null;
  /** Adresa de e-mail. */
  email: string | null;
  /** Tipul invitatului. */
  guestTypeId: number | null;
  /** Partea invitatului. */
  sideId: number | null;
  /** Grupul invitatului (referință la nomenclatorul `group`). */
  groupId: number | null;
  /** Numele grupului, calculat din nomenclator. */
  groupName: string | null;
  /** Identificatorul invitatului principal, dacă este însoțitor. */
  plusOneOf: number | null;
  /** Categoria de vârstă (`adult` sau `child`). */
  ageCategory: string;
  /** Note alimentare. */
  dietaryNotes: string | null;
  /** Note generale. */
  notes: string | null;
  /** Restricțiile alimentare atașate. */
  dietaryTagIds: number[];
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
}

/** Datele necesare creării unui invitat. */
export interface NewGuest {
  /** Numele invitatului. */
  name?: string | null;
  /** Telefonul. */
  phone?: string | null;
  /** E-mailul. */
  email?: string | null;
  /** Tipul invitatului. */
  guestTypeId?: number | null;
  /** Partea. */
  sideId?: number | null;
  /** Grupul. */
  groupId?: number | null;
  /** Categoria de vârstă; implicit `adult`. */
  ageCategory?: string | null;
  /** Note alimentare. */
  dietaryNotes?: string | null;
  /** Note generale. */
  notes?: string | null;
  /** Evenimentele la care este invitat; implicit doar „Nuntă”. */
  eventIds?: number[];
}

/** Modificările parțiale ale unui invitat. */
export interface GuestPatch {
  /** Numele nou; `null` îl șterge (doar pentru însoțitori). */
  name?: string | null;
  /** Telefonul nou; `null` șterge valoarea. */
  phone?: string | null;
  /** E-mailul nou; `null` șterge valoarea. */
  email?: string | null;
  /** Tipul nou; `null` îl șterge. */
  guestTypeId?: number | null;
  /** Partea nouă; `null` o șterge. */
  sideId?: number | null;
  /** Grupul nou; `null` îl șterge. */
  groupId?: number | null;
  /** Categoria de vârstă nouă. */
  ageCategory?: string | null;
  /** Note alimentare noi; `null` șterge valoarea. */
  dietaryNotes?: string | null;
  /** Note generale noi; `null` șterge valoarea. */
  notes?: string | null;
}

/** Filtrele pentru listarea invitaților. */
export interface GuestFilter {
  /** Filtru după eveniment. */
  eventId?: number | null;
  /** Căutare text în nume/telefon/e-mail. */
  search?: string | null;
  /** Filtru după tip. */
  guestTypeId?: number | null;
  /** Filtru după parte. */
  sideId?: number | null;
  /** Filtru după grup. */
  groupId?: number | null;
  /** Filtru după statutul invitației. */
  invitationStatusId?: number | null;
  /** Filtru după restricția alimentară. */
  dietaryTagId?: number | null;
  /** Criteriul de sortare (`name`, `type`, `side`). */
  sort?: string | null;
}

/** Rândul de invitație (invitatul la un eveniment). */
export interface Invitation {
  /** Identificatorul rândului. */
  id: number;
  /** Invitatul. */
  guestId: number;
  /** Evenimentul. */
  eventId: number;
  /** Statutul invitației. */
  statusId: number;
  /** Canalul de trimitere. */
  channelId: number | null;
  /** Data trimiterii. */
  sentOn: string | null;
  /** Data răspunsului. */
  respondedOn: string | null;
  /** Data mementoului. */
  remindOn: string | null;
  /** Note. */
  notes: string | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
}

/** Modificările parțiale ale unei invitații. */
export interface InvitationPatch {
  /** Statutul nou. */
  statusId?: number | null;
  /** Canalul nou; `null` îl șterge. */
  channelId?: number | null;
  /** Data trimiterii nouă; `null` o șterge. */
  sentOn?: string | null;
  /** Data răspunsului nouă; `null` o șterge. */
  respondedOn?: string | null;
  /** Data mementoului nouă; `null` o șterge. */
  remindOn?: string | null;
  /** Note noi; `null` le șterge. */
  notes?: string | null;
}

/** Furnizorul unei cheltuieli (locație, catering, foto etc.). */
export interface Vendor {
  /** Identificatorul rândului. */
  id: number;
  /** Numele furnizorului. */
  name: string;
  /** Tipul furnizorului. */
  vendorTypeId: number | null;
  /** Telefonul. */
  phone: string | null;
  /** Adresa de e-mail. */
  email: string | null;
  /** Note. */
  notes: string | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
}

/** Datele necesare creării unui furnizor. */
export interface NewVendor {
  /** Numele furnizorului. */
  name: string;
  /** Tipul furnizorului. */
  vendorTypeId?: number | null;
  /** Telefonul. */
  phone?: string | null;
  /** Adresa de e-mail. */
  email?: string | null;
  /** Note. */
  notes?: string | null;
}

/** Modificările parțiale ale unui furnizor. */
export interface VendorPatch {
  /** Numele nou. */
  name?: string | null;
  /** Tipul nou; `null` îl șterge. */
  vendorTypeId?: number | null;
  /** Telefonul nou; `null` îl șterge. */
  phone?: string | null;
  /** E-mailul nou; `null` îl șterge. */
  email?: string | null;
  /** Note noi; `null` le șterge. */
  notes?: string | null;
}

/** Cheltuiala nunții, cu sumele în subunități (zecimi de leu). */
export interface Expense {
  /** Identificatorul rândului. */
  id: number;
  /** Titlul cheltuieli. */
  title: string;
  /** Categoria. */
  categoryId: number;
  /** Furnizorul. */
  vendorId: number | null;
  /** Evenimentul; `null` înseamnă cheltuială generală. */
  eventId: number | null;
  /** Cine plătește. */
  payerId: number | null;
  /** Suma estimată, în subunități. */
  estimatedAmount: number;
  /** Suma efectivă, în subunități; `null` cât timp nu e cunoscută. */
  actualAmount: number | null;
  /** Note. */
  notes: string | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
  /** Total plătit (plăți efective), calculat. */
  paidTotal: number;
  /** Suma de referință: actuală dacă există, altfel estimată. */
  referenceAmount: number;
  /** Cât mai rămâne de plătit, fără valori negative. */
  remaining: number;
  /** `true` dacă s-a plătit mai mult decât suma de referință. */
  overpaid: boolean;
  /** Starea plății: `unpaid`, `partial`, `paid`. */
  paymentStatus: string;
  /** `true` dacă există o plată planificată scadentă înainte de azi. */
  overdue: boolean;
  /** Suma totală planificată (plăți fără `paidOn`). */
  plannedTotal: number;
  /** Cea mai apropiată scadență dintre plățile neachitate. */
  nextDueOn: string | null;
}

/** Datele necesare creării unei cheltuieli. */
export interface NewExpense {
  /** Titlul cheltuieli. */
  title: string;
  /** Categoria. */
  categoryId: number;
  /** Furnizorul. */
  vendorId?: number | null;
  /** Evenimentul; `null` înseamnă cheltuială generală. */
  eventId?: number | null;
  /** Cine plătește. */
  payerId?: number | null;
  /** Suma estimată, în subunități. */
  estimatedAmount: number;
  /** Suma efectivă, în subunități. */
  actualAmount?: number | null;
  /** Note. */
  notes?: string | null;
}

/** Modificările parțiale ale unei cheltuieli. */
export interface ExpensePatch {
  /** Titlul nou. */
  title?: string | null;
  /** Categoria nouă. */
  categoryId?: number | null;
  /** Furnizorul nou; `null` îl șterge. */
  vendorId?: number | null;
  /** Evenimentul nou; `null` mută cheltuiala la generale. */
  eventId?: number | null;
  /** Cine plătește; `null` îl șterge. */
  payerId?: number | null;
  /** Suma estimată nouă. */
  estimatedAmount?: number | null;
  /** Suma efectivă nouă; `null` o șterge. */
  actualAmount?: number | null;
  /** Note noi; `null` le șterge. */
  notes?: string | null;
}

/** Filtrele pentru listarea cheltuielilor. */
export interface ExpenseFilter {
  /** Evenimentul ales; `null` înseamnă toate evenimentele. */
  eventId?: number | null;
  /** Căutare text în titlu și numele furnizorului. */
  search?: string | null;
  /** Filtru după categorie. */
  categoryId?: number | null;
  /** Filtru după furnizor. */
  vendorId?: number | null;
  /** Filtru după cine plătește. */
  payerId?: number | null;
  /** Filtru după starea plății (`unpaid`, `partial`, `paid`, `overpaid`). */
  paymentStatus?: string | null;
  /** Doar cheltuielile cu plăți scadente înainte de azi. */
  onlyOverdue?: boolean | null;
  /** Criteriul de sortare (`title`, `category`, `estimated`, `actual`, `paid`, `due`). */
  sort?: string | null;
}

/** O plată (efectivă sau planificată) a unei cheltuieli. */
export interface ExpensePayment {
  /** Identificatorul rândului. */
  id: number;
  /** Cheltuiala căreia îi aparține. */
  expenseId: number;
  /** Suma, în subunități. */
  amount: number;
  /** Scadența, pentru plățile planificate. */
  dueOn: string | null;
  /** Data plății efective; `null` pentru o plată planificată. */
  paidOn: string | null;
  /** Notă. */
  note: string | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
}

/** Datele necesare creării unei plăți. */
export interface NewExpensePayment {
  /** Cheltuiala. */
  expenseId: number;
  /** Suma, în subunități. */
  amount: number;
  /** Scadența. */
  dueOn?: string | null;
  /** Data plății efective; `null` pentru plată planificată. */
  paidOn?: string | null;
  /** Nota. */
  note?: string | null;
}

/** Modificările parțiale ale unei plăți. */
export interface ExpensePaymentPatch {
  /** Suma nouă. */
  amount?: number | null;
  /** Scadența nouă; `null` o șterge. */
  dueOn?: string | null;
  /** Data plății noi; `null` o șterge. */
  paidOn?: string | null;
  /** Nota nouă; `null` o șterge. */
  note?: string | null;
}

/** Totalurile pentru setul vizibil de cheltuieli. */
export interface ExpenseTotals {
  /** Suma estimatelor. */
  estimated: number;
  /** Suma actualelor, unde există. */
  actual: number;
  /** Suma plăților efective. */
  paid: number;
  /** Suma rămășițelor per cheltuială. */
  remaining: number;
}

/** Sarcina din lista de lucru, cu finalizare derivată din `doneOn`. */
export interface Task {
  /** Identificatorul rândului. */
  id: number;
  /** Titlul sarcinii. */
  title: string;
  /** Note. */
  notes: string | null;
  /** Categoria (referință la nomenclatorul `task_category`). */
  categoryId: number | null;
  /** Evenimentul; `null` înseamnă sarcină generală. */
  eventId: number | null;
  /** Scadența, dată calendaristică ISO. */
  dueOn: string | null;
  /** Data finalizării; `null` înseamnă sarcină deschisă. */
  doneOn: string | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
  /** `true` dacă sarcina este finalizată. */
  done: boolean;
  /** `true` dacă nu este finalizată și scadența este înainte de azi. */
  overdue: boolean;
}

/** Datele necesare creării unei sarcini. */
export interface NewTask {
  /** Titlul sarcinii. */
  title: string;
  /** Note. */
  notes?: string | null;
  /** Categoria. */
  categoryId?: number | null;
  /** Evenimentul; `null` înseamnă sarcină generală. */
  eventId?: number | null;
  /** Scadența. */
  dueOn?: string | null;
}

/** Modificările parțiale ale unei sarcini. */
export interface TaskPatch {
  /** Titlul nou. */
  title?: string | null;
  /** Note noi; `null` le șterge. */
  notes?: string | null;
  /** Categoria nouă; `null` o șterge. */
  categoryId?: number | null;
  /** Evenimentul nou; `null` o mută la generale. */
  eventId?: number | null;
  /** Scadența nouă; `null` o șterge. */
  dueOn?: string | null;
}

/** Filtrele pentru listarea sarcinilor. */
export interface TaskFilter {
  /** Evenimentul ales; `null` înseamnă toate evenimentele. */
  eventId?: number | null;
  /** Căutare text în titlu și note. */
  search?: string | null;
  /** Filtru după categorie. */
  categoryId?: number | null;
  /** Starea: `open`, `done` sau `all`. */
  status?: string | null;
  /** Doar sarcinile deschise cu scadența înainte de azi. */
  onlyOverdue?: boolean | null;
  /** Criteriul de sortare (`due`, `title`, `category`). */
  sort?: string | null;
}

/** Sumarul sarcinilor pentru scopul ales. */
export interface TaskSummary {
  /** Sarcini deschise. */
  open: number;
  /** Sarcini deschise cu scadența înainte de azi. */
  overdue: number;
  /** Sarcini finalizate. */
  done: number;
  /** Sarcini deschise cu scadența în următoarele 7 zile (azi inclus). */
  dueNext7Days: number;
  /** Următoarele 3 sarcini deschise după scadență. */
  upcoming: Task[];
}

/** Punct din programul unui eveniment. */
export interface ItineraryItem {
  /** Identificatorul rândului. */
  id: number;
  /** Evenimentul din care face parte punctul. */
  eventId: number;
  /** Titlul punctului din program. */
  title: string;
  /** Ora de start în format „HH:mm”, 24h; opțională. */
  startTime: string | null;
  /** Ziua calendaristică în format ISO „AAAA-LL-ZZ”; opțională. */
  dayDate: string | null;
  /** Locul desfășurării. */
  location: string | null;
  /** Persoana responsabilă. */
  responsible: string | null;
  /** Note. */
  notes: string | null;
  /** Ordinea de afișare în cadrul evenimentului. */
  sortOrder: number;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
}

/** Datele necesare creării unui punct din program. */
export interface NewItineraryItem {
  /** Evenimentul din care face parte punctul. */
  eventId: number;
  /** Titlul punctului; obligatoriu. */
  title: string;
  /** Ora de start în format „HH:mm”. */
  startTime?: string | null;
  /** Ziua calendaristică în format ISO „AAAA-LL-ZZ”; `''` sau lipsă → fără zi. */
  dayDate?: string | null;
  /** Locul desfășurării. */
  location?: string | null;
  /** Persoana responsabilă. */
  responsible?: string | null;
  /** Note. */
  notes?: string | null;
}

/** Modificările parțiale ale unui punct din program. */
export interface ItineraryItemPatch {
  /** Titlul nou. */
  title?: string | null;
  /** Ora nouă; `null` o șterge. */
  startTime?: string | null;
  /** Ziua nouă; `null` o șterge. */
  dayDate?: string | null;
  /** Locul nou; `null` îl șterge. */
  location?: string | null;
  /** Responsabilul nou; `null` îl șterge. */
  responsible?: string | null;
  /** Note noi; `null` le șterge. */
  notes?: string | null;
}

/** Rezultatul ștergerii unui eveniment. */
export interface EventDeleteOutcome {
  /** Rândurile deconectate (invitații, cheltuieli, sarcini, cadouri). */
  unlinked: number;
  /** Punctele din program eliminate logic. */
  itineraryItems: number;
  /** Elementele din meniu eliminate logic. */
  menuItems: number;
  /** Mesele eliminate logic. */
  tables: number;
}

/** Cadoul oferit de un invitat sau de un donator liber. */
export interface Gift {
  /** Identificatorul rândului. */
  id: number;
  /** Invitatul care a oferit; `null` pentru donator liber. */
  guestId: number | null;
  /** Numele donatorului liber; `null` când există invitat. */
  giverName: string | null;
  /** Numele afișat al donatorului, chiar și pentru invitați șterși logic. */
  giverDisplayName: string;
  /** Evenimentul; `null` înseamnă cadou general. */
  eventId: number | null;
  /** Tipul cadoului (referință la nomenclatorul `gift_type`). */
  giftTypeId: number;
  /** Suma în subunități; `null` pentru tipurile ne-monetare. */
  amount: number | null;
  /** Descrierea cadoului. */
  description: string | null;
  /** Data primirii, în format ISO `YYYY-MM-DD`. */
  receivedOn: string | null;
  /** Note. */
  notes: string | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
}

/** Datele necesare creării unui cadou. */
export interface NewGift {
  /** Invitatul care oferă; `null` pentru donator liber. */
  guestId?: number | null;
  /** Numele donatorului liber. */
  giverName?: string | null;
  /** Evenimentul; `null` înseamnă cadou general. */
  eventId?: number | null;
  /** Tipul cadoului. */
  giftTypeId: number;
  /** Suma în subunități. */
  amount?: number | null;
  /** Descrierea. */
  description?: string | null;
  /** Data primirii. */
  receivedOn?: string | null;
  /** Note. */
  notes?: string | null;
}

/** Modificările parțiale ale unui cadou. */
export interface GiftPatch {
  /** Invitatul nou; `null` îl șterge. */
  guestId?: number | null;
  /** Numele donatorului liber; `null` îl șterge. */
  giverName?: string | null;
  /** Evenimentul nou; `null` mută la generale. */
  eventId?: number | null;
  /** Tipul nou. */
  giftTypeId?: number | null;
  /** Suma nouă; `null` o șterge. */
  amount?: number | null;
  /** Descrierea nouă; `null` o șterge. */
  description?: string | null;
  /** Data primirii noi; `null` o șterge. */
  receivedOn?: string | null;
  /** Note noi; `null` le șterge. */
  notes?: string | null;
}

/** Filtrele pentru listarea cadourilor. */
export interface GiftFilter {
  /** Evenimentul ales; `null` înseamnă toate evenimentele. */
  eventId?: number | null;
  /** Căutare text în donator, note și descriere. */
  search?: string | null;
  /** Filtru după tip. */
  giftTypeId?: number | null;
  /** Criteriul de sortare (`received`, `giver`, `amount`). */
  sort?: string | null;
}

/** Sumarul cadourilor pentru scopul ales. */
export interface GiftSummary {
  /** Suma cadourilor monetare, în subunități. */
  moneyTotal: number;
  /** Numărul cadourilor. */
  giftsCount: number;
}

/** Element din meniul unui eveniment. */
export interface MenuItem {
  /** Identificatorul rândului. */
  id: number;
  /** Evenimentul din care face parte. */
  eventId: number;
  /** Secțiunea: `food` sau `drink`. */
  section: string;
  /** Tipul elementului (`food_type` sau `drink_type`). */
  typeId: number;
  /** Numele afișat. */
  name: string;
  /** Descrierea. */
  description: string | null;
  /** Cui se aplică: `all`, `adults` sau `children`. */
  appliesTo: string;
  /** Cantitatea pe persoană, în sutimi. */
  qtyPerPersonX100: number | null;
  /** Unitatea de măsură. */
  unit: string | null;
  /** Prețul pe persoană, în subunități. */
  pricePerPerson: number | null;
  /** Ordinea de afișare. */
  sortOrder: number;
  /** Restricțiile alimentare acoperite. */
  tagIds: number[];
  /** Cantitatea totală calculată, în sutimi. */
  totalQuantityX100: number | null;
  /** Costul total calculat, în subunități. */
  totalCost: number | null;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
}

/** Datele necesare creării unui element din meniu. */
export interface NewMenuItem {
  /** Evenimentul din care face parte. */
  eventId: number;
  /** Secțiunea: `food` sau `drink`. */
  section: string;
  /** Tipul elementului. */
  typeId: number;
  /** Numele afișat. */
  name: string;
  /** Descrierea. */
  description?: string | null;
  /** Cui se aplică; implicit `all`. */
  appliesTo?: string | null;
  /** Cantitatea pe persoană, în sutimi. */
  qtyPerPersonX100?: number | null;
  /** Unitatea de măsură. */
  unit?: string | null;
  /** Prețul pe persoană, în subunități. */
  pricePerPerson?: number | null;
}

/** Modificările parțiale ale unui element din meniu. */
export interface MenuItemPatch {
  /** Secțiunea nouă. */
  section?: string | null;
  /** Tipul nou. */
  typeId?: number | null;
  /** Numele nou. */
  name?: string | null;
  /** Descrierea nouă; `null` o șterge. */
  description?: string | null;
  /** Destinația nouă. */
  appliesTo?: string | null;
  /** Cantitatea nouă; `null` o șterge. */
  qtyPerPersonX100?: number | null;
  /** Unitatea nouă; `null` o șterge. */
  unit?: string | null;
  /** Prețul nou; `null` îl șterge. */
  pricePerPerson?: number | null;
}

/** Numărul de persoane luat în calcul, pe categorii. */
export interface MenuHeadcount {
  /** Totalul persoanelor. */
  all: number;
  /** Adulții. */
  adults: number;
  /** Copiii. */
  children: number;
}

/** O restricție alimentară cu numărul de invitați care o au. */
export interface MenuTagCount {
  /** Restricția alimentară. */
  tagId: number;
  /** Eticheta restricției. */
  tagLabel: string;
  /** Numărul de invitați numărați care o au. */
  guests: number;
}

/** Sumarul meniului pentru un eveniment. */
export interface MenuSummary {
  /** Numărul de persoane luat în calcul. */
  headcount: MenuHeadcount;
  /** Numărul de invitați pentru fiecare restricție alimentară. */
  tagGuestCounts: MenuTagCount[];
  /** Costul total, în subunități. */
  totalCost: number;
  /** Costul pe persoană, în subunități; `null` fără persoane. */
  costPerPerson: number | null;
  /** Restricții cu invitați dar fără mâncare care le acoperă. */
  coverageWarnings: MenuTagCount[];
}

/** Numărul de invitați pe o parte, la o masă. */
export interface SeatingSideCount {
  /** Partea. */
  sideId: number;
  /** Numărul de invitați. */
  count: number;
}

/** Numărul de invitați pe un grup, la o masă. */
export interface SeatingGroupCount {
  /** Grupul. */
  id: number;
  /** Numele grupului. */
  name: string;
  /** Numărul de invitați. */
  count: number;
}

/** Poziția fixă a unui loc, în procente (0..100). */
export interface SeatPosition {
  /** Indexul locului. */
  seatIndex: number;
  /** Poziția pe orizontală, procent 0..100. */
  x: number;
  /** Poziția pe verticală, procent 0..100. */
  y: number;
}

/** Layout-ul unei mese: locuri pe părți și poziții fixe. */
export interface SeatingLayout {
  /** Locurile pe părți; `null` pentru rotund/oval/head. */
  sides: number[] | null;
  /** Pozițiile fixe; `null` înseamnă aliniere automată. */
  positions: SeatPosition[] | null;
}

/** O masă a evenimentului, cu compoziția așezării. */
export interface SeatingTable {
  /** Identificatorul rândului. */
  id: number;
  /** Evenimentul. */
  eventId: number;
  /** Numele mesei. */
  name: string;
  /** Forma mesei. */
  shape: string;
  /** Numărul de locuri. */
  seats: number;
  /** Spațiul minim păstrat între locuri, în procente 0..10. */
  seatGap: number;
  /** Ordinea de afișare. */
  sortOrder: number;
  /** Momentul ștergerii logice. */
  deletedAt: string | null;
  /** Momentul creării. */
  createdAt: string;
  /** Momentul ultimei modificări. */
  updatedAt: string;
  /** Numărul de invitați așezați. */
  seatedCount: number;
  /** Compoziția pe părți. */
  sides: SeatingSideCount[];
  /** Compoziția pe grupuri. */
  groups: SeatingGroupCount[];
  /** Numărul de invitați refuzați care sunt așezați. */
  declinedSeated: number;
  /** Layout-ul mesei; `null` înseamnă aliniere automată. */
  layout: SeatingLayout | null;
  /** Poziția pe orizontală pe plan, în procente 0..100. */
  posX: number;
  /** Poziția pe verticală pe plan, în procente 0..100. */
  posY: number;
  /** Rotația mesei în grade, multiplu de 15 între 0 și 345. */
  rotation: number;
}

/** Datele necesare creării unei mese. */
export interface NewSeatingTable {
  /** Evenimentul. */
  eventId: number;
  /** Numele mesei; dacă lipsește, se generează „Masa N”. */
  name?: string | null;
  /** Forma mesei. */
  shape: string;
  /** Numărul de locuri; implicit 10. */
  seats?: number | null;
}

/** Modificările unei mese. */
export interface SeatingTablePatch {
  /** Numele nou. */
  name?: string | null;
  /** Forma nouă. */
  shape?: string | null;
  /** Numărul nou de locuri. */
  seats?: number | null;
  /** Spațiul nou între locuri, în procente 0..10. */
  seatGap?: number | null;
  /** `true` pentru a accepta reducerea sub ultimul loc ocupat. */
  confirmRemoval?: boolean;
}

/** Referința la un loc (masă + index). */
export interface SeatRef {
  /** Masă. */
  tableId: number;
  /** Indexul locului. */
  seatIndex: number;
}

/** O modificare de așezare, folosită pentru anulare. */
export interface SeatChange {
  /** Invitatul. */
  guestId: number;
  /** Locul de dinainte. */
  from: SeatRef | null;
  /** Locul nou. */
  to: SeatRef | null;
}

/** Rezultatul unei comenzi de așezare. */
export interface SeatingResult {
  /** Modificările aplicate. */
  changes: SeatChange[];
  /** Numărul de intrări sărite. */
  skipped: number;
}

/** Rezultatul așezării unui grup. */
export interface SeatingGroupResult {
  /** Numărul de persoane așezate. */
  seated: number;
  /** Numărul de persoane care nu au încăput. */
  notFit: number;
  /** Modificările aplicate. */
  changes: SeatChange[];
}

/** Așezarea unui invitat. */
export interface SeatingGuestAssignment {
  /** Masă. */
  tableId: number;
  /** Numele mesei. */
  tableName: string;
  /** Indexul locului. */
  seatIndex: number;
}

/** Invitatul în lista de așezare. */
export interface SeatingGuest {
  /** Identificatorul invitatului. */
  id: number;
  /** Numele afișat. */
  displayName: string;
  /** `true` pentru copii. */
  isChild: boolean;
  /** Identificatorul invitatului principal. */
  plusOneOf: number | null;
  /** Grupul. */
  groupId: number | null;
  /** Numele grupului. */
  groupName: string | null;
  /** Partea. */
  sideId: number | null;
  /** Codul statutului invitației. */
  statusCode: string;
  /** Așezarea. */
  assignment: SeatingGuestAssignment | null;
}

/** Sumarul așezării pentru un eveniment. */
export interface SeatingSummary {
  /** Numărul de mese active. */
  tablesCount: number;
  /** Totalul locurilor. */
  seatsTotal: number;
  /** Numărul de invitați așezați. */
  seated: number;
  /** Numărul de invitați neașezați (fără refuzați). */
  unseated: number;
  /** Numărul de locuri libere. */
  freeSeats: number;
  /** Gradul de ocupare, procent întreg. */
  occupancyPercent: number;
  /** Numărul de locuri care lipsesc. */
  missingSeats: number;
  /** Numărul de invitați refuzați care sunt așezați. */
  declinedSeated: number;
}

/** Rezultatul importului bazei de date. */
export interface DataImportReport {
  /** Numărul de copii de siguranță păstrate de backend. */
  backups_kept: number;
  /** Versiunea schemei bazei de date importate. */
  schema_version: number;
}
