# Backend security evidence — FG builder fragrance supplier link (be track)

Skill: backend-security-review
Scope: apps/api/src/modules/application/inventory/fg/builder, apps/api/src/modules/application/inventory/shared, apps/api/src/test/inventory/fg/builder
Tier: Bug, track `be`, branch `bugfix/fg-builder-fragrance-supplier`, diff `main..HEAD`.

Entry points reviewed: 1
- `POST /inventory/fg/builder` (`builder.controller.ts`, `requirePerm("inventory:fg:write")` unchanged). A supplier link by slug now needs `supplier:read` or `supplier:fragrance:read` at the controller, and the service checks the key per linked supplier inside the transaction (`assertSupplierLinkAccess` in `supplier-resolve.shared.ts`).

Findings: 1
- [MEDIUM] Inline supplier entries bypassed the per-supplier check. `getOrCreateSupplier` resolves an inline `supplier.name` to an existing row by normalized slug, so a `supplier:create` holder could link an existing fragrance supplier by typing its name. Disposition: fixed in the same branch. `linkedSupplierSlugs` now includes `normalizeSlug(entry.supplier.name)` for inline entries, so `assertSupplierLinkAccess` covers both link forms. Test: 403 for an inline name that resolves to a fragrance supplier with `supplier:read` + `supplier:create` only, no link row written.

Checked, no issue:
- Authorization: the old rule required `supplier:read` for every slug link, which also let a `supplier:read` holder link a fragrance supplier. The new per-supplier check closes that: a fragrance slug needs `supplier:fragrance:read`, a general slug needs `supplier:read`. Same polarity as `assertFragranceMaterialWrite` in `rm.service.ts`. Tests: 403 for a fragrance slug with `supplier:read` only, 201 with `supplier:fragrance:read` only, 403 for a general slug with `supplier:fragrance:read` only.
- Integrity: the check runs inside the same `$transaction` before any write, so a 403 leaves no FG, RM, or link row (asserted in the test). Unknown slugs still fail through `resolveSupplierBySlug` with a field path.
- Input: no new request field. `supplier_slug` stays validated by the shared schema.
- Information leak: the 403 message names no supplier. The query selects `is_fragrance` only.
- Raw SQL, N+1, jobs, uploads, secrets, logs: no change. One `findMany` with `slug IN (...)` per request.

Remediation: done, see finding 1.

Re-review: done on the fixed diff, no open finding. Builder route tests 20 passed, API gate green.

Status: PASS
