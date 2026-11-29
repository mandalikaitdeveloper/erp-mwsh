# Frontend security evidence — item purchase data (S2)

Skill: frontend-security-review (checkpoint after T12–T15, `docs/plans/2026-11-29-item-purchase-data.md`, diff `658f2c572..HEAD -- apps/web`)
Scope: apps/web/src/features/item, apps/web/src/features/suppliers, apps/web/src/features/inventory/rm, apps/web/src/test/item, apps/web/src/test/inventory/rm
Findings:
1. low — `apps/web/src/features/item/item-search.ts:20` (`supplier_slug` in the URL), FS11. The supplier slug comes from the supplier name (`apps/api/src/lib/get-or-create.ts:14`, `normalizeSlug(name)`). A supplier that is a person would show that name in the URL.
2. low — `apps/web/src/features/item/components/item-filter-row.tsx:51` (search text in the URL), FS11. The search placeholder now names supplier. A typed supplier name goes into the `search` URL parameter, as SKU and item name already do (FU06).
Remediation: Not fixed in this launch (`Outcome: checkpoint`). Finding 1: accepted as Low pending the user's decision. Proposed fix: send the supplier id instead of the slug in the URL. This needs a contract change in `packages/shared/src/item/item.schema.ts:140` and the backend filter. Finding 2: accepted as Low. The same URL state already holds SKU and name search. No code change is proposed.
Re-review: Checks run on the unchanged tree (no fix applied):
   (a) `git diff --name-only 658f2c572..HEAD -- apps/web/package.json bun.lock apps/web/.env.example` → empty. `bun audit` not run: no dependency changed.
   (b) `git diff 658f2c572..HEAD -- apps/web | grep '^+' | grep -E` for `console.`, `as any`, `: any`, `Record<string, any>`, `eval(`, `new Function`, `innerHTML`, `dangerously`, `localStorage`, `sessionStorage`, `import.meta`, `window.location`, `fetch(`, `Authorization`, `token`, `password` → no hit in production code. Test mocks only (`vi.mock("@tanstack/react-router")`).
   (c) `git grep` for `supplier:write`-style keys in the item module → none. Inline supplier create follows the documented RM rule (`docs/modules/item/purchase/README.md:32`).
   (d) Route guards, sidebar entries, and `app/` route files: unchanged in this diff. No new route.
   (e) Backend routes are not on this branch yet. Verify after merge: `PATCH /api/app/item/fg/plan-purchase` uses `requirePerm(PERMISSIONS.item.fgWrite)` on `feature/item-fg-purchase-be` (`apps/api/src/modules/application/item/fg/fg.route.ts`, planned). The list `supplier_slug` filter and search use the readable supplier kinds only (`feature/item-fg-purchase-be`, `item.shared.ts:149,161`). The list response drops unreadable rows (`item-supplier.shared.ts:60`).
   (f) `bun run check:security` runs after this commit. Its output is in the closing report.
Status: PASS

Section result: 1 Authorization — PASS. The bulk action "Rencanakan Pembelian" sits inside `selectedActions={canWrite && !isTrash && …}` (`item-list-screen.tsx:221,225`). The backend route check is verify after merge (Re-review e).
Section result: 2 Tokens and session — PASS. No Web Storage, no store write, no token in the diff.
Section result: 3 Transport and auth errors — PASS. The new `bulkPlanPurchase` uses `apiFetch` in `fg.service.ts`. No new `fetch`. The 401, 403, and 429 paths are unchanged.
Section result: 4 Env and bundle — PASS. No `VITE_*` value added. `apps/web/.env.example` unchanged.
Section result: 5 Rendering — PASS. Supplier names render as React text in `item-supplier-cell.tsx`, `item-supplier-card.tsx`, and `supplier-picker.tsx`. The refused SKU list renders as text in `item-mass-edit-sheet.tsx`. The print path uses the existing `renderCanonicalPrintHtml`, which escapes each cell.
Section result: 6 Redirects — PASS. No new `navigate` or `window.location` with a user value.
Section result: 7 Errors — PASS. The refusal reads `details.skus` through `itemHasSuppliersSkus`. Other errors show a generic message (`use.fg.ts`, `onError`). No `error.stack` in the UI.
Section result: 8 Client trust and integrity — PASS. `can_edit_suppliers` is UX only: the section is read-only and the body omits `suppliers` (`item-supplier-form.ts`, `toItemSupplierFields`). The item contract has no `idempotency_key` (`packages/shared/src/item`), so FS10 and FS12 do not apply. The bulk PATCH sets a value and uses `useSingleFlight`. Finding 1 and finding 2 cover the URL part of FS11.
Section result: 9 Uploads and downloads — PASS. No upload added. Report query adds `supplier_slug` and `plan_purchase` through the existing blob path.
Section result: 10 Dependencies — PASS. `package.json` and `bun.lock` unchanged.

## Report

Entry points reviewed: 6 (FG list bulk action → `useActionFgPlanPurchase` → `fgService.bulkPlanPurchase`; FG builder save → `useFormFgItem`; RM form save → `useFormRmItem`; supplier picker → `useReadableSupplierOptions`; list filters → `toItemQuery`; list print and CSV → `toItemReportQuery`).

### 🔴 Must fix
None.

### 🟡 Should fix
None open at High or Medium. Findings 1 and 2 are Low and accepted (see Findings).

### Coverage (owasp.md)
Not filled in this launch. See the closing report.

### ✅ Checked, no issue
- Authorization: bulk action inside `canWrite` (`item:fg:write`); edit controls only when `onEdit` is passed; the backend route check is verify after merge.
- Tokens: no Web Storage, no server-side store write.
- Integrity: no authority field in a request body; no idempotency key in the contract; no personal data in a route path.
- Rendering: no `dangerouslySetInnerHTML`; print cells escaped; supplier text rendered as React text.
- Dependencies: no change.
