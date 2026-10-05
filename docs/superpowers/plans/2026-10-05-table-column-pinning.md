# Table Column Pinning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox syntax. Tasks depend on each other and must be serialized in the shared workspace.

**Goal:** Keep user-selected columns visible during horizontal scrolling in every shared DataTable, with configurable left/right pins and per-table preferences.

**Architecture:** Reuse TanStack column-pinning state for ordering and existing DOM layout for actual widths. Extract the settings menu and pinning logic into neighboring shared UI files; preserve existing visibility, selection, sorting, pagination and expansion behavior.

**Tech Stack:** React 19, TanStack Table, existing shadcn UI, ResizeObserver, Vitest/RTL, Bun.

## Execution Context

- Execution mode: `FULL EXECUTION` — explicit user reply `1`
- Executor: `Codex inline` — dependent tasks serialized
- Approved spec: `docs/superpowers/specs/2026-10-05-table-column-pinning-design.md`
- Branch/workspace: `feature/forecast-percentages`, current user workspace.
- Preserve all existing uncommitted Forecast/seeder changes. No branch switch, database reset, production access, commit, push or PR is part of this task.
- Baseline: DataTable grid + ForecastList: 26 tests pass across 2 files.
- Database/shared prerequisite: N/A, shared UI state only; no API, Prisma or `@erp/shared` contract changes.
- Browser: skipped per prior user preference; do not launch browser or servers.

## Global constraints and SOP

| Rule | Plan constraint |
| --- | --- |
| F001/F006 | Typed TanStack pin state, type guard for persisted JSON, explicit helper returns; no forced casts or `any`. |
| F002/F004 | N/A: no transport or mutation hooks. |
| F003 | Extract settings and new hook/helpers; do not inline another state machine into the existing oversized table. |
| F005/F007 | No wire-contract mirrors or coercion; persisted ids are non-sensitive UI state. |
| FS1/FL1-FL3/FN1 | Shared UI files only; no feature services or new module routes. |
| Palette | Semantic colors and opaque pinned surfaces; preserve grid borders and group/status legibility. |
| Tests | RED/GREEN for pin state/offset/persistence behavior; existing logic/UI gates mandatory. |
| Security | No credentials, HTML injection, redirects, authorization changes or environment variables. |

## File ownership and dependencies

One inline owner writes production table files sequentially. Task 1 is pure pin-state and offset behavior. Task 2 owns persistence/DOM measurement. Task 3 consumes both in the extracted settings and DataTable. Task 4 verifies the integrated feature. No independent production tasks exist to dispatch concurrently.

### TASK 1: Pin-state normalization and measured offsets

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`

**Files:**
- Create `apps/web/src/components/ui/table/column-pinning.ts`
- Create `apps/web/src/test/components/table/column-pinning.test.ts`

**Verification:** from `apps/web`, `bun run test src/test/components/table/column-pinning.test.ts` → initial missing implementation failure, then all state/offset cases pass.

- [x] Write RED tests for invalid JSON shapes, duplicate/contradictory pins, removed ids, left/right visible offsets, hidden pinned columns, selection first, changed widths and reordered pins.
- [x] Run RED and retain the failing output.
- [x] Implement the pure helpers with these typed contracts and normalization:

```ts
import type { ColumnPinningState } from "@tanstack/react-table";

export type PinPreference = { left: string[]; right: string[] };
export type PinOffset = { side: "left" | "right"; offset: number };

export function isPinPreference(value: unknown): value is PinPreference {
    return typeof value === "object" && value !== null
        && "left" in value && Array.isArray(value.left)
        && value.left.every((id: unknown) => typeof id === "string")
        && "right" in value && Array.isArray(value.right)
        && value.right.every((id: unknown) => typeof id === "string");
}

export function normalizePinning(pins: ColumnPinningState, orderedIds: string[], selection: boolean): PinPreference {
    const leftIds = new Set(pins.left ?? []);
    const rightIds = new Set(pins.right ?? []);
    const dataIds = [...new Set(orderedIds)].filter((id) => id !== "select");
    const left = dataIds.filter((id) => leftIds.has(id));
    const right = dataIds.filter((id) => rightIds.has(id) && !leftIds.has(id));
    return { left: selection ? ["select", ...left] : left, right };
}

