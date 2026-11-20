# Frontend security evidence — warehouse-access-scope

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse, apps/web/src/features/rbac, apps/web/src/features/auth, apps/web/src/components/layout, apps/web/src/app/(application)/warehouse (diff 30477494e..HEAD, tasks T13–T16)
Findings: 1. `apps/web/src/app/(application)/warehouse/$slug/index.tsx:16` — low, FS01. The detail guard passes for any Warehouse key (`orScoped: WAREHOUSE_READ_BASE`), not only for the key of this Warehouse. `ui.md` → Screens says "`warehouse:read:<slug>` of this Warehouse". Impact: a Role of Warehouse A opens the detail shell of Warehouse B. The backend answers 404 (BR4), the page shows "Gudang tidak ditemukan", and no data leaks. UX only.
Remediation: proposed, not applied (this launch fixes nothing). Add an option to `requirePermission` that takes the exact scoped key (`orScopedKey: buildWarehouseReadKey(params.slug)` from `@erp/shared/rbac/scoped-keys`), and use it in the detail `beforeLoad`. Keep `orScoped` for the list route. Add a logic test in `src/test/auth/require-permission.test.ts`: the guard throws for the key of another Warehouse and passes for the key of this one. Verify after merge: the BE routes below.
Re-review: not run (checkpoint). Evidence of this review: `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → `verify-greps: no hit (6a-6i, 1167 added line(s))`; `bun run --cwd apps/web typecheck:heap` → exit 0 at T16; the rbac, warehouse, auth, and layout tests pass.
Status: OPEN — checkpoint, 1 low finding with a proposed fix. The continuation launch applies it and sets PASS.

## Frontend Security Review — warehouse access scope (fe track)

Entry points reviewed: 6

- Sidebar "Gudang" (`sidebar.config.ts`, `use.navigation.ts`): `perm: warehouse:read` plus `orScoped` → `usePermissions().hasScoped`. Navigation only; no request.
- `/warehouse` list route: `requirePermission(..., { orScoped })` → `GET /api/app/warehouse`. BE `requirePerm` with the scoped option: verify after merge (T7, T8).
- `/warehouse/$slug` detail route → `GET /api/app/warehouse/:slug`: guard as in Finding 1. BE 404 for a Warehouse outside the scope: verify after merge (T8).
- Stok section (`stock-section.tsx` → `useWarehouseStock` → `stock.service.ts`) → `GET /api/app/warehouse/:slug/stock`. Gated by `<Can perm={PERMISSIONS.warehouse.stockRead}>` and by `skipToken` without the key. BE `requirePerm(warehouse:stock:read)` plus scope check: verify after merge (T9).
- Role permission editor (`permissions-dialog.tsx`, `permission-selection.ts`, `permission-scopes.ts`) → `PUT /api/app/rbac/roles/:id/permissions`. `canDelegatePermission` is UX only. The BE delegation rule (BR15) refuses on save: verify after merge (T10).
- `holdsScopedKey` / `requirePermission` parse keys with `parseScopedKey` from `@erp/shared`. No local copy of the key pattern.

### 🟡 Should fix
1. **`apps/web/src/app/(application)/warehouse/$slug/index.tsx:16` — guard accepts the key of another Warehouse (FS01)**
   Risk: UX only. A Warehouse-scoped Role sees the detail shell and then the not-found state of another Warehouse. Fix: exact-key option as in Remediation.

### Coverage (owasp.md)
- Idempotency: n/a: the section is read only; the Role save keeps its existing key lifecycle (no new mutation).
- Race conditions: n/a: no new write. The Role save and Warehouse delete race is a backend concern (plan N2, T10).
- N+1: not found: one stock request per tab, filter, or page change; no request in a loop or per row.
- A01 Access control / API1 / API5 / API7: found: Finding 1 (UX layer). Not found otherwise: the UI gates (`requirePermission`, `<Can>`, sidebar `orScoped`) are UX only, and every API call needs the BE `requirePerm` (verify after merge). The super-admin bypass stays in `isSuperAdminAtom` (`hasScoped` reads `isSuperAdmin`).
- A02 Misconfiguration / API8: n/a: no env var, header, or config change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token or crypto code touched.
- A05 Injection: not found: no `dangerouslySetInnerHTML`; `slug` goes through `encodeURIComponent` in `stock.service.ts`; item names and codes render as React text; `search` is a filter in the URL (max 100 characters, shared schema).
- A06 Insecure design / API6: not found: the section has no action. The editor keeps BR14 (no `warehouse:read` added) as a UX rule; the BE validates the final key list.
- A07 Authentication / API2: n/a: no session, token, or redirect code touched.
- A08 Data integrity: not found: the client sends no total, status, or owner as an authority. The Role save sends the key list only.
- A09 Logging and alerting: n/a: no logging added.
- A10 Exceptional conditions: not found: the Stok section shows a generic message on error and the server message only for 429 (`ApiClientError.message`); no stack is rendered. A response that fails the shared schema becomes `ApiClientError(502)`.
- API3 Object properties: not found: the response is parsed with `ResponseWarehouseStockSchema`; the table shows only its fields.
- API4 Resource consumption: not found: page size is 25 and the shared schema limits it to 100; search is debounced into the URL (`useDebouncedUrlInput`); `staleTime` 30 s. The BE 429 is shown to the user.
- API9 Inventory: not found: one new endpoint, `GET /api/app/warehouse/:slug/stock`, listed in `api.md`; its route arrives with the be track (plan N4).
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: list guard, detail guard (Finding 1 aside), Stok `<Can>`, sidebar `orScoped`; keys from `PERMISSIONS`; no raw key string except through `@erp/shared` helpers.
- Tokens: no Web Storage, no server-side store writes, no token in a query key (the key holds the account id, as in `outlet-stock`).
- Integrity: no authority fields in requests; no personal data in URLs (item type, period, search, paging, sort only).
- Rendering: no `dangerouslySetInnerHTML`, `eval`, `window.location`, or `import.meta.env` in the diff.
- Dependencies: no change, so `bun audit` is not needed.
