# Frontend security evidence — warehouse-access-scope

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse, apps/web/src/features/rbac, apps/web/src/features/auth, apps/web/src/components/layout, apps/web/src/app/(application)/warehouse (diff 30477494e..HEAD, tasks T13–T16)
Findings: 1. `apps/web/src/app/(application)/warehouse/$slug/index.tsx:16` — low, FS01. The detail guard passes for any Warehouse key (`orScoped: WAREHOUSE_READ_BASE`), not only for the key of this Warehouse. `ui.md` → Screens says "`warehouse:read:<slug>` of this Warehouse". Impact: a Role of Warehouse A opens the detail shell of Warehouse B. The backend answers 404 (BR4), the page shows "Gudang tidak ditemukan", and no data leaks. UX only.
Remediation: Finding 1 applied in `5d2b77540`. `requirePermission` has a new option `orScopedKey: () => string`, built lazily. The guard passes when the user holds that exact key and redirects when the builder throws for a bad slug. The detail `beforeLoad` uses `orScopedKey: () => buildWarehouseReadKey(params.slug)` and no longer uses `orScoped`. The list route keeps `orScoped`. Tests in `src/test/auth/require-permission.test.ts`: redirect for the key of another Warehouse, pass for this Warehouse, pass for `warehouse:read`, pass for a super admin, redirect (not a builder error) for a slug the builder refuses. Verify after merge: the BE routes listed below.
Re-review: after `5d2b77540`. Failing run first: `bun run --cwd apps/web test:logic src/test/auth/require-permission.test.ts` → 1 failed, 16 passed (the exact-key case redirected). After the fix: 17 passed. `bun run --cwd apps/web typecheck:heap` → exit 0. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → 0 convention errors, arch 10 passed, tsc clean, 3041 logic tests passed. `bun run --cwd apps/web test:ui src/test/warehouse src/test/rbac` → 44 passed. `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → `verify-greps: no hit (6a-6i, 1225 added line(s))`. `bun run check:parity` → 0 error, 1 warn (the BE route of `features/warehouse/stock` arrives with the be track, plan N4).
Status: PASS

## Frontend Security Review — warehouse access scope (fe track)

Entry points reviewed: 6

- Sidebar "Gudang" (`sidebar.config.ts`, `use.navigation.ts`): `perm: warehouse:read` plus `orScoped` → `usePermissions().hasScoped`. Navigation only; no request.
- `/warehouse` list route: `requirePermission(..., { orScoped })` → `GET /api/app/warehouse`. BE `requirePerm` with the scoped option: verify after merge (T7, T8).
- `/warehouse/$slug` detail route → `GET /api/app/warehouse/:slug`: guard passes for `warehouse:read` or the exact key of this Warehouse. BE 404 for a Warehouse outside the scope: verify after merge (T8).
- Stok section (`stock-section.tsx` → `useWarehouseStock` → `stock.service.ts`) → `GET /api/app/warehouse/:slug/stock`. Gated by `<Can perm={PERMISSIONS.warehouse.stockRead}>` and by `skipToken` without the key. BE `requirePerm(warehouse:stock:read)` plus scope check: verify after merge (T9).
- Role permission editor (`permissions-dialog.tsx`, `permission-selection.ts`, `permission-scopes.ts`) → `PUT /api/app/rbac/roles/:id/permissions`. `canDelegatePermission` is UX only. The BE delegation rule (BR15) refuses on save: verify after merge (T10).
- `holdsScopedKey` / `requirePermission` parse keys with `parseScopedKey` from `@erp/shared`. No local copy of the key pattern.

### 🟡 Should fix
1. **`apps/web/src/app/(application)/warehouse/$slug/index.tsx:16` — guard accepts the key of another Warehouse (FS01)** — fixed in `5d2b77540`.
   Risk: UX only. A Warehouse-scoped Role sees the detail shell and then the not-found state of another Warehouse. Fix: exact-key option as in Remediation.

### Coverage (owasp.md)
- Idempotency: n/a: the section is read only; the Role save keeps its existing key lifecycle (no new mutation).
- Race conditions: n/a: no new write. The Role save and Warehouse delete race is a backend concern (plan N2, T10).
- N+1: not found: one stock request per tab, filter, or page change; no request in a loop or per row.
- A01 Access control / API1 / API5 / API7: found and fixed: Finding 1 (UX layer, `5d2b77540`). Not found otherwise: the UI gates (`requirePermission`, `<Can>`, sidebar `orScoped`) are UX only, and every API call needs the BE `requirePerm` (verify after merge). The super-admin bypass stays in `isSuperAdminAtom` (`hasScoped` reads `isSuperAdmin`).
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
- Authorization: list guard, detail guard (exact key of this Warehouse), Stok `<Can>`, sidebar `orScoped`; keys from `PERMISSIONS`; no raw key string except through `@erp/shared` helpers.
- Tokens: no Web Storage, no server-side store writes, no token in a query key (the key holds the account id, as in `outlet-stock`).
- Integrity: no authority fields in requests; no personal data in URLs (item type, period, search, paging, sort only).
- Rendering: no `dangerouslySetInnerHTML`, `eval`, `window.location`, or `import.meta.env` in the diff.
- Dependencies: no change, so `bun audit` is not needed.

## Revision 2026-11-21

Scope: apps/web/src/features/warehouse/components, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/features/rbac/role (diff 88ee3f92a..HEAD, tasks T35–T36)
Findings: 1. `apps/web/src/features/rbac/role/use.permission-editor.ts` (`setWarehouseAccess`) — low, FS01 and FS09 (client trust, UX layer). A change of Cakupan to "Tidak ada akses" removes `warehouse:read` without the BR4 confirm that `toggleKey` shows. Another key that needs `warehouse:read` (for example `purchase:po:local:write`) stays selected, and the save sends it. The backend does not check key prerequisites (no `permission-dependencies` import in `apps/api/src`), so the Role saves with a key it cannot use. No privilege gain: the Role holds fewer Warehouse keys, not more. Fixed in `52e89506b`.
Remediation: Finding 1 applied in `52e89506b`. `setWarehouseAccess` now calls `applyWarehouseAccessWithDependents` (`permission-selection.ts`), which runs `clearWithDependents` for each removed key. A change that removes `warehouse:read` while another selected key needs it (Cakupan "Tidak ada akses", or "Gudang tertentu" with no Warehouse) sets `pendingClear` and a pending choice. `confirmClear` applies the choice and clears the dependents. `cancelClear` keeps the previous choice and keys. "Gudang tertentu" with a Warehouse and a Level change need no confirm (BR14).
Re-review: Entry points checked: (1) list and detail master actions (`index.tsx`, `detail.tsx`) hide on `warehouse:read` plus the action key through `<Can allOf>` and `hasAll`; the backend refusal (T31, AC7, AC9, AC29) is "verify after merge". (2) panel "Gudang" (`warehouse-access-panel.tsx`, `use.permission-editor.ts`) builds keys only through `@erp/shared/rbac/warehouse-access`; the save sends the key list only, no total, status, or owner; the BR17 422 stays a backend guard (T32, AC31, "verify after merge"). (3) Keys, descriptions, and slugs render as React text; no `dangerouslySetInnerHTML`, no Web Storage, no `import.meta.env`, no redirect or token code in the diff; no dependency change, so `bun audit` is not needed. Commands: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (373 files, 3056 tests); `bun run --cwd apps/web test:ui src/test/rbac src/test/warehouse` → exit 0 (68 tests); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → `verify-greps: no hit (6a-6i, 1955 added line(s))`; `bun run check:parity` → exit 0, 0 error, 0 warn. After `52e89506b`. Failing run first: `bun run --cwd apps/web test:logic src/test/rbac/use.permission-editor.test.tsx` → 3 failed, 26 passed (no confirm for "Tidak ada akses", "Gudang tertentu" without a Warehouse, and their confirm). After the fix: 29 passed. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (373 files, 3061 tests). `bun run --cwd apps/web test:ui src/test/rbac src/test/warehouse` → exit 0 (68 tests). `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → `verify-greps: no hit (6a-6i, 2054 added line(s))`. `bun run check:parity` → exit 0, 0 error, 0 warn.
Status: PASS
