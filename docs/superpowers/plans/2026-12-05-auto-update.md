# Auto-update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Utilizatorul instalează o versiune nouă dintr-un dialog, cu un singur click, fără să atingă GitHub.

**Architecture:** Pluginul oficial `tauri-plugin-updater` verifică un `latest.json` static din `releases/latest/download`, descarcă artefactul semnat, îl instalează și aplicația se relansează prin `tauri-plugin-process`. Serviciul Angular păstrează contractul actual (`available`/`lastCheckAt`/`lastError`/`check`), dialogul și setările consumă același serviciu.

**Tech Stack:** Tauri 2.12.7 (Rust), Angular standalone components, signals, Vitest, Bun.

**Spec:** `docs/superpowers/specs/2026-12-05-auto-update-design.md`

## Global Constraints

- Semnătura e obligatorie; `TAURI_SIGNING_PRIVATE_KEY` se setează doar în env la build, niciodată în repo.
- Verificarea rulează o dată per sesiune, numai în producție; `force` doar din butonul manual.
- Endpoint: `https://github.com/alextanase24/wedding-tracker/releases/latest/download/latest.json`.
- Windows folosește `*-setup.nsis.zip`, macOS `.app.tar.gz`; `latest.json` are cheile `windows-x86_64` și `darwin-aarch64`.
- Versiunea produsului crește la 0.10.0 (minor), prin `bun run increment-version all minor`.
- Commit-urile din pași se fac doar cu autorizare explicită; altfel se acumulează și se commit-uiesc la final.
- Fără `any`, fără `var`, comentarii de maximum o linie.

## Review Focus

- Descărcare fără `contentLength` → progres indeterminat, niciodată 0% înghețat.
- Eșec la mijlocul instalării → eroare afișată, `installing` resetat, fără relansare.
- Fără update / dev mode / browser → niciun dialog, nicio cerere de rețea.
- Semnătură sau cheie publică nepotrivită → mesaj de eroare, nu crash.
- Update publicat în timp ce aplicația rulează → badge-ul apare doar după restart sau „Verifică acum".

---

### Task 1: Infrastructură updater și cheie de semnare

**Files:**
- Modify: `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json`, `src-tauri/tauri.conf.json`

**Interfaces:**
- Produces: pluginul `updater` disponibil la runtime, `pubkey` în config, `process:allow-restart` în capabilities.

- [ ] **Step 1: Generează cheia o singură dată**

`mkdir -p ~/.tauri && bunx tauri signer generate --ci -w ~/.tauri/wedding-tracker.key`

Expected: scrie cheia privată și afișează public key; parola e goală (build local, fără prompt). Public key se copiază în pasul 4.

- [ ] **Step 2: Adaugă dependențele Rust**

În `src-tauri/Cargo.toml`, lângă celelalte pluginuri: `tauri-plugin-updater = "2"` și `tauri-plugin-process = "2"`.

- [ ] **Step 3: Înregistrează pluginurile**

În `src-tauri/src/lib.rs`, în lanțul `.plugin(...)` existent, adaugă `.plugin(tauri_plugin_updater::Builder::new().build())` și `.plugin(tauri_plugin_process::init())`.

- [ ] **Step 4: Configurare**

- `src-tauri/tauri.conf.json`, `bundle`: adaugă `"createUpdaterArtifacts": true`.
- Adaugă blocul `plugins.updater` cu `"pubkey"` (public key din Step 1) și `"endpoints": ["https://github.com/alextanase24/wedding-tracker/releases/latest/download/latest.json"]`.
- În `connect-src` elimină `https://api.github.com` din ambele chei, `csp` și `devCsp`; păstrează `raw.githubusercontent.com`.
- `src-tauri/capabilities/default.json`: adaugă `"updater:default"` și `"process:allow-restart"`.

- [ ] **Step 5: Verifică**

Run: `cargo check --manifest-path src-tauri/Cargo.toml` → EXIT 0.
Run: `bun run build` → EXIT 0 (warning-ul de buget existent e acceptat).

---

### Task 2: `UpdateService` pe pluginul updater

**Files:**
- Modify: `src/app/core/services/update.service.ts`, `src/app/core/services/update.service.spec.ts`, `src/app/core/app-info.ts`

**Interfaces:**
- Produces:
  - `type UpdateErrorCode = 'network' | 'timeout' | 'http' | 'install'`
  - `interface UpdateError { at: number; code: UpdateErrorCode; status?: number }`
  - `interface UpdateInfo { version: string; notes: string }`
  - `interface UpdateProgress { percent: number | null; downloaded: number; total: number | null }`
  - semnale: `available: Signal<UpdateInfo | null>`, `lastCheckAt: Signal<number | null>`, `lastError: Signal<UpdateError | null>`, `installing: Signal<boolean>`, `progress: Signal<UpdateProgress | null>`, `dialogOpen: WritableSignal<boolean>`
  - `check(force = false): Promise<boolean>`, `install(): Promise<boolean>`, `openDialog(): void`, `closeDialog(): void`

