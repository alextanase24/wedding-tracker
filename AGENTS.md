## Verification (wedding-tracker, overrides global "no ng build" rule)
- After every step that changed code, @fixer runs from project root via WSL interop, saving output to a log and reporting only tail/grep of errors:
  - Rust: `cargo.exe check --manifest-path src-tauri/Cargo.toml > /tmp/cargo.log 2>&1`; tests: `cargo.exe test --manifest-path src-tauri/Cargo.toml`
  - Angular: `bun.exe run build > /tmp/ng.log 2>&1`
  - Angular tests: `bun.exe run test:ci > /tmp/ngtest.log 2>&1` (niciodată `bun run test`, rămâne în watch).
- Never run `tauri dev` or `tauri build` (GUI/installer; user runs them on Windows/Mac).
- Build errors: fix root cause within the step scope, rerun once. If still failing: report, do not loop.
- Never claim success without the real command exit status; otherwise "not verified".

### Teste pe module (obligatoriu)
- În iterare rulează doar binarul/specile atinse: Rust `bun.exe run test:rs --test backend <nume>` (sau `--test refs`), Angular `bun.exe run test:ng --include <glob>`.
- Suita completă doar înainte de commit SAU când ai atins fișiere comune (models.rs, commands.rs, lib.rs, db.rs, api.service.ts, models.ts, i18n, app.routes.ts, nav.ts) — atunci `bun.exe run test:rs` + `bun.exe run test:ng`.
- Compilarea e totuși integrală (crate/app), doar execuția se restrânge.
- Raportarea include numărul testelor din logul filtrat.

## UI rules (1c)
- Dark/system must be truly dark: use PrimeNG semantic tokens (`--p-content-background`, `--p-text-color`), never `--p-surface-0` for page/panel backgrounds (it is white in Aura-dark). `.wt-dark` toggled on `<html>`; `system` follows `matchMedia('(prefers-color-scheme: dark)')`.
- Contrast WCAG AA in both light and dark for text, brand, sidebar, segmented active/inactive.
- Toasts: content fills full width, close button far right, per-severity icon (success/info/warn/error/undo), thin progress/timer bar bound to `life` (hidden for sticky/error), live-region announced, `prefers-reduced-motion` hides timer.
- Settings theme controls: rounded segmented button-group, full-width even segments; accent = preset swatches + custom color picker; secondary accent same; preview applies live, Save persists (key `theme`), Anulează/reset reverts; unsaved-changes guard on leaving.
- Icons: primeicons on buttons + toasts, `aria-hidden` on decorative icons, keep `aria-label`.
- Counts and aggregates shown to the user include only rows with `deleted_at IS NULL`.

## Versionare (obligatoriu)
- Sursa unică de adevăr pentru versiunea produsului este `package.json`. `src-tauri/tauri.conf.json` are `"version": "../package.json"` și nu se editează manual.
- `src-tauri/Cargo.toml` are versiune independentă; se incrementează doar când se modifică Rust și nu trebuie să coincidă cu versiunea produsului.
- Crește versiunea o singură dată per modificare, în același commit, doar la partea atinsă:
  - `bun run increment-version frontend [patch|minor|major]` → `package.json`;
  - `bun run increment-version backend [patch|minor|major]` → `src-tauri/Cargo.toml` + `src-tauri/Cargo.lock`;
  - `bun run increment-version all ...` → ambele.
- `increment-version` nu atinge `tauri.conf.json`.
- Feature mare / schimbare importantă ⇒ minor; restul ⇒ patch.
- Major (1.0.0 etc.) se decide EXCLUSIV de utilizator.

## Release (obligatoriu)
- Build local: `bun run installer` (Windows → MSI/NSIS, macOS → DMG).
- Publicare: `bun run release:windows`, `bun run release:macos` sau `bun run release` (auto-detectează platforma). Necesită `gh` instalat și autentificat (`gh auth login`).
- Scriptul urcă doar artefactele versiunii curente (`*_<version>_*`), creează release-ul `v<version>` sau încarcă `--clobber` pe cel existent; `latest.json` e generat/îmbinat și urcat la fiecare release.
- Niciodată `gh release create` cu wildcard (`*.msi`, `*-setup.exe`): urcă și build-urile vechi din `bundle/`.
- Release-ul trebuie publicat, nu draft/prerelease, altfel `releases/latest` nu îl returnează.

## Confidențialitate și publicare repo (obligatoriu)
- Fără date personale în fișiere track-uite, teste, docs sau release notes; folosește date fictive/demo.
- Fișierele personale (`.xlsx`, `import_nunta.sql`, `.db`, log-uri, `.env`, PDF-uri, uploads) rămân netrack-uite și în `.gitignore`.
- Publicarea se face doar dintr-un commit orfan curat, pe `main`. Nu se publică niciodată branch-urile locale de istoric (`local-history`, `unslop`).
- Fără push sau publicare fără confirmare explicită. Înainte de publicare, rulează o verificare PII pe arborele track-uit.

## Rețea și update (obligatoriu)
- Verificarea versiunii noi și descărcarea trec prin `tauri-plugin-updater`, care citește `https://github.com/alextanase24/wedding-tracker/releases/latest/download/latest.json`; fără GitHub API, fără cotă.
- Utilizatorul e întrebat în aplicație și poate descărca/instala cu un click („Descarcă și instalează"); „Mai târziu" amână; fără update silențios sau forțat.
- Linkurile externe se deschid doar prin `@tauri-apps/plugin-opener`, cu scope restrâns la `https://github.com/*`.
- CSP (`csp` și `devCsp`) păstrează `raw.githubusercontent.com` (proba de conectivitate) și nu are nevoie de `api.github.com`; traficul updaterului e nativ (plugin), nu fetch din browser.
- Eșecurile de rețea nu se cache-uiesc ca „fără update": `available` rămâne null și `lastError` e setat; reîncercarea se face la apăsarea „Verifică acum" (`check(true)`).
