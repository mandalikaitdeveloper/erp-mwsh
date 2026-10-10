# Candidate Work Order approval and correction in Purchase Candidates

Scope: apps/api (purchase/po/candidates service, controller, route; forecast/rm service and correction service refactored to transaction helpers; forecast/rm route and controller drop approve/correction; po.service permission map; migration 20261010130000), apps/web (features/purchase/po/candidates service, hooks, CandidateWorkOrderPanel, RmSupplierCompareDialog, candidates list; features/forecast/rm columns, dialogs, hooks, service with approve/correction removed; po-permissions), packages/shared (rbac/permissions.ts, purchase/po/candidates/candidates.schema.ts).
Skills: backend-security-review, frontend-security-review, rbac-permissions.
Review basis: working tree of feature/candidates-wo-approval against main (dd350fb6).

## Checklist results

Authorization (backend-security-review section 1, rbac-permissions Checklist B):
- New routes: `POST /purchase/po/candidates/{fragrance,general/local,general/import}/:rm_slug/work-order/approve` -> `requirePerm(PERMISSIONS.purchase.<category>CandidateApprove)`; `PUT .../:rm_slug/correction` -> `requirePerm(PERMISSIONS.purchase.<category>CandidateCorrection)`. Each of the six routes is gated explicitly; none inherits auth from the router.
- Service layer repeats the check (`assertCategoryPermission(category, "candidate-approve" | "candidate-correction", actor)` via `poService.assertPurchaseOrderPermission`), then proves bucket scope (`assertCandidateScope`, preferred supplier must match the bucket) inside the same transaction as the write. Cross-bucket requests return the generic 403 `Candidate access is not permitted` without reading or touching the Work Order (covered by route tests).
- Retired routes `PATCH /forecast/rm/workorder/approve` and `PUT /forecast/rm/correction/:rm_slug` are removed (404, covered by test); keys `forecast:rm:workorder-approve` / `workorder-correction` are removed from the CATALOG so they can no longer be granted. Migration maps existing holders to the matching Purchase keys for all three buckets then strips the retired keys (migration test).
- Frontend consumes the keys only through `poPermission(scope, "candidate-approve" | "candidate-correction")` inside `<Can>`; Forecast RM no longer renders Approve or the Koreksi column. FE gating is UX only; BE remains the boundary.
Input validation: approve and correction bodies are `.strict()` shared Zod schemas (bounded month/year, positive int ids, `expected_version` int, `Decimal18x2Schema` quantity, reason max 500); params use `ParamPurchaseRmCandidateSchema`. No direct `c.req.json()` reads.
Raw SQL: `assertCandidateScope` uses a `Prisma.sql` tagged template with bound `rmSlug`; the lock clause switches between two constant `Prisma.sql` fragments (no string interpolation). `approveWorkOrderWithClient` keeps its bound `FOR UPDATE` query.
Transactions/TOCTOU: scope check, RM row lock (`FOR UPDATE`, `is_others = false`), Work Order row lock and version check (`409 STALE_RM_WORK_ORDER`) run in one `prisma.$transaction`; correction uses the same RM lock plus its own optimistic version (`409 STALE_RM_CORRECTION`). History rows (`rm_work_order_changes`) are written in the same transaction as before. Candidate add-to-draft behaviour is unchanged (APPROVED + version re-checked inside the PO write transaction).
Data exposure: responses expose `approved_by` / `updated_by` actor emails, consistent with existing Work Order history. Bucket rows now include the correction for the row's RM/period only (same bucket filter as the row). No PO detail is loaded by the new endpoints.
Frontend: no token or Web Storage changes, no `dangerouslySetInnerHTML`, no redirects from user input, no new `VITE_*` vars. `rmSlug` is passed through `encodeURIComponent`; request bodies are Zod-parsed before `apiFetch` and responses after. Correction reason renders through React escaping. 409 responses surface a reload hint instead of raw server text.

Findings: 0 findings. Reviewed and accepted: approval remains possible by the same person who created the Work Order (agreed scope: no separation of duties for Work Orders); Purchase readers without the new keys see Work Order status and the current correction read-only.
Remediation: none required.
Re-review: re-read `candidates.service.ts` approveWorkOrder/saveCorrection flow (category permission -> transaction -> scope + exclusive RM lock -> Work Order/correction write) and the route file after adding the six routes; confirmed every route carries its own `requirePerm` and `validate` chain.
Status: PASS

Verification: apps/api `tsc --noEmit` exit 0; `bun test` on candidates, forecast RM routes/service, RBAC and migration suites 202 + 89 + 1 pass; packages/shared 597 pass; apps/web `tsc` exit 0, `test:logic` 1100 pass, candidates + forecast RM UI suites 125 pass.
