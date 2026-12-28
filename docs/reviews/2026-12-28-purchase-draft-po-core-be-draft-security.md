# Security Review — Draft PO core, be-draft track (T19–T21)

Scope: apps/api/src/modules/application/purchase/po/po.service.ts (draft core: empty lines, line Priority, history rows, T19 and T20), apps/api/src/modules/application/purchase/po/po.route.ts, apps/api/src/modules/application/purchase/po/po.controller.ts, apps/api/src/modules/application/purchase/po/po.schema.ts (strict draft requests, T21), apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts (Add To PO keeps the manual Priority), apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts (DRAFT_GENERATED history row)
Skill: backend-security-review
Findings: 1 low, 0 must fix (F1 below); fixed
Remediation: F1 fixed in commit 3a8f3bad16, with one RED-first test in `po.draft-history.test.ts`.
Re-review: bun run check:security -- --base 1cec274f52 --head HEAD → security-quality: PASS (17 changed files, 1 security scope(s)); output in the Check output section
Status: PASS

## Backend Security Review — be-draft (apps/api)

Routes reviewed: 3 changed (`POST /`, `PUT /:slug`, `PATCH /:slug/financials` through the shared handlers). Permission keys: unchanged (`requireAnyPerm(...writePermissions)` stays on each route; the service checks the supplier category before any allocation answer). No migration, no queue, no dependency, no new route.

### 🔴 Must fix
None.

### 🟡 Should fix
1. **FIXED in 3a8f3bad16** — **po.service.ts `replaceDraft` — `change_reason` bound only at the route (S26, D03)**
   Risk: the history column is `VarChar(500)`. A direct service caller with a longer reason would meet a database error (500), and the transaction would roll back. The route schema already answers 400, so no client can reach it today: Low.
   Fix: the service refuses a reason above 500 characters with 400 on `change_reason`, before the transaction. Test: `po.draft-history.test.ts` (RED before the fix, GREEN after).

### Coverage (owasp.md)
- A01 Access control / API1 / API5: not found — the three routes keep `requireAnyPerm`. The service checks the supplier category (`assertPurchaseOrderPermission`) before the allocation gate and before the Priority check, so a refused actor learns nothing about a WO or its Priority (S05). The new `PO_LINE_PRIORITY_LOCKED` 409 comes after both.
- A04 Injection / SQL: not found — one new raw write path, none: `writeManualPriorities` and the history writes use Prisma calls scoped by `po_id`. The identity filter (`OR` of item and unit) is bound by Prisma.
- A06 Insecure design / mass assignment (API3, S10): not found — see "Accepted keys" below. The server derives the source, every total, every Priority, the PO number, the history type, the history actor, and the version. A client value for any of them is refused (400) or never read.
- Idempotency / replay: not found — `POST /` keeps the existing key claim (`createManualDraft`); the history row is written inside the draft transaction, so a replay writes no second row (tested). `PUT` and `PATCH` use `expected_version`; a resend gets 409 and no second row.
- Race conditions: not found — the replace reads the previous state after the PO row lock and the version check, and writes the row in the same transaction. A held-lock test shows a replace that waits on the lock gets 409 `STALE_PURCHASE_ORDER_VERSION` (L381). A failed create or replace leaves no history row (tested with a late throw).
- N+1 / API4 resource consumption: not found — one snapshot query per save (one per chunk of 1000 POs for the approve), one `createMany` for the approve rows, two `updateMany` for the Priorities. The approve statement-count test stays equal for 2 and 12 lines (D09).
- A08 Data integrity: not found — a draft line stores 0 only for an empty quantity or price, and the submit gate still refuses it (`items`). `manual_priority` is stored for a line without an allocation only; a line with an allocation keeps null, and a different Priority gives 409. `sync_master_price` with an empty or 0 price gives 400 at the schema and at the service, so the master price never changes (AB9).
- A09 Logging: not found — each write calls `logActivity` (create, replace, financials). The activity text holds the PO slug only. The history row holds the closed list of keys (data.md), no token and no password.
- API3 Object properties: see below. History `before` and `after` hold only closed-list keys; the history read (T25) is outside this track.
- A02, A03, A05, A07, API8, API9, API10: n/a — no config, dependency, auth, outbound call, or new endpoint.

### Accepted keys and strips (T21)
The strict draft schemas answer 400 for `source`, `before`, `after`, `type`, `created_by`, `actor`, `status`, `version`, and any other unknown top-level key (AB1, AB10, tested for create and replace).

Five keys stay accepted and are ignored, because a deployed web build or an existing test sends them (H06):

| Key | Where | Why the server never reads it |
|---|---|---|
| `destination_warehouse_slug` | create, replace | Deprecated since receipt flow BR7 (plan N5). The service has no read of `body.destination_warehouse_slug`; an old PO keeps its stored destination. |
| `idempotency_key` | replace only | The replace is guarded by `expected_version` (D12). The handler never passes it to the service; no key row is written (test in `po-draft-idempotency.routes.test.ts`). |
| `total_amount`, `supplier_payable_amount` | create, replace | Computed by the server from the lines and charges (S10). Never read from the body; tested in `po.discount.routes.test.ts` (AB2) and `po.draft-core.routes.test.ts`. |
| `po_number` | create, replace | A save never assigns a number (BR8). Never read from the body; tested in `po.draft-core.routes.test.ts` and `amend.number.routes.test.ts` (AB5). |

