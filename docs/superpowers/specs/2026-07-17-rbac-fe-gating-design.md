# RBAC FE Gating — Design

Branch: `feature/rbac-fe-gating`

## Problem

An audit of the FE↔BE foundation (see chat/PR context) found FE already has
substantial RBAC scaffolding (`permissionsAtom`, `usePermissions()`, `<Can>`,
permission-driven sidebar), but two structural gaps remain:

1. **Route guard is dead code.** `apps/web/src/features/auth/require-permission.ts`
   exports `requirePermission()` but has zero call sites. A user with a valid
   session and zero permissions can navigate directly to any URL (e.g.
   `/warehouse`, `/user`) — the sidebar hides the link, but nothing stops direct
   entry at the route layer. Enforcement today rests entirely on sidebar hiding
   + component-level `<Can>` + the BE's own 403 after the page's data fetch runs.

2. **Permission catalog is a hand-maintained mirror**, not a shared source.
   `apps/web/src/shared/permissions.ts` duplicates `apps/api/src/lib/permissions.ts`
   by hand. A drift test (`permissions.drift.test.ts`) was built to catch
   divergence, but it compares against a stale path (`../api-erp-flamboyan`,
   assuming a sibling checkout) that predates this repo's monorepo merge — in
   the current layout `apps/api` lives inside this same repo, so the test's
   `existsSync` check fails and the check silently skips. The mirror can drift
   with no signal. This also violates the project's own established convention
   (`frontend-schema-dto`: BE↔FE contracts live in `@erp/shared`, no local
   mirror) — every other schema/DTO contract in this codebase already follows
   that pattern; the permission catalog is the one exception.

Two confirmed **non-issues**, explicitly out of scope:
- Sidebar items "Kurs Valuta" (`/master/exchange-rate`) and "Satuan UOM"
  (`/master/unit`) have no `perm` key. Confirmed intentional — BE's permission
  catalog has no read-gate for these master lookups at all (only
  `master:exchange_rate:refresh` exists, an action key, not a read key), and
  the corresponding BE routes have zero `requirePerm` by design. No FE change.
- 9 BE routes (`master/unit`, `master/fg-category`, `master/size`,
  `master/rm-category`, `master/master`, `me/*`) with no `requirePerm` — BE
  policy question, explicitly deferred, not part of this branch.

## Part A — Wire the route guard

Add a `beforeLoad` to every leaf route file whose sidebar entry declares a
`perm`, calling `requirePermission(context.store, <PermissionKey>)`. The
permission used matches exactly what the underlying BE route's `requirePerm`
already requires (traced file-by-file, not inferred) — see table below.
`requirePermission()` itself is unchanged: it already handles super-admin
bypass, SSR skip (best-effort by design), and redirect-to-`/` on denial.

| Route file | Perm |
|---|---|
| `warehouse/index.tsx` | `PERMISSIONS.warehouse.read` |
| `warehouse/$slug/index.tsx` | `PERMISSIONS.warehouse.read` |
| `outlet/index.tsx` | `PERMISSIONS.outlet.read` |
| `inventory/fg/index.tsx` | `PERMISSIONS.inventory.fgRead` |
| `inventory/fg/import/index.tsx` | `PERMISSIONS.inventory.fgRead` |
| `inventory/rm/index.tsx` | `PERMISSIONS.inventory.rmRead` |
| `inventory/rm/import/index.tsx` | `PERMISSIONS.inventory.rmRead` |
| `suppliers/index.tsx` | `PERMISSIONS.supplier.read` |
| `suppliers/import/index.tsx` | `PERMISSIONS.supplier.read` |
| `suppliers/fragrance/index.tsx` | `PERMISSIONS.supplier.fragranceRead` |
| `suppliers/fragrance/import/index.tsx` | `PERMISSIONS.supplier.fragranceRead` |
| `settings/index.tsx` | `SYSTEM_ADMIN_PERMS` (array) |
| `user/index.tsx` | `PERMISSIONS.user.read` |
| `activity-log/index.tsx` | `PERMISSIONS.activityLog.read` |

Untouched (confirmed no perm, intentional): `me/index.tsx`, `me/address/index.tsx`,
`master/unit/index.tsx`, `master/exchange-rate/index.tsx`, `/` (dashboard).

`SYSTEM_ADMIN_PERMS` is currently an unexported `const` in
`apps/web/src/components/layout/sidebar.config.ts`. Add `export` so
`settings/index.tsx` references the same array the sidebar already filters on
— one array, two consumers, no duplicated permission list.

Example diff shape (`warehouse/index.tsx`):
```ts
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/warehouse/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.read),
    validateSearch: (search) => QueryWarehouseSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(warehouseQueries.list(deps.search)),
    component: () => <WarehouseList />,
});
```

