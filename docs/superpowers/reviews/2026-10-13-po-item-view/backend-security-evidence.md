# Backend Review Evidence — PO Lifecycle Item View

Plan: `docs/superpowers/plans/2026-10-13-po-lifecycle-item-view.md` (Task 11)
Reviewed range: `f9848a4f..HEAD` (`apps/api`): `po.service.ts` (`buildPurchaseOrderListWhere`, `listLines`), `po.controller.ts` (`listLinesHandler`), `po.route.ts` (`GET /lines`), tests.
Reviewer: Claude Code (inline executor), skills `backend-security-review` + `backend-code-review`.

Scope: apps/api — `GET /purchase/po/lines` (read-only endpoint) and the shared PO list where-builder refactor.

## backend-security-review

| Check | Result | Evidence |
|---|---|---|
| Authorization per route | PASS | `poRoute.get("/lines", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderLineSchema, 400), listLinesHandler)`, registered before `/:slug`. Service narrows rows with `purchaseOrderCategoriesForAction(actor, "read")`; an unreadable category returns an empty page. Tests: 401 without token, 403 for `noPermToken` / `forecastOnlyToken` (`is_system: false`), empty page for FRAGRANCE with a LOCAL-only reader, service test "only returns readable categories". |
| Raw SQL | PASS | Single `$queryRaw` via `Prisma.sql`, with `IN (${Prisma.join(rows.map((row) => row.id))})`; IDs come from the DB, not user input. No dynamic identifiers. |
| Dynamic ORDER BY | PASS | `sort_by` / `sort_order` are `z.enum` in `QueryPurchaseOrderLineSchema`, mapped to a fixed Prisma `orderBy`. |
| Input validation | PASS | Strict query schema: `search` max 100, `take` ≤ 100, lifecycle-only `status`, unknown fields → 400 (route test "validates the strict lifecycle query"). |
| Sensitive data exposure | PASS | Response omits allocations, `manual_qty`/`manual_reason`, `override_reason`. Line prices are already visible to the same `read` permission on PO detail, so no escalation. Error handling unchanged (global handler). |
| File upload / queue / worker | N/A | No upload, queue, or worker changes. |

Findings: none blocking. One non-security observation: index usage for the new relation `OR` search could not be proven with `EXPLAIN`. The dev DB holds only 65 POs / 284 items / 19 receipt items (read-only count), where Postgres prefers seq scans. All predicates and sort keys have existing indexes (see plan ledger row 4).

Remediation: none required for security.

## backend-code-review

SOP gate: R001 (no `any`; explicit raw row type `PurchaseOrderLineReceiptRow`), R004 `sendSuccess`, R006 default export, validate middleware present, schema single-source (`@erp/shared`), R009 no coerce. R002/R003/R007 N/A (no mutations).

| # | Severity | Finding | Resolution |
|---|---|---|---|
| 1 | Suggestion | Spec §6 requires ordering tests "for every `sort_by`", but only `po_date` asc/desc was covered. | Added test "orders PO groups by every supported sort_by, nulls last for po_number" (`po_number` asc/desc with a null-number PO last, `total_amount` desc, `created_at` desc). The test passed at once because the behavior already existed; this closes coverage, not a new RED. |
| 2 | Nit (accepted) | `findMany` and `count` run in parallel without a shared snapshot, so concurrent writes could skew `total` or a continuation flag. | Same pattern as the existing `list`; impact is a transient display glitch on a read-only view. Accepted. |
| 3 | Nit (accepted) | `po.service.ts` grows to 3,787 lines. | Out of scope per spec §8; a split needs its own spec. |

Re-review: after the fix, `NODE_ENV=test bun test --serial --timeout 60000 src/test/purchase/po/po.lines.service.test.ts` → 8 pass / 0 fail. Route suite `po.routes.test.ts` → 63 pass / 0 fail (Task 5). Typecheck (`NODE_OPTIONS=--max-old-space-size=4096 bunx tsc --noEmit`) exit 0; `check:conventions` 0 error.

Status: PASS
