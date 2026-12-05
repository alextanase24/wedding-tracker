# Design: Sincronizare LAN peer-to-peer pentru wedding-tracker

- Status: draft (design, fără plan de implementare; revizuit după review independent)
- Data: 2026-12-05
- Ținta: două dispozitive care lucrează offline, independent, sincronizate punct-la-punct în rețeaua locală

## 1. Intenție și motivație

Aplicația rulează pe două mașini (ex. laptop personal + desktop partener), fiecare cu baza ei SQLite, lucrând offline. Sincronizarea
actuală e manuală, prin export/import `.db` (`Db::export_to`/`import_from`, `commands.rs:130,137`), care suprascrie integral o bază și
pierde modificările făcute pe cealaltă mașină. Avem nevoie de sincronizare incrementală, cu păstrarea ambelor variante la conflict, fără
gazdă permanentă, fără cloud.

## 2. Obiective

- Ambele mașini lucrează complet offline; sync-ul e acțiune explicită, când sunt pe același LAN.
- Peer-to-peer: orice mașină poate iniția; fără rol de server permanent.
- Toate tabelele de date, în afară de `app_settings` (rămâne local per mașină).
- Conflictele păstrează ambele variante; utilizatorul alege manual, per înregistrare.
- Fără migrarea PK-urilor la UUID și fără schimbarea id-urilor locale.

## 3. Non-goals

