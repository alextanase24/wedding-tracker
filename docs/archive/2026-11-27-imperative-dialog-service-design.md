# Design: DialogService imperativ (showDialogAsync)

## Intent / de ce
Azi dialogurile (9 call-site-uri) stau în HTML cu un boolean `visible` controlat din TS. Confirmările (`ConfirmService.confirm(): Promise<boolean>`) și toasts (`ToastService`) sunt deja imperative. Scop: uniformizare — un singur punct de intrare imperativ `DialogService.open<T>(...)` care întoarce datele, eliminând boilerplate-ul HTML și booleanul `visible`.

## Non-goals / anti-goals
- Nu schimbă logica de business a formularelor.
- Nu atinge backend (Rust).
- Nu introduce CDK Overlay nou (CDK e în deps dar nu e folosit; vom folosi PrimeNG DialogService, mecanismul actual).
- Anti-goal: să NU pierdem comportamentul bun al SheetDialog (mod+S, Esc, unsaved guard).

## Ce există azi (context)
- 9 call-site-uri cu `[(visible)]` / `[visible]`: guests.html:414, invitations.html:453, events.html:71, welcome.html:52, event-banner.html:19, app.ts:163 (command-palette), app.ts:164 (shortcut-cheatsheet), unsaved-changes-dialog.ts:17, confirm-dialog.ts:18.
- SheetDialog (shared/ui/sheet-dialog/sheet-dialog.ts): `visible` model L74, `heading` L77, `description` L80, `save` output L83; mod+S / Enter → requestSave L145, Esc → requestClose L120, unsaved guard L121.
- ConfirmService.confirm(opts): Promise<boolean> (confirm.service.ts:40) + ConfirmDialog montat o dată (app.ts:51).
- ToastService (toast.service.ts:36) deja imperativ.
- Angular 21.2, PrimeNG 21, @angular/cdk 21.2.14 în deps, @angular/animations NU e dep.

## Approach ales (din 3 evaluate)
1. (ALES) DialogService peste PrimeNG DialogService + wrapper subțire ce păstrează comportamentul SheetDialog.
2. (respins) CDK Overlay + createComponent — control total dar mai mult cod, trebuie recreat ce face SheetDialog.
3. (respins) montare dinamică a SheetDialog cu formular injectat — cel mai mult refactor.
Motiv: approach 1 = păstrează p-dialog și comportamentul existent; refactorul de extragere a conținutului e acceptat (vezi „Decizii după builder-check").

## API
- `DialogService.open<T>(component, config?): Promise<T|null>` — montează dinamic componenta într-un p-dialog; resolve cu payload-ul de la save, null la cancel / Esc / backdrop.
- `DialogConfig`: `heading: string`, `description?: string`, `data?: unknown` (input injectat în componentă), `form?: boolean` (default true).
  - form: true → mod+S / Enter = save, Esc = close cu unsaved guard (dacă formularul e dirty).
  - form: false → doar Esc / close (palette, cheatsheet).
- Componenta dialogului primește `data` ca `@Input` și emite rezultatul prin mecanismul de resolve al service-ului (ex. un `DialogRef<T>` cu `.close(result)`).

## Migrare
- Call-site-urile cu formular (guests, invitations, events/event-dialog, welcome, event-banner) plus palette/cheatsheet trec la `await dialogs.open<T>(...)`; se șterge booleanul `sheetOpen` / `visible` și markup-ul de dialog din HTML-ul paginilor. `confirm-dialog` și `unsaved-changes-dialog` rămân singleton montate o dată.
- Fiecare dialog cu formular devine componentă standalone de conținut, montată prin `DialogService.open`; validarea și decizia de închidere stau în componentă.
- ConfirmService / ToastService rămân imperative; ConfirmService poate folosi intern DialogService (opțional, nu obligatoriu).
- command-palette și shortcut-cheatsheet: `form: false`.

## Constraints
- Fără `any` (TS strict), JSDoc românesc o linie, comentarii românești scurte, fără comentarii în CSS, nu elimina comentarii românești existente.
- Respectă AGENTS.md UI rules (tokenuri PrimeNG semantice dark, WCAG AA, primeicons + aria-hidden, aria-label).
- Verificare: `bun.exe run test:ci`, `bun.exe run build` (WSL interop).

## Ce rămâne builder-ului
- Numele exact al `DialogRef<T>` și modul de a expune rezultatul.
- Teste: fiecare dialog migrat are un test că open() întoarce datele la save și null la cancel.

## Decizii după builder-check

### Scope acceptat
- Refactorul de extragere e ACCEPTAT: fiecare dialog cu formular (guests, invitations, events/event-dialog, welcome, event-banner) devine componentă standalone de conținut montată prin `DialogService.open`. Nu e „cel mai mic diff"; se acceptă refactorul.

### Validare / închidere
- Validarea și decizia de închidere se mută în componenta de conținut, nu în pagină. `DialogRef.close(result)` se apelează DOAR la submit valid (succes). Submit invalid ține dialogul deschis. Pagina primește doar `Promise<T|null>`.

### Buton X
- Se păstrează butonul X nativ printr-un header custom (`templates.header`) cu buton propriu guarded (trece prin același unsaved guard). Nu se renunță la X. `closable:false` pe config pentru a controla Esc.

### Config PrimeNG obligatoriu
- Pe obiecte config, `closeOnEscape` default `undefined !== false` → Esc închide neguardat. Se pasează explicit `closeOnEscape:false, dismissableMask:false, closable:false`.
- `DialogService` NU e `providedIn:'root'` → se declară în app config / providers-ul wrapper-ului.
- `open()` întoarce `null` la componentă duplicată (`duplicationPermission`) → set `duplicate:true` sau tratează null ca no-op (palette/cheatsheet).
- `data` se injectează via `inject(DynamicDialogConfig).data` (sau `inputValues` v21), nu e auto-wired la `@Input`.

### Re-entrancy guard (în scope, risc major)
- Cât timp confirm-ul unsaved e deschis, keydown-ul global din SheetDialog încă fire → `confirmDiscard()` re-intră și suprascrie `pendingResolver` (unsaved-changes.service.ts:41, confirm.service.ts:49) → primul Promise nu se rezolvă niciodată → `await dialogs.open()` atârnă.
- Fix obligatoriu: returnează pending promise-ul existent dacă e deja unul în curs; sari peste handler cât `confirmationVisible()`.

### Singleton-uri care RĂMÂN
- `unsaved-changes-dialog` și `confirm-dialog` rămân singleton montate o dată (sunt infra de guard pe care alte dialoguri o așteaptă). `ConfirmService`/`ToastService` rămân imperative; migrarea lor e opțională/ulterioară (nu în acest pas). Corectează linia „toate 9": practic se migrează cele 5 dialoguri cu formular + palette/cheatsheet; confirm/unsaved rămân.

### Resolve timing
- `requestSave` emite apoi guard-uiește (sheet-dialog.ts:145-148). Rezolvă Promise-ul la închiderea REALĂ, cu payload-ul reținut, nu la emit — altfel guard-ul devine inutil.

### Risk
- Cel mai mare risc = re-entrancy (mai sus), NU z-index. Z-index confirm sub dialoguri body-appended e probabil OK via p-dialog autoZIndex (de verificat, nu blocant).

## Decizii după builder-check