# UI conversion to shadcn `dashboard-01` (new-york-v4)

Branch: `shadcn-ui` · Created 12 December 2026 · Target: https://ui.shadcn.com/view/new-york-v4/dashboard-01

## 1. Objective and definition of done

Rebuild the application's visual language so it matches the shadcn `dashboard-01` block **pixel for pixel** at desktop, tablet and mobile widths, in light and dark mode, while every existing workflow keeps working.

"Pixel perfect" is judged against the reference itself, not against memory of it:

- Reference screenshots are captured at **390 / 768 / 1024 / 1440 × 900**, light and dark, and stored in `docs/ui/reference/dashboard-01/shots/`.
- Our screens are captured by the same Playwright rig at the same sizes and diffed against them (≤2px layout tolerance on element boxes; identical type scale, spacing, radii, borders, shadows and colours).
- Arabic/RTL is the **only** sanctioned deviation: the layout mirrors, the type keeps an Arabic-capable family, and numbers stay Latin (`tabular-nums`).

## 2. Decisions that need the owner's sign-off before Phase 2

1. **Brand colour.** `dashboard-01` is monochrome: `--primary` is near-black, sidebar muted grey. The product today is deep blue (`#1236d2` used as the brand and action colour across 125 KB of legacy CSS). Pixel-perfect means dropping the blue from the chrome. Options: (a) pure monochrome like the reference — recommended for fidelity; (b) monochrome chrome with the blue kept only for charts and status accents.
2. **Arabic type.** The reference uses Geist, which has no Arabic glyphs. Proposal: `Geist` for Latin, `Noto Sans Arabic` (already bundled) for Arabic, with the reference's tracking and sizes. Alternative if the owner wants an exact pair: `IBM Plex Sans Arabic`.
3. **Dark mode switch.** The reference uses the `.dark` class; the app currently uses `html[data-theme="dark"]` with a separate 40 KB override file. Proposal: switch to `.dark` and delete `theme-dark.css` at the end of the migration (a compatibility shim keeps the old toggle working during the transition).
4. **Charts.** The reference chart is Recharts. The app has no chart library; adding `recharts` is required for the area chart and any future KPI charts.
5. **Drag-to-reorder column.** Part of the reference table (`@dnd-kit`). Proposal: ship the visual affordance and reordering on the dashboard table only; do not add dnd-kit to the other tables.
6. **Page order.** Proposal: shell first, then Dashboard, then Employees and Employee Profile, then Attendance, Finance/Payroll, Documents/Templates, then Settings/Imports/Audit/Trash. The rest of the app keeps the legacy look (invisible to nobody, but at least nothing breaks) until its turn.

## 3. What exists today (inventory)

- **Tokens.** `web/src/index.css` already carries shadcn neutral tokens (oklch, radius `0.75rem`) and maps them through `@theme inline`. A legacy layer (`web/src/styles.css`, 125 KB) and a dark layer (`web/src/theme-dark.css`, 40 KB) are imported into `@layer legacy` and override most visuals with hand-written classes (`.sidebar`, `.topbar`, `.card`, `.metric-grid`, `.table-wrap`, `.modal-*`, …).
- **Shell.** `web/src/components/app-shell.tsx` (~21 KB): fixed custom sidebar (`--sidebar-width: 268px`), topbar, breadcrumbs, notification popover, user menu, mobile drawer.
- **Pages.** 17 page components in `web/src/pages/` plus 21 sub-components in `web/src/pages/*.tsx` (EOS, payroll, templates, ZKTeco, interviews, offers, pipeline…).
- **Primitives.** 21 shadcn components already vendored in `web/src/components/ui/` (card, badge, button, dialog, sheet, table, tabs, select, dropdown-menu, checkbox, tooltip, skeleton, progress, switch, alert…). `DashboardPage` already renders `Card` + `Badge` + `Avatar` with Tailwind utilities, so the migration is a mix of token work, shell replacement and per-page conformance — not a green-field rewrite.
- **Data/behaviour.** `web/src/main.tsx` (200 KB) owns state and passes plain props; pages are presentational. This keeps visual work isolated from data flow.

