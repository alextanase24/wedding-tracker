# Update Check Badge + Public Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La pornire, aplicația compară versiunea ei cu ultimul release GitHub și afișează un badge „Versiune nouă" deasupra Setărilor; click deschide pagina release în browser. În același timp, repo-ul devine public fără date personale.

**Architecture:** Un serviciu Angular (`UpdateService`) interoghează `https://api.github.com/repos/<slug>/releases/latest`, compară semver cu `APP_VERSION` din `package.json` și ține rezultatul într-un signal + cache 24h în `localStorage`. Badge-ul din sidebar folosește `tauri-plugin-opener` pentru a deschide URL-ul în browser. Curățenia de date personale se face înainte de primul push public, iar istoricul public pornește dintr-un commit orfan.

**Tech Stack:** Angular 21 (signals, standalone), Tauri 2.12, GitHub Releases API, Vitest.

**Spec:** design aprobat în conversația din 2026-12-04 (nivel 1: notificare, fără auto-install).

## Global Constraints

- UTF-8 fără BOM; fără `var` și fără `any`; nu se șterg comentariile românești existente.
- Comenzi din rădăcina proiectului, prin interop WSL: `bun.exe run build`, `bun.exe run test:ci`, `bun.exe run test:ng --include <glob>`, `cargo.exe check --manifest-path src-tauri/Cargo.toml`, `bun.exe run test:rs --test backend <nume>`.
- Agentul nu rulează `tauri dev` / `tauri build`; installerul îl construiește utilizatorul pe Windows.
- Fără push, fără `git remote add`, fără publicare fără confirmarea explicită a utilizatorului.
- Nicio dată personală nouă în cod, docs, teste sau release notes. În documentație nu se scrie vechiul identificator și nici numele real.
- Versiune unică de produs: `package.json` = `src-tauri/Cargo.toml` = `src-tauri/tauri.conf.json`. La finalul lucrării toate trei sunt `0.8.0`.
- Niciun test nu atinge rețeaua reală; `fetch` se mock-uiește.

## Review Focus

- offline / DNS / timeout: pornirea aplicației nu se blochează și nu apar erori vizibile; badge-ul lipsește.
- API 403 (rate limit) sau 404 (repo fără release): tratat ca „fără update", cache negativ.
- tag nenumeric (`release-1`, `v1.2-beta`): ignorat, nu produce badge.
- cache expirat/poisonat: JSON invalid în `localStorage` nu aruncă; se reîncarcă.
- schimbarea identificatorului: datele vechi nu se pierd; folderul se mută înainte de prima rulare a versiunii noi.
- click pe badge: deschide URL-ul în browserul extern, nu navighează webview-ul.

---

### Task 1: Curățenie de date personale în arborele track-uit

**Files:**
- Modify: `.gitignore`
- Remove from index (keep on disk): `import/import_nunta.sql`, `import/README.md`, `Template_planificare_nunta.xlsx`
- Modify: `src-tauri/src/migrations/0001_init.sql:41-42`, `src-tauri/src/migrations/0006_budget.sql:58-62`
- Modify: `docs/superpowers/plans/2026-12-03-import-xlsx.md:61,143,181`
- Modify: `README.md` (orice mențiune a identificatorului vechi)

**Interfaces:**
- Produces: arbore track-uit fără fișiere personale; `git ls-files` curat pentru pattern-urile sensibile.

- [ ] **Step 1: Scoate fișierele personale din index, păstrându-le local**

```bash
git rm --cached import/import_nunta.sql import/README.md Template_planificare_nunta.xlsx
```

- [ ] **Step 2: Extinde `.gitignore`**

Adaugă liniile (păstrează ce există):

```gitignore
*.xlsx
import/*.sql
import/__pycache__/
*.log
.env*
*.pdf
uploads/
```

- [ ] **Step 3: Înlocuiește poreclele mirilor cu roluri generice**

