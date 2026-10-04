# FG toolbar presentation refresh — 2026-10-04

Scope: Finished Goods toolbar presentation plus approved category/type and actual
size query filters. Presentation used fast path; query contract followed the
approved spec/plan in FULL EXECUTION. Existing permissions/mutations retained.

- [x] Remove the extra inset filter panel and 2xl-only horizontal layout.
- [x] Limit desktop search to 288–320px; keep result count immediately beside
      it. Right group order: Filter, Aksi, Refresh. Separate actions with spacing
      and a vertical divider.
- [x] Use card surfaces, semantic colors, 36px controls and lighter action text.
- [x] Label refresh and compact mobile controls for assistive technology.
- [x] Place Trash beside import/Sheet tools in the secondary actions popover;
      use a neutral inactive style. Permanent cleanup remains outside the
      popover, visible only in Trash mode, with its original confirmation.
- [x] Preserve separate print/export column pickers and pending/empty selection states.
- [x] Consolidate print, export, import, Sheet and Trash into one Aksi popover.
- [x] Remove card vertical padding, inter-section gap and duplicate divider;
      reduce table padding to bring data closer to the toolbar.

Interaction regression: real Radix popover/dropdown keyboard opening, column
deselection, Escape and export with selected columns plus current filters pass
1/1. A control run without a proposed outside-event override also passed;
the unnecessary override was removed. This is component evidence, not a
browser layout proof.

Browser verification: skipped — user answered no for this scope.
Desktop/mobile layout and keyboard/focus behavior are source-reviewed only;
there is no new rendered screenshot or live interaction proof.
No styling/snapshot test is added. One component interaction regression covers
the concrete risk of nesting existing column selectors inside the action menu.
Existing logic/UI suites, conventions, architecture, typecheck and build remain
required. Final presentation checks, Bun 1.3.14:

- `bun run check`: conventions zero issues, architecture/palette 9/9,
  TypeScript zero errors, exit 0.
- `bun run test:logic`: 790/790, 115 files, exit 0.
- `bun run test:ui --maxWorkers=2`: 693/693, 105 files, exit 0.
- `bun run build`: exit 0 on the final Filter → Aksi → Refresh layout.
- Focused toolbar/export plus existing bulk-permission cases: 3/3, exit 0.
- Workflow and strict parity: zero errors; parity zero warnings.
- Working-tree security scanner/evidence functions, including untracked files:
  eight files, one frontend scope, zero findings/evidence errors, exit 0.
  Default branch-range scanner sees no committed changes yet; it is not proof
  for this uncommitted diff.
- `git diff --check`: exit 0.

An early test fixture used incomplete mutation-result assertions and failed
typecheck. It now provides complete typed idle mutation results; final check
above passes. No production type suppressions were added.

Category/type and actual size extension approved in FULL EXECUTION.
Contract: `category_slug=parfum&size=50`; no master response IDs added.
Implementation and gate results are recorded below.

- [x] Category option sends slug; size option sends actual numeric size.
- [x] Apply persists both URL fields and resets page to 1; cancel does not apply.
- [x] Reset removes both fields; reload restores the selected values.
- [x] List/count, Cetak and CSV follow combined filters, including empty results.
- [x] Loading/error/retry and selected values absent from option batch remain visible.

Browser checks remain skipped by explicit user choice, including responsive
geometry, keyboard focus, live URL/request/rendered-table proof.


Filter extension evidence (automated/component/API, not browser):

- Shared conventions/typecheck and 373/373 tests pass; prerequisite commit
  `05bb42d9`. Shared spec/quality review passed independently.
- Scoped real-DB API: RED 2 pass/9 fail before predicates; GREEN 98/98
  including existing FG service/route suites. HTTP 422, real shared serialized
  response parsing, CSV round-trip, SQL metacharacters and legacy ID AND parity.
- Full canonical API suite: 2422/2422, 182 files, exit 0. Guarded
  `flamboyan_test`/Redis DB1; sandbox connection rejection recorded separately.
- Frontend request/hook scoped 6/6; dialog scoped 5/5. Explicit service mapper
  RED caught dropped filters, then list/CSV/print transport verified. Final list
  test uses QueryClient.fetchQuery, without forced query-context casts.
- First full frontend logic run captured the pre-fix mapper: 793 pass/1 fail,
  exit 1. Final full frontend logic after mapper fix: 796/796, 117 files, exit 0.
- Backend typecheck (4096 MB heap) and build: exit 0. Default compiler heap
  exhausted; no source/type suppressions added.
- Independent backend and frontend spec/security/quality reviews: PASS.
- Postman JSON validation, strict parity, workflow, root scripts 75/75 and
  root script typecheck: exit 0. Security working-tree scan 23 files/two scopes,
  zero findings/evidence errors (before final request-test cleanup).

Final gates:

- Full frontend UI: 698/698, 106 files, exit 0.
- Frontend check: conventions zero issues, architecture/palette 9/9,
  TypeScript zero errors, exit 0. Frontend build: exit 0.
- Backend check retry: conventions zero issues, architecture 21/21, exit 0.
- Initial architecture checks timed out under concurrent load (frontend 30s,
  backend 120s); final reruns pass with original assertions/timeouts.
- Master dropdowns load up to 500 options; selected URL values outside that
  batch remain selectable as fallback text. Server filters have no such batch cap.