export function getPinOffsets(pins: PinPreference, visibleIds: string[], widths: ReadonlyMap<string, number>): Map<string, PinOffset> {
    const visible = new Set(visibleIds);
    const result = new Map<string, PinOffset>();
    for (const side of ["left", "right"] as const) {
        const ids = pins[side].filter((id) => visible.has(id));
        const ordered = side === "right" ? [...ids].reverse() : ids;
        let offset = 0;
        for (const id of ordered) {
            result.set(id, { side, offset });
            offset += widths.get(id) ?? 0;
        }
    }
    return result;
}
```

- [x] Verify left/right ordering uses current column order; left wins contradictory saved ids. User state excludes the automatic select pin when saved.
- [x] Run GREEN tests and TypeScript; record outputs before Task 2.

### TASK 2: Persistence and rendered-width measurement hook

**REQUIRED SKILL:** `frontend-type-safety`, `frontend-testing`, `component-refactoring`

**Files:**
- Create `apps/web/src/components/ui/table/use-column-pinning.ts`
- Create `apps/web/src/test/components/table/use-column-pinning.test.ts`

**Verification:** `bun run test src/test/components/table/use-column-pinning.test.ts` → RED/GREEN for persistence and measured-width changes.

- [x] Write RED hook tests for per-table saved state, malformed preference fallback, persistState=false, pin/unpin update, reset, resize measurement and observer disconnect.
- [x] The hook takes tableId/persistState and returns preference/setPreference/reset plus measured width state. Read storage only when enabled and tableId exists; SSR returns `{left: [], right: []}`. Use `isPinPreference` on parsed JSON and catch storage/parse errors, never assert a parsed value's type.
- [x] Use the dedicated key and guarded persistence effect:

```ts
const preferenceKey = tableId ? `${tableId}-pinning` : undefined;
useEffect(() => {
    if (!persistState || !preferenceKey) return;
    try {
        window.localStorage.setItem(preferenceKey, JSON.stringify(preference));
    } catch (error) {
        console.warn("Unable to save column pinning", error);
    }
}, [preference, preferenceKey, persistState]);
```

- [x] Measure actual header widths after layout and on ResizeObserver callbacks. Do not force default TanStack widths on auto-sized cells. Supply `data-column-id` to rendered headers and inspect the actual headers in the scroll container:

```ts
const widths = new Map<string, number>();
container.querySelectorAll<HTMLElement>("thead [data-column-id]").forEach((cell) => {
    const id = cell.dataset.columnId;
    if (id) widths.set(id, cell.getBoundingClientRect().width);
});
```

- [x] Avoid measurement/render loops: update state only if ids/widths differ. Reobserve headers when data/visible order/pins change; disconnect observers and resize listeners on cleanup. When ResizeObserver is unavailable, initial measurement and window resize remain supported.
- [x] Pinned cells require opaque backing while preserving semantic tint. Use a card base layer behind the existing computed background color, with CSS variables rather than hardcoded colors; measure/reapply tint when row data or classes change. Header retains opaque `bg-muted`.
- [x] Run GREEN hook tests and `bun run typecheck` before Task 3.

### TASK 3: Column settings and DataTable integration

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `component-refactoring`, `frontend-testing`

**Files:**
- Create `apps/web/src/components/ui/table/column-settings.tsx`
- Create `apps/web/src/components/ui/table/data-table-grid.tsx` (focused grid renderer to keep the table orchestrator below 400 lines)
- Modify `apps/web/src/components/ui/table/data.tsx`
- Extend `apps/web/src/test/components/table/data-table-grid.test.tsx`

**Verification:** `bun run test src/test/components/table/ src/test/forecast/components/index.test.tsx` → interaction/persistence/compatibility pass.

- [x] Add interaction RED tests: pin Kode left and Nama right, verify headers/body sticky sides and persistence; unpin; remount same table; another table stays normal; reset clears pins. Include multiselect, hide/show and two left pins with mocked real widths.
- [x] Extract the existing settings into a generic `ColumnSettings` component using a shadcn Popover so native pin buttons/checkboxes support normal Tab focus, rather than menu-item-only keyboard navigation. Pass the TanStack table, current column order, enableReorder, onOrderChange and reset callback; keep visibility checkboxes and reorder behavior unchanged.
- [x] Add labeled shadcn buttons for each column: Normal, Pin kiri, Pin kanan, each with `aria-pressed` for active state. Use `column.pin(false | "left" | "right")`; prevent pin controls from starting the reorder drag. Skip the selection column as the current menu does.
- [x] Hook pin state into TanStack; normalize against current leaf ids/order and selection before rendering. Unknown ids never become sticky cells. Preserve selection first and all existing state:

```ts
state: {
    pagination: { pageIndex: page - 1, pageSize },
    columnVisibility,
    columnOrder,
    columnPinning: normalizedPinning,
    rowSelection,
    sorting: sorting ? [{ id: sorting.id, desc: sorting.desc }] : [],
    ...(renderSubComponent && { expanded }),
},
onColumnPinningChange: setPreference,
```

- [x] Render pinned header/body with measured left/right pixel offsets. Maintain z-index hierarchy: header above body, pinned body above scrolling cells; use opaque backgrounds and border separation. Add `data-column-id`, `data-pin-side` and semantic button names for tests/measurement. Disable horizontal header drag for pinned columns; menu reordering remains available.
- [x] Reset callback also calls the pin hook's reset. Saving must not overwrite visibility/order keys. No data column is pinned automatically; selection keeps its existing left behavior.
- [x] Run GREEN shared table/Forecast tests and `bun run check`. Inspect the diff for accidental export, pagination, selection, sorting or expansion changes before Task 4.

### TASK 4: Review, regression gates and evidence

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `verification-before-completion`, `frontend-testing`

**Files:**
- Create `docs/superpowers/reviews/2026-10-05-table-column-pinning-security-evidence.md`
- Create `docs/testing/table-column-pinning-fe-uit.md`
- Update this plan with actual command results.

**Verification:** all commands below exit 0; report failures and remediation honestly.

- [x] Review localStorage validation, non-sensitive UI persistence, type safety and React text rendering; auth/permissions/API remain unchanged.
- [x] Review measured offsets, observer cleanup, hidden/removed pins, selection first, opaque tinted backgrounds and drag behavior. Confirm default tables remain unpinned apart from existing selection.
- [x] Run `bun run check`, `bun run test:logic`, `bun run test:ui`, `bun run test src/test/forecast/` and `bun run build` from `apps/web`.
- [x] Run root `git diff --check`; preserve prior work. Record RED/GREEN and final counts, prerequisite no-change evidence, self-review findings and any real limitations.
- [x] Manual browser matrix: pin two left/one right; scroll both axes; resize; hide/show; reorder; paginate; remount/reload; reset; selection; narrow viewport; keyboard access; Forecast grouping tint. Mark browser checks skipped per existing user preference, without claiming scroll/pixel parity from jsdom.
- [x] Report how to use header pin icon → Pin kiri/Pin kanan/Lepas pin and Kolom → Reset ke Default. No commit/push unless the user requests it.

## Plan self-review

All spec requirements map to Tasks 1–4. Layer ownership and dependencies are explicit; no BE/database/shared prerequisites are invented. Existing preferences and automated tests are preserved. Runtime measurements and pin state have scoped RED/GREEN evidence requirements. Browser limitation is explicit. User selected FULL EXECUTION after reviewing the plan.

## Final execution evidence

FULL EXECUTION completed inline. Helper/hook/interaction REDs observed; scoped
GREEN and final 568 shared-table/Forecast tests pass. Full FE logic: 823 tests
(121 files); UI: 782 tests (109 files); check: 0 convention errors/warnings,
9 architecture/palette tests and TypeScript pass; production build exits 0.
Nested-table measurement regression fixed with direct-grid selectors. Settings
uses a shadcn Popover for normal Tab navigation of native controls; a focused
grid extraction and typed existing metadata callback keep the orchestrator
under 400 lines. Browser matrix prepared but not executed per user preference.
Security/code-review evidence: docs/superpowers/reviews/2026-10-05-table-column-pinning-security-evidence.md.
No BE/database/contract change or commit/push/PR performed.

## Header control refinement — user requested

- [x] Move pin controls out of Kolom and into a compact icon on each data column header. Preserve FULL execution authorization and stored preferences.
- [x] Separate pin activation from sorting and drag gestures; preserve header accessible names with aria-labelledby; show current pin state and close the Popover after choosing.
- [x] Interaction RED observed (header trigger absent); GREEN: pin/unpin, persistence and no-sort regression.
- [x] Fresh gates pass: 569 shared-table/Forecast tests, 823 FE logic tests, 783 FE UI tests, check (conventions, 9 architecture/palette tests, TypeScript) and production build.

Browser verification remains skipped per user preference. Logs: /private/tmp/erp-header-pin-{forecast,logic,ui,check,build}.log.

## Code-review follow-up

- [x] Reproduce keyboard focus loss after header pin/unpin (RED), restore focus to the remounted trigger (GREEN), retain default Popover focus when trigger remains connected.
- [x] Add edge-order/unpin regression; existing TanStack rendering already passes, no order mutation added.
- [x] Fresh full checks: 823 logic tests, 785 UI tests, conventions/architecture/palette/TypeScript and production build pass. Security/code-quality review evidence updated; browser remains skipped.
