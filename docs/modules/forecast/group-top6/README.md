# Forecast FG — Top 6 forecast groups

Status: implemented ([plan](../../../plans/2026-12-05-forecast-group-top6.md))
Owner modules: backend `apps/api/src/modules/application/forecast/`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`
Base path: `/api/app/forecast`
Plans: [2026-12-05-forecast-group-top6](../../../plans/2026-12-05-forecast-group-top6.md)

## Purpose

The Forecast FG table colors the rows of each forecast group so that PPIC can see where a
group starts and ends. This change marks the 6 forecast groups with the highest sales in
month M−1 with the brand accent color. The other groups keep their current colors.

## Problem and impact

- **Problem:** the table colors groups by `id` order (`forecast-group-colors.ts:8`). The color
  says nothing about the importance of a group, and the color of a group changes with the
  rows on the page.
- **Who:** PPIC users who read the Forecast FG table and its print.
- **Outcome:** the 6 groups with the highest sales in month M−1 are visible at a glance, on
  every page, in search results, and in the print.
- **Success signal:** the user confirms that the rank #1–#6 rows show the brand accent, on
  page 1 and page 2 with the default page size, and in the print (AC1–AC8).
- **Non-goals:** no change to the row order, to the forecast numbers, or to the Others tab.
  No new filter or sort.
- **Affected:** the Forecast FG list read (`forecast.read.shared.ts`), the forecast row
  contract (`forecast.schema.ts`), the FG table colors, the group label, the print, and the
  design tokens (`styles.css`, `docs/DESIGN.md`).

## Codebase findings

- **Exists:** the backend orders the list by group sales of month M−1, highest first
  (`apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:67-76`). The sum
  is `SUM(fg_issuances.qty)` of month anchor−1 per group, for FG that are not deleted, not
  `is_others`, and `ACTIVE` or `FAVOURITE` (`forecast.read.shared.ts:42-58`). Ties use
  `name_key`, then `id` (`forecast.read.shared.ts:75-76`).
- **Not found:** the response does not carry the group rank or the group sales.
  `forecast_group` has only `id`, `name`, `role`
  (`packages/shared/src/forecast/settings/group.schema.ts:10-16`).
- **Affected contract:** `ResponseForecastGroupMembershipSchema` is `.strict()` and is also
  used by the FG master response (`packages/shared/src/inventory/fg/fg.schema.ts:63`). The
  design must decide where the rank lives so that the FG master is not affected.
- **Exists:** current group colors cycle 6 backgrounds by sorted `id` of the rows on the page
  (`apps/web/src/features/forecast/components/forecast-group-colors.ts:5-10`), used in
  `apps/web/src/features/forecast/components/index.tsx:95`.
- **Exists:** the group label is an `info` pill (`forecast-group-label.tsx:14-18`), but the Forecast FG list hides it: `ForecastProductLabel` gets `showGroup={false}` (`apps/web/src/features/forecast/components/columns.tsx:168`, `:206`) and the name is only in a `title` tooltip. `apps/web/src/test/forecast/components/index.test.tsx:557` asserts the hidden name.
- **Not found:** the print shows no group data (`forecast-print.ts`).
- **Paging:** the list is paged with `LIMIT/OFFSET` (`forecast.read.shared.ts:283`), default
  page size 25 (`apps/web/src/features/forecast/use.forecast.ts:118`). The print reads all
  rows without paging (`forecast.read.shared.ts:283`, `report` branch).
- **Data (development database, 2026-12-05):** the top 6 groups have 7, 7, 7, 7, 5, and 4
  FG, 37 rows in total. With 25 rows per page, the top 6 span page 1 and page 2. A rank
  computed in the frontend from the page order is wrong on page 2. All 32 groups have sales
  in the last month.
- **Design system:** `DS-C03 [GATED]` forbids the word `gold` in screen source
  (`apps/web/src/test/arch/palette.arch.test.ts:76`). `DS-C08` forbids a status color
  (`warning`, `#8a5900`) as decoration. The brand accent needs a new token with another name,
  and a `docs/DESIGN.md` rule update.
- **Others tab:** the group sales exclude `is_others` FG (`forecast.read.shared.ts:53`), and
  the Others list has no group colors. It stays out of scope.
