# Security review: be-s2 track of termin-tracking S2

Date: 2026-12-12
Branch: feature/purchase-termin-tracking-s2-be
Diff: `git diff a511567f5..HEAD -- apps/api/src/` (T7 877a9f01b, T8 345ab9375 and 52c8d91d1, T9 17efb1ae6)
Position: BE
Checkpoint: T10 of docs/plans/2026-12-11-termin-tracking-s2-s3.md (findings first; the dispositions and the fix launch come after this checkpoint)

Scope: apps/api (purchase/tracking, purchase/internal, purchase/po/payment-term, purchase/po list)
Skill: backend-security-review
Findings: 5 found, 0 open (all Low, no High, no Medium). Fixed: BE-SEC-01 (52c8d91d1), BE-SEC-05 (e288e515a). Risk accepted with evidence: BE-SEC-02, BE-SEC-03, BE-SEC-04.
- BE-SEC-01 Low, fixed (52c8d91d1): a `WAITING` production row that already had an `actual_finish_date` but no `actual_start_date` was a candidate of the automatic start (BR15). The start on the payment date could pass the stored finish and break the CHECK `actual_dates_coherent`. The database error rolled the whole payment back, so one odd row blocked a payment (D13, A10). `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts` (candidate filter). The candidate filter now also requires `actual_finish_date` null. Test: `payment.auto-start.test.ts` "D13: a WAITING row that already has an actual finish before the payment date is skipped" (RED first, then GREEN). Spec note: BR15 says "stage WAITING and no actual start"; the extra condition is an addition that the SA or ARC should write into `flow.md` (Slice S2, rule 3).
- BE-SEC-02 Low, risk accepted (S22, D09): the BR16 history query reads every finished production row of one supplier and RM on the payment request path. `purchase_tracking_productions` has one index (`po_id`) and the query joins through `purchase_orders.supplier_id`. Cost grows with the supplier history. The database has no `statement_timeout`. File: `tracking-auto-start.shared.ts` (`historicalDaysByRm`). Proposed fix: none needed at today's volume (the development database has 0 rows); if the history grows, ARC adds a partial index on `purchase_tracking_productions (po_item_id) WHERE actual_start_date IS NOT NULL AND actual_finish_date IS NOT NULL` in a migration. The migration is ARC work, not BE.
- BE-SEC-03 Low, risk accepted (D09): the automatic start runs one `UPDATE` per existing `WAITING` row (`Promise.all` over the rows of one PO). The count is bounded by the items of one PO, and plan N3 allows "one write per changed row". Proposed fix: none needed; if a PO can hold hundreds of items, replace the updates by one `UPDATE ... FROM (VALUES ...)` statement.
- BE-SEC-04 Low, risk accepted (A06, S14, design): a payer without `purchase:tracking:write` changes production rows through the payment (BR15). This is the approved design. The change rows (`AUTO_START`, actor = payer) and the badge `Cek Produksi` (BR30, `check_required`) make it visible. Proposed fix: none; record it as an accepted design risk with the README BR15 reference.
- BE-SEC-05 Low, fixed (e288e515a) (S02, A09): the activity log line of `POST /:slug/payments` does not say that production rows started. The audit lives in the `AUTO_START` change rows only. Proposed fix: add the started count to the activity description in `payment-term.controller.ts` (needs the service to return the count). Optional.

Remediation: dispositions (orchestrator, 2026-12-12).
- BE-SEC-01 fixed (52c8d91d1). The extra candidate rule "no actual finish" is accepted; ARC adds it to flow.md in the records task.
- BE-SEC-02 risk accepted: development has 0 production rows; the rollout check on a production clone (data.md, L322) measures it.
- BE-SEC-03 risk accepted: plan N3 allows one write per changed row; bounded by the items of one PO.
- BE-SEC-04 risk accepted: approved design (README BR15, BR30); the `AUTO_START` change rows and the badge make it visible.
- BE-SEC-05 fixed (e288e515a, test first): `recordPurchaseOrderPayment` returns `started_production`; the activity line reads "Pembayaran Purchase Order dicatat <PO> (produksi dimulai: N item)" when N > 0. A replay logs nothing. Test: `payment.routes.test.ts` "BE-SEC-05" (RED 1 fail, then GREEN).
Re-review: HEAD e288e515a: `bun run --cwd apps/api test src/test/purchase/po/payment/ src/test/purchase/tracking/` exit 0 (406 pass, 0 fail); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0. Earlier: `bun run --cwd apps/api test src/test/purchase/` exit 0 (1505 pass). `bun run check:security -- --base 550d67f09 --head HEAD` exit 0: security-quality: PASS (54 changed files, 1 security scope(s)).
Status: PASS

Files outside the BE ownership list that this track changed: none. Test fixtures changed inside `apps/api/src/test/purchase/`: `po/payment/payment.fixture.ts`, `po/term-document/term-document.fixture.ts`, `po/amend/amend.service.test.ts` (cleanup of the new tracking rows that a first payment writes), `tracking/tracking.fixture.ts` (`seedProduction` takes start, days, flag).

## Scope of the walk

