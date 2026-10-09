# PO detail and list item review

Scope: `apps/web/src/features/purchase/po/components/po-items-dialog.tsx`,
`po-list-table.tsx`, `po-list-card.tsx`, `po-lines-table.tsx`, and the existing
`apps/web/src/test/purchase/po/components/po-list.test.tsx` regression.

Skills: systematic-debugging, frontend-ui-design, frontend-type-safety,
frontend-testing, frontend-security-review, frontend-code-review,
verification-before-completion.

Execution: scoped presentation correction on `bugfix/po-detail-items`; existing
shared DTO, detail endpoint, query factory, and read hook reused without changes.
No shared-contract, route, permission, or business quantity changes.

## Root cause and database correction

The application log and direct service reproduction showed a Zod failure for
missing `version` and `expected_delivery_date` in imported AMENDED audit payloads.
The one-off import had omitted the fields required by the existing timeline
reader. Corrected only the 65 import-owned audit rows after validating their
batch and unchanged PO version. Original before/after payloads are preserved
inside repaired metadata and `/tmp/po-audit-repair-backup.json`; the correction
has an UPDATE activity record. No validation was relaxed and no production
backend code changed. All 65 details successfully passed the actual detail
service after the correction. The original temporary importer was corrected
to produce compatible timeline payloads on future use.

## Frontend security review

Findings: no blocking findings.

- Both desktop and mobile retain their existing category read permission gate.
- Query/detail requests use the existing authenticated service and shared Zod
  validation; data loads only while a selected item's dialog is open.
- Supplier/material names remain React text children, with no HTML injection.
- No credentials, browser persistence, redirects, new environment variables,
  new routes, or mutations introduced.
- Dialog uses the existing Radix/shadcn primitive and shared detail line table.

Status: PASS.

## Code and verification evidence

- Existing PO list/detail/timeline regressions: 29 tests passed.
- Updated list regression: 5 tests passed, including opening a PO and showing
  all its items without issuing a detail request for unopened rows.
- Frontend conventions: 0 errors, 0 warnings; architecture: 9 tests passed.
- Frontend typecheck: passed after narrowing optional DTO items.
- Post-repair import verification: 65 PO, 284 items, 57 ORDERED, 8
  PARTIALLY_RECEIVED, two new LOCAL/IDR suppliers. All item Open quantities match.
- Actual recommendation read example: ordered 2000, received 1920, Open 80;
  recommendation aggregate also reads 80.
- 4777 RM stock rows and 291 stock movements match the preimport digests.
- Browser verification: skipped at the user's explicit `no`.
- TestSprite: skipped — not requested.
- Broader frontend logic suite: 1087 passed, 1 failed across 161 files. The
  unchanged Forecast Others print test expects `SAFETY STOCK`, while the
  current shared report label is `TOTAL SAFETY STOCK`; the same baseline
  failure is recorded in the earlier legacy-print review. No assertion was
  weakened and no Forecast source was modified.
- Broader frontend UI run: partial; failures observed in unchanged Forecast,
  RM Recommendation, report, and outlet safety-stock tests. The original
  runner was no longer running after the user continuation and provided no
  final summary; do not count this as a completed or passing UI suite.
- Production frontend build: exit 0; rollback artifact retained at
  `/tmp/mandalika-web-before-po-items`. Existing static assets retained for
  clients that still reference the prior build.
- `mandalika-web` restarted through PM2 and reported online. `/login` and the
  new PO item dialog asset both returned HTTP 200 from port 3001.
- Authenticated HTTP verification against the running PM2 API: all 65 imported
  PO detail endpoints returned HTTP 200 and passed the shared response schema.
- Final scoped security/code review: no blocking findings. Full-suite CI
  readiness is not asserted because the unrelated failures remain unresolved.