- **Practice:** the brand accent is the brand gold of the public product site. The site was
  not reachable from this machine on 2026-12-05 (fetch and `curl` timeout). The user chose
  `#B8935A`.
- **Recommendation:** the backend returns the group rank with each forecast row; the frontend
  maps the rank to the accent tints. The mockup is `.design-board/forecast-top6-mockup.html`
  (local, not committed).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC user | Read the Forecast FG list and print | existing forecast read key (no change) | all | implemented |

No new permission key.

## Scope

In scope:
- Group rank of month M−1 sales in the Forecast FG list response.
- Brand accent tints for rank #1–#6, the rank badge, and the boundary line after rank #6.
- The same colors in the Forecast FG print.
- A new brand accent token in `styles.css` and its rule in `docs/DESIGN.md`.

Out of scope:
- The Others tab: its group sales are not computed.
- CSV export: CSV has no colors.
- Any change to the row order or to forecast numbers.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The rank of a forecast group is its position in the order by total sales of month M−1 (anchor period minus one), highest first; ties follow the group name. | user 2026-12-05; `forecast.read.shared.ts:67-76` | service | implemented |
| BR2 | Only a group with total sales M−1 greater than 0 can be in the top 6. | user 2026-12-05 | service | implemented |
| BR3 | The rank is global per tab and period: search, status filter, sort, page, and page size do not change it. | user 2026-12-05 (backend rank) | service | implemented |
| BR4 | The rows of rank #1–#6 use the brand accent tint; two tint levels alternate (#1, #3, #5 light; #2, #4, #6 strong). | user 2026-12-05 (mockup confirmed) | UI | implemented |
| BR5 | Rows of rank #1–#6 show a group pill with the rank number, for example "#1 <group name>". Other rows show no group pill, as today. | user 2026-12-05 (mockup confirmed; pill on top 6 only) | UI | implemented |
| BR6 | A thick accent line separates the last top 6 group from the next group. | user 2026-12-05 (mockup confirmed) | UI | implemented |
| BR7 | Groups outside the top 6 keep a background that differs from the adjacent group, from the current cycle. FG without a group have no background. | user 2026-12-05; `forecast-group-colors.ts:5` | UI | implemented |
| BR8 | The Forecast FG print uses the same colors, badge, and boundary line as the screen (BR4–BR7). | user 2026-12-05 | print | implemented |
| BR9 | The brand accent value is `#B8935A`. | user 2026-12-05 | `styles.css` | implemented |
| BR10 | The Forecast FG list orders groups by the sales M−1 of their Main Bottle members (`forecast_role = MAIN_BOTTLE`, codes PP, PW, PU) only, highest first. The rank of BR1 keeps the sales of every member, so a rank label can appear out of order. | user 2026-12-08 | service (`groupSalesJoin`, `mainBottleOnly`) | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given groups A, B, C with M−1 sales 500, 300, 900, when the list loads, then the ranks are C=1, A=2, B=3. | `/forecast` | service test |
| AC2 | BR1 | Given groups "Alpha" and "Beta" with the same M−1 sales 400 and no group higher, when the list loads, then Alpha=1 and Beta=2. | `/forecast` | service test |
| AC3 | BR2 | Given only 4 groups with M−1 sales > 0 and 3 groups with sales 0, when the list loads, then 4 groups are in the top 6 and the 3 groups with sales 0 are not. | `/forecast` | service test |
| AC4 | BR3 | Given the development data (top 6 = 37 rows) and page size 25, when the user opens page 2, then the rest of rank #4 and ranks #5 and #6 show the accent, and rank #7 does not. | `/forecast` | service test + QA black box |
| AC5 | BR3 | Given a search that matches only FG of the group with rank #5, when the list loads, then that group shows "#5" and the accent. | `/forecast` | service test |
| AC6 | BR4, BR5, BR6 | Given the top 6 on one page, when the table renders, then #1/#3/#5 rows use the light tint, #2/#4/#6 rows the strong tint, each top 6 row shows the pill "#<rank> <group name>", rank #7 rows show no pill, and an accent line is above the first row of rank #7. | `/forecast` | UI test + visual |
| AC7 | BR7 | Given groups #7 and #8 next to each other, when the table renders, then their backgrounds differ and are not the accent; an FG without a group has no background. | `/forecast` | logic test |
| AC8 | BR8 | Given the print of all rows, when the print opens, then the top 6 rows show the accent tints, the rank badges, and the boundary line; the other groups show the cycle colors. | print | logic test + visual |
| AC9 | BR9 | Given the palette test, when it runs, then the accent token exists with `#B8935A` and no screen source uses the word `gold`. | - | `palette.arch.test.ts` |

