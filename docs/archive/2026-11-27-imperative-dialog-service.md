# DialogService imperativ Implementation Plan

> **For agentic workers:** Acest plan se execută cu skillul `subagent-driven-development` sau `executing-plans`. Un task = o sesiune de subagent; nu începe un task înainte ca precedentul să aibă pașii de testare/execuție verificati în loguri.

**Goal:** Un singur punct de intrare imperativ `DialogService.open<T>(component, config): Promise<T | null>` peste PrimeNG DialogService, care elimină booleanul `visible` și boilerplate-ul de dialog din pagini. Cele 5 dialoguri cu formular (guests, invitations, events via event-dialog partajat, welcome, event-banner) devin componente standalone de conținut; palette/cheatsheet migrează cu `form: false`; confirm-dialog și unsaved-changes-dialog rămân singleton-uri nemigratе.

**Architecture:** Wrapperul `DialogService` (al nostru) construiește un `DynamicDialogConfig` care transportă și `DialogRef<T>`, și `DialogConfig`-ul nostru; ambele sunt injectabile în conținut și în antetul custom prin `inject(DynamicDialogConfig)` (map-ul `DynamicDialogInjector` din primeng-dynamicdialog conține exact obiectul pasat). `DialogRef<T>` deține listener-ul de tastatură, garda de modificări nesalvate, butonul X gardat (antet custom `templates.header`, `closable: false`) și payload-ul reținut; promisiunea se rezolvă la prima emisie `onClose` cu payload-ul reținut (sau `null`). Componenta de conținut implementează `FormDialog.submit()` unde stau validarea, persistența și decizia de închidere; `DialogRef.close(result)` se apelează doar la submit valid. Rezolvarea se face la închiderea REALĂ, nu la emiterea salvării.

**Tech Stack:** Angular 21.2 zoneless, PrimeNG 21 (`primeng/dynamicdialog`: `DialogService`, `DynamicDialogRef`, `DynamicDialogConfig`), Vitest prin `@angular/build:unit-test`, WSL interop (`bun.exe`).

**Spec:** `docs/superpowers/specs/2026-11-27-imperative-dialog-service-design.md`

## Global Constraints
- TS strict, fără `any` (tipuri proprii sau `unknown`); JSDoc românesc o linie pe metode/clase noi; comentarii românești max. o linie, doar unde comportamentul nu e evident; zero comentarii în CSS; nu elimina comentarii românești existente; nu scrie niciodată „gospodărie"; regula de numărare `deleted_at IS NULL` rămâne neatinsă; zero modificări Rust/backend.
- Verificare obligatorie după fiecare task, din rădăcina proiectului (WSL interop): `bun.exe run test:ci > /tmp/ngtest.log 2>&1` (niciodată `bun run test`) și `bun.exe run build > /tmp/ng.log 2>&1`; raportează exit code + tail/grep din log; niciodată `tauri dev`/`tauri build`; fără pretenții de succes fără output real.
- Pașii de commit se execută DOAR după autorizare explicită a utilizatorului; fără `Co-authored-by`; atinge doar fișierele taskului.
- UI: tokenuri PrimeNG semantice pentru dark, contrast WCAG AA, primeicons cu `aria-hidden` pe iconițe decorative, `aria-label` păstrate; clasa `wt-sheet` pe rădăcina p-dialog pentru continuitate CSS.

## Review Focus
- Esc/mod+S re-enterat cât confirmul de renunțare e deschis (re-entrancy, suprascriere `pendingResolver`) — cel mai probabil primul eșec.
- Dublu-clic pe „Adaugă" / re-trigger mod+K în paletă deschisă (duplicate → `null`) — a doua instanță sau promisiune atârnată.
- Formular dirty + refuz la X/Esc: dialogul trebuie să rămână deschis, cu starea intactă (echivalent reopen-on-refuse).
- Deep-link `?new=1` care deschide în `afterNextRender` — promisiune pierdută sau dublă deschidere.
- Restaurarea focusului după închidere + `aria-labelledby` al antetului custom (numele accesibil al dialogului).

---

### Task 1: Fundație — DialogService, DialogRef, config, providers

**Files:**
- Create `src/app/shared/dialog/dialog-ref.ts`
- Create `src/app/shared/dialog/dialog.service.ts`
- Create `src/app/shared/dialog/dialog.service.spec.ts`
- Modify `src/app/app.config.ts` L23-38 (providers: adaugă `DialogService` din `primeng/dynamicdialog` — NU e `providedIn: 'root'`)

