# Security review: be track of plan c, QC special test required per item (#1028)

Date: 2026-12-22
Branch: feature/item-s12d-followups-be-1028
Plan: docs/plans/2026-12-22-qc-special-test-required.md (tasks T7, T8, T9)
Position: BE (self-review; the CODE review of another model family still runs)
Diff reviewed: `git diff ed3861075f..HEAD` (T7 `75ad61e3bf`, T8 `0e861cff8b`, caller fixes `8cdf4c8c05`, T9 `12f089acc3`)

Scope: apps/api (item create, update, bulk plan-purchase, activity log, report, retention, CSV import preview and worker, qc/incoming check save and detail read)
Skill: backend-security-review
Section result: two low findings (BE-SEC-01, BE-SEC-02) and one accepted note (BE-SEC-03). No high or medium finding.
Findings: BE-SEC-01 low (fixed for the bulk path, import path accepted); BE-SEC-02 low (fixed); BE-SEC-03 note (accepted as written). No open finding.
Remediation: fix commit 39dfb5ec64. BE-SEC-01: `bulkChangeItemPlanPurchase` returns `clearedSkus` from its locked read; `describeBulkPlanPurchase` writes "; cleared Wajib uji khusus on K" and names those SKUs (`fg.controller.ts` passes them). The CSV import path is accepted: it writes only a batch line, "Queued ${type} item import ${import_id} (mode ${mode})" (`apps/api/src/modules/application/item/import/import.controller.ts:34`), and no per-item field entry for any column, so a per-field entry for the flag would be the only one. BE-SEC-02: both `catch` blocks of `createItemWithOutcome` and `updateItemWithOutcome` map a violation of `items_special_test_required_purchasable_check` to the 422 `ITEM_SPECIAL_TEST_NOT_PURCHASABLE` of T7. `isPrismaCheckViolationOn` alone does not match a table CHECK: its message is `new row for relation "items" violates check constraint "<name>"` and does not start with the constraint name, so `isSpecialTestCheckViolation` also reads that text (probed with a real 23514 error in the test). Tests: two cases in `item-special-test-required.test.ts`, RED in `/tmp/item-s12d-followups/be-1028/sec_red.txt`, GREEN 16 pass.
Re-review: `bun run check:security -- --base ed3861075f --head HEAD` gave "security-quality: PASS (21 changed files, 1 security scope(s))" after the fix commit 39dfb5ec64; gate and typecheck exit 0; `src/test/item src/test/qc` 2621 pass, 1 fail (be-736 take case only).
Status: PASS

## Routes reviewed

No route is added or changed. The writers reach the flag through existing routes, all gated before this change:
`POST /item/rm`, `PUT /item/rm/:id` (`item:rm:write`), `POST /item/fg`, `PUT /item/fg/:id` (`item:fg:write`),
`PATCH /item/fg/plan-purchase`, `/item/{fg,rm}/import/*`, `/item/{fg,rm}/report/csv`, `GET /qc/incoming/:slug`
(`qc:incoming:read`), `POST /qc/incoming/:slug/decisions` (`qc:incoming:decide`). Abuse case AB3 (a QC-only token on the item
update) is a 403 test in `item-special-test-required.test.ts`.

## Findings

### BE-SEC-01 (low, S14, BR3): a flag cleared by the bulk action or by CSV import leaves no log entry

`PATCH /item/fg/plan-purchase` turning the setting off now also writes `special_test_required = false`
(`fg/fg-plan-purchase.service.ts`). Its activity text is only "Set Rencanakan Pembelian off on N FG items". The CSV import
does the same through the CASE in `bulk.upsert.ts`, and its log is "Queued item import". The form edit is fine: `describeItemUpdate`
diffs the response and logs `special_test_required true -> false`. README BR3 asks a log entry for a flag change.
Risk: a flag can disappear with no record of who cleared it; a QC audit cannot explain why a lot lost its mandatory test.
Fix: return the SKUs whose flag was true before the statement from the locked read (add the column to the `SELECT` of
`bulkChangeItemPlanPurchase`), and append "; cleared Wajib uji khusus on K items" to `describeBulkPlanPurchase`. For the import, add
a `special_test_cleared` count to the result and the final activity line, or accept the gap and record it in the module docs.

### BE-SEC-02 (low, E03, D13): the CHECK `items_special_test_required_purchasable_check` has no error mapping

Every writer in the diff keeps the invariant in code (item create and update, bulk off, import CASE and row error). The CHECK is
the last guard (AB2). A writer added later, or a race that this review missed, would reach it and answer 500, as `createItemWithOutcome` and
`updateItemWithOutcome` map only the preferred-supplier CHECK and the unit conversion key.
Risk: an unhandled 500 and a Prisma message in the log instead of 422; no data risk.
Fix: in both `catch` blocks of `item.service.ts` add
`if (isPrismaCheckViolationOn(error, "items_special_test_required_purchasable_check")) throw specialTestNotPurchasable();`.

### BE-SEC-03 (note, accepted, D14): the QC rule reads the flag without a lock on the item row

`planDecision` reads `items.special_test_required` after the lot lock, without `FOR UPDATE` on the item. An item edit that commits
between that read and the decision insert applies to the next check only. README BR9 defines the flag as read at save time, and the
lot lock stays the single serialisation point (plan N4). A lock on the item row would add an order (lot, then item) that the item
edit path (item, then supplier and recipe rows) does not use. No change proposed.

## Checks the review was asked to focus on

