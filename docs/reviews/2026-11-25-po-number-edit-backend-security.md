# Security review: PO date and number edit (track be)

Date: 2026-11-25 · Branch: `feature/po-number-edit-be` · Reviewed: `git diff 14d52876e..02080b1ce`
Plan: [2026-11-25-po-number-edit](../plans/2026-11-25-po-number-edit.md), tasks T4, T7–T13
Module docs: [po-number-edit README](../modules/purchase/po-number-edit/README.md) (BR1–BR14, AC1–AC31, AB1–AB6)

Scope: apps/api (`modules/application/purchase/po`, `modules/application/purchase/internal`, `modules/integration/purchase-order`, `prisma/schema.prisma`, `prisma/migrations/20261125050202_purchase_order_numbers`, `prisma/migrations/20261125052635_purchase_order_numbers_cascade`, tests under `src/test/purchase/po`, `src/test/purchase/migration`, `src/test/integration`) and packages/shared/src/purchase/po (`po-date-rule.ts`, `po.schema.ts`, `amend/amend.schema.ts`)
Skill: backend-security-review
Findings: no 🔴 finding. One 🟡 finding: F1, a manual number at the top of the month band leaves the month without automatic numbers. Details below. Two items checked and accepted by design.
Remediation: F1 accepted as designed (BR10 mandates the sequence floor); the operational note goes to ARC, no code change in this track. No 🔴 fix is pending, so the gate closes with this record.
Re-review: self-review on `02080b1ce`. `bun run --cwd apps/api test src/test/purchase src/test/integration src/test/forecast src/test/qc`: exit 0, 3661 pass, 0 fail, 234 files. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0, no output. Earlier on this track: `packages/shared gate` 1954 pass, 0 fail (`da1755198`); `check:conventions` 0 error, 0 warn (`da1755198`); `test:migration` 410 pass, 3 skip, 0 fail (`123f5790d`). `bun run check:security` and the CODE review stay with O7 and the orchestrator.
Status: PASS

`Status: PASS` follows the skill rule "PASS only when no 🔴 finding remains". 🟡 findings carry a disposition.

## Routes reviewed

No route was added. Three existing routes changed behaviour or contract.

| Route | First middleware | Then |
|---|---|---|
| `PATCH /purchase/po/:slug/amend` | `requireAnyPerm(fragranceAmend, importAmend, localAmend)` | `validate("param", slugSchema, 400)`, `validate("json", RequestPurchaseOrderAmendBodySchema, 400)` |
| `GET /purchase/po/:slug` | `requireAnyPerm(...readPermissions)` | `validate("param", slugSchema, 400)` |
| `GET /api/integration/v1/purchase-orders/:po_number` | `requireAnyScope(INTEGRATION_PURCHASE_ORDER_SCOPES)` | `validate("param", …)` |

The amend route keeps its permission list. The service still calls `assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "amend")` inside the transaction, so a key of another category gets 403. A 401 test and the cross-category 403 test exist (`amend.number.routes.test.ts:93`, `:103`).

The actor comes from the token in all three routes (S10). No body field sets an owner, a status, or a number sequence other than the validated manual number.

## Business rule coverage

