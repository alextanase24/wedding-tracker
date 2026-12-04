# Diagnostic conectivitate și versiuni — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O sub-pagină Setări → Conexiune cu stare, motiv de eșec, versiuni și test manual, plus un banner global care anunță eșecul conexiunii.

**Architecture:** `ConnectivityService` primește semnale aditive (`lastCheckAt`, `lastSuccessAt`, `lastError`) și `testNow()`; `UpdateService` expune `lastCheckAt`. O componentă nouă de banner e montată în shell între topbar și `<main>`, iar o sub-pagină Setări refolosește tiparul `settings-language`. Textele trec prin `ro.ts` și `en.ts`.

**Tech Stack:** Angular standalone + signals + OnPush, PrimeNG `Tag`, vitest (`bun run test:ng`), i18n propriu.

**Spec:** `docs/superpowers/specs/2026-12-05-connectivity-diagnostics-design.md`

## Global Constraints

- Fără `var` și fără `any`; tipuri explicite; `ChangeDetectionStrategy.OnPush`; componente standalone.
- Comentarii: maximum o linie scurtă, doar unde comportamentul nu e evident; fără comentarii în CSS.
- Orice text vizibil utilizatorului există în `src/app/core/i18n/ro.ts` ȘI `src/app/core/i18n/en.ts`; zero string-uri hardcodate în template.
- Contrast WCAG AA în light și dark; folosește tokenii semantici (`--p-content-background`, `--p-text-color`, `--p-content-border-color`), nu `--p-surface-0`.
- Nu atinge `src-tauri/`; nu rula `tauri dev` / `tauri build`.
- Versiune: doar `package.json`, minor, o singură dată (Task 5), prin `bun run increment-version frontend minor`.
- Comenzi pe macOS: `bun run ...`; pe Windows/WSL: `bun.exe run ...`. Teste țintite în timpul iterației, suita completă o singură dată în Task 5 (atinge `app.ts`, `app.routes.ts`, `settings-index.ts`, i18n).

## Review Focus

1. Pornire offline (`navigator.onLine === false`): bannerul apare fără motiv, „Reîncearcă" nu aruncă, aplicația nu rămâne blocată pe „Se verifică…".
2. Timeout de 5s: motivul afișat este „Timeout (5s)", nu „Rețea indisponibilă sau CORS".
3. Răspuns HTTP non-2xx (403/404 GitHub): starea rămâne „Conectat" (rețeaua funcționează), dar motivul este „HTTP {status}" în pagină și testNow() întoarce false, deci toast de eroare la testul manual.
4. Reconectare: bannerul dispare singur, `lastSuccessAt` se actualizează, `lastError` se golește.
5. Cache de update (sub 24h): pagina arată ora verificării reale din cache, nu „—" și nu ora deschiderii paginii.

---

### Task 1: `ConnectivityService` — timpi, motiv, test manual

**Files:**
- Modify: `src/app/core/services/connectivity.service.ts`
- Test: `src/app/core/services/connectivity.service.spec.ts`

**Interfaces:**
- Produces:
```ts
export type ConnectivityErrorCode = 'timeout' | 'network' | 'http';
export interface ConnectivityError { at: number; code: ConnectivityErrorCode; status?: number; }
readonly lastCheckAt: Signal<number | null>;
readonly lastSuccessAt: Signal<number | null>;
readonly lastError: Signal<ConnectivityError | null>;
testNow(): Promise<boolean>;
probe(force?: boolean): Promise<void>; // neschimbat
```
- `testNow()` ocolește throttle-ul și întoarce `true` la succes.
- `lastCheckAt` se setează la finalul oricărei probe efectuate (succes sau eșec), nu la scurtcircuitul `navigator.onLine === false`.
- `lastError`: `AbortError` → `{ code: 'timeout' }`; răspuns `!response.ok` → `{ code: 'http', status }`; orice alt throw → `{ code: 'network' }`. La succes: `lastError.set(null)` și `lastSuccessAt.set(Date.now())`.

- [ ] **Step 1: Scrie testele care eșuează**

