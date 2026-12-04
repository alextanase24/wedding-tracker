# Settings Motion, Saved Colors & Secondary Accent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Add a subtle enter animation to Settings subpages, per-role saved custom colors, and a real secondary accent with complementary presets plus two scope toggles.

**Architecture:** Presets stay in `theme.config.ts`; runtime state stays in `ThemeService` (single persisted `theme` key), while saved colors are two independent JSON arrays in their own small service. Secondary accent reaches CSS through one inline variable `--wt-secondary` (set by the service) and two indirection vars whose mode is toggled by classes on `<html>`. The Settings enter animation is a shared CSS keyframe applied by a class on each settings page container.

**Tech Stack:** Angular 21 (zoneless, signals), PrimeNG 21, Tauri; tests Vitest; verification `bun.exe run test:ci`, `bun.exe run build`.

**Spec:** `docs/superpowers/specs/2026-11-28-settings-motion-saved-colors-secondary-accent-design.md`

## Global Constraints
- Never write "gospodărie" in new text. Romanian comments max one short line.
- Tokens only: `--p-content-background`, `--p-text-color`/`--p-text-muted-color`; WCAG AA light+dark.
- No new dependencies (`@angular/animations`, View Transitions not used).
- i18n keys in BOTH `src/app/core/i18n/ro.ts` and `en.ts`; `dict.spec` parity must pass.
- Version: bump only Angular (`package.json` + `angular.json` patch).
- No commits unless the user explicitly authorizes; report the suggested commit split instead.

## Review Focus
- `--p-secondary-color` may not exist as a CSS var in the generated PrimeNG theme → always use the service-provided `--wt-secondary` instead; test that it is set after `apply()`.
- Stored `secondary` may be an old preset key (`teal`) or invalid → parse tolerant, fall back to the complementary default of `blue`.
- Saved-color lists must never mix roles and must ignore invalid/duplicate entries on load.
- Toggling scope classes must not leave stale classes after discard/reset.
- Animation must not run outside Settings and must be disabled by `prefers-reduced-motion`.

---

### Task 1: Complementary secondary presets

**Files:** Modify `src/app/core/theme/theme.config.ts:21-60,120-175`; Test `src/app/core/theme/theme.config.spec.ts`

**Interfaces:**
- Consumes: `PRIMARY_OPTIONS`, `PRIMARY_PALETTES`, `hexToHsl`, `hslToHex`, `contrastOn`.
- Produces: `SECONDARY_OPTIONS: { key: string; hex: string; labelKey: string }[]` (7 entries, same order as primary, `hex` = hue+180°, saturation/lightness of the primary 500 step), `DEFAULT_SECONDARY: string` (hex complement of `blue`), `complementHex(hex: string): string`.

