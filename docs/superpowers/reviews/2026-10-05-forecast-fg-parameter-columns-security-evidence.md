# Forecast FG parameter columns and compact rows — evidence

Scope: apps/web/src/features/forecast/components/columns.tsx, index.tsx, forecast-month-cell.tsx, forecast-percentage-columns.tsx; canonical Forecast response and minimal FG select/mapper support; scoped tests
Skill: feature-context-load, frontend-dev-flow, executing-plans, frontend-ui-design, frontend-type-safety, frontend-schema-dto, frontend-testing, frontend-security-review, frontend-code-review, backend-security-review, verification-before-completion
Findings: No unresolved security or code-review findings.
Remediation: Completed the interrupted strict response contract; updated typed test fixtures; narrowed the service test item before parsing; separated MODEL/Percentage table persistence to preserve the intended initial column order.
Re-review: Independent read-only reviewer reported no issues, with 57 shared contract, 4 offline mapper and 83 component tests passing. Reviewed conditional visibility, percentage/null formatting, column state, styling scope and unchanged permissions.
Status: PASS

## Scope and context

User approved the design, selected FULL EXECUTION (1), requested tighter Forecast
rows from a screenshot, then steered execution to focus FE. Existing branch is
feature/forecast-percentages. No new worktree, route, auth, RBAC, mutation,
calculation, migration or index was introduced. Backend production support is
limited to one existing select field and two numeric response mappings (5 lines).
The source contract is @erp/shared; frontend services already validate it.

The approved spec and plan are the forecast-fg-parameter-columns files dated
2026-10-05. Neighbor pattern: Forecast RM imports shared DTOs and neighboring
column factories. Module documentation is forecast/percentage/frontend-integration.md.
reference-features.md and gotchas.md are absent; actual neighboring code and
the existing contract were used instead. Inline gotchas: no FE wire mirror,
no extra ×100 conversion, no request loop per FG, preserve persisted MODEL
adjustment gates and differentiate nullable Acuan from explicit zero.

## Security and quality review

Numeric text is rendered through React, with strict finite shared-schema fields.
No raw HTML, token storage, redirect, secret env variable, new query or new
permission is introduced. Existing protected GET routes supply these values.
No production database access or credentials are involved in this task.

Percentage columns appear after Nama FG only for active PERCENTAGE settings;
the old computed System/Manual ratio column is absent in that mode. MODEL retains
its existing ratio controls. Null Acuan displays an em dash; numeric zero stays
0%; Indonesian numeric formatting preserves up to two decimals. Safety uses the
FG parameter even when the computed ratio differs.

Forecast value boxes are 28px (previously 36px), with 12px month/Growth line
height, 2px gaps and 6px vertical cell padding (previously 12px). Sales-history
boxes use the same reduced height. Styling uses column metadata only for this
table, without changing DataTable or other modules. Tooltip and permission
behavior remain; Growth remains below its month. Columns file is 398 lines.
Different table keys and persistence ids prevent old MODEL order from placing
new percentage columns at the end. Saved MODEL column preferences are retained.

## Fresh verification

- Baseline: 47 shared contract tests, 36 web column/list tests, API/web typecheck.
- Initial RED: missing percentage schema keys; 4 mapper failures for missing
  EDAR/Acuan values. Existing response fixtures required the new strict fields.
- Shared contract: 57 pass, 0 fail. Full shared gate: 426 pass, 0 fail;
  conventions 0 errors/warnings and TypeScript pass.
- Offline mapper: 4 pass, 0 fail; validates decimal, zero, null and missing params.
- Scoped Forecast frontend: 61 files, 538 pass, 0 fail.
- Full frontend logic: 119 files, 806 pass, 0 fail.
- Full frontend UI: 109 files, 774 pass, 0 fail.
- Frontend check: conventions 0 errors/warnings, 9 architecture/palette tests
  pass, TypeScript pass. Frontend production build exit 0.
- API conventions and 21 architecture tests pass. An intermediate TypeScript
  check caught an un-narrowed optional test item; after guard remediation the
  fresh TypeScript check and production build exit 0.
- Two real service integration tests: 2 pass, 0 fail (118 other cases filtered),
  13 assertions; list/detail parse and nullable Acuan verified. Sandbox could
  not reach localhost PostgreSQL/Redis; exact escalated rerun passed using .env.test.
- Read-only dev service reconciliation: all 24 rows match their persisted FG
  parameters and serialized list/detail responses parse. Example PW110P-GOR:
  EDAR 40, Acuan 50, Safety 100. No dev reset or forecast run was performed.
- Test fixtures reseeded after integration checks; final counts/reconciliation
  recorded separately below. Existing seed and Growth UI work preserved.

Final test reconciliation passed: 24 FG, 57 RM, 14 suppliers/57 links,
24 recipes/136 items, 6 warehouses, 29 outlets/32 supply links, 493 FG stocks,
790 RM stocks, 1034 issuances, 24 Growth months, exactly two groups/18 members,
all 74 migrations. No modifying test ran after the final seed. Dev was not reset.

Final runtime health attempt: localhost:3000/health returned curl exit 7
(connection unavailable). .env still declares PORT=3000, and host process
inspection found no running project dev/API/Vite server command. Servers were
not restarted under the frontend-testing ask-before-server gate. Successful
read-only service reconciliation above is not a claim that the HTTP server is
currently running. Run `bun run dev` from the repository root to inspect the UI.