- [ ] **Step 1: Scrie testele care pică**

În `update.service.spec.ts`, mock pentru `@tauri-apps/plugin-updater` (`check`, `downloadAndInstall`) și `@tauri-apps/plugin-process` (`relaunch`), apoi:
- `nu interoghează în dev mode fără force` → `check()` false, `check` mock neapelat.
- `o singură verificare per sesiune` → două `check()` ⇒ un singur apel.
- `force reface verificarea` → al doilea apel după `check(true)`.
- `partajează verificarea concurentă` → două apeluri simultane ⇒ un singur fetch.
- `expune versiunea și notele` → `available()` = `{ version: '0.10.0', notes: 'fix' }`.
- `eroare de rețea` și `eroare de timeout` → `lastError()?.code`.
- `curăță eroarea după verificare reușită`.
- `install emite progres` → `Started{contentLength:100}`, `Progress{chunkLength:50}`, `Finished` ⇒ `progress()?.percent === 50`.
- `install fără contentLength` → `percent` null, `downloaded` 50.
- `install eșuat` → `lastError()?.code === 'install'`, `installing()` false, `relaunch` neapelat.
- `relansează după instalare` → `relaunch` apelat o dată după ce `downloadAndInstall` se rezolvă.

- [ ] **Step 2: Rulează testele**

Run: `bun run test:ng --include src/app/core/services/update.service.spec.ts`
Expected: FAIL (semnături lipsă / module nemockuite).

- [ ] **Step 3: Implementează**

Înlocuiește `fetch`-ul către GitHub cu `check({ timeout: 8000 })` din plugin; păstrează `isDevMode()` + `fetchedOnce` + `inFlight`. Mapare erori: aborted/timeout → `timeout`, restul → `network`, eroare la instalare → `install`. `install()` setează `installing`, mapează `DownloadEvent` (`Started`/`Progress`/`Finished`) în `progress`, apelează `relaunch()` numai după ce `downloadAndInstall()` se rezolvă. `app-info.ts`: șterge `LATEST_RELEASE_URL`, păstrează `REPO_SLUG` și `UpdateInfo`.

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/core/services/update.service.spec.ts`
Expected: PASS, 12 teste.

---

### Task 3: Dialogul de actualizare

**Files:**
- Create: `src/app/features/update/update-dialog.ts`, `src/app/features/update/update-dialog.spec.ts`
- Modify: `src/app/core/i18n/ro.ts`, `src/app/core/i18n/en.ts`

**Interfaces:**
- Consumes: `UpdateService` (`available`, `installing`, `progress`, `lastError`, `install`, `closeDialog`, `dialogOpen`).
- Produces: componenta standalone `UpdateDialog`, selector `wt-update-dialog`.

- [ ] **Step 1: Scrie testele care pică**

Spec cu `UpdateService` mockuit:
- afișează versiunea și notele din `available()`.
- butonul „Descarcă și instalează" apelează `install()`.
- butonul e dezactivat cât `installing()` e true.
- cu `progress()?.percent === 42` apare „42%".
- cu `percent === null` apare textul cu bytes, nu „0%".
- cu `lastError()?.code === 'install'` apare mesajul de eroare.
- „Mai târziu" apelează `closeDialog()`.

- [ ] **Step 2: Rulează testele**

Run: `bun run test:ng --include src/app/features/update/update-dialog.spec.ts`
Expected: FAIL (componenta nu există).

- [ ] **Step 3: Implementează componenta și cheile i18n**

Componentă standalone cu template inline, stilizată cu tokenii existenți (`--p-content-background`, `--p-text-color`), înrolată în `app.ts` la Task 4. Chei noi în `ro.ts`/`en.ts` sub `update.dialog`: `title`, `install`, `installing`, `later`, `progress` (cu `{percent}`), `downloading` (cu `{downloaded}` și `{total}`), `error`. Șterge `updateError.ratelimit`; adaugă `updateError.install`. Păstrează paritatea ro/en.

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/features/update/update-dialog.spec.ts`
Expected: PASS, 7 teste.

---

### Task 4: Legarea badge-ului și a setărilor

**Files:**
- Modify: `src/app/app.ts`, `src/app/features/settings/settings-connection.ts`, `src/app/features/settings/settings-connection.spec.ts`

**Interfaces:**
- Consumes: `UpdateService.openDialog()`, `UpdateService.dialogOpen()`, componenta `UpdateDialog`.

- [ ] **Step 1: Scrie/actualizează testele**

În `settings-connection.spec.ts`: șterge cazul `ratelimit`, adaugă cazul `install`, adaugă testul „butonul Descarcă deschide dialogul" → `openDialog` apelat. În `app.ts` nu se adaugă spec nou (logica e în serviciu).