## Part B — Permission catalog moves to `@erp/shared`

**New file:** `packages/shared/src/rbac/permissions.ts`. Hand-authored once —
canonical nested catalog, each leaf `{ key, description }`, camelCase groups
(matches FE's existing style; verified zero BE blast radius since BE only ever
calls the exported functions below, never reads nested paths directly).
Everything else in the file is *derived*, not duplicated:

```ts
const CATALOG = {
  system: {
    divisionManage: { key: "system:division:manage", description: "Kelola divisi" },
    positionManage: { key: "system:position:manage", description: "Kelola posisi & permissions" },
    accountAssign: { key: "system:account:assign", description: "Assign posisi ke akun" },
  },
  master: {
    exchangeRateRefresh: { key: "master:exchange_rate:refresh", description: "Force refresh kurs dari Bank Indonesia" },
    userRead: { key: "master:user:read", description: "Lihat daftar user (thin selector untuk form)" },
  },
  activityLog: {
    read: { key: "activity_log:read", description: "Lihat log aktivitas" },
    clean: { key: "activity_log:clean", description: "Bersihkan / hapus log aktivitas" },
  },
  supplier: { /* read, create, update, delete, restore, fragranceRead, fragranceCreate, fragranceUpdate, fragranceDelete, fragranceRestore */ },
  inventory: { /* fgRead, fgWrite, fgDelete, fgForecastRead, fgForecastWrite, rmRead, rmWrite, rmDelete */ },
  warehouse: { /* read, create, update, delete, restore */ },
  outlet: { /* read, create, update, delete, restore */ },
  user: { /* read, create, update, delete */ },
} as const;

type Catalog = typeof CATALOG;

// Flat string-leaf view — what gating code (`<Can>`, sidebar, route guards) uses.
export const PERMISSIONS = /* derived: map each leaf to its `.key` string */;

export type PermissionKey = /* derived: union of every leaf's `.key` literal */;

export function getAllPermissions(): Array<{ key: string; description: string; module: string }> {
  return Object.entries(CATALOG).flatMap(([module, leaves]) =>
    Object.values(leaves).map((v) => ({ key: v.key, description: v.description, module })));
}

export function isValidPermissionKey(key: string): key is PermissionKey {
  return getAllPermissions().some((p) => p.key === key);
}

export function getAllPermissionKeys(): PermissionKey[] {
  return getAllPermissions().map((p) => p.key as PermissionKey);
}
```

All 30 permission entries are transcribed 1:1 from the current
`apps/api/src/lib/permissions.ts` (`_PERMISSIONS`) — same key strings, same
descriptions, only the group/leaf naming convention changes from
`SYSTEM.DIVISION_MANAGE` to `system.divisionManage`. The admin RBAC UI
(`permissions-dialog.tsx`) renders `module` through a CSS `uppercase` class, so
the casing change is not visible to users.

**`apps/api/src/lib/permissions.ts`** collapses to:
```ts
export * from "@erp/shared/rbac/permissions";
```
This is the same passthrough pattern already used by
`apps/api/.../inventory/fg/fg.schema.ts` (`export * from "@erp/shared/inventory/fg/fg.schema"`).
All 5 BE consumers (`permission.controller.ts`, `position.service.ts`,
`prisma/seed.ts`, `test/setup.ts`, `test/activity-log/permissions.test.ts`) keep
importing from `../lib/permissions.js` unchanged — zero call-site edits.

**`apps/web/src/shared/permissions.ts`** becomes a thin re-export plus the
FE-only pieces that don't belong in a BE-facing shared catalog:

```ts
import {
  PERMISSIONS as SHARED_PERMISSIONS,
  type PermissionKey as SharedPermissionKey,
  getAllPermissionKeys as getAllSharedPermissionKeys,
} from "@erp/shared/rbac/permissions";

/**
 * FE-only quarantine: keys the pre-flamboyan backend + not-yet-migrated
 * Inventory sidebar parent still gate on, but the current BE catalog no
 * longer defines (dropped in the flamboyan inventory rework). Delete once
 * that sidebar group migrates to inventory:fg:*/inventory:rm:*.
 */
const LEGACY_INVENTORY_KEYS = {
  view: "inventory:view",
  create: "inventory:create",
  update: "inventory:update",
  delete: "inventory:delete",
  forceDelete: "inventory:force_delete",
} as const;

export const PERMISSIONS = {
  ...SHARED_PERMISSIONS,
  inventory: { ...SHARED_PERMISSIONS.inventory, ...LEGACY_INVENTORY_KEYS },
} as const;

export type PermissionKey =
  | SharedPermissionKey
  | (typeof LEGACY_INVENTORY_KEYS)[keyof typeof LEGACY_INVENTORY_KEYS];

export function getAllPermissionKeys(): PermissionKey[] {
  return [...getAllSharedPermissionKeys(), ...Object.values(LEGACY_INVENTORY_KEYS)];
}

export const WILDCARD_PERMISSION = "*";
export const SUPER_ADMIN_ROLES: readonly string[] = ["developer"];
```

