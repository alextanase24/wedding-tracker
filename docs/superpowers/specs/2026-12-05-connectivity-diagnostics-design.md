# Diagnostic conectivitate și versiuni (Setări + banner global)

## Intent
Utilizatorul trebuie să poată verifica manual conectivitatea, să vadă de ce a eșuat ultima verificare și să aibă în Setări datele de versionare: versiunea aplicației, data build-ului, ultima verificare de update și versiunea disponibilă. La eșec, un banner global arată „Conexiunea a eșuat" plus motivul. Aprobat de utilizator: pagină de diagnostic + banner global (ambele).

## Goal / non-goal
- Goal: diagnostic vizibil, test manual, motiv de eșec, banner global care dispare la reconectare.
- Non-goal: istoric de probe, telemetrie, ping către alte hosturi, descărcare/instalare update, refactor al `UpdateService`, modificarea politicii de retry.

## Abordări considerate
1. Doar status în pagină + toast la test manual — fără spam, dar eșecul automat trece neobservat.
2. Doar banner global — vizibil, dar fără detaliu (motiv, timpi, versiuni).
3. Ambele (ales) — pagina explică, bannerul anunță. Cost: un component mic în plus.

## Contract de date
`ConnectivityService` (aditiv, semnale existente rămân):
- `lastCheckAt: Signal<number | null>` — ms epoch, setat la finalul oricărei probe (succes sau eșec).
- `lastSuccessAt: Signal<number | null>` — ms epoch al ultimei probe reușite.
- `lastError: Signal<{ at: number; code: 'timeout' | 'network' | 'http'; status?: number } | null>` — `AbortError` → `timeout`, `TypeError` → `network`, răspuns non-2xx → `http` cu `status`. Se golește la succes.
- `testNow(): Promise<boolean>` — probe forțat (fără throttle), întoarce rezultatul; folosit de butonul „Testează acum".

`UpdateService` (aditiv):
- `lastCheckAt: Signal<number | null>` — ms epoch al ultimei verificări efective (`fetch`), nu al citirii din cache.

## UI
Rută nouă `/settings/connection`, componentă `settings-connection.ts`, intrare a 6-a în `settings-index.ts` (icon `pi pi-wifi`). Tipar identic cu `settings-language.ts`: `wt-module wt-settings wt-settings-enter`, `app-breadcrumb`, carduri `wt-settings__section`.

Card „Stare": `p-tag` Conectat / Fără conexiune; ultima verificare; ultima verificare reușită; ultima eroare cu motiv tradus (`Timeout (5s)`, `Rețea indisponibilă sau CORS`, `HTTP {status}`); buton „Testează acum" (spinner cât rulează, dezactivat). La eșec: `toast.error` (sticky). La succes: `toast.success`.

Card „Versiuni": versiune aplicație (`APP_VERSION`), data build-ului (`BUILD_TIME_TOKEN`, format `dd/MM/yyyy HH:mm`), ultima verificare de update (`UpdateService.lastCheckAt`), versiune disponibilă (`available()?.version`) sau „Ești la zi".

Banner: componentă nouă `src/app/shared/ui/connectivity-banner/`, inserată în `app.ts` între `</header>` (linia ~166) și `<main>` (linia ~168). Vizibilă când `!isOnline()`; text „Conexiunea a eșuat" + motiv (dacă există) + buton „Reîncearcă" care apelează `testNow()`. `role="alert"`, fără buton de închidere; dispare automat la reconectare. Stil: tiparul de eroare existent (`color-mix` cu `--p-red-500`, `--line`, `--p-content-background`).

Timp: doar format absolut `dd/MM/yyyy HH:mm`, fără timp relativ (consistență cu tooltip-ul de versiune).

## i18n
Chei noi în `ro.ts` și `en.ts`: `settings.connection.*` (title, description, status labels, version labels, test button, toast-uri, motive) și `connectivity.banner.*` (title, retry). Fără texte hardcodate.

## Teste
- `connectivity.service.spec.ts`: timestamps setate, `lastError` pe timeout/network/http, reset la succes, `testNow()` ocolește throttle.
- `settings-connection.spec.ts`: randare stare/versiuni, eroare afișată, buton apelează `testNow`.
- `connectivity-banner.spec.ts`: ascuns când online, text + retry când offline.
- `settings-index.spec.ts`: a 6-a intrare.

## Versionare
Feature ⇒ minor: `bun run increment-version frontend minor` (0.8.2 → 0.9.0). Fără modificări Rust.