În cele două migrări, înlocuiește valorile-literal ale laturilor cu `mire` / `mireasa`. Rulează apoi:

```bash
grep -rnE "'ana'|'tasi'" src src-tauri --include='*.ts' --include='*.rs' --include='*.sql'
```

Expected: niciun rezultat. Dacă apar referințe în cod, actualizează-le la `mire` / `mireasa`.

- [ ] **Step 4: Înlocuiește numerele reale de invitați din docs**

În `docs/superpowers/plans/2026-12-03-import-xlsx.md`, înlocuiește numerele reale de invitați cu `N`. Verifică:

```bash
grep -nE '\bN\b' docs/superpowers/plans/2026-12-03-import-xlsx.md
```

Expected: niciun rezultat.

- [ ] **Step 5: Verifică arborele track-uit**

```bash
git ls-files | grep -Ei '(xlsx|import_nunta|Template_planificare|\.log$|\.pdf$|\.env|\.db$)' ; echo "exit=$?"
```

Expected: niciun rând listat, `exit=1`.

- [ ] **Step 6: Commit**

```bash
git add .gitignore src-tauri/src/migrations docs README.md
git commit -m "chore: remove personal data from tracked files"
```

---

### Task 2: Identificator neutru de aplicație

**Files:**
- Modify: `src-tauri/tauri.conf.json` (`identifier`)
- Modify: orice fișier track-uit care conține vechiul identificator (`grep -rl` după primul lui segment)

**Interfaces:**
- Produces: `com.weddingtracker.app` ca identificator unic.

- [ ] **Step 1: Localizează toate aparițiile vechiului identificator**

```bash
grep -rn "identifier" --include='*.json' --include='*.md' --include='*.rs' --include='*.ts' .
```

- [ ] **Step 2: Înlocuiește identificatorul cu `com.weddingtracker.app`**

În `src-tauri/tauri.conf.json` și în orice alt fișier track-uit care îl menționează (README, docs). Nu scrie vechiul identificator în documentație; înlocuiește-l direct.

- [ ] **Step 3: Verifică**

```bash
grep -rn "com.weddingtracker.app" src-tauri/tauri.conf.json
grep -rni "com\..*wedding-tracker" --include='*.json' --include='*.md' --include='*.rs' --include='*.ts' .
```

Expected: prima comandă găsește linia nouă; a doua nu returnează nimic din arborele track-uit.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: use neutral app identifier"
```

---

### Task 3: Comparare de versiuni (funcție pură)

**Files:**
- Create: `src/app/core/version.ts`
- Test: `src/app/core/version.spec.ts`

**Interfaces:**
- Produces: `export function isNewerVersion(candidate: string, current: string): boolean`

- [ ] **Step 1: Scrie testele care pică**

```ts
import { describe, expect, it } from 'vitest';
import { isNewerVersion } from './version';