În `connectivity.service.spec.ts` adaugă cazuri (refolosește helper-ele existente de fake timers/fetch mock):
```ts
it('setează lastSuccessAt și golește lastError la succes', async () => {
  /* fetch mock → 200 */
  await service.testNow();
  expect(service.isOnline()).toBe(true);
  expect(service.lastCheckAt()).toBeTypeOf('number');
  expect(service.lastSuccessAt()).toBeTypeOf('number');
  expect(service.lastError()).toBeNull();
});

it('marchează timeout când fetch-ul este abortat', async () => {
  /* fetch mock respinge cu AbortError */
  await service.testNow();
  expect(service.isOnline()).toBe(false);
  expect(service.lastError()).toEqual({ at: expect.any(Number), code: 'timeout' });
});

it('marchează HTTP cu statusul primit', async () => {
  /* fetch mock → { ok: false, status: 403 } */
  await service.testNow();
  expect(service.lastError()).toEqual({ at: expect.any(Number), code: 'http', status: 403 });
});

it('marchează network pe TypeError', async () => {
  /* fetch mock respinge cu new TypeError('Failed to fetch') */
  await service.testNow();
  expect(service.lastError()?.code).toBe('network');
});

it('testNow ocolește throttle-ul', async () => {
  /* două apeluri consecutive, al doilea tot face fetch */
  await service.testNow();
  await service.testNow();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
```

- [ ] **Step 2: Rulează testele și confirmă eșecul**

Run: `bun run test:ng --include src/app/core/services/connectivity.service.spec.ts`
Expected: FAIL — `service.lastSuccessAt is not a function` / `lastError is not a function`.

- [ ] **Step 3: Implementează**