| Rule | Test |
|---|---|
| BR1 | `po.date-rule.test.ts`; the number comes from `purchase_document_sequences` under a row lock (`purchase-order.shared.ts:694-715`) |
| BR2 | `po.date-rule.test.ts`, `candidates.po-date.test.ts`, `amend.number.test.ts` (WO month at save, submit, publish, amend) |
| BR3 | same three files (a later month is rejected at every entry point) |
| BR4 | `candidates.po-date.test.ts` (current month, past month, future month, with a fixed clock) |
| BR5 | `candidates.po-date.test.ts`, `candidates.merge-lock-order.test.ts` (a draft outside the new month is never taken) |
| BR6 | `po.detail-number.test.ts` (four block states), `amend.number.test.ts` (422 per state) |
| BR7 | `amend.number.routes.test.ts:103` (403 other category), 401 at `:93` |
| BR8 | `amend.number.test.ts` (new month takes the next number, old number retired) |
| BR9 | `amend.number.test.ts` (same month keeps the number) |
| BR10 | `amend.number.test.ts` (format, month, range, taken, parallel claim 409), `amend.number.routes.test.ts` (409 body) |
| BR11 | `po.detail-number.test.ts` (`retired_po_numbers`), `purchase-order.routes.test.ts` (AC23 200 by an old number, 404 other category) |
| BR12 | `amend.number.test.ts` (both sides of the AMENDED row, activity text), `amend.number.routes.test.ts` (blank reason 422) |
| BR13 | `amend.number.test.ts` (a moved free PO passes the active-PO check of the new month) |
| BR14 | `amend.number.routes.test.ts` (AC27/AB2 parallel version), `amend.number.test.ts` ("Tidak ada perubahan pada PO") |

Every BR of the module docs names at least one test (L007).

## 🟡 Should fix

1. **F1: `amend.service.ts:92-100` and `purchase-order.shared.ts:761-775`: a manual number at the top of the month band leaves the month without automatic numbers (S22, D13).**
   Risk: BR10 requires the month sequence to be at least `NNNN + 1` after a manual entry. `PurchaseOrderNumberSchema` accepts `PO-YYYYMM-9999`, so `raisePurchaseDocumentSequence` sets `next_value = 10000`. Every later automatic number of that month then fails the `nextValue > 9999` guard with 409 "Nomor dokumen bulan ini sudah melebihi batas (9999)". The effect holds until someone lowers the row by hand. Only a holder of an `amend` key can do it, and that holder can renumber a PO anyway, so this is not a privilege gain. It is an availability and integrity effect on the month's numbering [Likely: the path is read from the code and the guard is `incrementLockedSequence`; no request was sent to prove the 409].
   Proposed disposition: accept. BR10 mandates the floor, and a reserved band would contradict AC20/AC22. Give ARC the operational note: a manual number of 9999 ends automatic numbering for that month.
   Rejected alternative: clamp the floor at 9998. That would reissue a number after a manual 9999 entry and break BR10.

## Checked and accepted by design, not findings

- **Number allocation race (D12, T07).** `lockPurchaseDocumentSequences` inserts the row, then locks it `FOR UPDATE` in `period_key` order, so two parallel moves cannot take one number or deadlock on the pair. `takePurchaseDocumentNumber` increments with a `next_value` guard. The registry primary key is the last guard, and 23505 maps to 409 `PURCHASE_ORDER_NUMBER_TAKEN` (`amend.service.ts:28`, `:394`). Two tests hold the lock: `amend.number.test.ts:346` (two POs, two numbers) and `:363` (one manual number, one 409).
- **Stale write (BR14).** The `updateMany` keeps `where: { id, version }` and answers 409 on `count !== 1`. `amend.number.routes.test.ts:166` runs two parallel calls and asserts one 200 and one 409.
- **Detail exposure (S05).** `number_change_block` and `retired_po_numbers` read only the locked PO of the path (`po.service.ts:311`, `:344-346`). A viewer without an `amend` key sees the block text but cannot act on it; the PATCH repeats the permission check. No PII, hash, token, or internal flag is in the three new fields (BSEC004).
- **Integration scope (S05).** The new `OR` sits inside the existing category filter (`purchase-order.service.ts:132`), so a retired number of another category returns the same 404 body as an unknown number. `purchase-order.routes.test.ts` asserts the shared 404 shape. The v1 response shape is unchanged (H06).
- **SQL (D04, BSEC003).** Every new statement is a tagged template or `Prisma.sql`. The new `Prisma.empty` / `Prisma.sql` month filter in `suppliers.service.ts:31` binds both dates. `Prisma.raw` appears only for code constants (column lists and a CTE name) and predates this diff.
- **N+1 (D09).** The detail read adds two constant queries, never one per row. The amend path adds at most four constant queries. No `await` in a loop over rows was added.
- **Date rule on the server (S10, E03).** `po_date_rule` is computed from the stored allocations and the server clock. The client cannot widen the allowed range. Every writer runs `assertPurchaseOrderDateAllowed` (`po.service.ts:1504`, `:1905`; `approval.service.ts:69`, `:144`; `amend.service.ts:73`).
- **Error text (E04).** Every new message is domain text on a field path. No Prisma text, path, or stack reaches the client. `isNumberTakenError` rewrites only 23505 on `purchase_order_numbers_pkey` to 409.
- **Logs (S08).** The activity line carries the date and number change only (`amend.service.ts:468-469`). No secret or credential is logged.
- **Body size (H02).** The amend schema caps items at 200, charges at 20, terms at 20, and every string at 255 or 500. No upload and no file field.