Routes reviewed: 3 touched endpoints and no new route.
- PUT `/:poSlug/items/:poItemSlug/production` (T7): gate unchanged (`requirePerm` tracking write, category scope in `executeCommand`). The strict shared request schema already carries `production_days` (1–999, needs `planned_start_date`).
- POST `/:slug/payments` (T8): gate unchanged (`requireAnyPerm` pay keys, category pay key in the service). The service now also writes production rows and `AUTO_START` change rows in the same transaction, under the same PO row lock.
- GET `/` of the PO list (T9): gate unchanged. The response gains `estimated_completion_date` for the rows of the page, which the caller could already read.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR14, AC16, AC17 | `po.list-estimate.test.ts` (30 and 45 → +30; empty and 0 → null; `>= 1`; other supplier ignored; every scope and the search path) |
| BR15, AC18, AC19, AC20, AC42, A17, A18 | `payment.auto-start.test.ts` |
| BR16 | `payment.auto-start.test.ts` (28 and 33 → 31; no history → null days; other supplier and other RM ignored; 0 → null) |
| BR17, AC21, AC22 | `tracking.write.test.ts` "production with days", `tracking.routes.test.ts` (0, 1000, days without start → 422) |
| BR18 | `tracking.write.test.ts` (finish = start + days, computed by the server) |
| BR19 | `tracking.write.test.ts` (legacy row keeps its finish while the request leaves the start) |
| BR20, AC24 | `payment.auto-start.test.ts` (cancel keeps the rows) |
| BR30, AC36 (service part) | `tracking.write.test.ts` (a save clears `check_required`; a no-change save with the flag writes one `SET` row and raises the revision); `payment.auto-start.test.ts` (rows start with `check_required` true) |
| BR29, AC35 | FE track (`fe-s2`), not this track |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /:poSlug/items/:poItemSlug/production | ok: the server computes the finish; a `planned_finish_date` in the body is ignored; `check_required` is not a request field (strict schema) (S10) | ok: key + hash cover the days; the same key with other days is 409 `IDEMPOTENCY_CONFLICT` (S11) | ok: 403 without tracking write, 404 outside the category | ok: item of another PO is 404 | ok: days 0 and 1000 are 422, DB CHECK 1–999 (S12, D13) | ok: completed PO needs a reason; journal is append-only | n/a |
| POST /:slug/payments | ok: the start date is the payment date after the Jakarta-day check; the days come from the database history, not from the body (S10) | ok: a replay returns before the auto-start; a second payment starts nothing (AC20) | ok: unchanged pay key; see BE-SEC-04 | ok: unchanged | ok: unchanged | ok: unchanged ledger | n/a |
| GET / (PO list) | n/a | n/a | ok: unchanged category scope | ok | n/a | n/a | n/a |

## Checked, no issue

- Authorization: no route added, no permission key added; the new work runs behind the existing gates. The auto-start reads and writes only the rows of the locked PO.
- SQL: the two new raw statements (`historicalDaysByRm`, `loadSmallestLeadTimeByPo`) are tagged templates with `Prisma.join` for the id lists; no `$queryRawUnsafe`.
- N+1: reads are fixed per call: the auto-start reads items with production rows once and the history once (a test proves the read count does not grow with the items); the list adds one grouped query per page (a test counts it at exactly 1 for a page of 1 row and of 2 rows). The only per-row writes are the updates of BE-SEC-03.
- Input: no schema change in this track; the shared contract already bounds `production_days`.
- Data exposure: `check_required` and `production_days` are mapped response fields; the `AUTO_START` snapshot carries dates, stage, days, flag, revision and the PO item slug, as the existing `SET` snapshot does. No secret in a change row.
- Errors: the auto-start throws no business error; a database error rolls back the payment (BE-SEC-01 closed the known case).
- Fraud and integrity: S10 server-computed finish, days and actor; S11 replay covers the days; D12–D14 the auto-start runs under the payment's PO row lock, the same lock every tracking writer takes, so a payment and a production save serialize; D13 the CHECKs of T4 back the days and finish coherence.

### Coverage (owasp.md)
- Idempotency: found: `runSetProduction` hash covers `production_days`; replay and conflict tests exist. The payment keeps its key; the auto-start rows use a fresh UUID key that no command replays (flow.md, rule 5).
- Race conditions: not found: the auto-start runs under the PO row lock of the payment; the "first payment" count is read after the lock; a parallel second payment sees the first (`payment.race.test.ts` unchanged and green).
- N+1: found: BE-SEC-03 (Low, bounded by the items of one PO). Reads do not grow with rows.
- A01 Access control / API1 / API5 / API7: found: BE-SEC-04 (design: payer starts production). No new route, no user URL.
- A02 Misconfiguration / API8: not found: no config, CORS, header, or route change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: the request hash is sha256 of a business payload; no secret.
- A05 Injection: not found: tagged-template SQL only; no user text in a log message.
- A06 Insecure design / API6: found: BE-SEC-01 (fixed), BE-SEC-04 (design).
- A07 Authentication / API2: n/a: no auth change.
- A08 Data integrity: not found: change row per started item and per save; CHECKs from T4 hold; activity gap in BE-SEC-05.
- A09 Logging and alerting: found: BE-SEC-05 (Low). No alerting rule exists (repo gap, unchanged).
- A10 Exceptional conditions: found: BE-SEC-01 (fixed).
- API3 Object properties: not found: the strict request schema refuses `check_required`; responses are mapped DTOs.
- API4 Resource consumption: found: BE-SEC-02 (Low). The list adds one bounded query per page (`IN` over at most `take` ids).
- API9 Inventory: n/a for this track: docs and the Postman collection are ARC tasks T27.
- API10 Third-party APIs: n/a: no outbound call.