All 20 FE consumers (`sidebar.config.ts`, `can.tsx`, `use.permissions.ts`,
`require-permission.ts`, `auth.store.ts`, and 15 feature files) keep importing
from `@/shared/permissions` unchanged — zero call-site edits. This mirrors the
FE codebase's existing convention for shared schemas (a local file that
re-exports from `@erp/shared` and `.extend()`s with form/FE-only fields).

**Delete** `apps/web/src/test/shared/permissions.drift.test.ts` — with a single
physical catalog in `@erp/shared`, drift between FE and BE mirrors is no longer
possible by construction; the test has nothing left to guard.

## Part C — Global 403 (Forbidden) handling

Part A's route guard only protects page load. It doesn't catch: a permission
revoked mid-session (stale token still passes the client-side guard until
refresh), or an in-page action gated by a *different* permission than the
page's own read-gate (e.g. a write button on a page the user can read). Both
cases still reach BE, which already returns a consistent signal: `requirePerm`
throws `ForbiddenError` (`apps/api/src/lib/errors.ts`) → HTTP 403,
`code: "FORBIDDEN"`.

`apps/web/src/lib/api.ts` already solves an identical problem for a sibling
case — `requireActive` also throws 403/`FORBIDDEN` when an account is
suspended mid-session, distinguished only by its exact message
(`"Account is not active"`), handled via `handleInactive()` →
`authBridge.onAccountInactive()` → hard redirect + `?notice=inactive` banner on
`/login`. This part extends the same mechanism for the permission case instead
of inventing a new one.

**`apps/web/src/lib/api.ts`:**
- Add `onForbidden: () => void` to the `AuthBridge` interface.
- In both `apiFetch` and `apiFetchBlob`, immediately after the existing
  `handleInactive(res.status, message)` call:
  ```ts
  if (res.status === 403 && message !== ACCOUNT_INACTIVE_MESSAGE) {
    authBridge?.onForbidden()
  }
  ```

**`apps/web/src/features/auth/auth.bridge.ts`:**
```ts
onForbidden: () => {
  if (typeof window !== "undefined") window.location.assign("/?notice=forbidden");
},
```
No session clear — unlike `onAccountInactive`, the user is still validly
logged in, just lacks this one permission. Hard redirect (not TanStack
`router.navigate`/`throw redirect()`) for the same reason `onAccountInactive`
already needs one: this bridge callback runs outside router/React context.

**`apps/web/src/app/(application)/index.tsx` (dashboard):**
- Add `validateSearch: (search) => z.object({ notice: z.enum(["forbidden"]).optional() }).parse(search)`.
- On mount, if `notice === "forbidden"`: set `errorAtom` (via `useSetAtom`) with
  a generic message — "Anda tidak memiliki akses untuk halaman/aksi tersebut."
  Reuses the existing `ErrorToastProvider` (`components/providers/error.tsx`),
  already globally mounted and used by every mutation hook in the app for
  error toasts — no new toast component. Do **not** surface BE's raw message
  (e.g. `"Permission required: warehouse:read"`) — a user who lacks a
  permission shouldn't see the internal permission-key string.
- After showing, `navigate({ to: "/", search: {}, replace: true })` to strip
  the `notice` param so a refresh doesn't re-toast.

