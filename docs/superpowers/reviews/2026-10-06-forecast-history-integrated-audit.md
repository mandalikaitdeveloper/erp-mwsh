# Forecast FG / BOM / RM / History — Integrated Review

Review date: 2026-10-06. Baseline HEAD: `18a30a1c22b9b048381eafab95b2da4e7907621f`, plus current uncommitted implementation. Backend work is concurrently in progress; findings describe inspected source, not a deployed release. No production fixes, commits, database writes or browser verification performed by this review.

## Skills and coverage

- Backend: code/security review, service, database/schema contract, type safety, testing and applicable review references.
- Frontend: code/security review, development flow, service/query/hooks, schema DTO, type safety, testing, UI design and RBAC.
- Cross-track: systematic debugging, requesting code review and read-only parallel review. Postman API engineering foundation applied to contract inspection; no external Postman workspace or network action.
- Approved allocation and historical specs/plans govern semantics. Legacy comparison informs source calculations; existing locked SO and engine records remain authoritative.

## Findings

### P2 — Supplier grouping and LT/MOQ select different preferred suppliers

`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:204` fetches preferred links without excluding deleted suppliers and uses the oldest link. `rm-planning.scope.shared.ts:167` correctly excludes deleted suppliers when assigning the group. Run path `rm-forecast.run.shared.ts:637` repeats the missing predicate for lead time.

Example: deleted preferred supplier A has LT 90 / MOQ 1000; valid preferred B has LT 7 / MOQ 10. Group comes from B, displayed LT/MOQ comes from A; run Safety may also use A's lead time. Use a shared valid preferred-supplier resolution consistently for grouping, read and run, preserving ambiguous-preferred behavior.

### P2 — Archive raw provenance contains projected quantities and invented engine facts

`history/history.capture-fg.shared.ts:58` copies rendered monthly quantities into `raw_forecast`; the mapper's `final_forecast` already contains stock allocation. Persisted gross 500 with stock 2500 becomes archived purported raw final 0 instead of 500.

`history/history.capture-rm.shared.ts:59` likewise copies FG_BOM/override outputs, defaulting absent model/status to `LINEAR_REGRESSION` / `FINALIZED`. FG_BOM 100 with override 80 and no RMForecast row therefore produces invented raw engine history 80. Query actual persisted engine records within the capture transaction, or omit optional raw provenance where no engine record exists. Keep display outputs separately.

### P2 — Archive cache survives account and permission changes

`apps/web/src/features/forecast/history/history.queries.ts:6` defines session-independent history keys; detail/rows remain fresh indefinitely. Existing `auth/use.auth.ts` login/logout removes personal/auth caches only. A mixed FG+RM archive index cached by one account can be displayed after logging into a FG-only account in the same SPA, exposing RM archive metadata without a new authorized API request. ArchiveView blocks unauthorized row/PDF scope, but index metadata remains exposed.

Namespace by effective session/permissions or purge history on all session transitions; filter index display by current scope permissions and test account switching.

### P2 — FG historical mode ignores captured inactive setting

`history/components/archive-table.tsx:47` and `archive-view.tsx:52` force `fgForecastActive: true`, despite having captured settings. The existing FG column factory and print renderer explicitly use inactive mode to render audit/history rather than the full active forecast view. A snapshot with captured `fg_forecast_active=false` is therefore presented and printed as active. Use captured mode for historical General FG, with explicit handling for unavailable settings; preserve the separate Others behavior.

### Verification failure — stale Finalize dialog regression

`apps/web/src/test/forecast/components/forecast-components.test.tsx:298` expects the removed permanent-finalization text. New dialog explains archive scope/horizon and locked anchor. Update the assertion to verify those actual guarantees without removing the regression.

## Calculation evidence

Direct DB-free production helper probe, exit 0:

- FG stock 2500 and gross `[500, 200, 300, 500, 1500]` -> net `[0, 0, 0, 0, 500]`, Need Produce 0, surplus 2000. Period array omitted in the probe, so coverage date was not verified by this probe.
- RM source `[100, 200]`, override `[0, null]`, horizon 2, Safety 25, stock 50, PO 10 -> effective `[0, 200]`, Total Need 200, Recommendation 165.
- No remaining double stock deduction or second BOM conversion found in the inspected chain. Approved per-line flooring, mode-specific missing-size behavior and independent RM history remain preserved.

## Fresh frontend runner

Command from `apps/web`:

```sh
bun run test src/test/forecast/ src/test/layout/sidebar.permissions.test.ts src/test/layout/sidebar-nav.test.tsx
```

Session `48443`, exited 1: 87 files, 86 passed / 1 failed; 773 tests, 772 passed / 1 failed; 124 seconds. Failure is the Finalize wording regression above. Previous typecheck/build/convention/architecture passes are prior execution evidence, not new review-turn full CI evidence.

## Incomplete backend integration and practical limits

- T5 historical read/export paths, T6 all writer/worker guards, and T7 routes/auth remain unfinished at review. Their absence is not labeled a completed-endpoint regression.
- T4 capture still lacks frozen recipe lines, per-FG contributions and full PO details; explanatory archived dialogs cannot be verified until these are populated. Capture batch/cap behavior needs final verification before publishing COMPLETE archives at scale.
- Finalize BE validation must accept selected RM `po_months`; history CSV must map captured FG_BOM planning outputs even without a group filter.
- Database race/rollback/late-worker and scope HTTP checks remain with the backend owner's exclusive PostgreSQL/Redis slot. No overlapping runner was started.
- Browser verification skipped under the user's existing decision. No claim of rendered browser correctness or live API security.
- Findings are review results only. Pending fixed-gate approval and FE-only execution ownership remain unchanged; backend remediation belongs to OpenCode unless scope is explicitly changed.

## FE remediation after user approval

The three FE findings above are corrected: protected archive caches are evicted on identity/effective-permission transitions and index rows are permission-filtered; General FG table/PDF share captured mode; Finalize regression now asserts frozen scope and editable future anchors.

Fresh Forecast/sidebar suite: 88 files, 779 tests passed. Focused captured-mode/session tests: 2 files, 9 tests passed. Browser excluded. Backend findings remain open and assigned to OpenCode; this is not an end-to-end completion claim.
