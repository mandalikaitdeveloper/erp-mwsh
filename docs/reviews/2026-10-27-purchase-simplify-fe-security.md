# Frontend security evidence — purchase simplify (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/purchase, apps/web/src/app/(application)/purchase, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/qc/incoming/use.incoming.ts (diff d8f8919b..HEAD)
Findings: none
Remediation: not needed
Re-review: not needed; see "Checked" and "Verify after merge" below.
Status: PASS

## Entry points reviewed

- `/purchase/po` list route: `beforeLoad` runs `requireAnyPurchaseOrderCapability(..., "read")`. A given `category` runs `requirePurchaseOrderCapability(..., category, "read")`. Without one, the route redirects to the first readable category.
- Redirect routes `purchase/{draft,po}/{fragrance,import,local}`: static `to: "/purchase/po"`, params copied from `search`. The target route validates them with `QueryPurchaseOrderSchema`. No user value reaches `to`.
- Category tabs list only categories the actor can read (`has(poPermission(c.value, "read"))`). The create button checks `purchaseCapabilityPermissions(category, "draft")`.
- `ReversalDialog` → `receipt.service.reverse` → `POST /purchase/po/receipts/:slug/reverse`. The `idempotency_key` is one `crypto.randomUUID()` per dialog open, and it resets when the dialog reopens.
- PO print (`po-print.ts`) and candidates print (`candidates-print.ts`): 19 `escapeHtml` calls on interpolated values. The status label goes through `purchaseOrderStatusLabel`. The label strings are static.

## Checked, no issue

- Authorization: route guard, `<Can>` or `has(...)`, and sidebar `perm:` exist for the changed screens. Keys come from `PERMISSIONS`. The sidebar "Pembelian" group and its leaves keep read keys.
- Tokens: no Web Storage use added. No `fetch` outside `apiFetch`.
- Redirects: no `next` value, no `window.location`. The added `navigate({ to })` calls use static paths.
- Rendering: no `dangerouslySetInnerHTML`, `eval`, or `new Function` added.
- Env: no `import.meta.env` use added.
- Integrity: no authority fields, totals, or status sent as authority. URL state holds only `category`, `status`, `search`, `supplier_slug`, `po_month`, `po_year`, `view`.
- Removed surface: the legacy receipt create (`receipt.service.create`, `useMutation` create) is removed. The discrepancy and docs routes are removed. This shrinks the attack surface.
- Double submit: the reversal key lifecycle follows FS10.
- Dependencies: `package.json` and `bun.lock` are unchanged in the diff, so `bun audit` is not required.

## Verify after merge (be track not merged here)

- The `/purchase/po` list feed uses `scope=draft` and infinite paging. After the merge, check the backend route requires the category read key for Draf and "Per Item" requests (BR2).
- The 403 vs empty-list behavior in `api.md` matches the UI split on the list route.