- [ ] **Step 1: Failing test** — in `theme.config.spec.ts` assert: `SECONDARY_OPTIONS.length === 7`; secondary keys are the primary keys (`SECONDARY_OPTIONS.map(o => o.key)` equals `PRIMARY_OPTIONS.map(o => o.key)`, different hexes); for every option, `hexToHsl(option.hex).h === (hexToHsl(primary500)` + 180) % 360` within ±2° and saturation/lightness equal; `complementHex('#2563eb')` hue rotated by 180.
- [ ] **Step 2: Run** `bun.exe run test:ci` → FAIL (exports missing).
- [ ] **Step 3: Implement** — derive from `PRIMARY_PALETTES[key][500]` (or `resolveAccent(key)`), rotate hue, keep s/l; `labelKey: 'theme.secondaryOf.<key>'`; export `DEFAULT_SECONDARY = SECONDARY_OPTIONS.find(o => o.key === 'blue')!.hex`.
- [ ] **Step 4: Run tests** → PASS.
- [ ] **Step 5:** report suggested commit `feat(theme): complementary secondary presets`.

### Task 2: Theme state, scopes and `--wt-secondary`

**Files:** Modify `src/app/core/services/theme.service.ts:26-39,60-79,95-113,144-216,234-247`; Test `src/app/core/services/theme.service.spec.ts`; i18n ro/en new keys `theme.secondaryChromeLabel`, `theme.secondaryUiLabel`, `theme.secondaryOf.<blue|purple|pink|red|orange|green|teal>`.

**Interfaces:**
- Consumes: `DEFAULT_SECONDARY`, `SECONDARY_OPTIONS` from Task 1; `resolveAccent`.
- Produces: `PersistedTheme { mode; primary; secondary; radius; secondaryChrome: boolean; secondaryUi: boolean }`; signal `secondaryChrome: Signal<boolean>`, `secondaryUi: Signal<boolean>`; methods `previewSecondaryChrome(v: boolean)`, `previewSecondaryUi(v: boolean)`; `apply()` sets inline `--wt-secondary` (= resolved hex of current secondary) and toggles `wt-sec-chrome` / `wt-sec-ui` on `documentElement`, in addition to existing preset/`--wt-radius` work.

- [ ] **Step 1: Failing tests** — defaults `secondary` = `DEFAULT_SECONDARY`, both toggles `true`; legacy stored `{"secondary":"teal"}` loads (no crash, `isDirty()===false`); invalid `secondary:"#zzz"` → default; `apply()` sets `--wt-secondary` = expected hex and adds both classes; `previewSecondaryUi(false)` removes only `wt-sec-ui`; `reset()` restores saved values and classes; `isDirty()` true when a toggle differs.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** — extend `PersistedTheme`, `DEFAULTS`, `parse()` (`secondary` accepts `SECONDARY_OPTIONS` hexes, any valid `#rrggbb`, or legacy `PrimaryKey` mapped to `SECONDARY_OPTIONS[key].hex`; booleans default true), add signals/preview methods, extend `apply()`/`reset()`/`isDirty()`. `save()` persists all fields.
- [ ] **Step 4:** tests PASS.
- [ ] **Step 5:** suggested commit `feat(theme): secondary accent state and scope toggles`.

### Task 3: Saved custom colors service

**Files:** Create `src/app/core/services/saved-colors.service.ts` + `.spec.ts`; Modify `src/app/app.config.ts` (initializer).

**Interfaces:**
- Produces: `SavedColor { name: string; value: string }`; `role: 'primary' | 'secondary'`; signal `colors(role): Signal<SavedColor[]>`; `add(role, value: string, name?: string): Promise<boolean>` (rejects invalid hex / duplicate value / full list), `remove(role, value: string): Promise<void>`, `load(): Promise<void>`, `MAX = 20`; keys `custom_colors_primary`, `custom_colors_secondary` via `api.settingsGet/settingsSet`.
- Consumes: `api.settingsGet/settingsSet`.

- [ ] **Step 1: Failing tests** — add normalizes value lowercase and name trim (default = value); duplicate rejected; 21st add rejected; invalid `#12` ignored on load; remove writes filtered array; primary and secondary keys stay separate; load tolerates non-JSON.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** — signals per role, tolerant parse (`Array.isArray`, `/#[0-9a-f]{6}/i`, dedupe, cap 20), persist JSON after each mutation; register `provideAppInitializer(() => inject(SavedColorsService).load())` in `app.config.ts` next to the theme initializer.
- [ ] **Step 4:** tests PASS.
- [ ] **Step 5:** suggested commit `feat(theme): persist saved custom colors per role`.

### Task 4: CSS accents and Settings enter animation

**Files:** Modify `src/styles.css` (`:root` vars near :10, keyframes near :28-41), `src/app/app.css:26,74-75,129,134-135,140`, `src/app/shared/ui/event-banner/event-banner.css:23`, `src/app/shared/ui/event-banner/banner-dialog.css:12,18`, `src/app/features/guests/guests.css:277-288`; add class `wt-settings-enter` to containers in `settings-index.ts:21`, `settings-general.ts:21`, `settings-appearance.ts:42`, `settings-language.ts:20`, `settings-nomenclatures.html` root.