QA scope: black box AC1–AC9, white box BR1–BR9.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive contract: a new nullable row field and an optional print selector | Old clients keep working; the FG master shape does not change |
| DS-C08 | New `highlight` token for rank emphasis only | `warning` carries the critical state and cannot be decoration |
| DS-C02 | Print CSS keeps its literal colors in `forecast-print.ts` | The print HTML already uses literal colors; the screen uses tokens |
| DS-P01 | Amend DS-P01: the print base stays neutral, and Forecast prints may use data colors with the same meaning as the screen | The colored RM prints predate DS-P01 (`24190b438`, 2026-10-09, legacy layout restore; DS-P01 written in `5922a953e`, 2026-10-14); the user confirmed colored prints are intended |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-05; mockup confirmed |
| C2 | Actors, permissions, scope | Clear | existing read key, no change |
| C3 | Scope and non-goals | Clear | user 2026-12-05 (screen + print; Others out) |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC9 |
| C5 | Data, lifecycle, delete strategy | N/A | read-only; no new data is stored |
| C6 | States and transitions | N/A | no status change |
| C7 | UX flow and list mode | Clear | existing paged list (ADR 0026); mockup confirmed |
| C8 | Edge, failure, and abuse cases | Clear | ties (AC2), zero sales (AC3), page split (AC4), search (AC5); read-only, no abuse surface |
| C9 | Integrations and background work | N/A | no queue or integration |
| C10 | Non-functional, privacy, compliance | Clear | one window function on the existing query; print reads at most 50,000 rows (`forecast.read.shared.ts:307`) |
| C11 | Impact on modules and the contract | Clear | forecast row contract; FG master must stay unchanged (finding) |
| C12 | Terminology | Clear | "Grup Forecast" exists in the UI (`forecast-group-label.tsx:21`); "6 besar" is the user term for rank #1–#6 |
| C13 | Completion signal | Clear | AC1–AC9 |

## Clarifications

### Session 2026-12-05

- Q: Is the mockup (gold tints for the top 6 groups, other groups keep the cycle) the intent? → A: Yes ("Josss bener"). (user)
- Q: Where does the top 6 rank come from? → A: First "frontend from the page order"; after the development data showed the top 6 span 37 rows with page size 25, the user chose the backend rank. (user)
- Q: Where do the colors apply? → A: Screen and print. (user)
- Q: Which brand gold hex? → A: `#B8935A`. (user)
- Q: Run shape? → A: Inline, Codex `gpt-6-luna` effort medium for doc and code review, cap 3 rounds, push + draft PR, GitHub tracking no. (user)
- Q: Can a group with sales 0 be in the top 6? → A: No, sales must be greater than 0. (user)
- Q: What does the print show? → A: The same as the screen: accent for the top 6, the cycle for other groups, the boundary line. (user)

### Session 2026-12-05 (design)

- Q: Where does the rank live in the response? → A: A row field `forecast_group_rank` (number or null); the group membership schema, shared with the FG master, stays unchanged. (user)
- Q: Token name for the brand accent? → A: `highlight` with `highlight-foreground`; `gold` is banned by DS-C03 and `accent` is taken. (user)
- Q: The list hides group names today; which rows show a group pill? → A: Only rank #1–#6; other rows stay without a pill. (user)
- Q: DS-P01 (`docs/DESIGN.md:851`) requires a grayscale print; keep the colored print? → A: DESIGN.md is wrong; the Forecast RM and Recommendation RM prints are colored. BR8 stays; DS-P01 is amended. (user)
- Decision: groups outside the top 6 take the cycle color in the order they appear on the page or print, so adjacent groups always differ (BR7). (design, ARC)

## Ready

Ready: 2026-12-05, user — the Definition of Ready holds (`feature-discovery` step 7).

Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

## Open questions

- None.