## Rules marked N/A

| Rule area | Why |
|---|---|
| Jobs and integrations payloads (J04, J06, C04) | No worker, queue, or job payload changed. The integration change is a read of the same API. |
| Uploads, documents, S3 (S19) | No upload, download, or storage key in the diff. |
| Secrets, env, CORS (S04, S07) | No new variable, no secret, no CORS change. The diff adds no dependency, so `check:audit` stays with O7. |
| Credential storage (BSEC004) | No credential field, no auth flow change. |
| SSRF (S14) | No outbound request from user input. |
| Tenant isolation (S09) | The product has no tenant boundary (product context, open decision). |
| CSV, print, sheet (S15–S18) | No export, print, or sheet route in the diff. |

### Coverage (owasp.md)
- Idempotency: checked — the amend route stays a state- and version-guarded PATCH (`expected_version`); no new stock, money, or document POST; the manual-number claim is protected by the registry primary key and a 409 test.
- Race conditions: found — sequence rows locked `FOR UPDATE` in `period_key` order, the registry primary key as the last guard, `updateMany` on version; tests `amend.number.test.ts:346`, `:363`, `amend.number.routes.test.ts:166`.
- N+1: not found — two constant reads on the detail, four on the amend; no loop query.
- A01 Access control / API1 / API5 / API7: not found — route keys unchanged, `assertPurchaseOrderPermission` in the service, integration category filter outside the new `OR`, 401/403 tests.
- A02 Misconfiguration / API8: not found — no config, CORS, header, or env change.
- A03 Supply chain: n/a — no dependency added.
- A04 Cryptography: n/a — no crypto or token code.
- A05 Injection: not found — tagged templates or `Prisma.sql` only, zod-validated body, no hand-built SQL.
- A06 Insecure design / API6: found F1 (month numbering can be exhausted by an authorized manual entry); accepted, BR10-mandated.
- A07 Authentication / API2: not found — no auth change; 401 test on the amend route.
- A08 Data integrity: not found — totals and status stay server-computed; version guard; registry keeps every number once.
- A09 Logging and alerting: not found — the change is in the activity log; no secret in the message.
- A10 Exceptional conditions: not found — no hand-thrown 500, no Prisma text in the answer.
- API3 Object properties: not found — responses are mapped DTOs; the three new fields are additive and optional in the contract.
- API4 Resource consumption: found F1 (numbering availability), accepted; no unbounded list added (retired numbers grow one per amend of the same PO).
- API9 Inventory: not found — no new endpoint; routes documented in the module `api.md`.
- API10 Third-party APIs: n/a — no third-party call in the diff.

## Commands run

| Command | Result |
|---|---|
| `bun run --cwd apps/api test src/test/purchase src/test/integration src/test/forecast src/test/qc` | exit 0, 3661 pass, 0 fail, 234 files |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | exit 0, no output |
| `bun run --cwd apps/api check:conventions` (on `da1755198`) | exit 0, 0 error, 0 warn |
| `bun run --cwd packages/shared gate` (on `da1755198`) | exit 0, 1954 pass, 0 fail |
| `bun run --cwd apps/api test:migration` (on `123f5790d`) | exit 0, 410 pass, 3 skip, 0 fail |