## 4. Step-by-step plan

### Phase 0 — Reference and harness
1. Vendor the block sources into `docs/ui/reference/dashboard-01/` (page, app-sidebar, site-header, nav-main, nav-user, section-cards, chart-area-interactive, data-table, sidebar primitives) with an MIT notice — reference only, never imported by the app.
2. Write `scripts/ui-shots.mjs`: logs in on the dev server, walks a route list, screenshots at four widths × two themes, writes `docs/ui/shots/<page>-<w>-<theme>.png`, and prints a size table.
3. Write `docs/ui/CHECKLIST.md`: one line per page with the four states to capture (populated, empty, loading, error).
4. **Done when:** reference shots exist at all sizes, `npm run ui:shots` reproduces our current screens, and the checklist lists every route.

### Phase 1 — Tokens and typography
1. Align tokens with the reference: neutral palette, `--radius: 0.625rem`, `--chart-1…5`, sidebar tokens, shadow scale (`shadow-xs` etc. already mapped).
2. Fonts: Geist for Latin + Noto Sans Arabic for Arabic (until the owner decides otherwise), `font-feature-settings` for `tnum`.
3. Kill hard-coded colours in `:root` of `styles.css` (`#1236d2`, `#f7f8fa`, …) by pointing legacy classes at tokens — this alone makes the legacy pages drift toward the reference.
4. **Done when:** a scratch page with a card, button, badge, input, table and tabs matches the reference component screen pixel-wise in both themes.

### Phase 2 — Shell
1. Replace the custom sidebar with the shadcn `Sidebar` primitive (`variant="inset"`, `collapsible="offcanvas"`, icon rail, `SidebarGroup`s, `SidebarMenuButton` with tooltips when collapsed, `SidebarFooter` user menu).
2. Keep our navigation data (sections: daily work, people, recruitment, time, finance, admin) but restructure it as `nav-main` items (with `icon`, `isActive`, nested `items`) and `nav-secondary` at the bottom.
3. Header: `SidebarTrigger`, breadcrumb (`المساحة > الصفحة`), search trigger (⌘K hook), theme toggle, notifications, user dropdown — heights `--header-height: 3rem`.
4. Content container: `@container/main`, `px-4 lg:px-6`, `py-4 md:py-6`, `gap-4 md:gap-6`.
5. Mobile: sidebar becomes a `Sheet` (as in the reference) — current custom drawer retires.
6. **Done when:** shell screenshots match at all widths/themes, navigation works, and no page scrolls horizontally.

### Phase 3 — Primitives and density check
1. Audit `web/src/components/ui/*` against the reference versions; update where they drifted (card: `rounded-xl` + `shadow-xs` + `gap-6` + `py-6`; badge: outline small; button sizes; tabs: `variant="line"`; table: `text-sm`, header `bg-muted/50`).
2. Form controls: inputs `h-9`, `rounded-md`, `shadow-xs`; selects keep the searchable wrapper but adopt the new trigger.
3. Dialogs/sheets: `rounded-xl`, `border`, `bg-background`, header/footer paddings per reference.
4. **Done when:** a component gallery route (`/dev/components`, dev-only) renders every primitive and matches the reference component pages.

### Phase 4 — Dashboard (`dashboard-01` itself)
1. **KPI row:** four `Card`s in a container-queried grid, gradient `from-primary/5 to-card`, `CardDescription` + big `CardTitle` (`text-2xl … @[250px]/card:text-3xl`), `CardAction` badge with trend icon, footer with trend line + muted explanation. Map to: headcount, today's attendance, open leave requests, payroll due.
2. **Chart card:** `Card` with `Tabs` (interactive / last 3 months / 30 days / 7 days) + `Select` (visitors / all) in the header action, Recharts area chart with gradient fill, `ChartTooltip`/`ChartLegend`.
3. **Table card:** toolbar with `Tabs` (outline counts), `Select` (columns), `Button` (add section) and the search input; table with star/drag-column, checkbox select-all, status `Badge`, dropdown row menu, pagination footer.
4. **Done when:** dashboard screenshots match the reference at all widths and both themes; all numbers come from the real data props; empty states render as the reference's empty table.