describe('isNewerVersion', () => {
  it('detectează o versiune mai nouă', () => {
    expect(isNewerVersion('0.8.1', '0.8.0')).toBe(true);
    expect(isNewerVersion('v0.9.0', '0.8.9')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.99.99')).toBe(true);
  });

  it('nu consideră mai nouă aceeași versiune sau una mai veche', () => {
    expect(isNewerVersion('0.8.0', '0.8.0')).toBe(false);
    expect(isNewerVersion('0.7.9', '0.8.0')).toBe(false);
  });

  it('ignoră sufixele de prerelease', () => {
    expect(isNewerVersion('0.8.1-beta.1', '0.8.0')).toBe(true);
  });

  it('respinge tag-urile nenumerice', () => {
    expect(isNewerVersion('release-1', '0.8.0')).toBe(false);
    expect(isNewerVersion('', '0.8.0')).toBe(false);
  });
});
```

- [ ] **Step 2: Rulează testul, așteaptă FAIL**

```bash
bun.exe run test:ng --include src/app/core/version.spec.ts > /tmp/ngtest.log 2>&1; tail -20 /tmp/ngtest.log
```

Expected: FAIL — `isNewerVersion` nu există.

- [ ] **Step 3: Implementează în `src/app/core/version.ts`**

Normalizează ambele valori: `trim`, elimină `v`/`V` inițial, taie partea de la primul `-`. Împarte pe `.`; dacă orice segment nu e întreg nenegativ, returnează `false`. Completează la 3 segmente cu `0` și compară numeric segment cu segment.

- [ ] **Step 4: Rulează testul, așteaptă PASS**

```bash
bun.exe run test:ng --include src/app/core/version.spec.ts > /tmp/ngtest.log 2>&1; tail -20 /tmp/ngtest.log
```

Expected: PASS, 4 teste.

- [ ] **Step 5: Commit**

```bash
git add src/app/core/version.ts src/app/core/version.spec.ts
git commit -m "feat: add semver comparison for update checks"
```

---

### Task 4: `UpdateService` cu fetch + cache 24h

**Files:**
- Create: `src/app/core/app-info.ts`
- Create: `src/app/core/services/update.service.ts`
- Test: `src/app/core/services/update.service.spec.ts`

**Interfaces:**
- Consumes: `isNewerVersion` (Task 3), `APP_VERSION` din `src/app/core/app-version.ts`.
- Produces:
  - `export const REPO_SLUG: string` (valoare `OWNER/wedding-tracker`, se finalizează la Task 7)
  - `export const LATEST_RELEASE_URL: string`
  - `export const UPDATE_CACHE_KEY: string` = `'wt:update-check'`
  - `export const UPDATE_CHECK_INTERVAL_MS: number` = `86_400_000`
  - `export interface UpdateInfo { version: string; url: string; }`
  - `UpdateService.available: Signal<UpdateInfo | null>`, `UpdateService.check(): Promise<void>`

- [ ] **Step 1: Scrie testele care pică**

În `update.service.spec.ts`, folosește `TestBed`, mock la `fetch` cu `vi.stubGlobal('fetch', vi.fn())` și `localStorage.clear()` în `beforeEach`. Acoperă:
1. răspuns `tag_name: 'v9.9.9'`, `html_url` valid → `available()` = `{ version: '9.9.9', url }`.
2. `tag_name` egal cu `APP_VERSION` → `available()` = `null`.
3. `fetch` respinge → nu aruncă, `available()` = `null`.
4. `res.ok === false` (403) → `available()` = `null`.
5. cache proaspăt (scris manual cu `at: Date.now()`) → `fetch` nu e apelat.
6. `localStorage` conține JSON invalid → nu aruncă, se face fetch.

Exemplu pentru primul caz:

```ts
it('expune update-ul când tag-ul e mai nou', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ tag_name: 'v9.9.9', html_url: 'https://github.com/o/r/releases/tag/v9.9.9' }),
  }));
  await TestBed.inject(UpdateService).check();
  expect(TestBed.inject(UpdateService).available()).toEqual({
    version: '9.9.9',
    url: 'https://github.com/o/r/releases/tag/v9.9.9',
  });
});
```

- [ ] **Step 2: Rulează testele, așteaptă FAIL**

```bash
bun.exe run test:ng --include src/app/core/services/update.service.spec.ts > /tmp/ngtest.log 2>&1; tail -20 /tmp/ngtest.log
```

- [ ] **Step 3: Implementează `app-info.ts` și `update.service.ts`**

`check()` citește cache-ul; dacă `Date.now() - at < UPDATE_CHECK_INTERVAL_MS`, setează signalul din cache și iese fără fetch. Altfel face `fetch(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' } })`, validează `tag_name`/`html_url` ca string-uri, calculează `isNewerVersion(version, APP_VERSION)` și scrie cache `{ at, info }` (inclusiv `info: null`). Orice excepție → `info: null` + cache negativ. `available` e `signal<UpdateInfo | null>(null).asReadonly()`.

- [ ] **Step 4: Rulează testele, așteaptă PASS**

```bash
bun.exe run test:ng --include src/app/core/services/update.service.spec.ts > /tmp/ngtest.log 2>&1; tail -20 /tmp/ngtest.log
```

Expected: PASS, 6 teste.

- [ ] **Step 5: Commit**

```bash
git add src/app/core/app-info.ts src/app/core/services/update.service.ts src/app/core/services/update.service.spec.ts
git commit -m "feat: check latest GitHub release with cache"
```

---

### Task 4b: Indicator conectivitate (hibrid)

**Files:**
- Create: `src/app/core/services/connectivity.service.ts`
- Test: `src/app/core/services/connectivity.service.spec.ts`

**Interfaces:**
- Produces:
  - `export const CONNECTIVITY_PROBE_URL: string` = `'https://api.github.com/rate_limit'`
  - `export const CONNECTIVITY_THROTTLE_MS: number` = `30_000`
  - `export const CONNECTIVITY_TIMEOUT_MS: number` = `5_000`
  - `ConnectivityService.isOnline: Signal<boolean>`
  - `ConnectivityService.start(): void`
  - `ConnectivityService.probe(force = false): Promise<void>`

**Comportament:** starea inițială vine din `navigator.onLine` (fallback `true`). `start()` este idempotent, atașează `online`/`offline` pe `window` și `visibilitychange` pe `document`, rulează un `probe()` inițial și re-probează la revenirea în vizibilitate. `probe(force)` este limitat la cel mult o cerere per `CONNECTIVITY_THROTTLE_MS` (cu excepția `force`), folosește `AbortController` cu `CONNECTIVITY_TIMEOUT_MS`; orice răspuns HTTP (inclusiv 403/404) înseamnă online, respingere/timeout înseamnă offline; nu aruncă niciodată. Regulă hibrid: `offline` setează instant `false`, `online` setează instant `true` și declanșează un `probe()` throttled pentru corectarea fals-pozitivelor.

- [ ] **Step 1: Scrie testele care pică** — valoare inițială din `navigator.onLine`; `offline` → `false`; `online` → `true`; `probe` 200 → `true`; `probe` respins → `false`; a doua cerere imediată e blocată de throttle; timeout-ul se rezolvă, nu respinge.
- [ ] **Step 2: Rulează testele, așteaptă FAIL**

```bash
bun.exe run test:ng --include src/app/core/services/connectivity.service.spec.ts > /tmp/ngtest.log 2>&1; tail -20 /tmp/ngtest.log
```

- [ ] **Step 3: Implementează `connectivity.service.ts`**
- [ ] **Step 4: Rulează testele, așteaptă PASS**

```bash
bun.exe run test:ng --include src/app/core/services/connectivity.service.spec.ts > /tmp/ngtest.log 2>&1; tail -20 /tmp/ngtest.log
```

- [ ] **Step 5: Commit**

```bash
git add src/app/core/services/connectivity.service.ts src/app/core/services/connectivity.service.spec.ts
git commit -m "feat: track connectivity with hybrid probe"
```

---

### Task 5: Badge în sidebar + plugin opener + CSP

**Files:**
- Modify: `src-tauri/Cargo.toml` (adaugă `tauri-plugin-opener = "2"`)
- Modify: `src-tauri/src/lib.rs` (înregistrează pluginul, lângă `tauri_plugin_dialog::init()`)
- Modify: `src-tauri/capabilities/default.json`
- Modify: `src-tauri/tauri.conf.json` (CSP + `devCsp`)
- Modify: `package.json` (adaugă `@tauri-apps/plugin-opener`)
- Modify: `src/app/app.ts` (import, inject, `check()` la init, `openRelease()`)
- Modify: șablonul sidebar din `src/app/app.ts` (footer, înainte de link-ul Setări)
- Modify: foaia de stil a componentei `App` (sau `src/styles.css` dacă nu are `styleUrl`)
- Modify: `src/app/core/i18n/ro.ts`, `src/app/core/i18n/en.ts`

**Interfaces:**
- Consumes: `UpdateService.available()`, `UpdateService.check()`.
- Produces: chei i18n `update.badge`, `update.aria`; metoda `openRelease(event: Event): Promise<void>`.

- [ ] **Step 1: Adaugă pluginul opener**

```bash
bun.exe add @tauri-apps/plugin-opener
```

În `Cargo.toml`: `tauri-plugin-opener = "2"`. În `lib.rs`, lângă celelalte: `.plugin(tauri_plugin_opener::init())`.

- [ ] **Step 2: Permisiune cu scope restrâns**

În `capabilities/default.json`, adaugă la `permissions`:

```json
"opener:default",
{ "identifier": "opener:allow-open-url", "allow": [{ "url": "https://github.com/*" }] }
```

- [ ] **Step 3: Permite API-ul în CSP**

În `tauri.conf.json`, adaugă ` https://api.github.com` la `connect-src` în **ambele** șiruri, `csp` și `devCsp`. Nu slăbi restul directivelor.

- [ ] **Step 4: Adaugă textele i18n**

În `ro.ts`: `update: { badge: 'Versiune nouă', aria: 'Versiune nouă disponibilă' }` (în obiectul existent, lângă `settings`). În `en.ts`: `update: { badge: 'New version', aria: 'New version available' }`. Tipul `Dict` derivă din `RO`, deci `en.ts` trebuie să compileze.

- [ ] **Step 5: Leagă serviciul și acțiunea în `app.ts`**

```ts
import { openUrl } from '@tauri-apps/plugin-opener';
import { UpdateService } from './core/services/update.service';

protected readonly updates = inject(UpdateService);
```

La inițializarea componentei (constructor sau `ngOnInit`, cum e deja stilul fișierului): `void this.updates.check();`

```ts
protected async openRelease(event: Event): Promise<void> {
  event.preventDefault();
  const info = this.updates.available();
  if (!info) return;
  await openUrl(info.url);
}
```

- [ ] **Step 6: Adaugă badge-ul deasupra link-ului Setări**

În `wt-sidebar__footer`, înaintea ancorei Setări:

```html
@if (updates.available(); as update) {
  <a class="wt-nav__link wt-sidebar__update" href="#" (click)="openRelease($event)"
     [attr.aria-label]="ro.update.aria + ': ' + update.version"
     [attr.title]="ro.update.badge + ' v' + update.version">
    <i class="pi pi-cloud-download" aria-hidden="true"></i>
    <span class="wt-nav__label">{{ ro.update.badge }}</span>
  </a>
}
```

Stil: aceeași înălțime ca link-urile nav, culoare de accent, `:focus-visible` vizibil; nu adăuga comentarii CSS.

- [ ] **Step 7: Verifică**

```bash
cargo.exe check --manifest-path src-tauri/Cargo.toml > /tmp/cargo.log 2>&1; tail -20 /tmp/cargo.log
bun.exe run build > /tmp/ng.log 2>&1; tail -20 /tmp/ng.log
```

Expected: exit 0 pentru ambele.

- [ ] **Step 8: Commit**

```bash
git add package.json bun.lock src-tauri src/app
git commit -m "feat: show update badge in sidebar"
```

---

### Task 6: Aliniere versiuni, migrare manuală a datelor, verificare completă

**Files:**
- Modify: `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` (toate `0.8.0`)
- Modify: `src-tauri/Cargo.lock` (prin `cargo check`)

**Interfaces:**
- Produces: build coerent `0.8.0`, baza de date citită din folderul noului identificator.

- [ ] **Step 1: Setează versiunea `0.8.0` în cele trei fișiere**

Editare manuală (nu `increment-version`, ca să rămână sincronizate). Apoi:

```bash
cargo.exe check --manifest-path src-tauri/Cargo.toml > /tmp/cargo.log 2>&1; tail -20 /tmp/cargo.log
```

- [ ] **Step 2: Mută datele locale în folderul noului identificator (operație manuală, o singură dată)**

Închide aplicația. Găsește folderul vechi de date al aplicației (pe Windows `%APPDATA%\<identificator-vechi>`, pe Linux `~/.local/share/<identificator-vechi>`, pe macOS `~/Library/Application Support/<identificator-vechi>`) și copiază conținutul (inclusiv `wedding-tracker.db` și backup-urile) în folderul noului identificator `com.weddingtracker.app`. Nu șterge originalul până nu confirmi că aplicația vede datele.

- [ ] **Step 3: Rulează verificarea completă**

```bash
bun.exe run test:ci > /tmp/ngtest.log 2>&1; tail -30 /tmp/ngtest.log
bun.exe run build > /tmp/ng.log 2>&1; tail -20 /tmp/ng.log
cargo.exe check --manifest-path src-tauri/Cargo.toml > /tmp/cargo.log 2>&1; tail -20 /tmp/cargo.log
```

Expected: toate exit 0; în logul de teste apar testele noi.

- [ ] **Step 4: Commit**

```bash
git add package.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json
git commit -m "chore: release 0.8.0"
```

---

### Task 7: Publicare pe GitHub (manual, cu confirmare) + release

**Files:**
- Modify: `src/app/core/app-info.ts` (`REPO_SLUG` cu valoarea reală)

**Interfaces:**
- Produces: repo public fără istoric personal, release `v0.8.0`, badge verificat end-to-end.

- [ ] **Step 1: Confirmă cu utilizatorul numele repo-ului și slug-ul `owner/repo`**

Setează `REPO_SLUG` la valoarea confirmată. Rulează `bun.exe run test:ci`.

- [ ] **Step 2: Verifică din nou arborele, înainte de istoricul nou**

```bash
git ls-files | grep -Ei '(xlsx|import_nunta|Template_planificare|\.db$|\.log$|\.pdf$|\.env)' ; echo "exit=$?"
grep -rniE '(<author-domain>|@gmail|@yahoo|\+40[0-9]{9})' --include='*.ts' --include='*.rs' --include='*.md' --include='*.json' --include='*.sql' . | grep -v node_modules
```

Expected: niciun rezultat (în afară de eventuale date fictive de test, care se confirmă manual).

- [ ] **Step 3: Creează istoricul public dintr-un commit orfan**

```bash
git branch -m main local-history
git checkout --orphan main
git add -A
git commit -m "Initial public release 0.8.0"
```

`local-history` rămâne strict local și nu se publică niciodată (`git push origin main`, niciodată `--all`).

- [ ] **Step 4: Utilizatorul creează repo-ul public și face push**

Utilizatorul creează pe GitHub repo-ul public `wedding-tracker`, apoi:

```bash
git remote add origin <URL-ul-repo-ului>
git push -u origin main
```

- [ ] **Step 5: Release cu installer**

Utilizatorul rulează pe Windows `bun run installer`, creează release-ul cu tag `v0.8.0` și încarcă instalatoarele. Tag-ul trebuie să fie `v0.8.0` (nu draft, nu prerelease), altfel `releases/latest` nu îl returnează.

- [ ] **Step 6: Verificare end-to-end**

Cu aplicația pornită la `0.8.0`, golește `localStorage['wt:update-check']` și repornește. Badge-ul nu trebuie să apară (0.8.0 nu e mai nou). Apoi creează temporar un release `v99.0.0`, golește cache-ul, repornește: badge-ul apare și click-ul deschide pagina release. Șterge release-ul temporar și golește cache-ul.

- [ ] **Step 7: Commit final**

```bash
git add src/app/core/app-info.ts
git commit -m "chore: point update check to public repo"
```