A grep of `po.service.ts` finds no `body.po_number`, `body.total_amount`, `body.supplier_payable_amount`, `body.destination_warehouse_slug`, or `body.idempotency_key` read in the draft functions. One side effect: the create idempotency hash covers these keys, so a replay with a different forged `total_amount` and the same key gives 409 `IDEMPOTENCY_CONFLICT`. This is safe (a refusal, no write).

Unknown keys in a line row are removed by the shared line schema (not strict, owned by `packages/shared` and locked after the contract SHA). A forged `manual_priority`, `source`, or `po_item_id` on a line never reaches the service; the stored Priority comes from `priority` only (test: stored `NON_PRIORITY`). Risk: Low and unchanged from the old line schema. A strict line schema is a contract change for a later PU.

### History write integrity (T20)
- `DRAFT_CREATED`: written in the create transaction with `before = { version: 0 }` and the non-empty values of the new draft. The actor is the token email passed by the controller; the type is chosen by the service (a client cannot send it).
- `DRAFT_UPDATED`: written by the replace and the financials PATCH after the version-guarded update, only when a closed-list value changed. `reason` is `change_reason` (route: control characters removed, at most 500; service: at most 500, F1) or null. The row has no `po_item_id` (the CHECK of T6).
- `DRAFT_GENERATED`: written by the Recommendation approve in the approve transaction, one row per created PO, with the system actor, `after.approver` (email and name of the Manager SC from the token), `after.unit_label`, and `after.recommendation_sign_off_id`. A merged PO lists every unit label and links the first unit.
- A failed save writes no row; a save with no change writes no row; `PENDING_APPROVAL` is refused before any row (AB6).
- Add To PO (legacy) writes `DRAFT_CREATED` or `DRAFT_UPDATED` through the same service calls, and keeps the stored manual Priority through its merge (tested; the replace stores a missing Priority as `NON_PRIORITY`).

### Change-row cleanup (test fallout of T20)
Every draft write now creates a `purchase_order_changes` row, and the FK to the PO is Restrict. The production draft delete already deletes the change rows after it copies them to the deletion audit (`deleted-draft.service.ts`), so no production path breaks. Test cleanups that delete POs directly needed one `purchaseOrderChange.deleteMany` line each: `sign-off.fixtures.ts`, `prodev-source.fixture.ts`, `buckets.routes.test.ts`, `po.replace-recommendation.test.ts` (T20 commit 3f22ba4dcb), and `po.detail-extras.test.ts` (T21 commit 94982730eb). No assertion changed and no test was removed. Two existing tests counted every change row of a PO (`po.flag-off-publish.test.ts` `changeTypes`, `po-approval-policy-race.test.ts` `changes`); their reads now skip the `DRAFT_*` types, so they still prove the submit and approve rows only (T22 commit after this review).

### ✅ Checked, no issue
- Authorization: the three routes keep their guards; the 401 and 403 tests exist for create and replace (`po.draft-core.routes.test.ts`).
- Fraud and integrity: the server computes totals, source, Priority, status, and version; the client sends none of them as authority.
- Tests: no assertion weakened; `po.draft-core.service.test.ts`, `po.draft-history.test.ts`, `po.draft-core.routes.test.ts` are new; existing files only gained cases or one cleanup line.

### Abuse-case walk

| Case | Result |
|---|---|
| 1 tamper: `source`, `before`, `after`, `type`, an actor, `status`, `version` | 400 (strict schema) |
| 1 tamper: `total_amount`, `po_number`, `supplier_payable_amount` | accepted and dropped; the stored values come from the server |
| 1 tamper: a Priority on a WO line | 409 `PO_LINE_PRIORITY_LOCKED`, nothing changes (AC34) |
| 1 tamper: `sync_master_price` with an empty price | 400 on `items.N.unit_price`, the master price stays (AB9) |
| 2 repeat: the same create key | the first draft, no second row; another body gives 409 |
| 2 repeat: a resend of a replace | 409 `STALE_PURCHASE_ORDER_VERSION`, no second row |
| 3 low-priv: a read-only token | 403, no PO written |
| 4 other scope: a supplier of another category | 403 before any WO or Priority answer (S05) |
| 5 amount: empty or 0 quantity and price | stored 0; the submit gate refuses them (`items`) |
| 6 posted record: a replace on `PENDING_APPROVAL` | 422, no history row (AB6) |
| 7 file or CSV | n/a |

## Check output

```
$ bun run check:security -- --base 1cec274f52 --head HEAD
$ bun scripts/check-security-quality.ts --base "1cec274f52" --head HEAD
security-quality: PASS (17 changed files, 1 security scope(s))
```

Run from the repo root on the commit that added this file (exit 0).