Semnale private noi + getters `asReadonly()`. Extrage corpul lui `probe` într-un `private async runProbe(force: boolean): Promise<boolean>`; `probe(force)` devine `void this.runProbe(force)`; `testNow()` returnează `this.runProbe(true)`. În `try` verifică `response.ok` și setează eroarea `http`; în `catch` distinge `AbortError` (verifică `error instanceof DOMException && error.name === 'AbortError'`, plus fallback pe `error.name === 'AbortError'`) de restul; în `finally` setează `lastCheckAt`.

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/core/services/connectivity.service.spec.ts`
Expected: PASS, toate testele din fișier (cele 11 existente + 5 noi).

- [ ] **Step 5: Commit (doar dacă utilizatorul a autorizat)**

```bash
git add src/app/core/services/connectivity.service.ts src/app/core/services/connectivity.service.spec.ts
git commit -m "feat: expose connectivity check timestamps and failure reason"
```

---

### Task 2: `UpdateService` — ora ultimei verificări

**Files:**
- Modify: `src/app/core/services/update.service.ts`
- Test: `src/app/core/services/update.service.spec.ts` (creează dacă nu există)

**Interfaces:**
- Consumes: `CachedCheck { at: number; info: UpdateInfo | null }`.
- Produces: `readonly lastCheckAt: Signal<number | null>` — ms epoch al verificării reale; la citirea din cache se inițializează cu `cached.at` (adică ora verificării reale, nu `Date.now()`).

- [ ] **Step 1: Scrie testele care eșuează**

```ts
it('expune ora verificării după un fetch reușit', async () => { /* fetch 200 + payload valid */ expect(service.lastCheckAt()).toBeTypeOf('number'); });
it('expune ora din cache fără să refacă fetch-ul', async () => { /* localStorage cu {at: 1000, info: null} */ expect(service.lastCheckAt()).toBe(1000); expect(fetchMock).not.toHaveBeenCalled(); });
```

- [ ] **Step 2: Rulează testele**

Run: `bun run test:ng --include src/app/core/services/update.service.spec.ts`
Expected: FAIL — `lastCheckAt is not a function`.

- [ ] **Step 3: Implementează**

`private readonly checkAt = signal<number | null>(null)` + `readonly lastCheckAt`. În ramura de cache: `this.checkAt.set(cached.at)`. După fetch reușit: `this.checkAt.set(now)` unde `now` e folosit și în `writeCache` (o singură valoare, nu două `Date.now()`).

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/core/services/update.service.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit (doar dacă utilizatorul a autorizat)**

```bash
git add src/app/core/services/update.service.ts src/app/core/services/update.service.spec.ts
git commit -m "feat: expose last update check time"
```

---

### Task 3: Banner global de conectivitate

**Files:**
- Create: `src/app/shared/ui/connectivity-banner/connectivity-banner.ts`
- Create: `src/app/shared/ui/connectivity-banner/connectivity-banner.css`
- Create: `src/app/shared/ui/connectivity-banner/connectivity-banner.spec.ts`
- Modify: `src/app/app.ts` (import + montare între `</header>` și `<main>`, liniile ~166-168)
- Modify: `src/app/core/i18n/ro.ts`, `src/app/core/i18n/en.ts`

**Interfaces:**
- Consumes: `ConnectivityService.isOnline`, `.lastError`, `.testNow()`, `.lastSuccessAt` (Task 1).
- Produces: `export class ConnectivityBanner`, selector `wt-connectivity-banner`.

- [ ] **Step 1: Scrie testele care eșuează**

```ts
it('nu randează nimic când conexiunea e activă', () => { /* mock isOnline=true */ expect(fixture.nativeElement.querySelector('.wt-conn-banner')).toBeNull(); });
it('randează titlul și motivul HTTP când e offline', () => { /* isOnline=false, lastError={at:1,code:'http',status:403} */ expect(text).toContain('Conexiunea a eșuat'); expect(text).toContain('HTTP 403'); });
it('apelează testNow la „Reîncearcă"', async () => { /* click */ expect(testNow).toHaveBeenCalled(); });
```

- [ ] **Step 2: Rulează testele**

Run: `bun run test:ng --include src/app/shared/ui/connectivity-banner/connectivity-banner.spec.ts`
Expected: FAIL — modulul nu există.

- [ ] **Step 3: Implementează**

Componentă standalone OnPush, template inline: `@if (!connectivity.isOnline())` → `<section class="wt-conn-banner" role="alert">` cu icon `pi pi-wifi` (`aria-hidden`), text `ro.connectivity.banner.title` + motiv tradus din `lastError` (computed), buton „Reîncearcă" care apelează `void connectivity.testNow()` și e dezactivat cât rulează (semnal local `testing`). CSS: `display:flex; gap:.75rem; align-items:center; padding:.6rem 1.5rem; border-bottom:1px solid color-mix(in srgb, var(--p-red-500,#ef4444) 45%, var(--p-content-border-color)); background:color-mix(in srgb, var(--p-red-500,#ef4444) 10%, var(--p-content-background)); color:var(--p-text-color);` plus `:host{display:block}`. Montare în `app.ts`: import în `imports` și `<wt-connectivity-banner />` imediat după `</header>`.

Chei noi (ambele dicționare): `connectivity.banner.title` = „Conexiunea a eșuat" / "Connection failed"; `.retry` = „Reîncearcă" / "Retry"; `.reason.timeout` = „Timeout (5s)" / "Timeout (5s)"; `.reason.network` = „Rețea indisponibilă sau CORS" / "Network unavailable or CORS"; `.reason.http` = „HTTP {status}" / "HTTP {status}".

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/shared/ui/connectivity-banner/connectivity-banner.spec.ts`
Expected: PASS (3 teste).

- [ ] **Step 5: Commit (doar dacă utilizatorul a autorizat)**

```bash
git add src/app/shared/ui/connectivity-banner src/app/app.ts src/app/core/i18n/ro.ts src/app/core/i18n/en.ts
git commit -m "feat: show global banner when connectivity fails"
```

---

### Task 4: Sub-pagina Setări → Conexiune

**Files:**
- Create: `src/app/features/settings/settings-connection.ts`
- Test: `src/app/features/settings/settings-connection.spec.ts`
- Modify: `src/app/app.routes.ts` (child nou după `date`, ~linia 60)
- Modify: `src/app/features/settings/settings-index.ts` (a 6-a intrare)
- Modify: `src/app/features/settings/settings-index.spec.ts`
- Modify: `src/app/core/i18n/ro.ts`, `src/app/core/i18n/en.ts`

**Interfaces:**
- Consumes: `ConnectivityService.lastCheckAt/lastSuccessAt/lastError/lastError/testNow/isOnline`, `UpdateService.lastCheckAt/available`, `APP_VERSION`, `BUILD_TIME_TOKEN`, `ToastService.success/error`.
- Produces: `export class SettingsConnection`, rută `/settings/connection`, chei `settings.connection.*`.

- [ ] **Step 1: Scrie testele care eșuează**

```ts
it('afișează versiunea aplicației și data build-ului', () => { /* BUILD_TIME_TOKEN='2026-12-05T10:30:00.000Z' */ expect(text).toContain(APP_VERSION); expect(text).toContain('05/12/2026 10:30'); });
it('afișează motivul ultimei erori', () => { /* lastError={at:1,code:'http',status:503} */ expect(text).toContain('HTTP 503'); });
it('apelează testNow și afișează toast de succes', async () => { /* testNow resolve true */ expect(testNow).toHaveBeenCalled(); expect(toast.success).toHaveBeenCalled(); });
it('afișează toast de eroare când testul eșuează', async () => { /* testNow resolve false */ expect(toast.error).toHaveBeenCalled(); });
```
În `settings-index.spec.ts`: `expect(entries.length).toBe(6)` și există `path: '/settings/connection'`.

- [ ] **Step 2: Rulează testele**

Run: `bun run test:ng --include src/app/features/settings/settings-connection.spec.ts --include src/app/features/settings/settings-index.spec.ts`
Expected: FAIL — componenta nu există.

- [ ] **Step 3: Implementează**

Componentă OnPush cu `templateUrl`? Nu — template inline, tipar `settings-language`: `wt-module wt-settings wt-settings-enter` → `<app-breadcrumb [currentLabel]="ro.settings.connection.title" />` → două `.wt-settings__section`. Card „Stare": `<p-tag>` cu severitate `success`/`danger` și textul `connectivity.online/offline`; linii `wt-field__head` pentru „Ultima verificare", „Ultima verificare reușită", „Ultima eroare" (motiv tradus identic cu bannerul — extrage un helper privat `reasonLabel(error)`); buton „Testează acum" care apelează `testNow()` și emite `toast.success(dict.settings.connection.testOk)` / `toast.error(dict.settings.connection.testFailed)` după rezultat. Card „Versiuni": versiune (`APP_VERSION`), data build (`BUILD_TIME_TOKEN` formatat `dd/MM/yyyy HH:mm` — funcție privată `formatStamp`, aceeași logică ca `App.formatBuildStamp`), ultima verificare update (`UpdateService.lastCheckAt`), versiune disponibilă (`available()?.version`) sau textul „Ești la zi". Timpii nuli se afișează ca „—".

Rută: `{ path: 'connection', loadComponent: () => import('./features/settings/settings-connection').then(m => m.SettingsConnection), data: { titleKey: 'settings.connection.title' } }`. Index: intrare nouă `{ path: '/settings/connection', icon: 'pi pi-wifi', title: dict.settings.connection.title, description: dict.settings.connection.description }`. Chei: `settings.connection.{title,description,statusLabel,lastCheck,lastSuccess,lastError,testButton,testing,appVersion,buildDate,updateCheck,updateAvailable,upToDate,testOk,testFailed}` + `settings.connection.reason.{timeout,network,http}` (poate refolosi `connectivity.banner.reason.*`; nu duplica textele — folosește aceleași valori).

- [ ] **Step 4: Rulează testele**

Run: `bun run test:ng --include src/app/features/settings/settings-connection.spec.ts --include src/app/features/settings/settings-index.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit (doar dacă utilizatorul a autorizat)**

```bash
git add src/app/features/settings/settings-connection.ts src/app/features/settings/settings-connection.spec.ts src/app/features/settings/settings-index.ts src/app/features/settings/settings-index.spec.ts src/app/app.routes.ts src/app/core/i18n/ro.ts src/app/core/i18n/en.ts
git commit -m "feat: add connection diagnostics page in settings"
```

---

### Task 5: Versiune, suită completă, build

**Files:**
- Modify: `package.json` (versiune)

- [ ] **Step 1: Crește versiunea**

Run: `bun run increment-version frontend minor`
Expected: `package.json` 0.8.2 → 0.9.0; `src-tauri/*` neatins.

- [ ] **Step 2: Suita completă Angular**

Run: `bun run test:ng`
Expected: PASS, zero teste picate; raportează numărul din log.

- [ ] **Step 3: Build**

Run: `bun run build`
Expected: EXIT 0; singurul warning acceptat este bugetul de bundle preexistent.

- [ ] **Step 4: Commit (doar dacă utilizatorul a autorizat)**

```bash
git add package.json
git commit -m "chore: bump frontend version to 0.9.0"
```

---

## Verificare finală

- `git status --short` curat după commituri.
- Banner: offline → apare; reconectare → dispare.
- Setări → Conexiune: „Testează acum" cu rețea oprită → status roșu, motiv, toast de eroare.
- Comută limba ro/en: toate textele noi se traduc.
- Dark mode: bannerul și tag-ul au contrast AA.