- [ ] **Step 2: Rulează testele**

Run: `bun run test:ng --include src/app/features/settings/settings-connection.spec.ts`
Expected: FAIL până la implementare.

- [ ] **Step 3: Implementează**

`app.ts`: click-ul pe badge apelează `updates.openDialog()` în loc de `openUrl`; elimină importul `openUrl` dacă nu mai e folosit; randează `@if (updates.dialogOpen()) { <wt-update-dialog /> }`. `settings-connection.ts`: butonul „Descarcă și instalează" apare când `updates.available()` nu e null și apelează `updates.openDialog()`.

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/features/settings/settings-connection.spec.ts`
Expected: PASS.

---

### Task 5: Publicarea `latest.json` în `scripts/release.ts`

**Files:**
- Create: `scripts/latest-json.ts`, `scripts/latest-json.test.ts`
- Modify: `scripts/release.ts`

**Interfaces:**
- Produces:
  - `interface PlatformEntry { signature: string; url: string }`
  - `buildManifest(input: { version: string; notes: string; pubDate: string; platforms: Record<string, PlatformEntry> }): string`
  - `mergePlatforms(existing: string | null, incoming: Record<string, PlatformEntry>): Record<string, PlatformEntry>`

- [ ] **Step 1: Scrie testele care pică**

`scripts/latest-json.test.ts` cu `bun:test`:
- `buildManifest` produce JSON cu `version` fără `v`, `pub_date` primit, `platforms` neschimbat.
- `buildManifest` respinge o versiune care începe cu `v` (aruncă).
- `mergePlatforms(null, x)` returnează `x`.
- `mergePlatforms` păstrează `darwin-aarch64` existent și adaugă `windows-x86_64`.
- `mergePlatforms` ignoră JSON invalid și returnează `incoming`.

- [ ] **Step 2: Rulează testele**

Run: `bun test scripts/latest-json.test.ts`
Expected: FAIL (modul inexistent).

- [ ] **Step 3: Implementează modulul**

Funcții pure, fără rețea și fără sistem de fișiere.

- [ ] **Step 4: Rulează testele**

Run: `bun test scripts/latest-json.test.ts`
Expected: PASS, 5 teste.

- [ ] **Step 5: Modifică `release.ts`**

- `EXCLUDED` devine `/\.blockmap$/i`.
- Globs: Windows `**/*.{msi,exe,zip,sig}`, macOS `**/*.{dmg,tar.gz,sig}`.
- Filtrul de versiune se aplică doar numelor care conțin versiunea; `.app.tar.gz`, `.sig` și `latest.json` sunt exceptate.
- Semnătura pentru `windows-x86_64` vine din conținutul `*-setup.nsis.zip.sig`, cu `url` către `*-setup.nsis.zip`; pentru `darwin-aarch64` din `.app.tar.gz.sig`.
- `notes` din corpul release-ului (`gh release view <tag> --json body --jq .body`), `pub_date` din `new Date().toISOString()`.
- Ordine: creează release-ul ca draft dacă nu există → urcă artefactele → descarcă `latest.json` existent cu `gh release download` (ignoră eșecul) → îmbină → urcă `latest.json` cu `--clobber` → `gh release edit <tag> --draft=false`.
- `url` = `https://github.com/<repo>/releases/download/<tag>/<nume encodat>`.

- [ ] **Step 6: Verifică compilarea scripturilor**

Run: `bunx tsc --noEmit --module esnext --target es2022 --moduleResolution bundler scripts/release.ts scripts/latest-json.ts`
Expected: EXIT 0; dacă apar erori preexistente, rulează aceeași comandă pe `git stash` și raportează doar diferența.

---

### Task 6: Versiune, reguli și verificare finală

**Files:**
- Modify: `package.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `AGENTS.md`

- [ ] **Step 1: Crește versiunea**

Run: `bun run increment-version all minor`
Expected: `package.json` 0.10.0, `Cargo.toml` + `Cargo.lock` 0.10.0.

- [ ] **Step 2: Actualizează regula de rețea din `AGENTS.md`**

Secțiunea „Rețea și update": verificarea folosește `releases/latest/download/latest.json`, nu `api.github.com`; CSP permite `raw.githubusercontent.com` pentru probă și endpointul de release pentru update. Fără alte modificări în fișier.

- [ ] **Step 3: Verificare completă**

Run: `cargo test --manifest-path src-tauri/Cargo.toml` → EXIT 0.
Run: `bun run test:ng` → doar eșecul preexistent din `dashboard.spec.ts`.
Run: `bun run build` → EXIT 0.

- [ ] **Step 4: Test manual obligatoriu (Windows, după publicarea 0.10.0)**

Instalează 0.10.0, publică 0.10.1, pornește aplicația: badge → dialog → progres → relansare pe 0.10.1. Pe macOS verifică același flux cu app-ul mutat în `/Applications`, nu rulat din DMG.
