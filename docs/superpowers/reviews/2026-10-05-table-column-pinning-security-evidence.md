# Shared table column pinning — verification evidence

Scope: apps/web/src/components/ui/table/data.tsx, column-settings.tsx, data-table-grid.tsx, column-pinning.ts, use-column-pinning.ts; shared table tests and documentation
Skill: executing-plans, frontend-ui-design, component-refactoring, frontend-type-safety, frontend-testing, frontend-security-review, frontend-code-review, verification-before-completion
Findings: No unresolved security or code-review findings within the reviewed scope.
Remediation: Validate/normalize saved ids and pin sides; measure actual widths; preserve automatic selection pin; delay storage reads until hydration; guard tableId changes; isolate measurement from nested tables; use opaque tinted surfaces and a keyboard-compatible settings Popover.
Re-review: Self-review and fresh full frontend checks passed after remediation. Existing Forecast work, permissions, calculations and preferences remain; no backend/database writes were performed.
Status: PASS

## Authorization and prerequisite evidence

User explicitly chose all shared tables, approved the specification, and chose
FULL EXECUTION (`1`) after the plan. Current workspace/branch remains
feature/forecast-percentages. Existing uncommitted Forecast/seeder work is
preserved. No Prisma, backend, shared wire-contract, RBAC, route, auth,
environment or export changes were required for this feature.

Baseline: shared grid + ForecastList: 26 tests pass in 2 files. CodeGraph
identified 49 shared DataTable callers, so full frontend regressions were run.
No commit, push or PR was requested/performed.

## Result and review

Kolom settings now provides Normal / Pin kiri / Pin kanan per data column,
with labeled native shadcn buttons and aria-pressed. The settings panel uses
shadcn Popover: unlike a menu-item-only dropdown, it supports ordinary Tab
focus through the checkboxes/buttons. Visibility controls and drag ordering
remain. No data column is automatically pinned; selection keeps its existing
left-sticky behavior. Reset clears user pins, order and visibility.

TanStack supplies left/center/right order. Normalization removes unknown,
duplicate or conflicting ids, follows current order, and keeps selection
first. Hidden pins retain preferences but contribute no visible offset.
Offsets use actual rendered header widths, refreshed after layout, data/order/
visibility/pin changes and ResizeObserver/window resize; observers/listeners
are disconnected. Measurement is scoped to the current grid's own header/body,
so an expanded row containing another table cannot override its offsets.

Pinned headers use plain th elements to avoid Framer Motion's inline z-index
and transform interfering with sticky positioning. Pinned body cells use CSS
variables for offset and computed semantic tint over an opaque card gradient.
Borders remain; header layering remains above body. Runtime offsets necessarily
use DOM CSS variables rather than fixed utility values; no inline React style
objects or hardcoded screen colors were introduced. Existing opaque semantic
header background remains.

Preferences contain only column ids/sides, keyed by `${tableId}-pinning`.
Storage JSON is type-guarded; disabled persistence/no tableId stays in memory.
Reads occur after hydration, and switching tableId cannot overwrite the next
table with the old table's preference. Other visibility/order keys are retained.
No tokens, credentials, raw HTML, redirects or permission bypasses are added.

The new renderer declares the existing getCellClassName metadata contract with
TanStack types, replacing the old unchecked metadata callback cast. All callers
typecheck. Component sizes: table orchestrator 361 lines, settings 128 lines,
grid 162 lines; new state/measurement logic remains in its focused helper/hook.

## RED/GREEN and regression evidence

- Pure logic RED: missing helper import; GREEN: 11 state/offset tests.
- Hook RED: missing hook import; GREEN: persistence, per-table isolation,
  disabled persistence, tableId switching, resize measurement and cleanup.
- Interaction RED: pin controls/attributes absent; GREEN: pin/unpin, remount,
  reset/selection, hide/show and measured multi-pin offsets.
- Nested-table RED: child header width incorrectly produced 900px instead of
  110px for the outer pin. Scoped selectors fix it and preserve the nested
  cell's own 77px offset. Regression now passes.
- An intermediate TypeScript check caught a removed import and an untyped DOM
  query in the new test. Corrected before successful final checks. One test
  initially retained a detached header reference after pin/unpin remount;
  it now queries the current header rather than stale DOM.
- Final shared table + full Forecast scope: 568 tests / 65 files pass.
- Final `bun run test:logic`: 823 tests / 121 files pass, 0 fail.
- Final `bun run test:ui`: 782 tests / 109 files pass, 0 fail.
- Final `bun run check`: conventions 0 errors/warnings, 9 architecture/palette
  tests pass, TypeScript passes.
- Final `bun run build`: exit 0; compiled CSS contains pin offset/tint utilities
  and the opaque card gradient. This is compilation evidence, not scroll QA.

Logs: /private/tmp/erp-table-pinning-{final-scoped,logic,ui,check,build}.log.

## Browser limitations

Browser verification: skipped — user previously declined browser verification.
No browser/dev server started. Tests validate state, DOM wiring and measured
offset logic with deterministic mocked widths; they do not verify real scroll,
pixel alignment, contrast, font layout or actual keyboard focus behavior.
Prepared read-only matrix: docs/testing/table-column-pinning-fe-uit.md.
No TestSprite/K6 run was requested. No modifying database tests ran.

Working-tree security-quality scan: 60 changed/untracked files, no findings and no evidence errors. Final git diff --check passes.

## Header pin refinement

Reviewed column-pin-control.tsx and header/settings integration: compact semantic icon button, labeled shadcn Popover controls, current-side pressed state, pointer propagation stopped before drag, and sorting isolated to the header label. aria-labelledby keeps existing column header names stable. Actions close the Popover and use the existing validated pin state/persistence. Kolom now retains visibility, reordering and reset only. No API/auth/database changes or new stored data.

Fresh interaction RED/GREEN confirms header pin/unpin and no-sort behavior; 569 scoped table/Forecast tests, 823 logic tests, 783 UI tests, conventions/architecture/palette/TypeScript checks and build pass. Browser verification remains skipped. Logs: /private/tmp/erp-header-pin-{forecast,logic,ui,check,build}.log.

## User-requested frontend code review

Reviewed pending shared table pinning and Forecast UI changes against F001–F007, FS1, FL1–FL3, FN1 and the React/performance/business-logic checklists. Existing security/testing evidence is present. Pin controls change only local UI preferences; no new route, permission, transport, auth/token/redirect, unsafe HTML or client environment variable was introduced. All affected shared table components remain under 400 lines. No unresolved review findings remain.

One reproducible functional bug was found: pin/unpin switches the header between a draggable Reorder.Item and a plain th, remounting the original Popover trigger. Radix focus restoration then targets a detached element and keyboard focus falls back to the document body. A regression failed before the fix. column-pin-control.tsx now restores focus to the current trigger in the same table only when the original trigger has been replaced; default Popover focus behavior remains for a connected trigger. Regression is GREEN. Another regression confirms left/right pins form edge groups in both header and body and that unpin restores the underlying order; no order change was required.

Fresh final gates: 10 table UI regressions pass, full FE logic 823 tests / 121 files, full FE UI 785 tests / 109 files, conventions, 9 architecture/palette tests, TypeScript and production build all exit 0. Logs: /private/tmp/erp-pin-review-{red,green,check,logic,ui,build}.log. Browser remains skipped per user preference; no claim of complete absence of bugs or pixel/scroll verification.
