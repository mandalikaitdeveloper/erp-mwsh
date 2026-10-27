# Security evidence — purchase simplify, backend track (refactor/purchase-simplify-be)

Skill: backend-security-review
Scope: apps/api purchase module and packages/shared purchase contract; diff d8f8919b..6034e6e9, tasks T2–T5, T6 (reduced), T7, T8 of `docs/plans/2026-10-27-purchase-simplify.md`.
Findings: none high or medium. One low finding, F1 below.
- F1 (low, S01, AB3): the legacy receipt writer `createReceipt` stays in `receipt.service.ts` as a test fixture (T6 reduced, user decision 2026-10-27). No route calls it; arch test SEC-QC-03 still fails a module import of it.
  Proposed fix: rewrite the receipt fixtures to seed through QC incoming, then delete the writer (follow-up).
Remediation: F1 accepted as a follow-up with the reason above.
Re-review: not needed. Checks run on HEAD 6034e6e9, with output seen in this session:
- `bun run --cwd apps/api check:conventions` → 0 error, 0 warn
- `bun run --cwd apps/api check:arch` → 22 pass
- `tsc --noEmit` (apps/api, 8 GB heap) → exit 0
- `bun test --serial src/test/purchase src/test/qc src/test/lib/idempotency.test.ts` → 692 pass, 0 fail
- Mutation checks (L009): removing `requireAnyPerm` on the moved approve route fails the 403 matrix test; mounting a discrepancy route fails the AC7 404 test. Both reverted.
Status: PASS

## Security Review — purchase simplify (backend)

Routes reviewed: 9 moved, 1 removed, 4 stub routes removed.
- Moved without change of path, permission, validator, or activity log: POST `/po/:slug/submit` (order keys), GET `/po/:slug/approval-preview`, POST `/po/:slug/approve`, POST `/po/:slug/request-correction` (approve keys), PATCH `/po/:slug/payment-terms/:term_slug/{pay,unpay}` (pay keys), GET `/po/deleted-drafts`, GET `/po/deleted-drafts/:id` (read keys), DELETE `/po/:slug` (delete keys). Each sub-router mounts before `/:slug`.
- Removed: GET `/discrepancy` (read keys). It now returns 404 after `authenticate`.
- Removed 404 stubs: `/po/supplier-options`, `/po/candidates`, `/po/open-lines`, `/po/open/by-rm/:rm_slug`. They now return the router 404 after `authenticate`; no data path exists.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### 🟢 Low
1. F1 above.

### Coverage (owasp.md)
- Broken access control (A01, API1, API5): checked. Every moved route keeps `requireAnyPerm` first; services keep the category check and the approval hierarchy (BR1–BR7 of the approval docs). The auth matrix covers each moved path (401, 403).
- Idempotency (S11): checked. `src/lib/idempotency.ts` keeps hash-then-compare; codes unchanged (`IDEMPOTENCY_CONFLICT`, `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT`); replay and race tests pass.
- Race conditions (D12–D14): not changed. Lock order and `FOR UPDATE` statements moved as text; receipt numbering now calls `nextPurchaseReceiptNumber` with the same SQL inside the same transaction.
- Injection (A03): checked. Moved raw SQL uses tagged templates or `Prisma.sql`; no `Unsafe` call.
- N+1 (D09): not changed. No new loop over rows.
- Sensitive data and error leakage (A05, API3): checked. Messages translated; no new field in any response.
- Security misconfiguration, SSRF, uploads, jobs: n/a, not touched.
