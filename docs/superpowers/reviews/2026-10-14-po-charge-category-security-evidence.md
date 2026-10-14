# Security evidence

Skills: backend-security-review, frontend-security-review
Scope: apps/api/src/modules/application/master/charge-category/**, apps/api/src/modules/application/master/master.route.ts, apps/api/src/modules/application/purchase/po/po.service.ts, apps/api/src/modules/application/purchase/po/amend/**, apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts, apps/api/prisma/migrations/20261014090000_purchase_charge_categories/**, apps/api/prisma/migrations/20261015090000_unit_price_four_decimals/**, packages/shared/src/lib/unit-price.ts and its consumers (RM, import, PO, amend, candidates, approval), apps/api/prisma/seed.ts, apps/web/src/features/master/charge-category/**, apps/web/src/app/(application)/master/charge-category/index.tsx, apps/web/src/features/purchase/po/**, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/components/layout/sidebar.config.ts (range 798e3cdc..f66728cc; re-reviewed for f66728cc..HEAD after the code-review fixes, the per-PO snapshot rule and the 4-decimal unit price)
Findings: none blocking. Informational: (1) PO charge validation distinguishes "Jenis biaya tidak ditemukan" from "Jenis biaya sudah nonaktif"; this only reveals master-data existence to users who already hold PO write permission and is accepted. (2) Using a category slug in a PO is governed by the PO write permission, not `master:charge_category:read`; the read key gates the picker list only, which matches spec §5.5.
Remediation: none
Re-review: completed after remediation

## Backend checklist

- Authorization: all 5 master routes declare `requirePerm` (`master:charge_category:read|create|update|delete`) explicitly; PO routes unchanged (existing `requireAnyPerm` per category).
- Database safety: new raw SQL is tagged-template only. `` $executeRaw`SELECT pg_advisory_xact_lock(hashtext(${CAPACITY_LOCK_NAMESPACE}))` `` binds a constant string. `` $queryRaw`SELECT id FROM purchase_charge_categories WHERE slug IN (${Prisma.join(slugs)}) FOR KEY SHARE` `` binds each slug as a parameter (slugs already Zod-validated, ≤100 chars). Amend/sync `VALUES` rows bind server-computed `Decimal.toFixed(4)` strings with explicit `::numeric` casts; no identifier is built from input. Category lookup uses Prisma `findMany({ slug: { in } })`.
- Input validation: `validate("query"|"param"|"json")` on every route; every unit price input goes through `UnitPriceSchema` (finite, 0–1e9, ≤4 decimals), so a 5th decimal is rejected instead of silently rounded by the column; `sortBy` is `z.enum(["name","created_at"])`; `id` via `zQueryNumber`; PUT body via `RequestChargeCategoryBaseSchema.partial()` plus the merged percent/type rule in the service (422).
- Sensitive data: master response exposes id, slug, name, treatment, billed_by, defaults, flags and timestamps only; validation details carry `path` + `message` only.
- Integrity: capacity check and writes serialized by a transaction-scoped advisory lock (create/update/remove); FK RESTRICT + in-transaction count block deleting a used category; a PO write holds `FOR KEY SHARE` on the categories it resolves, so a concurrent delete waits and ends in 409 (race test); a PO keeps its own charge snapshot, so a master edit cannot change an ORDERED PO; system row identity locked (409). Migration 20261015090000 widens precision and scale together (18,2 → 20,4), keeping the 16 integer digits so no stored value or valid price × rate can overflow (Codex C2, regression tests).
- File upload, queue/worker: not applicable (no change).

## Frontend checklist

- Authorization (rbac-permissions, FE layers): route `beforeLoad` → `requirePermission(master.chargeCategoryRead)`; create/edit/delete wrapped in `<Can>`; sidebar entry has `perm`; draft capability bundle requires the read key; matching BE `requirePerm` exists.
- Token storage: no `localStorage`/`sessionStorage` added in the range (re-checked to HEAD).
- Redirects: no navigation driven by user-controlled values.
- Rendering: no `dangerouslySetInnerHTML`; React text rendering for labels/names; print HTML escapes every user string (`escapeHtml(charge.label)`, `escapeHtml(charge.category.name)`).
- Client-trust: form Zod validation is UX only; mutation errors handled via `handleApiFormError` / `errorAtom`; server re-validates.
- Auth error contract and env: unchanged; no new `VITE_*` variables.

Status: PASS