Why not route this through TanStack's `beforeLoad`/`throw redirect()` instead
of a hard `window.location.assign`: the trigger point (`apiFetch` inside
`lib/api.ts`) is deliberately dependency-free from `features/` and from the
router (per the file's own header comment) — it doesn't have a router instance
to call `navigate()` on, and can be invoked from a mutation's event handler,
not just a loader, where `throw redirect()` isn't valid. `onAccountInactive`
already established this constraint and its hard-redirect answer; `onForbidden`
follows the same answer rather than solving the same problem twice.

## Why not centralize the route-guard lookup (rejected alternative)

Considered: one generic `beforeLoad` in the `(application)` shell that looks up
`location.pathname` against `SIDEBAR_GROUPS` (reusing `isPathActive`) instead of
per-route explicit calls. Rejected — `isPathActive`/`BLOCKED_SUBMODULES` is
designed for cosmetic active-highlight matching, not a security gate; reusing
fuzzy nested/dynamic-segment matching for authorization is a correctness risk
(e.g. a route like `warehouse/$slug` could silently mismatch). Per-route
explicit calls are one line each, plainly auditable per file, and don't invent
new matching logic for a security-relevant decision.

## Testing

- `bun test` in `apps/web`: confirm the (now-working, not skipped)
  `sidebar.permissions.test.ts` still passes with the re-exported `PERMISSIONS`;
  confirm `permissions.drift.test.ts` is gone.
- `bun test` in `apps/api`: confirm `test/rbac/permission.route.test.ts`,
  `test/activity-log/permissions.test.ts`, and the fg/rm/supplier/warehouse/outlet
  route tests still pass unchanged (passthrough re-export, no behavior change).
- `bun test` in `packages/shared`: add a minimal sanity check in
  `packages/shared/src/index.test.ts` or a new `rbac/permissions.test.ts` —
  `getAllPermissions()` returns 39 entries, `isValidPermissionKey("warehouse:read")`
  is true, `isValidPermissionKey("not:a:real:key")` is false.
- Manual: log in as a role lacking `warehouse:read`, navigate directly to
  `/warehouse` — confirm redirect to `/`.
- Manual: with a valid session, call an endpoint the account lacks permission
  for (e.g. hit an action gated by a permission the page's own route guard
  doesn't check) — confirm hard redirect to `/?notice=forbidden` then a toast,
  and confirm the URL is clean (`/`) after the toast fires. Confirm a 403 from
  `requireActive` (inactive account) still goes through `onAccountInactive`,
  not `onForbidden` — the message-based discriminator must not regress.

## SOP Compliance

### Backend SOP (`apps/api/src/modules/**`)

No files under `apps/api/src/modules/**` are modified. The only BE-side change
is `apps/api/src/lib/permissions.ts` (a 1-line passthrough re-export) — outside
the SOP's scope, zero business logic touched.

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | N/A | No schema files changed |
| Mutation handler logActivity (R002) | N/A | No controller/mutation changed |
| ≥2 mutations → $transaction (R003) | N/A | No service logic changed |
| Single mutation try/catch (R007) | N/A | No service logic changed |
| ApiResponse not c.json (R004) | N/A | No controller changed |
| Route default export (R006) | N/A | No route changed |
| DB-isolation (D1) | N/A | No prisma access added |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | N/A | `src/lib/permissions.ts` unchanged in role (business-agnostic lib, no modules/** import either way) |
| Index design | N/A | No schema/DB change |
| Raw SQL safety | N/A | No SQL touched |
| HTTP status codes | N/A | No route/controller touched |
| Type safety — no any | Yes | New shared file and passthrough use no `any`; derived types only |
| Testing — unit + integration | Yes | Existing BE tests (permission.route, activity-log/permissions, fg/rm/supplier/warehouse/outlet routes) re-run unchanged to confirm the passthrough is behavior-preserving |
| Import pipeline | N/A | Not an import feature |
| Export CSV | N/A | Not an export feature |

### Frontend SOP (`apps/web/`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| No explicit any (F001) | Yes | No `any` introduced; `PermissionKey` stays a derived string-literal union |
| Mutation-hook naming (F002) | N/A | No `useMutation` hooks added |
| Component ≤400 lines (F003, advisory) | N/A | No component files changed |
| useMutation explicit generic (F004) | N/A | No mutations added |
| No schema mirror (F005, advisory) | Related, not literal | F005 governs Request/Response/Query/Param DTOs specifically; the permission catalog isn't one of those, but this design applies the identical principle (single source in `@erp/shared`, FE only `.extend()`s FE-only pieces) |
| No cross-feature .service.ts import (FS1) | N/A | No service files changed |
| Layer direction (FL1-FL3) | N/A | `shared/permissions.ts` is a cross-cutting util outside `features/**`, structurally unchanged |
| Leaf-prefix naming (FN1) | N/A | No new feature sub-module files |

## Files touched

**New:**
- `packages/shared/src/rbac/permissions.ts`

**Modified:**
- `apps/api/src/lib/permissions.ts` (collapse to passthrough)
- `apps/web/src/shared/permissions.ts` (re-export + legacy quarantine + FE-only constants)
- `apps/web/src/components/layout/sidebar.config.ts` (export `SYSTEM_ADMIN_PERMS`)
- 14 route files (Part A table above)
- `apps/web/src/lib/api.ts` (add `onForbidden` to `AuthBridge`, wire the 403 check)
- `apps/web/src/features/auth/auth.bridge.ts` (implement `onForbidden`)
- `apps/web/src/app/(application)/index.tsx` (`notice` search param + toast + URL cleanup)

**Deleted:**
- `apps/web/src/test/shared/permissions.drift.test.ts`

**New test (optional, small):**
- `packages/shared/src/rbac/permissions.test.ts`