| Focus | Result |
|---|---|
| S10: the flag is derived by the server | The request holds only the boolean. `resolveSpecialTestRequired` decides the stored value from the type and the final `plan_purchase`; a form that turns the setting off clears the flag whatever the body says (test AC3, second case). |
| Item service cannot store a value the CHECK refuses | RM: any value. FG with the final setting on: the requested or stored value. FG with the final setting off: `false`, or 422 `ITEM_SPECIAL_TEST_NOT_PURCHASABLE` when the body asks `true` and the stored setting was already off. The stored flag and setting are read under the item row lock. Tests: five FG cases in `item-special-test-required.test.ts`. |
| Bulk action | One `updateMany`; the flag goes to `false` in the same statement when the setting turns off; rows are locked in id order first (unchanged). |
| Import CASE | Insert: `CASE WHEN type = 'FG' AND NOT COALESCE(plan_purchase, false) THEN false ELSE COALESCE(flag, false)`. Update: the same with `COALESCE(t.plan_purchase, i.plan_purchase)`, the row's own resolved setting (plan N2). A mixed batch passes the CHECK (test N2). The preview and the worker both call `purchaseRowError`, so `Ya` on an FG row whose setting is off after the row is a row error in both. `needsStored` includes the `Ya` rows, so the worker reads the stored setting under the item locks. |
| QC rule under the existing lot lock (N4) | The read sits in `planDecision`, after `lockDecidableLot` and the replay read. It runs only for a check save (`result` is set) on a first sample with an APPLICABLE plan and no `special_tests`. The final-decision call passes `{}` and is unchanged. Explicit `special_tests: []` counts as none. No new lock and no new lock order. |
| 422 leaks no data | Fixed Indonesian messages (two texts) and the path `decision_items.0.special_tests`. No SKU, item name, version, or user data. The import row error is one fixed text with no cell echo. |
| Log content | `describeItemUpdate` writes the field name and `true`/`false`. No secret, no user text. |
| Bypass attempts | A first check with result RELEASED, HOLD, or RECHECK needs a test. REJECT_LOT only follows a HOLD and rejects the lot. A follow-up that reuses the first sample is allowed because the first check already held the tests (BR7). `special_tests: []` is refused. |
| Detail read | `special_test_required` comes from the same query (`include item`), no N+1 (D09). The value is not sensitive; the read keeps `qc:incoming:read` and the category scope. |
| SQL | Tagged templates only; no `Prisma.raw`, no `Unsafe`; arrays bound with `::boolean[]`. No loop of awaits (D09). |
| Report and retention | Report writes `Ya`/`Tidak`; the CSV cell is a fixed word, no formula risk (S18). Retention copies the column in the same `INSERT ... SELECT`. |

## Coverage (owasp.md)

- Idempotency: not found; no new posting endpoint. The check save keeps its `idempotency_key`; the new refusal runs before any write.
- Race conditions: checked; item edit keeps its row lock, QC rule runs under the lot lock (BE-SEC-03).
- N+1: not found; one include on the detail read, one `findUnique` per check save.
- A01 Broken access control / API1 BOLA / API5 BFLA: checked; no route change; AB3 returns 403.
- A02 Misconfiguration / API8: not found; no config change.
- A03 Supply chain / A08 Integrity failures: not found; no dependency change.
- A04 Cryptographic failures: n/a; no crypto change.
- A05 Injection: checked; tagged SQL, CSV cell is a fixed word.
- A06 Insecure design / API6: checked; the CHECK and the service agree (BE-SEC-02 for the error mapping).
- A07 Authentication failures / API2: n/a; no auth change.
- A09 Logging failures: found BE-SEC-01.
- A10 Exceptional conditions / API4 resource consumption: checked; no new unbounded read.
- API3 object property level: checked; the flag is a plain boolean in the response, writable only with the write keys.
- API7 SSRF / API9 inventory / API10 unsafe consumption: n/a; no outbound call, no new route.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `PUT /item/rm/:id`, `PUT /item/fg/:id` | ok (server derives, AB2 422) | ok (`version` check) | ok (403, AB3) | n/a | n/a | n/a | n/a |
| `PATCH /item/fg/plan-purchase` | ok | ok (idempotent update) | ok | n/a | n/a | n/a | n/a |
| `POST /item/{fg,rm}/import/*` | ok (row error, CASE) | ok (owner cache, lock) | ok | n/a | n/a | n/a | ok (cell is `Ya`/`Tidak` only) |
| `POST /qc/incoming/:slug/decisions` | ok (AB1 refused, 422) | ok (idempotency key unchanged) | ok | ok | n/a | n/a | n/a |

## Verification of this launch

- `NODE_OPTIONS=--max-old-space-size=6144 bun run --cwd apps/api gate`: exit 0.
- `bun run check:parity`: exit 0.
- Wide test run (`src/test/item src/test/qc src/test/purchase`): exit 1, 4437 pass, 2 fail. Both fail on `take=101` (the paged list
  `take` 1-500 contract of #736, plan b): `item/fg/routes.test.ts` "take above 100" and `purchase/tracking/tracking.routes.test.ts`
  "400 for ... bad paging". They go green when track be-736 merges; neither touches the flag.

Re-review (BR-S1-F1 fix, commit 2656beb4d4): `bun run check:security -- --base ed3861075f --head HEAD` gave "security-quality: PASS (23 changed files, 1 security scope(s))"; gate exit 0; `src/test/lib src/test/item` 1434 pass, 1 fail (the same be-736 take case, "answers 422 for a take above 100").

Re-review (QA fix Q6 `21cf105a6`): one test case only, no production code. `bun run check:security -- --base ed3861075f --head HEAD` on `68dc12f927` gave "security-quality: PASS (175 changed files, 2 security scope(s))".
