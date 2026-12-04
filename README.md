# Wedding Tracker

Aplicație desktop pentru organizarea unei nunți: invitați, buget, furnizori, meniu, itinerariu, așezare la mese, task-uri și cadouri — toate într-un singur loc, cu datele păstrate local pe calculator.

Versiune curentă: **0.8.0**.

## Ce face

Wedding Tracker adună detaliile unei nunți care altfel ajung împrăștiate prin foi de calcul, notițe și mesaje. Rulează ca aplicație desktop (Tauri), funcționează offline și salvează totul într-o bază de date SQLite locală. Poate gestiona mai multe evenimente și oferă backup și restaurare locală.

## Funcționalități

- **Panou principal** — rezumat al nunții: invitați, buget, task-uri și termene apropiate.
- **Invitați** — grupuri, laturi (mire / mireasă / comun), categorii, număr de persoane.
- **Invitații** — status, confirmări (RSVP) și legătura cu mesele.
- **Buget** — categorii, plăți, sume planificate vs. cheltuite.
- **Furnizori** — contacte, oferte și status pentru fiecare serviciu.
- **Meniu** — feluri de mâncare, băuturi și preferințe.
- **Itinerariu** — programul evenimentului pe zile și ore.
- **Așezare la mese** — mese, locuri și plan de așezare.
- **Task-uri** — checklist cu termene și responsabili.
- **Cadouri** — evidența cadourilor și a mulțumirilor.
- **Evenimente** — mai multe evenimente în aceeași aplicație.
- **Setări** — temă (luminoasă / întunecată / sistem), limbă (română / engleză), monedă, format de dată și nomenclatoare.
- **Backup și restaurare** — copii de siguranță locale ale bazei de date.

Interfața este complet localizată în română și engleză, cu temă luminoasă, întunecată sau urmărind sistemul, și accent de culoare configurabil.

## Stack

- **Frontend:** Angular 21 (standalone components, signals), PrimeNG 21, TypeScript.
- **Shell desktop:** Tauri 2 (Rust).
- **Bază de date:** SQLite prin rusqlite, cu migrări.
- **Build & test:** Bun, Vitest (frontend), cargo test (Rust).
- **Internaționalizare:** română (implicit) și engleză.

Aplicația este în primul rând o aplicație locală: singura conexiune externă este verificarea versiunii noi pe GitHub Releases, descrisă mai jos.

## Cerințe

Pentru rularea aplicației instalate:

- Windows, macOS sau Linux, cu suport pentru aplicații Tauri.

Pentru dezvoltare:

- Bun
- Toolchain Rust
- Dependențele de sistem cerute de Tauri 2 pentru platforma ta

## Dezvoltare

```bash
bun run start — pornește frontend-ul Angular în modul dezvoltare
bun run build — generează build-ul de producție
bun run watch — build Angular în modul watch
bun run test:ci — rulează suita completă de teste Angular o singură dată
bun run test:ng — rulează testele Angular o singură dată
bun run test:rs — rulează testele Rust
bun run tauri — CLI-ul Tauri
bun run installer — construiește instalatorul aplicației
```

## Testare

- `bun run test:ci` — suita completă Angular (o singură rulare).
- `bun run test:rs` — testele Rust.

## Date și confidențialitate

Datele sunt stocate local, într-o bază de date SQLite aflată în folderul de date al aplicației (`com.weddingtracker.app`), sub numele `wedding-tracker.db`. Aplicația nu trimite telemetrie și nu încarcă datele în cloud. Backup-urile sunt fișiere locale, gestionate din aplicație.

## Verificarea actualizărilor și conectivitate

La pornire, aplicația interoghează GitHub Releases pentru ultima versiune. Dacă apare una mai nouă, în bara laterală, deasupra Setărilor, apare un badge „Versiune nouă"; click pe el deschide pagina release-ului în browserul extern. Verificarea se face cel mult o dată pe zi, iar rezultatele reușite sunt ținute în cache local.

Un indicator discret în subsol arată starea conexiunii: verde când există rețea, roșu când nu. Starea este preluată instant din sistem și confirmată printr-o verificare la pornire și la revenirea aplicației în prim-plan.

## Dimensiuni

Valori aproximative; RAM măsurat pe macOS (Apple Silicon) și pe Windows, restul pe build-urile Windows existente:

- **Instalator:** ~5 MB (MSI) / ~3,7 MB (NSIS).
- **Aplicație instalată:** ~13–15 MB.
- **Spațiu ocupat de codul sursă:** ~29 MB, fără dependențe și artefacte de build.

### Consum RAM

macOS (Apple Silicon), build release:

| Componentă | RAM (phys footprint) |
|---|---|
| Backend (proces Rust) | ~27 MB |
| Frontend (proces WebKit) | ~71 MB |
| **Total** | **~98 MB** |

Măsurat 2026-12-05 pe aplicația inactivă; vârf de ~135 MB pe procesul de interfață. În dezvoltare (`tauri dev`, build debug): ~39 MB backend + ~70 MB frontend = ~109 MB, iar `ng serve` adaugă ~1,2–1,4 GB per instanță (unealtă de dezvoltare, nu face parte din runtime).

Windows, cu aplicația deschisă pe Dashboard:

| Componentă | RAM (privat) |
|---|---|
| Backend (proces Rust) | ~6,5 MB |
| Frontend (procese WebView2) | ~224 MB |
| **Total** | **~231 MB** |

Procesul Rust consumă puțin; majoritatea memoriei este folosită de motorul WebView2 (Chromium) care randează interfața, iar valoarea variază cu conținutul afișat.

## Direcții viitoare

Posibile direcții, fără a fi angajamente:

- Export și tipărire pentru planuri (lista de invitați, așezarea la mese, meniu).
- Memento-uri și notificări pentru termene.
- Import/export CSV sau Excel pentru invitați.
- Sincronizare opțională între dispozitive.
- Îmbunătățiri de accesibilitate și teme suplimentare.