**Interfaces:**
- Consumes: `DialogService`, `DynamicDialogRef`, `DynamicDialogConfig` din `primeng/dynamicdialog` (importate cu alias `PrimeDialogService` ca să nu colideze cu clasa noastră), `Type` din `@angular/core`.
- Produces:
```ts
/** Configurația unui dialog deschis prin `DialogService`. */
export interface DialogConfig<TData = unknown> {
  /** Titlul foii, folosit și ca etichetă ARIA. */
  readonly heading: string;
  /** Text descriptiv opțional afișat sub titlu. */
  readonly description?: string;
  /** Date injectate în componenta de conținut prin `injectDialogData()`. */
  readonly data?: TData;
  /** `true` (implicit): mod+S/Enter = save, Esc/X trec prin garda de modificări nesalvate. */
  readonly form?: boolean;
  /** Permite instanțe simultane ale aceleiași componente; implicit `false` (a doua `open()` întoarce `null`). */
  readonly duplicate?: boolean;
  /** Clasa CSS pe rădăcina p-dialog; implicit `wt-sheet`. */
  readonly styleClass?: string;
}

/** Contractul conținutului cu formular: validarea, persistența și decizia de închidere stau aici. */
export interface FormDialog {
  /** Validează și salvează; închide DOAR la submit valid (prin `DialogRef.close`). */
  submit(): void | Promise<void>;
}

/** Mâner de închidere pentru un dialog deschis prin `DialogService`. */
export class DialogRef<T> {
  /** Rezultatul dialogului; se rezolvă la închiderea reală cu payload-ul reținut sau `null`. */
  readonly result: Promise<T | null>;
  /** Atașează referința PrimeNG și conținutul montat; înregistrează handler-ul de tastatură. */
  bind(dynRef: DynamicDialogRef, content: unknown): void;
  /** Reține rezultatul și închide real (prin garda la `form: true`); refuzul păstrează dialogul deschis. */
  close(result: T): Promise<boolean>;
  /** Închide fără rezultat; gardă doar la `form: true`. */
  cancel(): Promise<boolean>;
  /** Cere conținutului `FormDialog` să salveze; fără efect la `form: false`. */
  requestSave(): void;
}

/** Serviciul imperativ de dialoguri. */
@Injectable({ providedIn: 'root' })
export class DialogService {
  /** Deschide componenta într-un p-dialog și întoarce rezultatul; `null` la anulare sau componentă duplicată. */
  open<T, TData = unknown>(component: Type<unknown>, config: DialogConfig<TData>): Promise<T | null>;
}

/** Injectează `DialogRef`-ul dialogului curent (conținut și antet custom). */
export function injectDialogRef<T>(): DialogRef<T>;
/** Injectează configurația dialogului curent (folosită de antetul custom pentru titlu/descriere). */
export function injectDialogConfig(): DialogConfig;
/** Injectează datele din configul dialogului curent. */
export function injectDialogData<TData>(): TData | undefined;
```

