# Outlet Data View — Whole-Branch Code Review

Date: 2026-10-08
Base: 64310481846661e2e6ed35cd13eba2042ad573bd (main)
HEAD: a348d5dd plus intended tracked/untracked consumer working tree
Mode: FULL EXECUTION; security checkpoint approved by user `continue` at 21:01 WIB
Skills: requesting-code-review, backend-code-review, frontend-code-review,
receiving-code-review
Reviewers: /root/review_backend, /root/review_frontend, /root integration review
Status: PASS — user approved fixes at 21:07 WIB; both verified P2 findings resolved

## Spec compliance and backend review

Independent backend/shared reviewer found no concrete production issue in approved
read-only scope. Storage snapshot, bounded reads, tuple/date integrity, historical
master names, batch enrichment, filter-before-pagination, stable columns, totals
and explicit kind read permissions match the approved spec. Real route tests
cover service behavior; existing broad evidence was inspected, no reviewer test
runner or database mutation occurred.

Optional coverage gaps: no fixture crossing the 1,000-code batch boundary or
explicit non-ENOENT I/O failure. These were classified as coverage opportunities,
not defects or reasons to broaden this task.

## P2 — Outlet headers are flat rather than grouped

File: apps/web/src/features/outlet/view/components/grid-columns.tsx:10

Original factory mapped every outlet/date into an independent leaf column. Multiple
dates for the same outlet repeat the outlet code. Approved spec §4 and T7 require
grouped outlet/date headers. Shared grid currently does not forward TanStack
header.colSpan, so nested columns alone would not produce aligned grouped headers.

Fix proposed: build one parent column per outlet and date child columns; forward
header.colSpan in shared header/footer cells. Preserve sparse leaf quantities,
per-date page totals, sticky FG and existing flat-table defaults. Add meaningful
factory/span regression coverage; browser remains explicitly skipped.

Verified independently by frontend reviewer and root source inspection. Fixed:
factory now groups date children by outlet, shared header/footer forwards colSpan,
and multi-row headers rely on sticky thead so header rows retain their positions.
Flat header behavior is preserved. Independent frontend re-review: resolved,
no new concrete regression. Meaningful grouped-span/sticky regression passes.

## P2 — Tiny positive quantity displayed as zero

File: apps/web/src/features/outlet/view/components/grid-columns.tsx:4

Original formatQuantity used maximumFractionDigits:20. The upload contract accepts any
finite nonnegative number, including 1e-25. Current display is `0`, collapsing a
positive source quantity into explicit zero. This contradicts source-faithful
quantity presentation and the approved blank/zero distinction.

Root reproduced against the actual shared upload row schema and Intl formatter:

```json
{"accepted":1e-25,"currentDisplay":"0","significantDisplay":"0,0000000000000000000000001"}
```

Fix applied: format with significant-digit precision sufficient for accepted
JavaScript numbers (maximumSignificantDigits:21), keeping locale id-ID. Test zero,
tiny positive, ordinary fractional and large finite values; preserve source
numbers and API/storage behavior.

## Checkpoint and verification impact

Both P2 findings verified before changes; user approved both fixes at 21:07 WIB.
RED: 2 formatter/grouping logic failures and 1 grouped-span UI failure, while 10
existing grid tests passed. GREEN: 53 affected logic tests and 22 affected UI tests.
Independent frontend re-review confirmed both findings resolved without new issues.
Typecheck identified unsupported Testing Library exact options in test selectors;
replaced with anchored name regexes, retaining identical assertions.
Backend/API/shared production remains unchanged by the proposed fixes. Reuse its
passing evidence. Rerun affected FE regressions, shared table UI regressions,
web conventions/typecheck/build and security scan after fixes; preserve unaffected
full-suite evidence under bounded-testing policy. Independent frontend re-review
completed before consumer commit. No browser/server run authorized.
