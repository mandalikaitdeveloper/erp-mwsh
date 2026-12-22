# Security review: be part of the back-merge of QC Incoming and the QC special test (T9)

Date: 2026-12-22
Branch: feature/qc-back-merge-incoming-special
Plan: docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md (task T9)
Position: BE (self-review; the builder reviews its own port, so the CODE review of another model family still runs)
Diff reviewed: `git diff 50e233fcc..HEAD -- apps/api/src packages/shared/src` (41 production files), with main's reviews of the same code as input:
`2026-12-21-qc-special-test-be-security.md`, `2026-12-21-qc-receive-quantity-difference-be-security.md`,
`2026-12-21-qc-receipt-batch-per-row-be-security.md`, `2026-12-21-qc-incoming-item-be-security.md`.

Scope: apps/api (qc/incoming receive, quantity difference, internal batch number and suggestion, supplier batch edit, special tests, decision posting; qc/internal goods-issue special test HOLD; qc/sampling-standard `POST /:slug/set-special-default`; qc/issue reverse; me/notification receive difference), packages/shared (BR4 names)
Skill: backend-security-review
Findings: none new from the port. Main's accepted low risks BE-SEC-01 and BE-SEC-02 of `2026-12-21-qc-special-test-be-security.md` carry over unchanged.
Remediation: none needed.
Re-review: this commit; `bun run check:security` runs at branch-finish on the merge base.
Status: PASS

## What the port changed (the review target)

Main's code passed its own security reviews. This review checks the lines the port changed:

| Port change | Check | Result |
|---|---|---|
| `loadPoItemNames` reads `items.name` through `purchase_order_items.item_id` (`internal/incoming-read.shared.ts`) | Tagged `$queryRaw` with a bound `::text[]` array (D04); one query per list, not per row (D09) | ok |
| `quantity-difference-notification.shared.ts` names the PO category read keys locally | Same keys as main's `PURCHASE_ORDER_PERMISSIONS[category].read` (`purchase:po:{fragrance,import,local}:read`); no cross-feature import (S1, ADR 0030) | ok |
| `LockedLot` → `LockedItemLot`, `lockLots` → `lockItemLots` | Same `FOR UPDATE` lock and include; lock order lot then item balance (D14); held-lock test `goods-issue.special-test.test.ts` | ok |
| Special test HOLD and destruction post to `item_stock_balances` / `item_stock_movements` | No `stock_movements` write (BR2); `STOCK_INSUFFICIENT` with no state change (AC3, AB3) | ok |
| `referenceOf` reads `delivery_note_qty` | Server-computed reference; the client sends no reference quantity (S10) | ok |
| AC24 answers `QC_ITEM_UNIT_QTY_INVALID` | Staging's `assertItemUnitQuantities` keeps the whole-number rule for FG items (S12) | ok |

## Routes reviewed

Routes reviewed: 4 new or changed, plus the sibling routes of `incoming.route.ts` and `sampling-standard.route.ts`.

| Route | Gate | Notes |
|---|---|---|
| `GET /qc/incoming/:slug/internal-batch-suggestion` (`incoming.route.ts:78`) | `requirePerm(qc.incomingReceive)`, `validate` param and query | Service checks the PO category receive key first (`incoming.service.ts:144`); missing Incoming → 404 |
| `PATCH /qc/incoming/:slug/supplier-batches` | existing key, now `ChangeSupplierBatchSchema` (`superRefine(validateQCSupplierBatchRequest)`, BR61) | idempotency key unchanged |
| `POST /qc/incoming/:slug/receive` | existing key; body loses `notes` (main) | idempotency key, `expected_version` |
| `POST /qc/sampling-standards/:slug/set-special-default` (`sampling-standard.route.ts:119`) | `requirePerm(samplingStandardPublish)`, body limit, `validate` | `logActivity` unless replayed (`sampling-standard.controller.ts:94`); idempotency key in the request schema |
| `GET /me/notifications` | S01 self-service | rows filtered by `required_keys` and the token account (BR32) |

## Checklist

- Authorization (S01, S05): every route above has its key before the handler; the actor comes from `c.get("user")`.
- SQL (D04, D05, D09, D10): no `$queryRawUnsafe`, `$executeRawUnsafe`, or `Prisma.raw` in added lines; no loop of awaits over rows.
- Input (H02, H03): every body through `validate("json", ...)`; no `c.req.json()`, no `z.coerce` in added lines.
- Data exposure (H04, E04): DTOs only; item names come from `items.name`; no new secret field.
- Configuration (S04, S07, S08): no new env value, no dependency change.
- Jobs (J04, J06): no new queue or worker.
- Organization scope (S09): no organization boundary added.
- Fraud and integrity (S10–S19, D12–D14): writes carry `idempotency_key` and `expected_version`; posted movements gain no update path; the migration triggers of `20261222090200` and `20261222090400` keep the I17–I21 and AB12 rules (migration tests T7).

## Coverage (owasp.md)

- Idempotency: checked; receive, supplier batch, decision, set special default, issue reverse keep the S11 key (main tests ported in T6).
- Race conditions: checked; special-test race test and the T5 held-lock test on the item ledger.
- N+1: checked; `loadPoItemNames` is one query per list.
- A01 Broken access control / API1 BOLA / API5 BFLA: checked; keys per route and PO category checks in the services.
- A02 Misconfiguration / API8: not found; no config change.
- A03 Supply chain: n/a; no dependency change.
- A04 Cryptographic failures: n/a; no crypto change.
- A05 Injection: not found; tagged SQL only.
- A06 Insecure design / API6 business flows: checked; BR2 item ledger only, AB12 triggers.
- A07 Authentication / API2: n/a; no auth change.
- A08 Integrity failures: checked; idempotency and `expected_version`.
- A09 Logging: checked; activity log on the new write, metadata only.
- A10 Exceptional conditions: checked; refusals map to 400/404/409/422 with no Prisma text.
- API3 Property level: checked; DTOs only.
- API4 Resource consumption / API7 SSRF / API9 Inventory / API10 Unsafe consumption: not found; no new list without `take`, no outbound call, no new public route, no third-party read.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST receive | ok (server reference, S10) | ok (key, S11) | ok (403) | ok (category, 404) | ok (FG whole number, 422) | ok (409 on state) | ok (existing upload checks) |
| PATCH supplier-batches | ok | ok (key) | ok | ok | n/a | ok (I15 closed-lot guard) | n/a |
| GET internal-batch-suggestion | n/a | n/a | ok (403) | ok (category) | n/a | n/a | n/a |
| POST set-special-default | ok | ok (key) | ok (publish key) | n/a | n/a | ok (archive guard) | n/a |
