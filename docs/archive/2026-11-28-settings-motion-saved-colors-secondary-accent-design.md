# Design: tranziții Setări, culori salvate, accent secundar

## Scop
Trei îmbunătățiri de UI în WeddingTracker (Angular 21 + PrimeNG 21 + Tauri):
1. tranziție subtilă între subpaginile Setări, ca în Setările Windows 11;
2. salvare culori custom (hex + nume opțional), liste separate pentru primary și secondary;
3. folosirea reală a culorii secundare, cu preseturi complementare și comutatoare de aplicare.

Motiv: tema actuală expune culorile secundare doar ca tokeni PrimeNG nefolosiți, iar culorile custom se pierd la schimbare.

## Decizii deja luate (utilizator)
- Culori salvate: două liste separate (primary / secondary).
- Preseturi secundare: nuanțe complementare culorii primary (hue + 180°).
- Animație: CSS fade + slide la intrare, fără dependințe noi.
- Aplicarea secundarei: comutatoare, ca să poată fi scoasă dacă nu place.

## 1. Tranziție între subpaginile Setări
- Fără `@angular/animations` și fără `withViewTransitions`.
- Un singur keyframe partajat `wt-page-enter`: `opacity 0→1`, `translateY(8px)→0`, 200ms ease-out.
- Aplicat pe containerul paginii fiecărei subpagini Setări (index, general, appearance, language, nomenclatures), prin clasa `wt-settings-enter`.
- Animația rulează la crearea componentei, deci la fiecare navigare între subpagini; nu se aplică în afara Setărilor.
- `@media (prefers-reduced-motion: reduce)` o dezactivează.
- Fără animație de ieșire (Windows 11 animă doar conținutul care intră).

## 2. Culori custom salvate
- Chei settings noi: `custom_colors_primary` și `custom_colors_secondary`, valoare JSON `[{ "name": string, "value": "#rrggbb" }]`.
- Max 20 per listă; deduplicare case-insensitive după `value`; `name` opțional (implicit hex-ul).
- UI în `settings-appearance` sub inputul de culoare custom al fiecărei secțiuni: rând de swatch-uri salvate (click = preview) cu buton `×` per swatch (aria-label) și buton „Salvează culoarea” care deschide un sheet dialog cu nume opțional.
- Salvarea/ștergerea din listă se persistă imediat și nu intră în starea dirty a temei (nu declanșează guard-ul de ieșire).
- Validare `#rrggbb`; valorile invalide din storage sunt ignorate.

## 3. Accent secundar
### Preseturi
- `SECONDARY_OPTIONS` derivat din `PRIMARY_OPTIONS`: aceeași saturație/lightness, hue + 180°, etichetat cu numele nuanței rezultate (ro/en).
- Default secundar = complementul lui `blue` (portocaliu/amber), nu `teal`.
- Selecția secundară existentă rămâne neschimbată când se schimbă primary (fără auto-recalcul).
- Hex custom rămâne permis; `contrastOn()` decide textul.

### Comutatoare de aplicare
Două comutatoare în `settings-appearance` (sub secțiunea secundară), salvate în cheia `theme` ca `secondaryChrome` și `secondaryUi`, ambele implicite `true`:
- **Chrome** (`html.wt-sec-chrome`): `app.css` nav hover/active, punctul din sidebar, textul/outline-ul bannerului și outline-ul banner-dialog.
- **Elemente UI** (`html.wt-sec-ui`): hover pe `.wt-button--ghost`, `.wt-skip`, culoarea implicită a tag-urilor/chip-urilor fără culoare proprie, inelul de focus.
- Indirecție prin două variabile: `--wt-accent-chrome` și `--wt-accent-ui`, fiecare `var(--p-primary-color)` implicit și `var(--p-secondary-color)` când clasa respectivă e pe `<html>`.
- Ambele oprite ⇒ aspectul actual, identic cu primary-only.
- `buildPreset` deja emite tokenii `secondary` cu `contrastColor` corect.

## 4. Persistență
- `theme`: `{ mode, primary, secondary, radius, secondaryChrome, secondaryUi }`; parse tolerant, câmpuri lipsă → default.
- `custom_colors_primary`, `custom_colors_secondary` chei separate (JSON array).
- Fără migrare: utilizatorii existenți primesc valorile implicite.

## 5. Fișiere atinse
- `src/app/core/theme/theme.config.ts` — SECONDARY_OPTIONS complementare, default secundar.
- `src/app/core/services/theme.service.ts` — câmpuri noi, clase pe `<html>`, chei culori salvate (sau serviciu mic dedicat dacă e mai curat).
- `src/app/features/settings/settings-appearance.ts` — UI swatch-uri salvate, dialog nume, cele două comutatoare.
- `src/styles.css`, `src/app/app.css`, `event-banner.css`, `banner-dialog.css` — variabilele de accent și clasa `wt-settings-enter` + keyframe.
- Subpaginile Setări — clasa de animație.
- i18n `ro.ts` / `en.ts` — chei noi, paritate.
- Spec-uri: `theme.config.spec.ts`, `theme.service.spec.ts`, `settings-appearance.spec.ts`, un test pe animație/clasă.

## 6. Teste
- Complementare: hue + 180° pentru toate cele 7 preseturi; default secundar diferit de primary.
- Serviciu: parse tolerant pentru câmpurile noi; comutatoarele adaugă/scoată clasele pe `<html>`; save/load.
- Culori salvate: adăugare, dedup, limită 20, nume implicit, ștergere, ignorare valori invalide, listele nu se amestecă.
- UI: swatch salvat aplică preview; comutatoarele reflectă starea; `wt-settings-enter` prezent pe subpagini și absent în afara Setărilor.
- `bun run test:ci`, `bun run build`.

## 7. Non-scopuri
- Animații de ieșire sau tranziții între toate rutele.
- Import/export de palete, drag & drop, sincronizare între dispozitive.
- Schimbarea automată a secundarei când se schimbă primary.
- Alte nuanțe noi în afara complementarelor.

## 8. Verificări manuale
- Navighează între toate subpaginile Setări: fade+slide scurt, fără salt de layout.
- Salvează 2 culori custom la primary și 2 la secondary, repornește: apar în listele corecte; șterge una.
- Alege primary roșu: secundarul propus e complementar (cyan); pornește/oprește cele două comutatoare și confirmă sidebar/banner/elemente.
- Light și dark, 480px și 1000px lățime.
