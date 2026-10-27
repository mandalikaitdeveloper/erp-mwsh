# Security evidence — purchase follow-ups FU1–FU3, backend track (refactor/purchase-followups)

Skill: backend-security-review
Scope: apps/api purchase module (`po/approval/approval.service.ts`, `po/receipt/receipt.service.ts`) and its tests; diff d607ff69..b6e4ccda, tasks T1–T3 of `docs/plans/2026-10-27-purchase-followups.md`.
Findings: none high, medium, or low in production code. CODE r1 reported two test-coverage gaps (F1, F2) and an incomplete Coverage block (F3); all fixed, see `docs/reviews/2026-10-27-purchase-followups-code-branch-r1.md`.
Remediation: none needed.
Re-review: not needed. Checks run with output seen in this session:
- `bun test src/test/purchase src/test/qc` → 664 pass, 0 fail (after T3); arch `ARCH_ONLY=1 bun test src/test/arch` → 23 pass
- `tsc --noEmit` (apps/api, 8 GB heap) → exit 0
- Mutation checks (L009), r1 fixes: replay limited to the first actor fails the cross-actor test; replay without the hash check fails the receipt conflict test. Both reverted.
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
- Idempotency: not found: checked the receipt and reversal replay (`resolveExistingReceipt`, `assertSameRequest`); scope per PO and key kept by user decision (FU2, README → FU2 decision). CODE r1 F1/F2 (test gaps): fixed in r1 fixes — cross-actor test with a second ACTIVE account; receipt conflict test for a changed qty and version (409, no row, no activity).
- Race conditions: not found: checked that the T1 bulk statements run inside the approval transaction after `lockPurchaseOrder` and `lockPurchaseOrderItems`; T3 deleted code only; reversal locks and unique `reversal_of_item_id` unchanged.
- N+1: not found: T1 removed the per-row writes (D09); query count equal for 1 and 30 lines (`po.correction.test.ts`).
- A01 Access control / API1 / API5 / API7: not found: no route changed; approval keeps `assertPurchaseOrderPermission`, separation of duties, and the hierarchy check before the writes; receipt routes keep `requireAnyPerm` and the service category check. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a: no config, CORS, header, or env change.
- A03 Supply chain: n/a: no dependency or lockfile change.
- A04 Cryptography: n/a: no token, hash algorithm, or credential change (`hashRequest` sha256 unchanged).
- A05 Injection: not found: both new statements are `$executeRaw` tagged templates; values bind as arrays (`::text[]`, `::numeric[]`); casts and identifiers are fixed text.
- A06 Insecure design / API6: not found: FU2 abuse case (key replay by another actor) documented and tested; direct GOOD receipt without QC removed (AB3).
- A07 Authentication / API2: not found: actor identity comes from the PASETO token through `authenticate` and `requireActive`; 401/403 route tests unchanged and passing.
- A08 Data integrity: not found: snapshot values server-computed (`lineSnapshot`); outcomes server-computed (`resolveCorrectionOutcome`); reversal adds a correction row and keeps the original receipt.
- A09 Logging and alerting: not found: approval and reversal audit unchanged; a replay writes no second activity (tested). Alerting has no rule; nothing changed.
- A10 Exceptional conditions: not found: errors stay `AppError` subclasses; a failed bulk statement rolls back the approval transaction.
- API3 Object properties: not found: no response field added; DTO mappers unchanged.
- API4 Resource consumption: not found: one statement per approval instead of one per line; corrections capped at 100 by the shared schema.
- API9 Inventory: not found: the legacy writer is deleted; SEC-QC-03 asserts the service exports only the two HTTP entries.
- API10 Third-party APIs: n/a: no external API call touched.
