# PO amend price/currency — backend security evidence

Scope: apps/api — `apps/api/src/modules/application/purchase/po/amend/` (route, controller, service, utils, schema re-export), `po.route.ts` (amend mount, draft `currency` pick), `po.controller.ts` (legacy amend handler removed), `po.service.ts` (exported helpers, AMENDED audit parse, `supplier.currency` in detail, draft currency rules), and the matching tests under `apps/api/src/test/purchase/po/`.

Skill: backend-security-review (checklist §1–§6), branch `feature/po-amend-payment-invoice`, contract commit `2968be54`.

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization | `PATCH /:slug/amend` has `requireAnyPerm(order)` on the route **and** `assertPurchaseOrderPermission(actor, supplierCategory, "order")` in the service after locking the PO, so category scoping (fragrance/import/local) still applies. Draft create/replace keep their existing `write` gates. Detail keeps the `read` gate; `supplier.currency` is not sensitive. 401/403 coverage for amend stays in `po.routes.test.ts` (route matrix and `is_system: false` denied tokens). | Pass |
| §2 Database safety | Three raw statements in `amend.service.ts` use `Prisma.sql` tagged templates with `Prisma.join`; values only, no identifier interpolation, no `$queryRawUnsafe`. Row types are explicit. Item ids come from the locked DB rows, not the client. | Pass |
| §2 Master price write | `sync_master_price` updates only `supplier_materials` rows selected with `supplier_id = <locked PO supplier>` and `FOR UPDATE`; a client cannot target another supplier's price. Currency mismatch and unregistered material are rejected (422) before any write. | Pass |
| §3 Input validation | Route validates param and JSON with the strict shared `RequestPurchaseOrderAmendSchema` (unknown keys rejected, no coercion, bounded arrays: 200 items, 20 charges, 20 terms, 2-decimal money). `item_slug` must belong to the locked PO (422). | Pass |
| §3 Rate integrity | The client never supplies an exchange rate on amend; it only sends `expected_exchange_rate_history_id`, which the server compares against `resolveApprovalRate` (409 on mismatch). Draft rates remain client estimates, as before, and are replaced by the master snapshot at approval. | Pass |
| §4 Data exposure | Errors use existing `AppError` subclasses with business messages; no stack traces or DB messages. The AMENDED audit stores RM name and prices, which the PO `read` permission already exposes. | Pass |
| Concurrency | PO and supplier `FOR UPDATE` → items `FOR UPDATE` → supplier_materials `FOR UPDATE`, and a version-guarded `updateMany` (409). The amend vs pay race test shows exactly one winner. | Pass |
| §5 File upload / §6 Queue | Not applicable: no upload, import, or queue work in this scope. | N/A |

Findings: no blocking findings. One informational note: holders of the `order` permission can now update supplier master prices through `sync_master_price` on amend. This matches the existing draft behaviour, where `write` holders can do the same, and was approved as decision D10 in the spec. It does not widen access beyond purchase permissions on the same supplier category.

Remediation: none required.

Re-review: re-checked after Task 8 (draft currency, `28064f97`; purchase suite 409/409) and again after the whole-branch review fixes (`59bdef22`): candidate add-to-draft now filters drafts by the supplier currency using the validated `supplier_slug` (Prisma query, no raw SQL) and returns 409 if the draft currency changes between lookup and detail read. Candidates 51/51 and amend 32/32 pass. Re-checked after the Codex fixes (`7951355b`: an IDR equality check in the pure resolver and `currency` added to audit snapshots; no new input, query, or permission surface). Purchase suite 417/0.

Status: PASS
