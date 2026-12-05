# Update badge modernization (2026-12-05)

## Goal
The in-app update badge in the sidebar must stand apart from regular nav items, and both badge and update dialog get a matching accent treatment. Appear/disappear animation on the badge. No new dependency.

## Badge — `src/app/app.ts` + `src/app/app.css`
- Keep the element with class `wt-sidebar__update` (existing spec asserts it), same click handler `updates.openDialog()`, same `aria-label` from `ro.update.aria`.
- Inside: `pi-cloud-download` icon in an accent-tinted circle (~1.6rem), label `ro.update.badge` at font-weight 600, and a version chip `v{version}` on the right.
- Surface: `color-mix(in srgb, var(--wt-accent-chrome) 14%, var(--p-content-background))`, accent border at 38%, `border-radius: var(--wt-radius)`, `box-shadow: var(--wt-shadow-soft)`; hover raises the mix to 18%, `:focus-visible` accent ring. Label on `--p-text-color` so contrast stays AA in light and dark.
- Collapsed sidebar: only the icon circle, centered, like the other links.
- Absent update: the element stays mounted but collapsed — `aria-hidden="true"`, `tabindex="-1"`, inert click.

## Animation (CSS only)
Permanent slot wrapper: `display:grid`, `grid-template-rows: 1fr → 0fr`, `opacity 1 → 0`, `translateY(4px) → 0`; enter 240ms `cubic-bezier(.2,.8,.2,1)`, exit 200ms; `visibility:hidden` delayed until the transition ends; negative block margin compensates the footer `gap` so no empty space remains. `prefers-reduced-motion: reduce` → no transition, instant show/hide.

## Update dialog — `src/app/features/update/update-dialog.ts`
- Icon in an accent circle with the same recipe as the badge, version chip next to the title, accent hairline at the top of the panel.
- Primary action = accent, secondary = ghost with border. Keep the focus trap, the progressbar and `wt-update-slide`, aligned easing with the badge.
- No new i18n strings: reuse `update.badge`, `update.aria`, `update.dialog.*`.

## Tests
Keep `.wt-sidebar__update`; add the hidden state (`aria-hidden`, `tabindex=-1`) and assert the version chip in the badge and dialog.