- Fără conturi, cloud, hosting sau sync continuu în background peste internet.
- Fără rezolvare automată de conflicte (nici măcar „ultimul scriitor câștigă").

## 4. Anti-goals (de evitat activ)

- Coruperea bazei SQLite (WAL, locking, FK-uri încălcate).
- Pierdere tăcută de date: orice rând neaplicabil devine conflict vizibil, niciodată drop.
- Suprascrierea unei baze întregi (capcana export/import actuală).

## 5. Constrângeri

- 2 dispozitive în MVP (watermark-ul per peer permite extindere, dar nu e cerută).
- SQLite (rusqlite), `Connection` unic în `Mutex` (`src-tauri/src/db.rs:66`), `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`
  (`db.rs:342-360`); migrări `rusqlite_migration`, 17 fișiere SQL, `PRAGMA user_version` ca versiune de schema.
- 17 tabele în total: 16 sincronizate + `app_settings`. 13 tabele sincronizate au `id INTEGER PRIMARY KEY AUTOINCREMENT`; 3 tabele de
  legătură au PK compozit și nici o coloană `id`: `seat_assignments (table_id, seat_index)`, `guest_dietary_tags (guest_id, tag_id)`,
  `menu_item_tags (item_id, tag_id)`.
- Soft delete `deleted_at` larg folosit, cu indexuri unice parțiale `WHERE deleted_at IS NULL` (events, households, vendors, nomenclature).
- `updated_at` există doar pe tabelele din migrările 0002, 0006-0008, 0010-0012 și lipsește pe altele (`events`, `nomenclature`,
  `households`, `invitations`): nu e utilizabil ca vector de modificare.
- FK-uri reale (`REFERENCES` în 31 de locuri), unele `ON DELETE CASCADE` (`guest_dietary_tags`, `menu_item_tags`, `seat_assignments`).
- Tauri v2 (Rust + Angular), 101 comenzi prin repo, tranzacții `TransactionBehavior::Immediate`; repo-urile fac și `DELETE` hard.
- Zero cod de rețea azi; dependențe noi doar ușoare (server HTTP peste tokio, deja prezent în Tauri).

## 6. Abordări luate în calcul

- (a) Fișier partajat / Drive / Dropbox peste `.db`: respins. SQLite + WAL peste un fișier partajat/sincronizat corupe jurnalul
  WAL și locking-ul; doi scriitori simultani nu sunt suportați. Export/import `.db` rămâne doar pentru backup, nu pentru sync.
- (b) Gazdă permanentă (un PC care servește baza): respins de utilizator — nici o mașină nu e mereu pornită.
- (c) Peer-to-peer cu jurnal de modificări + rezolvare manuală: ales. Fiecare mașină ține un jurnal al modificărilor proprii; la sync,
  jurnalele se schimbă de la ultimul watermark comun și se aplică incremental.

### Identitate de sync: (origin_device, origin_row_key) + mapare locală

Migrarea completă a PK la UUID ar cere ALTER/recreate pe 16 tabele sincronizate, rescrierea celor ~101 comenzi, a FK-urilor și a
interogărilor pe id-uri: cost uriaș pentru un câștig mic. Intervalele de id-uri per dispozitiv ies și ele din calcul: ambele mașini au
deja rânduri id 1..N înainte de împerechere, deci intervalele s-ar suprapune din start.

Fiecare rând are identitate de sync `(origin_device_id, origin_row_key)`: `origin_device_id` e dispozitivul care a creat rândul,
`origin_row_key` e cheia lui PK așa cum există în baza de origine (array JSON canonic al valorilor PK, în ordinea coloanelor PK;
la tabelele cu PK compozit sunt valorile PK/FK locale de origine, opace). Id-urile întregi locale rămân locale și nu se trimit ca
autoritative. Tabel nou `sync_row_map(entity, origin_device, origin_key, local_row_key)`, PK `entity+origin_device+origin_key`,
mapează identitatea de origine la cheia PK locală a rândului din baza curentă.

Payload-ul jurnalului serializează valorile tuturor coloanelor; coloanele FK se serializează ca identități de origine
`{device, entity, origin_key}` (sau null) și se rezolvă la chei locale prin `sync_row_map` la aplicare; dacă părintele nu e încă mapat,
intrarea rămâne în așteptare (coadă, nu eroare) până când părintele e aplicat. Rândurile create independent pe ambele mașini rămân
separate (posibile duplicate; nu se unesc automat — utilizatorul le îmbină manual unde contează): comportament scontat, nu defect.

Verificare de clone la împerechere (ușoară, fără id-uri): dacă fișierul `.db` a fost copiat între mașini, handshake-ul vede rânduri
duplicate de stare (același `device_id` self / `sync_state` pe ambele părți) și refuză împerecherea cu mesaj clar.

## 7. Model de date nou

`app_settings` exclus din sync; cheile PK sunt locale (`id` sau PK compozit), identitatea de sync e cea din §6.

- `sync_device`: `device_id TEXT UNIQUE`, `name`, `is_self INTEGER`, `token TEXT`, `paired_at`, `last_seen_at`.
- `sync_state`: `peer_device_id TEXT PRIMARY KEY`, `last_pulled_rev INTEGER`, `last_pushed_rev INTEGER`, `updated_at`. Un rând per
  peer; reține perechile `(peer_device_id, rev)` aplicate, ca reluarea unui batch întrerupt să fie idempotentă.
- `sync_row_map`: `entity`, `origin_device`, `origin_key TEXT`, `local_row_key TEXT`, PK `entity+origin_device+origin_key`.
- `sync_log` (jurnalul): `id INTEGER PK AUTOINCREMENT` (= `rev`), `entity TEXT`, `row_key TEXT` (array JSON canonic al valorilor PK în
  ordinea coloanelor PK, așa cum există pe dispozitivul de origine), `op TEXT CHECK(op IN ('I','U','D'))`, `payload TEXT NOT NULL`
  (JSON cu toate coloanele: NEW la I/U, OLD la D), `created_at TEXT`.
- `sync_conflicts`: `id`, `entity`, `row_key`, `op`, `payload_local TEXT`, `payload_remote TEXT`, `state TEXT CHECK(state IN
  ('pending','resolved_local','resolved_remote'))`, `created_at`, `resolved_at`.

### Jurnal (oplog), nu `rev` pe rând: alegere și justificare

Alegem jurnalul de modificări. Alternativa (`rev` + `updated_at` pe fiecare rând + tombstone-e) cere ALTER pe 16 tabele (din care multe
nu au `updated_at`), tabele de tombstone pentru ștergerile hard (cascade-urile `ON DELETE CASCADE` nu lasă urmă) și riscă pierderi la
scrieri în afara repo-ului. Jurnalul: se scrie din trigger-e `AFTER INSERT/UPDATE/DELETE` pe cele 16 tabele sincronizate (o singură
sursă de adevăr), capturează ștergerile hard și cascade-urile, permite pull incremental (`rev > watermark`) și e idempotent la
re-aplicare. Cost acceptat: payload-ul duplică rândul și fiecare migrare care schimbă un tabel sincronizat trebuie să înlocuiască
trigger-ele lui (verificabil în teste). `rev` = id din `sync_log`, monoton per dispozitiv; ordinea evenimentelor nu depinde de ceas.

Fără ecou la aplicare: trigger-ele nu scriu în `sync_log` când flag-ul de conexiune `sync_apply` e setat (tabel temp pe conexiune sau
pragma, verificat în corpul trigger-ului). Aplicarea de la peer rulează în tranzacția gardată cu flag-ul setat, deci modificările redate
nu produc niciodată intrări noi în jurnalul local.

## 8. Protocol

- Server HTTP local (axum peste tokio), pornit la cerere („Sincronizează acum" / „Așteaptă conexiunea"), oprit după sync sau la
  închiderea paginii. Port configurabil (implicit 8765), bind pe interfețele locale; adresa peer-ului se introduce la împerechere și se
  păstrează; la schimbarea adresei (DHCP) se re-împerechează (fără mDNS în MVP).
- Împerechere: dispozitivul care afișează codul scurt (6 cifre) + adresa generează și token-ul; cealaltă mașină introduce codul.
  Handshake-ul schimbă `device_id`, `user_version` și token-ul aleatoriu (32 bytes) stocat în `sync_device`. Toate request-urile cer
  `Authorization: Bearer <token>`.
- Endpoints: `POST /sync/handshake` (metadate + verificări de compatibilitate), `POST /sync/push` (corp: intrări `{rev, entity,
  row_key, op, payload}`; răspuns: rev-uri aplicate + conflicte), `GET /sync/pull?since=<rev>&limit=<n>` (jurnalul peer-ului de la
  watermark).
- Batch-uri: max. 500 intrări sau 1 MB; ordonate topologic (părinte înainte de copil: `events`, `nomenclature`, `households`, `vendors`
  înainte de `guests`, `expenses`, `menu_items`, `seating_tables`, apoi tabelele de legătură), apoi după `rev` crescător.
- Tranzacție per batch (`TransactionBehavior::Immediate`) cu flag `sync_apply` setat și savepoint per intrare: o intrare care lovește o
  constrângere e extrasă în `sync_conflicts`, restul se aplică; watermark-ul (`last_pulled_rev`) avansează în aceeași tranzacție
  (atomicitate: aplicat + watermark sau nimic).
- Idempotență: perechile `(peer_device_id, rev)` aplicate se rețin în `sync_state`; reluarea unui batch întrerupt sare peste rev-urile
  deja aplicate, iar re-push-ul după un eșec de rețea e inofensiv.
- Versiune de schema: dacă `user_version` diferă, handshake refuză sync-ul cu mesaj clar („Celălalt dispozitiv are o versiune diferită
  a aplicației. Actualizează aplicația pe ambele dispozitive."). Nu se aplică nimic parțial de la un peer cu altă versiune.
- Timeout-uri: conectare 5s, request 30s; retry doar manual (fără sync automat în background).

## 9. Aplicare, mapare FK și conflicte la constrângeri

- Mapare FK: coloanele FK din payload se rezolvă la chei locale prin `sync_row_map`; dacă părintele nu e mapat, intrarea rămâne în coadă
  și se reîncearcă după aplicarea părintelui (coadă, nu eroare).
- UPDATE/DELETE pentru un rând dispărut local (șters hard între timp): `changes()==0` devine conflict cu ambele payload-uri (local
  absent + remote), niciodată no-op silențios.
- `deleted_at` + indexuri unice parțiale: ștergerea remote e `UPDATE deleted_at`, deci nu poate viola un index unic parțial; recrearea
  locală e un rând nou cu identitate proprie și coexistă pașnic (indexul acoperă doar rândurile vii).
- Index unic lovit la aplicare (`SQLITE_CONSTRAINT_UNIQUE`): payload-ul remote intră întocmai în `sync_conflicts`, rândul local rămâne
  viu și neatins; fără stare pe jumătate aplicată. Rezoluția aplică explicit payload-ul ales: „păstrează remote" = înlocuire controlată
  a rândului local (redenumire sau soft-delete a variantei pierdute, cum definește pasul de rezoluție); „păstrează local" = renunțarea
  explicită la intrarea remote. Nici o stare intermediară.
- Ștergerile hard și cascade-urile apar în jurnal ca `op='D'` proprii pe tabelul copil (trigger pe copil), deci se propagă fără orfane;
  `foreign_keys=ON` rămâne activ și la aplicare, iar ordinea topologică previne încălcarea FK-urilor.

## 10. UX și conflicte

Pagină „Sincronizare" în Setări: stare conexiune și peer, buton „Sincronizează acum", ultima sincronizare reușită, număr de conflicte
nerezolvate, buton „Rezolvă conflictele", configurație împerechere (adresă, port, dezcuplează).

- Dialog de conflict: tabelul și rândul, ambele variante (local / de la peer) cu câmpurile diferențiate evidențiate, două acțiuni:
  „Păstrează varianta locală" / „Păstrează varianta de la peer". Alegere per înregistrare, nu per câmp (simplu, fără editare mixtă în MVP).
- Conflicte părinte-copil (ex. `guests` + `invitations`): alegerea se aplică DOAR rândului curent, fără cascadare. Copiii aflați în coadă
  din cauza unui părinte nerezolvat se re-aplică automat la rezolvarea părintelui (și numai atunci); dacă rezoluția părintelui e
  „ștergere", copiii din coadă se aruncă și se raportează utilizatorului, nu se aplică silențios. Justificare: copiii pot avea modificări
  independente pe ambele părți (ex. local s-a schimbat locul la masă, remote numele invitatului); cascadarea ar produce pierdere tăcută.
- Excepție conștientă: dacă rezoluția e „ștergere" și aplicarea ei ar declanșa `ON DELETE CASCADE`, dialogul arată „Aplicarea va șterge N
  înregistrări legate" și cere confirmare; copiii șterși prin cascade devin intrări `op='D'` proprii în jurnal și se propagă la următorul sync.
- Conflictele nerezolvate blochează automat doar rândul lor: intrările noi din jurnal pentru un rând cu conflict `pending` nu se aplică, ci
  actualizează varianta remote a conflictului (cea mai recentă de pe fiecare parte câștigă în interiorul aceleiași părți). Watermark-ul
  avansează (intrarea e „consumată" ca stare, nu pierdută). La rezolvare se aplică varianta aleasă; istoricul jurnalului nu se modifică.

## 11. Securitate

- Doar LAN: bind pe interfețele locale, fără expunere în afara rețelei; adresa peer-ului e fixă, introdusă manual la împerechere.
- Token de împerechere (32 bytes aleatorii) generat de dispozitivul care afișează codul de împerechere, stocat local în `sync_device`, cerut
  pe toate endpoint-urile; codul scurt e valabil o singură sesiune de handshake.
- Fără TLS în MVP: date de nuntă (nu financiare/medicale), rețea de încredere (acasă), costul certificatelor nejustificat pentru două
  dispozitive proprii. Ar schimba decizia: rețele neîncrezătoare (Wi-Fi de hotel/venue), cerințe de conformitate sau expunere în afara LANului.

## 12. Testare

- Unit: generare jurnal din operații repo (inclusiv tabele cu PK compozit), mapare `sync_row_map` și rezolvare FK, coada pentru părinte
  nemapat, diff de la watermark, detectare de conflict, `changes()==0`, idempotența re-aplicării.
- Integrare: două baze SQLite temporare pe fișier (nu `:memory:`, ca WAL și locking-ul să se comporte real): editări simultane pe același
  rând, ștergere vs editare, violare de index unic parțial, batch cu FK părinte-copil, reluare după întrerupere la jumătatea batch-ului.
- Trigger-e: garda `sync_apply` — aplicarea unui batch nu produce intrări noi în `sync_log`; fiecare tabel sincronizat produce intrări la
  I/U/D (inclusiv cascade); test care compară coloanele tabelelor cu payload-ul trigger-elor (prinde migrări care uită trigger-ele).
- Protocol: serde pe request/response-uri (handshake, push, pull); refuz la `user_version` diferit, la token greșit și la DB clonat.
- Manual: două mașini pe același Wi-Fi — împerechere cu cod, sync bidirecțional, duplicate create independent, rezolvare conflict
  părinte-copil, dezcuplare.

## 13. Riscuri deschise

- Ceasuri diferite: ordinea nu se bazează pe timpul de perete (`rev` monoton), dar `created_at` afișat poate fi înșelător; acceptat în MVP.
- Creșterea jurnalului: prune numai strict sub watermark-ul confirmat al peer-ului (nu se elimină niciodată intrări la/sau după el);
  politica exactă rămâne de stabilit la implementare.
- Schimbări de schema: migrarea care atinge un tabel sincronizat trebuie să înlocuiască trigger-ele; mitigat de testul coloane vs payload.
- Detectarea clonei e minimă (rânduri duplicate de stare la handshake); o copiere peste o bază deja împerechită, după handshake, poate
  trece neobservată; risc acceptat.
- Primul sync după împerechere: starea inițială se semănă în jurnal ca `op='I'` cu identitatea de origine a fiecărui rând; batch-urile mari
  pot fi lente, acceptat pentru două dispozitive.

## 14. În afara MVP

- Sync peste internet sau dincolo de LAN, sync automat/continuu în background.
- TLS sau autentificare mai puternică decât token-ul de împerechere.
- Rezolvare de conflict per câmp, istoric/undo pentru rezoluții, îmbinare automată a duplicatelor, compresie/delta pentru batch-uri.
- Mai mult de două dispozitive.
