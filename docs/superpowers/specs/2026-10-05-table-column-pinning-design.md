# Flexible sticky columns in table settings

Status: approved by user (“setuju”); production code not changed.
Branch: `feature/forecast-percentages`.

## Confirmed request

Horizontal scrolling makes it difficult to keep the initial identifying data
visible. User confirmed this applies to **all tables** using the shared Kolom
settings menu, rather than only Forecast FG. This is column pinning, not row
pinning: existing sticky headers already handle vertical scrolling.

## Approach and alternatives

Recommended: configurable left and right pinning from each column header.
This accommodates identifiers on the left and actions on the right. Left-only
pinning is simpler but cannot keep right-side actions visible. Automatically
freezing Kode/Nama would require assumptions about column ids across modules
and does not provide the requested flexibility.

## User behavior

- The existing Kolom menu retains visibility controls and drag reordering.
- Each data column header gains a compact pin icon opening three accessible choices: Pin kiri, Pin kanan, Lepas pin. Pin controls are outside the sortable label and drag gesture.
- Several columns can be pinned; pinned columns form a contiguous group on
  their chosen side, maintaining their order within that group.
- Pinning applies to both header and body, inside the existing horizontal
  scroll container. Pinned surfaces must be opaque so scrolled text cannot
  show through; existing semantic row/status colors should remain legible.
- No data column is automatically pinned. The existing selection checkbox
  keeps its current left-sticky behavior and sits before other left pins.
- Hiding a pinned column removes its width from offsets. Showing it restores
  its pin. Reordering, pagination, updated data and viewport resize recalculate
  the visible offsets without overlapping adjacent pinned columns.
- Preferences are scoped by tableId, saved in localStorage alongside existing
  visibility and order preferences. Tables with persistence disabled retain
  pinning only for the mounted session. Invalid or stale ids cannot crash the
  table; unknown ids and duplicate/contradictory pins are normalized.
- Reset ke Default clears user pinning along with order and visibility, while
  retaining the existing sticky selection checkbox.

## Implementation boundary

Shared UI only: `apps/web/src/components/ui/table/data.tsx` and neighboring
pinning logic/settings components. Consumers need no changes because all
shared DataTables receive the menu feature. Existing width/layout remains
automatic; sticky offsets use measured rendered widths rather than assuming
all columns equal TanStack's default size. ResizeObserver tracks size changes.
Pinned headers must not participate in horizontal drag animations that would
conflict with sticky positioning; ordering remains available in Kolom.

Keep new state/measurement logic and settings controls in focused neighboring
files, avoiding more complexity inside the existing 570-line table component.
This is a targeted extraction of its settings block, not a redesign of other
table behavior. No database, backend, shared wire contract, permission, route,
export, print, or forecast-engine change is needed.

## Verification and acceptance

Baseline: existing DataTable grid and ForecastList tests pass: 26 tests, 2
files. CodeGraph identifies 49 DataTable callers; therefore verification must
include shared table tests, Forecast regressions and complete frontend suites.

Meaningful state/offset logic follows RED → GREEN tests: invalid persistence,
duplicate pins, removed/hidden columns, selection offset, left/right multi-pin
offsets and changes in measured widths. Integration tests verify pin/unpin,
per-table persistence, remount, reset and selection/visibility compatibility.
Existing grid borders, sorting, reordering, pagination and row expansion remain.

Run web check, logic/UI suites and production build. Browser verification is
not authorized by the earlier user preference; record it as skipped and do
not claim real horizontal-scroll/pixel verification without browser evidence.

## SOP compliance

| Rule | Application |
| --- | --- |
| F001/F006 type safety | TanStack column/pinning types, validated UI preference state, explicit helper return types; no unchecked storage casts. |
| F002/F004 mutations | N/A: no API mutation hooks. |
| F003 component size | Extract settings and pinning responsibilities; existing oversized table is not expanded with another large inline block. |
| F005/F007 contracts | No wire schema or local mirror/coercion; UI state only. |
| FS1/FL1-FL3/FN1 | Shared components/hooks stay in shared UI directory; no feature service imports or new module leaf names. |
| Palette/accessibility | Semantic tokens; labeled pin controls, keyboard focus and clear active state. |
| Security | Only non-sensitive column ids/sides persisted; no credentials, redirects, raw HTML, environment secrets or auth changes. |
| Testing policy | Scoped TDD for new state/offset behavior, existing UI suites retained; browser limitation recorded. |

Spec self-review: confirmed all-table scope, default behavior, reset,
persistence, measurements and compatibility are explicit. Execution plan and
execution-mode handoff follow user approval of this specification.
