# Security evidence — purchase follow-ups FU1–FU3, backend track (refactor/purchase-followups)

Skill: backend-security-review
Scope: apps/api purchase module (`po/approval/approval.service.ts`, `po/receipt/receipt.service.ts`) and its tests; diff d607ff69..b6e4ccda, tasks T1–T3 of `docs/plans/2026-10-27-purchase-followups.md`.
Findings: none high, medium, or low.
Remediation: none needed.
Re-review: not needed. Checks run with output seen in this session:
- `bun test src/test/purchase src/test/qc` → 664 pass, 0 fail (after T3); arch `ARCH_ONLY=1 bun test src/test/arch` → 23 pass
- `tsc --noEmit` (apps/api, 8 GB heap) → exit 0
- Mutation checks (L009): removing `assertSameRequest` in `resolveExistingReceipt` fails the cross-actor replay test (409 case); removing the zero-remaining guard in QC allocation fails the new cancelled-line test. Both reverted (`git checkout`).
Status: PASS

## Security Review — purchase follow-ups (backend)

Routes reviewed: none added, changed, or removed. `receipt.route.ts` and `receipt.controller.ts` are unchanged; they already called only `createReceiptWithReplayInfo` and `reverseReceiptWithReplayInfo`.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### 🟢 Low
None.

### Coverage (owasp.md)
- Broken access control (A01, API1, API5): not changed. Approval keeps `assertPurchaseOrderPermission`, separation of duties, and the hierarchy check before the new writes.
- Injection (A03): checked. Both new statements are `$executeRaw` tagged templates. Every value is a bound array parameter (`::text[]`, `::numeric[]`); enum and `jsonb` casts are fixed SQL text. No `Unsafe` call.
- Integrity (D03, D12): checked. The bulk updates run in the same transaction and after the same locks (`lockPurchaseOrder`, `lockPurchaseOrderItems`). Item ids come from `computeLockedAmounts` of the locked PO; correction ids come from the OPEN rows of that PO. Values are server-computed (`lineSnapshot`, `resolveCorrectionOutcome`); no client field reaches the SQL.
- Idempotency (S11): checked. Scope per PO and key kept by user decision (FU2, `docs/modules/purchase/simplify/README.md` → FU2 decision). A cross-actor replay re-checks the category key (403), rejects a changed body (409), and writes no row or activity (test in `receipt.routes.test.ts`).
- Attack surface (AB3, SEC-QC-03): reduced. The direct receipt writer that posted GOOD stock without QC is deleted; the arch test asserts the service exports only the two HTTP entries.
- N+1 (D09): fixed for approval (FU1); the query count no longer grows with the line count (test in `po.correction.test.ts`).
- Sensitive data, error leakage, uploads, jobs, SSRF, secrets: n/a, not touched.