- [ ] **Step 1: Teste eșuate pentru fundație.** În `dialog.service.spec.ts`, un `TestContent` care injectează `injectDialogRef()` și `injectDialogData()` și două butoane (`ref.close({ name: 'Ana' })`, `ref.cancel()`):
  - `open() se rezolvă cu payload-ul reținut la închiderea reală` — `const p = dialogs.open<TestPayload>(TestContent, { heading: 'Titlu', data: { seed: 1 } });` apoi click pe butonul de close; `await expect(p).resolves.toEqual({ name: 'Ana' })`.
  - `open() se rezolvă null la cancel` — click pe butonul de cancel; `await expect(p).resolves.toBeNull()`.
  - `promisiunea nu se rezolvă la mount, ci doar la închidere` — `let settled = false; p.then(() => (settled = true)); await fixture.whenStable(); expect(settled).toBe(false);` (dovada pentru „resolve la închiderea reală, nu la emitere").
  - `o a doua open() cu aceeași componentă se rezolvă null și nu creează al doilea dialog` — două `open(TestContent, ...)`; `await expect(p2).resolves.toBeNull();` și `document.querySelectorAll('.p-dialog').length === 1`.
  - `injectDialogData() primește data din config` — `expect(fixture component seed).toBe(1)`.
- [ ] **Step 2: Rulează testele — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; exit non-zero, grep `/tmp/ngtest.log` arată testele noi eșuate (sau erori de compilare pe importurile noi).
- [ ] **Step 3: Implementează.** `dialog-ref.ts` + `dialog.service.ts` cu semnăturile de mai sus. `open()` construiește obiectul `DynamicDialogConfig` intern (`DialogHostConfig<T> extends DynamicDialogConfig` cu `dialogRef` + `dialogConfig`) trecând EXPLICIT `closeOnEscape: false, dismissableMask: false, closable: false, draggable: false, resizable: false, modal: true, focusTrap: true, appendTo: 'body', styleClass: config.styleClass ?? 'wt-sheet'` (obiectele literale nu moștenesc default-urile clasei). `form` implicit `true`. Dacă `PrimeDialogService.open()` întoarce `null` (duplicat, `config.duplicate !== true`) → `Promise.resolve(null)`. Altfel `ref.bind(dynRef, ...)` și `dynRef.onClose.pipe(take(1))` → `resolve(payload reținut ?? null)` (prima emisie; `DynamicDialogRef.close()` poate emite de două ori). Datele se injectează prin `inject(DynamicDialogConfig)` (`data`), NU auto-wired la `@Input`. Adaugă `DialogService` (primeng) în `app.config.ts` providers.
- [ ] **Step 4: Rulează — așteptat PASS.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1` și `bun.exe run build > /tmp/ng.log 2>&1`; ambele exit 0.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/shared/dialog/ src/app/app.config.ts` → `feat(dialog): DialogService imperativ peste DialogService PrimeNG`.

### Task 2: Fix re-entrancy în UnsavedChangesService + ConfirmService

**Files:**
- Modify `src/app/core/services/unsaved-changes.service.ts` L11 (câmp), L34-45 (`confirmDiscard`), L46-57 (`resolveDiscard`)
- Modify `src/app/core/services/confirm.service.ts` L34 (câmp), L40-52 (`confirm`), L54-59 (`resolve`)
- Modify `src/app/shared/ui/sheet-dialog/sheet-dialog.ts` L90-103 (handler keydown: skip cât `confirmationVisible()`) — o linie de gardă, SheetDialog se șterge în Task 6 dar între timp e încă în producție
- Create `src/app/core/services/unsaved-changes.service.spec.ts`
- Create `src/app/core/services/confirm.service.spec.ts`
- Modify `src/app/shared/ui/sheet-dialog/sheet-dialog.spec.ts` (un test nou)

**Interfaces:**
- Consumes: API-ul existent neschimbat public: `markDirty()`, `markClean()`, `isDirty`, `confirmationVisible`, `confirmDiscard(): Promise<boolean>`, `resolveDiscard(discard: boolean)`, `confirm(options: ConfirmOptions): Promise<boolean>`, `resolve(ok: boolean)`, `current`.
- Produces: comportament nou — `confirmDiscard()`/`confirm()` re-întorc promisiunea în curs dacă una e deja deschisă (fără a suprascrie `pendingResolver`/`resolver`); handler-ul de tastatură ignoră evenimentele cât `confirmationVisible()` e `true`.

- [ ] **Step 1: Teste eșuate (fiecare reproduce bug-ul din spec).**
  - `unsaved-changes.service.spec.ts`:
    - `confirmDiscard re-întoarce promisiunea în curs și nu suprascrie resolver-ul` — `markDirty(); const p1 = confirmDiscard(); const p2 = confirmDiscard(); expect(p2).toBe(p1); expect(confirmationVisible()).toBe(true); resolveDiscard(true); await expect(p1).resolves.toBe(true); await expect(p2).resolves.toBe(true);` (azi: `p2` suprascrie resolver-ul, `p1` nu se rezolvă niciodată → `await` atârnă; testul pică prin timeout).
    - `refuzul rezolvă ambele promisiuni cu false și păstrează dirty` — `resolveDiscard(false)` → ambele `false`, `isDirty()` încă `true`.
    - `după rezolvare, un nou confirmDiscard e independent` — `const p3 = confirmDiscard(); expect(p3).not.toBe(p1); resolveDiscard(true); await expect(p3).resolves.toBe(true);`
  - `confirm.service.spec.ts`:
    - `confirm re-întoarce promisiunea în curs` — `const p1 = confirm.confirm({ message: 'A' }); const p2 = confirm.confirm({ message: 'B' }); expect(p2).toBe(p1); confirm.resolve(true); await expect(p1).resolves.toBe(true); await expect(p2).resolves.toBe(true);`
    - `după resolve, current e null și o nouă confirm e independentă`.
  - `sheet-dialog.spec.ts`: `Esc cât confirmul de renunțare e deschis nu re-intră în gardă` — foaie dirty, Esc → confirmul vizibil; al doilea Esc → confirmul tot vizibil, o singură rezolvare; `resolveDiscard(true)` → foaia închisă (azi al doilea Esc suprascrie resolver-ul).
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; testele noi pică (timeout pe promisiunea nerezolvată).
- [ ] **Step 3: Implementează.** În `UnsavedChangesService`: câmp `private pendingPromise: Promise<boolean> | null = null;` — `confirmDiscard()` întoarce `this.pendingPromise` dacă există (înainte de `confirmationState.set(true)`), altfel creează și reține promisiunea; `resolveDiscard()` golește ambele câmpuri înainte de a apela resolver-ul. Aceeași formă în `ConfirmService` (`private pendingPromise: Promise<boolean> | null = null`). În `sheet-dialog.ts` handler: prima linie `if (this.unsavedChanges.confirmationVisible()) { return; }`.
- [ ] **Step 4: Rulează — așteptat PASS.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; exit 0. `bun.exe run build > /tmp/ng.log 2>&1`; exit 0.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/core/services/unsaved-changes.service.ts src/app/core/services/confirm.service.ts src/app/core/services/unsaved-changes.service.spec.ts src/app/core/services/confirm.service.spec.ts src/app/shared/ui/sheet-dialog/sheet-dialog.ts src/app/shared/ui/sheet-dialog/sheet-dialog.spec.ts` → `fix(dialog): re-entrancy în confirmDiscard/confirm și skip handler cât confirmul e deschis`.

### Task 3: Host dinamic generic — antet X gardat, subsol, tastatură

**Files:**
- Create `src/app/shared/dialog/dialog-host-header.ts` (antetul custom, `templates.header`)
- Create `src/app/shared/dialog/dialog-host-footer.ts` (subsolul `templates.footer`, doar la `form: true`)
- Create `src/app/shared/dialog/dialog-host.spec.ts`
- Modify `src/app/shared/dialog/dialog-ref.ts` (logica de tastatură + gardă + `requestSave`)
- Modify `src/app/shared/dialog/dialog.service.ts` (legarea `templates.header`/`templates.footer`, `description`)

**Interfaces:**
- Consumes: `DialogRef<T>`, `DialogConfig`, `injectDialogRef()`, `UnsavedChangesService.confirmDiscard()`, `ShortcutService.matches()`, I18nService (`ro.dialog.close`, `ro.dialog.save`).
- Produces:
```ts
/** Antet custom: titlu, descriere opțională și buton X gardat (echivalentul X-ului nativ). */
@Component({ selector: 'app-dialog-host-header', ... })
export class DialogHostHeader {}

/** Subsol cu Închide + Salvează pentru `form: true` (clasele `wt-sheet__actions` existente). */
@Component({ selector: 'app-dialog-host-footer', ... })
export class DialogHostFooter {}
```
- Semantica din `DialogRef` (fixă): handler `keydown` pe `document` — `if (unsaved.confirmationVisible()) return;` (decizia 5); `Escape` → `preventDefault()` + `cancel()`; `mod+S` sau `Enter` pe `INPUT`/`SELECT` (aceeași regulă `isSaveRequest` ca `sheet-dialog.ts` L151-160) → `preventDefault()` + `requestSave()`; handler eliminat la închidere. `cancel()` la `form: true` = `await unsaved.confirmDiscard()`; `true` → închidere reală, `false` → dialogul rămâne deschis (echivalentul reopen-on-refuse). `close(result)` = reține payload, `markClean` îl face conținutul, apoi trece prin aceeași gardă. Butonul X din antet apelează `cancel()` — nu există hide-then-reopen, refuzul ține dialogul deschis din start.

- [ ] **Step 1: Teste eșuate în `dialog-host.spec.ts`.** Un `FormContent` (implementează `FormDialog`, marchează dirty la editare, `submit()` validează: nume gol → rămâne deschis; altfel `unsaved.markClean(); ref.close({ name })`) și un `PlainContent` fără `FormDialog`:
  - `mod+S la form: true salvează și promisiunea se rezolvă la închiderea reală` — dispatch `keydown` `ctrl+s` (pe document) → `await expect(p).resolves.toEqual({ name: 'Ana' })`.
  - `Enter pe un INPUT salvează; Enter pe TEXTAREA nu` — două dispatch-uri, primul închide, al doilea nu (test separat pe un dialog nou).
  - `nume invalid ține dialogul deschis și promisiunea nerezolvată` — `submit()` cu nume gol → `.p-dialog` tot în DOM, `settled === false` (decizia 3: închidere DOAR la submit valid).
  - `Esc pe formular dirty cere garda; refuzul ține dialogul deschis` — dirty, Esc → `unsaved-changes-dialog` vizibil (`role="alertdialog"` în DOM), „Păstrează modificările" → dialogul deschis, promisiunea nerezolvată; accept → închis, `resolves null`.
  - `X-ul din antet trece prin gardă (echivalent reopen-on-refuse)` — click pe X-ul custom (buton cu `aria-label` `ro.dialog.close` și iconița `pi-times[aria-hidden="true"]`) → refuz → deschis + stare intactă; accept → `resolves null`.
  - `Esc cât confirmul e deschis nu re-intră în handler` — dirty, Esc, al doilea Esc → confirmul o singură dată, promisiunea se rezolvă o singură dată (decizia 5).
  - `form: false: Esc închide fără gardă, mod+S e inert, fără subsol` — `PlainContent` + `form: false` → `document.querySelector('.wt-sheet__actions')` null; `ctrl+s` fără efect; Esc → `resolves null`.
  - `clic pe mască nu închide` — click pe `.p-dialog-mask` → dialogul deschis (config explicit `dismissableMask: false`).
  - `rădăcina poartă wt-sheet, antetul are titlul și X, butoanele au iconițele` — port din `sheet-dialog.spec.ts` (clasa `.wt-sheet`, `.p-dialog-header`, `pi-check`/`pi-times` cu `aria-hidden="true"`) + `expect(dialogEl.getAttribute('aria-labelledby'))` să indice elementul cu titlul (dacă PrimeNG nu îl leagă prin `header` template, setează explicit `ariaLabelledBy` în config și `id`-ul pe titlu); după închidere, focusul se întoarce pe elementul care a deschis dialogul (`expect(document.activeElement).toBe(trigger)`) sau, dacă PrimeNG nu restaurează automat, notează comportamentul și restaurează explicit în `close()`/`cancel()`.
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`.
- [ ] **Step 3: Implementează.** Antetul/footerul ca `Type<any>`-uri componente în `config.templates` (`DynamicDialogTemplates.header/footer` — NU `ng-template` în v21). Antetul: titlu + descriere (clasa `wt-sheet__message`; `description` nu e folosit de niciun call-site azi, dar rămâne în config conform spec) + buton X care apelează `ref.cancel()`. Footerul: „Închide" (`wt-button wt-button--ghost`, `pi-times`) → `cancel()`, „Salvează" (`wt-button wt-button--primary`, `pi-check`) → `requestSave()`. `DialogRef.bind()` înregistrează keydown-ul și îl elimină la prima emisie `onClose`. `requestSave()` apelează `submit()` doar dacă conținutul implementează `FormDialog` (verificare structurală `typeof (content as FormDialog).submit === 'function'`).
- [ ] **Step 4: Rulează — așteptat PASS.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; `bun.exe run build > /tmp/ng.log 2>&1`.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/shared/dialog/` → `feat(dialog): host dinamic cu antet X gardat, subsol și comportamente SheetDialog`.

### Task 4: Migrare guests → GuestDialog

**Files:**
- Create `src/app/features/guests/guest-dialog/guest-dialog.ts`, `guest-dialog.css`, `guest-dialog.spec.ts`
- Modify `src/app/features/guests/guests.ts` L45-46 (import SheetDialog → GuestDialog), L46-70 (tipuri mutare), L217 (`sheetOpen` — șters), L443-547 (`openCreate`/`openEdit`/`patchForm`/`setDietaryOn`/`saveForm` — mutate în conținut)
- Modify `src/app/features/guests/guests.html` L414-595 (blocul `<app-sheet-dialog>` — șters)
- Modify `src/app/features/guests/guests.css` (regulile `.wt-guests__form*` mutate în `guest-dialog.css`)
- Modify `src/app/features/guests/guests.spec.ts` L79-84 și restul aserțiilor `sheetOpen`

**Interfaces:**
- Consumes: `FormDialog`, `DialogRef<GuestFormValue>`, `injectDialogData<GuestDialogData>()`, `GuestsStore`, `ToastService`, `UnsavedChangesService`, `I18nService`.
- Produces:
```ts
/** Datele foii de invitat: invitatul editat (sau `null` la creare) și evenimentele implicite. */
export interface GuestDialogData {
  readonly guest: Guest | null;
  readonly defaultEventIds: readonly number[];
}
/** Valoarea salvată a formularului de invitat (payload-ul promisiunii). */
export interface GuestFormValue { /* câmpurile din GuestFormState, exported */ }
/** Conținutul foii de creare/editare invitat; validarea, persistența și închiderea stau aici. */
export class GuestDialog implements FormDialog { submit(): Promise<void>; }
```
- Pagina: `const result = await this.dialogs.open<GuestFormValue>(GuestDialog, { heading: ..., data: { guest, defaultEventIds } });`

- [ ] **Step 1: Teste eșuate `guest-dialog.spec.ts` (real DialogService, mock `ApiService` ca în `guests.spec.ts`).**
  - `open() întoarce GuestFormValue la salvare` — completează nume, `submit()` (mod+S) → `resolves.toEqual(expect.objectContaining({ name: 'Ana Pop' }))`.
  - `open() întoarce null la anulare` — Esc/X/cancel → `resolves null`.
  - `nume invalid ține foaia deschisă` — `submit()` cu nume gol → dialog în DOM, promisiunea nerezolvată.
  - `eroare de backend ține foaia deschisă și arată toast` — mock care respinge → dialog deschis + `ToastService` apelat (comportament nou conform deciziei 3; azi foaia se închide optimist).
  - `patch marchează dirty; Esc cere garda de renunțare` — scrie într-un câmp, Esc → `role="alertdialog"` în DOM; refuz → deschis.
  - `create salvează prin GuestsStore cu dietary comutat` — păstrează logica existentă: `dietaryNotes` null când comutatorul oprit; `plusOneName` creează însoțitorul (aserțiuni existente mutate din `guests.spec.ts`).
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`.
- [ ] **Step 3: Implementează.** `GuestDialog`: constructorul inițializează formularul din `data` (logica `openCreate`/`openEdit` L443-472, inclusiv `dietaryOn`) și `unsaved.markClean()`; `patchForm` → `unsaved.markDirty()`; `submit()` = corpul lui `saveForm` L493-547 neschimbat (validare nume → return fără închidere; `createGuest`/`updateGuest` + `syncInvitedEvents` + `maybeCreatePlusOne`; toast eroare → return fără închidere; succes → `ref.close(value)`). Șterge din `guests.ts`: `form`, `sheetOpen`, `dietaryOn`, `saveForm`, `patchForm`, `setDietaryOn`, `EMPTY_FORM`, `GuestFormState`, importul `SheetDialog`; `openCreate`/`openEdit` devin câte un `void this.dialogs.open(...)` (plus `this.clearSelection()` existent unde era). Șterge blocul `<app-sheet-dialog>` din `guests.html`.
- [ ] **Step 4: Rulează — așteptat PASS.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; `bun.exe run build > /tmp/ng.log 2>&1`. Testele `guests.spec.ts` adaptate: aserțiile `sheetOpen` → spy pe `DialogService.open` sau DOM `.wt-sheet` după click.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/features/guests/` → `refactor(guests): GuestDialog montat prin DialogService.open`.

**Păstrate (și testul care le probează):** garda de modificări nesalvate (testul `patch marchează dirty`), X/Esc guarded (host, Task 3 + testul `null la anulare`), mod+S/Enter (host), logica de plus-one și dietary (testul `create salvează...`), toast-urile de succes/eroare (teste existente mutate).

### Task 5: Migrare invitations → InvitationDialog

**Files:**
- Create `src/app/features/invitations/invitation-dialog/invitation-dialog.ts`, `invitation-dialog.css`, `invitation-dialog.spec.ts`
- Modify `src/app/features/invitations/invitations.ts` L33-58 (stare formular — mutată), L145-149 (`form`/`sheetOpen`/`sheetTitle`/`formError` — mutate), L288-336 (`openEdit`/`patchForm`/`saveForm` — mutate)
- Modify `src/app/features/invitations/invitations.html` L453-535 (blocul `<app-sheet-dialog>` — șters)
- Modify `src/app/features/invitations/invitations.spec.ts` (aserțiuni `sheetOpen`)

**Interfaces:**
- Consumes: `FormDialog`, `DialogRef<InvitationFormValue>`, `injectDialogData<{ row: InvitationRow }>()`, `GuestsStore` (invitații), `ToastService`, `UnsavedChangesService`.
- Produces:
```ts
/** Valoarea salvată a formularului de invitație (payload-ul promisiunii). */
export interface InvitationFormValue {
  readonly statusId: number;
  readonly channelId: number | null;
  readonly sentOn: string;
  readonly respondedOn: string;
  readonly remindOn: string;
  readonly notes: string;
}
/** Conținutul foii de editare invitație. */
export class InvitationDialog implements FormDialog { submit(): Promise<void>; }
```

- [ ] **Step 1: Teste eșuate `invitation-dialog.spec.ts`.** `open() întoarce InvitationFormValue la salvare`; `open() întoarce null la anulare`; `eroarea de backend apare inline și ține foaia deschisă` — mock care respinge → `.wt-invitations__form-error` cu `role="alert"` în DOM și promisiunea nerezolvată (comportament păstrat din `saveForm` L327-331); `patch marchează dirty; Esc cere garda`.
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`.
- [ ] **Step 3: Implementează.** `InvitationDialog` mută `openEdit` (L288-303, inițializare din `data.row`), `patchForm` (dirty), `saveForm` (L313-336: validare `row`, `updateInvitation`, `formError` inline, toast, `ref.close(value)` la succes). Pagina: `openEdit(row)` = `void this.dialogs.open<InvitationFormValue>(InvitationDialog, { heading: ro.invitations.editTitle, data: { row } })`. Șterge blocul HTML L453-535.
- [ ] **Step 4: Rulează — așteptat PASS + build.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; `bun.exe run build > /tmp/ng.log 2>&1`.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/features/invitations/` → `refactor(invitations): InvitationDialog montat prin DialogService.open`.

**Păstrate:** eroarea inline `formError` (test dedicat), garda dirty (test), titlul `editTitle` (heading în config), salvarea prin `store.updateInvitation` (teste existente).

### Task 6: Migrare events + welcome → conținut partajat EventDialog; ștergere SheetDialog

**Files:**
- Modify `src/app/shared/event-dialog/event-dialog.ts` L36-42 (`EventFormValue` rămâne), L52-172 (devine conținut `FormDialog`; `openCreate`/`openEdit`/`visible`/`save` dispar, inițializarea vine din `data`)
- Modify `src/app/shared/event-dialog/event-dialog.spec.ts` (rescris)
- Modify `src/app/features/events/events.ts` L72 (`sheetOpen` — șters), L77-79 (`viewChild` — șters), L84-92 (deep-link `?new=1`), L100-121 (`openCreate`/`openEdit`), L124-163 (`saveForm` — mutat în conținut)
- Modify `src/app/features/events/events.html` L71 (`<app-event-dialog>` — șters)
- Modify `src/app/features/events/events.spec.ts` (testul `?new=1` L263-291 și aserțiuni `sheetOpen`)
- Modify `src/app/features/welcome/welcome.ts` L43-45 (`sheetOpen`/`viewChild`), L53-81 (`openCreate`/`saveForm` — mutat)
- Modify `src/app/features/welcome/welcome.html` L52 (`<app-event-dialog>` — șters)
- Modify `src/app/features/welcome/welcome.spec.ts`
- Delete `src/app/shared/ui/sheet-dialog/sheet-dialog.ts` + `sheet-dialog.spec.ts` (ultimul consumator dispare aici; comportamentele sunt portate în Task 3)

**Interfaces:**
- Consumes: `FormDialog`, `DialogRef<EventFormValue>`, `injectDialogData<{ event: Event | null }>()`, `ApiService`, `EventContextService`, `ToastService`, `UnsavedChangesService`.
- Produces:
```ts
/** Conținutul partajat de creare/editare eveniment (folosit de Evenimente și Bun venit). */
export class EventDialog implements FormDialog { submit(): Promise<void>; }
// EventFormValue rămâne neschimbat: { name: string; date: string; location: string; isEstimated: boolean }
```
- Apel tipic: `const value = await this.dialogs.open<EventFormValue>(EventDialog, { heading: edit ? ro.events.editTitle : ro.events.createTitle, data: { event } });`

- [ ] **Step 1: Teste eșuate.** `event-dialog.spec.ts` (conținut): `open() întoarce EventFormValue la salvare`; `open() întoarce null la anulare`; `nume invalid ține dialogul deschis`; `create creează și selectează evenimentul` — `api.eventsCreate` + `eventContext.load()` + `select(created.id)` + toast (logica din `events.ts` L137-152); `update salvează patch-ul și reîncarcă contextul`. `events.spec.ts`: `?new=1` la adresă deschide direct foaia de creare` — adaptat: cu `ActivatedRoute` mock (ca azi L277) și `DialogService` real, `await fixture.whenStable()` → `.wt-sheet` în DOM și heading `createTitle` (păstrează aserțiunea `.wt-sheet` din L289-290; `sheetOpen` dispare).
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`.
- [ ] **Step 3: Implementează.** `EventDialog`: formular din `data.event` (codul `fromEvent` L159-172); `submit()` = `saveForm` din `events.ts` L124-163 (validare nume → return; `eventsCreate`+select / `eventsUpdate`; `eventContext.load()`; toast eroare → return fără închidere; succes → `ref.close(value)`). `events.ts`: `openCreate()` = `void dialogs.open(...)` (păstrează `unsaved.markClean()` din deschidere — devine inițializarea din conținut) și rămâne apelat din mod+N (L103) și din constructor `afterNextRender` pentru `?new=1` (L88-91, neschimbat); `openEdit(event)` similar cu `data: { event }`; șterge `saveForm`/`editId`/`viewChild`. `welcome.ts`: `openCreate()` = `void dialogs.open(...)` cu `data: { event: null }`; șterge `saveForm` (aceaeași logică de create+select, acum în conținut). La final, verifică cu grep că `SheetDialog` nu mai are utilizatori (`grep -rn "SheetDialog" src/`) și șterge `sheet-dialog.ts` + `sheet-dialog.spec.ts`.
- [ ] **Step 4: Rulează — așteptat PASS + build.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; `bun.exe run build > /tmp/ng.log 2>&1`.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/shared/event-dialog/ src/app/features/events/ src/app/features/welcome/ src/app/shared/ui/sheet-dialog/` → `refactor(events): EventDialog conținut partajat pentru Evenimente și Bun venit; elimină SheetDialog`.

**Păstrate:** deep-link `?new=1` (testul din `events.spec.ts`), selectarea automată a evenimentului creat (test `create creează și selectează`), mod+N (test existent), garda dirty + tastatură (host, Task 3), numele accesibil și clasa `wt-sheet` (teste portate).

### Task 7: Migrare event-banner → BannerDialog

**Files:**
- Create `src/app/shared/ui/event-banner/banner-dialog.ts`, `banner-dialog.spec.ts`
- Modify `src/app/shared/ui/event-banner/event-banner.ts` L26-28 (`sheetOpen`/`draftId` — mutate), L66-85 (`goToNewEvent`/`openSheet`/`applyDraft` — mutate)
- Modify `src/app/shared/ui/event-banner/event-banner.html` L19-46 (blocul `<p-dialog>` — șters)
- Modify `src/app/shared/ui/event-banner/event-banner.spec.ts`

**Interfaces:**
- Consumes: `DialogRef<number | null>`, `injectDialogData<{ selectedId: number | null }>()`, `EventContextService`, `Router`, `EventSelect`.
- Produces:
```ts
/** Conținutul foii de comutare a evenimentului; alegerea se aplică imediat. */
export class BannerDialog { /* fără FormDialog — nu are formular */ }
// Rezultat: number | null (id-ul aplicat) — se închide imediat la alegere sau la „Eveniment nou".
```
- Apel: `void this.dialogs.open<number | null>(BannerDialog, { heading: ro.eventBanner.sheetTitle, form: false, data: { selectedId } });`

- [ ] **Step 1: Teste eșuate `banner-dialog.spec.ts`.** `alegerea unui eveniment îl selectează, închide și rezolvă cu id-ul` — click pe un rând din `wt-event-select` → `eventContext.select(id)` + `resolves` cu id-ul; `„Eveniment nou" navighează la /events?new=1 și rezolvă null` — `router.navigate` cu `{ queryParams: { new: '1' } }` (comportamentul `goToNewEvent` L71-76); `Esc/X rezolvă null fără gardă` (`form: false`). `event-banner.spec.ts`: butonul „Schimbă" deschide dialogul (DOM) și bannerul nu se randează fără selecție (test existent păstrat).
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`.
- [ ] **Step 3: Implementează.** `BannerDialog` mută corpul foii: `wt-event-select` cu `selectedId` din `data` și `(selectedIdChange)` → `eventContext.select(id); ref.close(id)` (echivalentul `applyDraft` L80-86) + linkul `.wt-banner__new` → `router.navigate(['/events'], { queryParams: { new: '1' } }); ref.close(null)`. `event-banner.ts`: `openSheet()` = `void dialogs.open(...)`; `goToNewEvent` de pe banner (linkul de sub „Schimbă"? — cel din afara foii rămâne în pagină, neschimbat). `form: false` (vezi nota).
- [ ] **Step 4: Rulează — așteptat PASS + build.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; `bun.exe run build > /tmp/ng.log 2>&1`.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/shared/ui/event-banner/` → `refactor(banner): BannerDialog montat prin DialogService.open`.

**Păstrate:** aplicarea imediată a selecției (test), navigarea `?new=1` din foaie (test), fără gardă/fără mod+S (azi p-dialog crud — nicio schimbare de comportament).
**Notă de interpretare (ne-re-litigare, doar trasabilitate):** deși decizia 2 enumeră event-banner în „cele 5 dialoguri cu formular" (grup de extragere), foaia lui nu are formular, dirty sau salvare (p-dialog crud); de aceea se deschide cu `form: false`, singura opțiune care păstrează exact comportamentul actual (Esc/X fără gardă, fără mod+S). Dacă review-ul cere `form: true`, `submit()` devine „aplică draftul și închide" — o singură linie în conținut.

### Task 8: Migrare command-palette + shortcut-cheatsheet; curățenie finală

**Files:**
- Modify `src/app/shared/ui/command-palette/command-palette.ts` L16-57 (p-dialog → conținut pur: căutare + listă; `go()` → `ref.close(null)` după navigare)
- Modify `src/app/shared/ui/command-palette/command-palette.spec.ts`
- Modify `src/app/shared/ui/shortcut-cheatsheet/shortcut-cheatsheet.ts` L16-44 (p-dialog → conținut pur: `<dl class="wt-cheatsheet">`)
- Modify `src/app/shared/ui/shortcut-cheatsheet/shortcut-cheatsheet.spec.ts`
- Modify `src/app/app.ts` L27-28 + L86-88 (importuri/`imports`), L133-144 (butoanele → `openPalette()`/`openCheatsheet()`), L163-164 (markupul `<app-command-palette>/<app-shortcut-cheatsheet>` — șters), L221-223 (`paletteOpen`/`cheatsheetOpen` — șterse), L274-275 (înregistrările de scurtături → `void this.openPalette()` etc.)
- Modify `src/app/app.spec.ts` (aserțiuni pe `paletteOpen`/`cheatsheetOpen`)
- Modify `src/app/core/services/shortcut.service.ts` L182-187 (comentariul `ngOnDestroy` descrie comportamentul)

**Interfaces:**
- Consumes: `DialogService.open` cu `form: false`; `CommandPalette`/`ShortcutCheatsheet` ca `Type<unknown>` pentru conținut.
- Produces:
```ts
// app.ts
/** Deschide paleta de comenzi; o cerere repetată cât e deschisă e no-op (`open()` rezolvă null). */
protected openPalette(): void { void this.dialogs.open(CommandPalette, { heading: this.ro.palette.title, form: false, styleClass: 'wt-palette' }); }
/** Deschide foaia de scurtături. */
protected openCheatsheet(): void { void this.dialogs.open(ShortcutCheatsheet, { heading: this.ro.shortcuts.title, form: false, styleClass: 'wt-sheet wt-sheet--cheatsheet' }); }
```
- `CommandPalette`/`ShortcutCheatsheet`: fără `model<boolean> visible`, fără `<p-dialog>`; conținutul primește `injectDialogRef()` pentru închidere la alegere/navigare.

- [ ] **Step 1: Teste eșuate.** `app.spec.ts`: `mod+K deschide paleta; re-trigger cât e deschisă e no-op` — dispatch `ctrl+k` → `.p-dialog.wt-palette` în DOM; al doilea `ctrl+k` → `document.querySelectorAll('.p-dialog.wt-palette').length === 1` (al doilea `open()` rezolvă `null`, fără instanță duplicată); `tasta ? deschide scurtăturile și Esc le închide` → `resolves null` la Esc. `command-palette.spec.ts`: `alegerea unei comenzi navighează și închide (rezolvă null)`; căutarea filtrează lista (test existent păstrat).
- [ ] **Step 2: Rulează — așteptat FAIL.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`.
- [ ] **Step 3: Implementează.** Conținut pur pentru ambele componente; `app.ts` renunță la modele și markup, handler-ele de butoane și scurtături apelează `openPalette()`/`openCheatsheet()`; NU se setează `duplicate: true` — protecția anti-duplicat e intenționată (no-op la re-trigger). Verifică cu grep că nu mai există `[(visible)]`/`[visible]` în `src/` (în afară de `unsaved-changes-dialog`/`confirm-dialog`, care rămân).
- [ ] **Step 4: Rulează — așteptat PASS + build.** `bun.exe run test:ci > /tmp/ngtest.log 2>&1`; `bun.exe run build > /tmp/ng.log 2>&1`.
- [ ] **Step 5: Commit (DOAR cu autorizare explicită).** `git add src/app/app.ts src/app/app.spec.ts src/app/shared/ui/command-palette/ src/app/shared/ui/shortcut-cheatsheet/` → `refactor(app): paleta și scurtăturile montate prin DialogService.open`.

**Păstrate:** mod+K și `?` deschid (test), Esc închide cu `null` (test), navigarea din paletă (test), fără mod+S/ gardă (`form: false`, test în Task 3).

---

## Verificare finală (după Task 8)
- `grep -rn "SheetDialog\|sheetOpen\|paletteOpen\|cheatsheetOpen" src/` → zero rezultate în afara singleton-urilor rămase.
- `bun.exe run test:ci > /tmp/ngtest.log 2>&1` și `bun.exe run build > /tmp/ng.log 2>&1`, ambele exit 0, tail/grep în raport.
- `unsaved-changes-dialog` și `confirm-dialog` rămân montate în `app.ts` (nemigratе, decizia 6); `ConfirmService`/`ToastService` rămân imperative.