**Interfaces:** Produces CSS contract `--wt-secondary` (inline, Task 2), `--wt-accent-chrome`, `--wt-accent-ui`, class `wt-settings-enter`.

- [ ] **Step 1:** add `:root { --wt-accent-chrome: var(--p-primary-color); --wt-accent-ui: var(--p-primary-color); }`, `html.wt-sec-chrome { --wt-accent-chrome: var(--wt-secondary); }`, `html.wt-sec-ui { --wt-accent-ui: var(--wt-secondary); }`.
- [ ] **Step 2:** retarget exactly: app.css `.wt-skip` bg, `.wt-sidebar__dot` bg+ring, `.wt-nav__link:hover` bg, `.wt-nav__link.is-active` bg+color, `.wt-nav__link:focus-visible` outline → `var(--wt-accent-chrome)`; `event-banner.css` color and `banner-dialog.css` color/outline → `var(--wt-accent-chrome)`; `styles.css` `.wt-button--ghost:hover` and guests chip fallback `var(--tag-color, var(--wt-accent-ui))`, plus form focus ring variable scope for `.wt-sec-ui`.
- [ ] **Step 3:** `@keyframes wt-page-enter { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:none; } }` and `.wt-settings-enter { animation: wt-page-enter 200ms ease-out both; }` with `@media (prefers-reduced-motion: reduce) { .wt-settings-enter { animation: none; } }`.
- [ ] **Step 4:** add the class to the five settings page containers.
- [ ] **Step 5:** test — assert default render has no `wt-sec-*` classes when store default off in a stub, class present when enabled (extend `theme.service.spec.ts`), and settings page spec asserts `.wt-settings-enter`.
- [ ] **Step 6:** suggested commit `feat(settings): secondary accent scopes and page enter motion`.

### Task 5: Appearance UI (designer)

**Files:** Modify `src/app/features/settings/settings-appearance.ts` (template inline; primary section :58-90, secondary :92-124, insert toggles after :124) + spec; create `src/app/features/settings/color-name-dialog.ts` (sheet dialog, optional name field, Save/Cancel) — or reuse an existing dialog pattern if one fits; i18n keys `theme.saveColor`, `theme.savedColors`, `theme.colorName`, `theme.colorNamePlaceholder`, `theme.savedColorsEmpty`, `theme.removeColor`, `theme.savedColorsLimit`.

**Interfaces:** Consumes `SavedColorsService` (Task 3), `ThemeService` (Task 2).

- [ ] **Step 1:** under each custom color input render saved swatches for the role: round swatch button (aria-label = name, click → `theme.previewPrimary/Secondary(value)`), `×` delete button (aria-label), `+ Salvează culoarea` button opening the name dialog; show empty hint; disable add at 20.
- [ ] **Step 2:** add two checkbox/switch rows for `secondaryChrome`, `secondaryUi` calling the preview methods; labels from i18n.
- [ ] **Step 3:** dialog: optional name (trim, max 40), default hex, Save calls `savedColors.add(role, hex, name)`, closes; Cancel closes.
- [ ] **Step 4:** tests — clicking a saved swatch previews its value; delete removes it; add via dialog persists; both toggles update signals; 20-limit disables CTA; i18n parity.
- [ ] **Step 5:** suggested commit `feat(settings): saved colors and secondary scope controls`.

### Task 6: Final verification

- [ ] `bun.exe run test:ci > /tmp/ngtest.log 2>&1` → exit 0, all pass.
- [ ] `bun.exe run build > /tmp/ng.log 2>&1` → exit 0, no new warnings beyond the known bundle budget.
- [ ] `cargo.exe test --manifest-path src-tauri/Cargo.toml > /tmp/cargo.log 2>&1` → exit 0, 47 passed (Rust untouched).
- [ ] grep: no `type="date"` regressions, no new "gospodărie", i18n keys present in both locales.
- [ ] Manual checklist from the spec (motion, saved colors persistence, complementary presets, both toggles on/off, 480/1000px, light/dark).