Browser verification: skipped — prior user preference was no; no browser opened.
Pixel appearance, responsive layout and real-browser focus are not claimed
verified. The supplied screenshot establishes the pre-change visual context;
unit render checks and build establish structure, not visual parity.
TestSprite/K6: skipped — not requested. No commit/push/PR was made.

## Additional forecasting-mode regression audit

2026-10-05: no regression found within the automated checks below. Production
backend changes select and serialize FG parameters only; engine, run, safety,
RM and Others calculations were not changed by the percentage-column work.

- Backend: 403 tests pass, 0 fail, 1215 assertions across 17 files. Command:
  `bun test --serial --timeout 60000 src/test/forecast/forecast.engine.test.ts src/test/forecast/forecast.percentage.engine.test.ts src/test/forecast/forecast.mapper.test.ts src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts src/test/forecast/forecast.run.service.test.ts src/test/forecast/forecast.run.shared.test.ts src/test/forecast/forecast.percentage.service.test.ts src/test/forecast/rm/`.
  Covers model engines/selection, percentage calculations, inactive FG model
  fallback, persisted safety adjustment gates, manual values, finalization,
  resets and RM/Others flows. Local PostgreSQL/Redis were reached by an
  escalated rerun after the sandbox connection attempt failed.
- Frontend: `bun run test src/test/forecast/` passes 540 tests across 61 files.
  Two additional render regressions verify MODEL → PERCENTAGE → MODEL restores
  existing System controls and saved MODEL visibility, and disabling FG hides
  percentage/Growth columns until reactivation. Percentage columns remain
  immediately after Nama FG. Web `bun run typecheck` passes.
- Test database reseeded after backend integration tests; read-only complete
  fixture reconciliation passes with the same counts and 74 migrations listed
  above. No modifying backend test ran after this restoration.
- Browser verification remains skipped per the user's preference. Automated
  coverage does not establish pixel appearance or guarantee absence of every
  possible bug. No additional production-code correction was needed.

Logs: `/private/tmp/erp-forecast-modes-regression-host.log` and
`/private/tmp/erp-forecast-modes-fe-final.log`.

## Follow-up: shared period header and parameter badges

User requested Legacy-style period/Growth headers and compact parameter badges.
Active Percentages now renders each period/Growth once in the Forecast header;
body values and header boxes share the same 64px minimum width, flexible
allocation and 8px gaps. Missing values retain their aligned placeholders.
MODEL retains its existing per-cell period labels and adjustment gates.
The existing year-boundary test additionally asserts Growth/month content is
inside the header and absent from body text.

EDAR, Acuan and Safety use the existing shadcn Badge with semantic warning
colors, compact rectangular shape and header help tooltips. Null remains a
neutral em dash; decimals and zero formatting remain unchanged. Acuan has a
read-only lock indicator. No editing, permissions, transport, shared contract
or backend changes were needed for this follow-up. Numeric rendering remains
React text; no HTML injection, secrets, redirects or persistence are added.

Fresh verification: Forecast FE 540 tests/61 files pass; check passes
conventions, 9 architecture/palette tests and TypeScript; production build
exits 0. An initial check caught a missing testing-library `within` import in
the updated test; corrected before the successful final runs. Browser remains
skipped per prior user preference, so final visual alignment awaits user
inspection. Manual UI matrix updated.

Full existing frontend UI suite: 776 tests across 109 files pass, 0 fail.
Self-review found no additional issues in this presentation follow-up.

## Follow-up: grouping backgrounds, Safety Horizon and Sales History header

User requested removing repeated group labels, distinguishing grouping rows
with backgrounds, green Safety Stock text and highlighting Forecast values
within the configured safety horizon. Sales History months also move to its
header. No BE/shared contract, formula, mutation or database changes.

Verified sources: Forecast Settings `safety_window_months`; percentage engine
uses `finals.slice(i, i + window)` for each period and averages available
net requirements. The table safety quantity uses the first displayed period's
stored safety record. Therefore the green window starts at the table anchor
and is limited to the visible periods. Highlighting is restricted to active
PERCENTAGE; MODEL keeps its calculation and edit behavior. Header and formula
show the current configured horizon, with a rerun reminder for stored results.
Settings loading does not assume an unverified horizon.

Sales History header uses the configured history count and months immediately
before the forecast anchor, matching `fetchSalesHistory`; body keeps actual
numbers and period aria-labels. Forecast FG suppresses group badges while
retaining hover identification; Others retains its existing group labels via
the product label's default prop. Group colors are assigned from sorted unique
group ids on the visible page, using semantic subtle backgrounds, with neutral
ungrouped cells. Six tones are available and cycle for larger pages; colors
are a visual separator rather than a persistent group identity. No shared
DataTable changes. Safety text uses semantic success; numerical values and
formatting are unchanged.

Existing tests updated for intentional label changes. Year-boundary integration
checks assert Sales History header months, configured Safety Horizon and two
highlighted periods; additional list regression checks same-group colors,
distinct grouping tones and neutral ungrouped cells. Browser remains skipped
per prior user preference; visual alignment/contrast awaits user inspection.

Fresh final verification: Forecast FE 541 tests across 61 files pass; complete
UI suite 777 tests across 109 files pass; check passes conventions, 9
architecture/palette tests and TypeScript; production build exits 0. Initial
new grouping fixture leaked through the mock implementation into a later
test; reset the query fixture in beforeEach, then all final runs passed.
Self-review: Others keeps group labels, MODEL has no safety-window coloring,
read-only/mutable/finalized gates are retained, no shared table or persisted
forecast changes. Components remain below 400 lines (columns: 374).
Logs: /private/tmp/erp-forecast-group-safety-{tests,ui,check,build}.log.