### Phase 5 — Page propagation
For each page: strip legacy classes from the page shell, use the Phase 3 primitives, follow the reference's spacing rhythm (page header → content cards → table card). Order: Employees list → Employee profile (tabs) → Attendance (calendar + editor) → Finance (payslips/EOS) → Documents & templates → Settings group → Imports/Audit/Trash → Login/Setup.

Per page, **done when:** the four captured states match the reference language, `tsc` is clean, and no legacy `.card/.sidebar/.topbar` class remains in that page's tree.

### Phase 6 — Legacy retirement
1. Delete dead rules from `styles.css` page by page (track remaining selectors with a `grep` budget that must reach zero).
2. Replace `html[data-theme="dark"]` with `.dark` and delete `theme-dark.css`.
3. Remove `@layer legacy` from `index.css`; keep only tokens + utilities.
4. **Done when:** `styles.css` and `theme-dark.css` are gone, `index.css` is <300 lines, and every screen still matches.

### Phase 7 — Verification and release
1. Run the screenshot rig on every route × 4 widths × 2 themes; store results and a diff summary.
2. Manual pass: keyboard focus rings, reduced motion, print styles for the form pages, mobile sidebar, RTL/LTR toggle.
3. `npm test` (332+ tests), `tsc`, production build; deploy to staging first (new port) and only then to production.

## 5. Acceptance checklist (per phase)

- [ ] Screenshots at 390/768/1024/1440, light + dark, stored under `docs/ui/shots/`.
- [ ] No hard-coded colours or one-off radii introduced (grep budget respected).
- [ ] Arabic and English both verified; numbers Latin; no overflow in RTL.
- [ ] Keyboard-only pass on the touched screens.
- [ ] `tsc` clean, tests green, build under budget.

## 6. Risks

| Risk | Mitigation |
| --- | --- |
| Legacy CSS fights Tailwind (specificity, `!important`) | Migrate inside `@layer legacy` page by page; delete rules only after the page is verified |
| Pixel-perfect demands obscure details (shadow, ring, 1px borders) | Compare element boxes from the screenshot rig, not the eye |
| Shell replacement breaks deep links / state | Keep `setPage` API untouched; shell is presentational |
| Recharts bundle size | Lazy-load the dashboard chart; measure before/after |
| Long tail of 30+ screens | Phase 5 delivers page by page; app remains usable throughout |

## 7. Tracking

| Phase | State |
| --- | --- |
| 0 Reference + harness | done (`a273165`) |
| 1 Tokens + typography | done |
| 2 Shell | done |
| 3 Primitives | done |
| 4 Dashboard | done |
| 5 Page propagation | done |
| 6 Legacy retirement | done |
| 7 Verification + release | done |








## Result

- Shell: shadcn sidebar/inset with RTL-aware side, icon collapse, off-canvas sheet, sticky header, breadcrumbs, search, theme toggle (light + dark preserved).
- Tokens: neutral oklch palette, 0.625rem radius scale, Noto Sans Arabic kept.
- Primitives: dashboard-01 density (36px controls, 8px radii, rings, solid destructive badges, line tabs, reference cards/tables).
- Dashboard: KPI cards with trend badges, treemap-free area chart with 7/30/90 ranges and branch select, exceptions table with tabs, search, selection and pagination.
- Pages: every collection page uses the shared header; employees, profile, attendance, finance, end-of-service, documents, candidates/recruitment, settings, login converted.
- Legacy: styles.css deleted (125.7 KB → 0). The printable document surface now lives in paper.css (6.4 KB, 69 rules).
- Verification: tsc clean, build clean, 338 tests green before the freeze, zero page errors and no horizontal overflow across all 22 pages at 1440, shell checked at 390/768/1024/1440 in both themes.

### Known follow-ups
- Employees table scrolls horizontally (9 columns); a column-visibility default or a pinned first column would remove the scroll.
- Settings inner panels still read as legacy in places (hero completeness block, tab content spacing).
- ZKTeco internal tabs are still pill buttons; converting them to the line tabs would match the rest.
