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
- După orice modificare, crește versiunea DOAR la sub-proiectul atins: schimbare Angular ⇒ `package.json` (patch); schimbare Rust ⇒ `src-tauri/Cargo.toml` + `src-tauri/tauri.conf.json` (patch, sincronizate).
- Niciodată nu crește versiunea unui sub-proiect neatins.
- Feature mare / schimbare importantă ⇒ minor (ex. 0.1.6 → 0.2.0).
- Major (1.0.0 etc.) se decide EXCLUSIV de utilizator; agentul nu ridică niciodată major din proprie inițiativă.
- Versiunea se crește o singură dată per modificare, în același commit cu schimbarea.
