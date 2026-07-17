# RBAC FE Gating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the two structural RBAC gaps found in the FE↔BE audit — a dead route guard and a hand-mirrored permission catalog — and add a global 403 (Forbidden) safety net, without changing any BE business logic or touching `apps/api/src/modules/**`.

**Architecture:** (B) Move the permission catalog into `packages/shared/src/rbac/permissions.ts` as the single physical source; both `apps/api/src/lib/permissions.ts` and `apps/web/src/shared/permissions.ts` become thin re-exports (BE's is a bare passthrough matching an existing precedent; FE's also folds in FE-only quarantine/bypass constants, matching the existing schema-mirror convention). (A) Wire the already-existing but uncalled `requirePermission()` into 14 route files' `beforeLoad`, one line each, matching exactly what the corresponding BE route already enforces. (C) Extend the existing `AuthBridge` 403-handling pattern (already used for inactive-account) with a sibling `onForbidden` case for permission-denied 403s, redirecting to `/?notice=forbidden` and showing a toast via the existing `errorAtom`/`ErrorToastProvider`.

**Tech Stack:** TanStack Start (React 19) + TanStack Router/Query, Zod, Jotai, Hono + Prisma (BE, untouched), Bun (`bun:test` in `packages/shared`/`apps/api`, Vitest in `apps/web`), Turborepo monorepo (`packages/shared` workspace consumed by both `apps/api` and `apps/web` via `@erp/shared`).

## Global Constraints

- No files under `apps/api/src/modules/**` change — this branch is out of Backend SOP scope entirely (per the spec's SOP Compliance section, every backend row is N/A).
- Zero call-site edits for existing consumers of the permission catalog: all 5 BE files (`permission.controller.ts`, `position.service.ts`, `prisma/seed.ts`, `test/setup.ts`, `test/activity-log/permissions.test.ts`) and all 20 FE files keep importing from their current paths (`../lib/permissions.js` / `@/shared/permissions`) unchanged.
- Every permission key used in Part A must match the exact string the corresponding BE route already enforces via `requirePerm(...)` — never invent a new key.
- No `any` types (Frontend SOP F001).
- Run `bun test` (and `bun run typecheck` where applicable) after every task before committing — each task must leave the repo in a green state.
- Do not touch: `master/unit/index.tsx`, `master/exchange-rate/index.tsx`, `me/index.tsx`, `me/address/index.tsx`, dashboard's existing KPI content — confirmed intentionally ungated.

---

## Task 1: Canonical permission catalog in `packages/shared`

**Files:**
- Create: `packages/shared/src/rbac/permissions.ts`
- Test: `packages/shared/src/rbac/permissions.test.ts`

**Interfaces:**
- Produces: `PERMISSIONS` (nested object, every leaf a plain permission-key string, e.g. `PERMISSIONS.warehouse.read === "warehouse:read"`), `PermissionKey` (union type of every leaf key literal), `getAllPermissions(): Array<{key,description,module}>`, `isValidPermissionKey(key: string): key is PermissionKey`, `getAllPermissionKeys(): PermissionKey[]`. All of Task 2 and Task 3 import these by name from `@erp/shared/rbac/permissions`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/shared/src/rbac/permissions.test.ts
import { test, expect } from "bun:test";
import { PERMISSIONS, getAllPermissions, isValidPermissionKey, getAllPermissionKeys } from "./permissions.ts";

test("getAllPermissions returns every catalog entry with key/description/module", () => {
  const all = getAllPermissions();
  expect(all.length).toBe(39);
  expect(all).toContainEqual({
    key: "warehouse:read",
    description: "Lihat data gudang",
    module: "warehouse",
  });
});

test("PERMISSIONS exposes flat string leaves matching the catalog keys", () => {
  expect(PERMISSIONS.warehouse.read).toBe("warehouse:read");
  expect(PERMISSIONS.supplier.fragranceRead).toBe("supplier:fragrance:read");
  expect(PERMISSIONS.inventory.fgRead).toBe("inventory:fg:read");
  expect(PERMISSIONS.system.positionManage).toBe("system:position:manage");
});

test("isValidPermissionKey accepts real keys and rejects unknown ones", () => {
  expect(isValidPermissionKey("warehouse:read")).toBe(true);
  expect(isValidPermissionKey("activity_log:clean")).toBe(true);
  expect(isValidPermissionKey("not:a:real:key")).toBe(false);
});

test("getAllPermissionKeys returns exactly 39 keys with no duplicates", () => {
  const keys = getAllPermissionKeys();
  expect(keys.length).toBe(39);
  expect(new Set(keys).size).toBe(39);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts`
Expected: FAIL — `Cannot find module './permissions.ts'` (file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

```ts
// packages/shared/src/rbac/permissions.ts

/**
 * Canonical permission catalog — single physical source for both BE and FE.
 * apps/api/src/lib/permissions.ts and apps/web/src/shared/permissions.ts both
 * re-export from here; neither hand-maintains its own copy.
 */
const CATALOG = {
  system: {
    divisionManage: { key: "system:division:manage", description: "Kelola divisi" },
    positionManage: { key: "system:position:manage", description: "Kelola posisi & permissions" },
    accountAssign: { key: "system:account:assign", description: "Assign posisi ke akun" },
  },
  master: {
    exchangeRateRefresh: {
      key: "master:exchange_rate:refresh",
      description: "Force refresh kurs dari Bank Indonesia",
    },
    userRead: {
      key: "master:user:read",
      description: "Lihat daftar user (thin selector untuk form)",
    },
  },
  activityLog: {
    read: { key: "activity_log:read", description: "Lihat log aktivitas" },
    clean: { key: "activity_log:clean", description: "Bersihkan / hapus log aktivitas" },
  },
  supplier: {
    read: { key: "supplier:read", description: "Lihat data supplier" },
    create: { key: "supplier:create", description: "Tambah supplier baru" },
    update: { key: "supplier:update", description: "Edit data supplier" },
    delete: { key: "supplier:delete", description: "Hapus/soft-delete supplier" },
    restore: { key: "supplier:restore", description: "Restore supplier dari trash" },
    fragranceRead: { key: "supplier:fragrance:read", description: "Lihat data supplier fragrance" },
    fragranceCreate: { key: "supplier:fragrance:create", description: "Tambah supplier fragrance" },
    fragranceUpdate: { key: "supplier:fragrance:update", description: "Edit supplier fragrance" },
    fragranceDelete: { key: "supplier:fragrance:delete", description: "Hapus supplier fragrance" },
    fragranceRestore: {
      key: "supplier:fragrance:restore",
      description: "Restore supplier fragrance dari trash",
    },
  },
  inventory: {
    fgRead: { key: "inventory:fg:read", description: "Lihat data Finish Good" },
    fgWrite: { key: "inventory:fg:write", description: "Tambah/edit Finish Good" },
    fgDelete: { key: "inventory:fg:delete", description: "Hapus/restore Finish Good" },
    fgForecastRead: { key: "inventory:fg-forecast:read", description: "Lihat parameter forecast FG" },
    fgForecastWrite: { key: "inventory:fg-forecast:write", description: "Edit parameter forecast FG" },
    rmRead: { key: "inventory:rm:read", description: "Lihat data Raw Material" },
    rmWrite: { key: "inventory:rm:write", description: "Tambah/edit Raw Material" },
    rmDelete: { key: "inventory:rm:delete", description: "Hapus/restore Raw Material" },
  },
  warehouse: {
    read: { key: "warehouse:read", description: "Lihat data gudang" },
    create: { key: "warehouse:create", description: "Tambah gudang" },
    update: { key: "warehouse:update", description: "Edit gudang" },
    delete: { key: "warehouse:delete", description: "Soft-delete / clean gudang" },
    restore: { key: "warehouse:restore", description: "Restore gudang dari trash" },
  },
  outlet: {
    read: { key: "outlet:read", description: "Lihat data outlet" },
    create: { key: "outlet:create", description: "Tambah outlet" },
    update: { key: "outlet:update", description: "Edit outlet" },
    delete: { key: "outlet:delete", description: "Soft-delete / clean outlet" },
    restore: { key: "outlet:restore", description: "Restore outlet dari trash" },
  },
  user: {
    read: { key: "user:read", description: "Lihat daftar & detail user" },
    create: { key: "user:create", description: "Tambah user baru" },
    update: {
      key: "user:update",
      description: "Edit profil, posisi, status, reset password, suspend user",
    },
    delete: { key: "user:delete", description: "Hapus permanen user" },
  },
} as const;

type Catalog = typeof CATALOG;

type FlattenGroup<G> = { [L in keyof G]: G[L] extends { key: infer K } ? K : never };
type Flatten<C> = { [M in keyof C]: FlattenGroup<C[M]> };

function flattenCatalog<C extends Record<string, Record<string, { key: string }>>>(
  catalog: C,
): Flatten<C> {
  return Object.fromEntries(
    Object.entries(catalog).map(([group, leaves]) => [
      group,
      Object.fromEntries(Object.entries(leaves).map(([leaf, v]) => [leaf, (v as { key: string }).key])),
    ]),
  ) as Flatten<C>;
}

/** Flat string-leaf view — what gating code (`<Can>`, sidebar, route guards) uses. */
export const PERMISSIONS: Flatten<Catalog> = flattenCatalog(CATALOG);

/** Union of every leaf's `.key` literal. */
export type PermissionKey = {
  [M in keyof Catalog]: {
    [L in keyof Catalog[M]]: Catalog[M][L] extends { key: infer K } ? K : never;
  }[keyof Catalog[M]];
}[keyof Catalog];

export function getAllPermissions(): Array<{ key: string; description: string; module: string }> {
  return Object.entries(CATALOG).flatMap(([module, leaves]) =>
    Object.values(leaves).map((v) => ({ key: v.key, description: v.description, module })),
  );
}

export function isValidPermissionKey(key: string): key is PermissionKey {
  return getAllPermissions().some((p) => p.key === key);
}

export function getAllPermissionKeys(): PermissionKey[] {
  return getAllPermissions().map((p) => p.key as PermissionKey);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Typecheck the package**

Run: `cd packages/shared && bun run typecheck`
Expected: no errors. If the mapped types in `Flatten`/`PermissionKey` fail to infer, the most common fix is ensuring `CATALOG` keeps its `as const` assertion and that `flattenCatalog`'s generic constraint stays a plain (non-`readonly`) `Record` — TS structurally allows the `as const` literal to satisfy it on read.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "feat(shared): add canonical permission catalog"
```

---

## Task 2: BE passthrough to the shared catalog

**Files:**
- Modify: `apps/api/src/lib/permissions.ts` (currently ~80 lines, the full hand-written catalog — collapses to 2 lines)

**Interfaces:**
- Consumes: `getAllPermissions`, `isValidPermissionKey`, `PermissionKey` from `@erp/shared/rbac/permissions` (Task 1).
- Produces: same 3 names, re-exported, for the existing 5 BE consumers (`permission.controller.ts`, `position.service.ts`, `prisma/seed.ts`, `test/setup.ts`, `test/activity-log/permissions.test.ts`) — none of them change.

- [ ] **Step 1: Replace the file contents**

```ts
// src/lib/permissions.ts
export * from "@erp/shared/rbac/permissions";
```

(Same passthrough pattern as `apps/api/src/modules/application/inventory/fg/fg.schema.ts`.)

- [ ] **Step 2: Run the existing BE tests that exercise this file**

Run: `cd apps/api && bun test src/test/activity-log/permissions.test.ts src/test/rbac/permission.route.test.ts src/test/rbac/position.route.test.ts`
Expected: PASS, unchanged — these tests call `isValidPermissionKey`/`getAllPermissions` through the same import path, now resolving through the passthrough.

- [ ] **Step 3: Run the full BE test suite to catch anything relying on removed internals**

Run: `cd apps/api && bun test`
Expected: PASS. If `prisma/seed.ts` (which also imports `getAllPermissions` from this file) is exercised by any seed-dependent test, confirm it still runs; the function signature is unchanged so this should be a no-op.

- [ ] **Step 4: Typecheck**

Run: `cd apps/api && bun run typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/lib/permissions.ts
git commit -m "refactor(api): permissions lib re-exports from @erp/shared"
```

---

## Task 3: FE shim + delete the stale drift test

**Files:**
- Modify: `apps/web/src/shared/permissions.ts` (currently the full hand-written mirror — collapses to a re-export + FE-only quarantine/bypass constants)
- Delete: `apps/web/src/test/shared/permissions.drift.test.ts`

**Interfaces:**
- Consumes: `PERMISSIONS`, `PermissionKey`, `getAllPermissionKeys` from `@erp/shared/rbac/permissions` (Task 1).
- Produces: `PERMISSIONS`, `PermissionKey`, `getAllPermissionKeys`, `WILDCARD_PERMISSION`, `SUPER_ADMIN_ROLES` — same 5 names the 20 existing FE consumers already import from `@/shared/permissions`; none of those files change.

- [ ] **Step 1: Replace the file contents**

```ts
// apps/web/src/shared/permissions.ts

/**
 * Re-exports the canonical permission catalog from @erp/shared, plus FE-only
 * pieces that don't belong in a BE-facing shared catalog: a quarantine for
 * keys the current BE catalog no longer defines but the not-yet-migrated
 * Inventory sidebar parent still gates on, and the super-admin bypass
 * constants (session-interpretation, not catalog data).
 */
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

/** Wildcard perm — if a token ever carries it, the user passes every check. */
export const WILDCARD_PERMISSION = "*";

/**
 * Role/position slugs that bypass all permission checks. BE seeds a
 * `developer` position (`is_system`, full permissions); treat it as
 * super-admin so a dev account can never lock itself out of the admin UI.
 */
export const SUPER_ADMIN_ROLES: readonly string[] = ["developer"];
```

- [ ] **Step 2: Delete the now-obsolete drift test**

```bash
rm apps/web/src/test/shared/permissions.drift.test.ts
```

- [ ] **Step 3: Run FE tests that exercise the permission catalog**

Run: `cd apps/web && bun run test -- src/test/layout/sidebar.permissions.test.ts`
Expected: PASS, unchanged — `sidebar.config.ts` still imports `PERMISSIONS`/`PermissionKey` from `@/shared/permissions`, now resolving through the re-export.

- [ ] **Step 4: Run the full FE test suite**

Run: `cd apps/web && bun run test`
Expected: PASS. This is the widest-blast-radius step in the whole plan (20 consumer files) — if anything regresses, it will surface here.

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: no errors — in particular, `sidebar.config.ts`'s `perm: PERMISSIONS.inventory.view` (the legacy quarantine usage) must still type-check.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/shared/permissions.ts
git rm apps/web/src/test/shared/permissions.drift.test.ts
git commit -m "refactor(web): permissions mirror re-exports from @erp/shared, drop stale drift test"
```

---

## Task 4: Unit test coverage for `requirePermission` (currently untested dead code)

**Files:**
- Test: `apps/web/src/test/auth/require-permission.test.ts`

No production code changes in this task — `require-permission.ts` already exists and is correct (per the spec's audit); it has zero test coverage today because it has zero call sites. Add coverage now, before wiring it live in Task 5, so a mistake in Task 5's per-route permission mapping is caught by the guard function's own tests plus the route wiring, not just manual QA.

**Interfaces:**
- Consumes: `requirePermission(store, keys, options?)` from `@/features/auth/require-permission` (existing), `currentUserAtom` from `@/features/auth/auth.store` (existing), `PERMISSIONS` from `@/shared/permissions` (Task 3).

- [ ] **Step 1: Write the test**

```ts
// apps/web/src/test/auth/require-permission.test.ts
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";
import { requirePermission } from "@/features/auth/require-permission";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import type { AuthUser } from "@/features/auth/auth.schema";

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "u1",
    email: "a@b.com",
    status: "ACTIVE",
    role: "STAFF",
    permissions: [],
    profile: { first_name: "Mika", last_name: null, photo: null },
    ...overrides,
  };
}

describe("requirePermission", () => {
  it("does nothing when no user is loaded yet (bootstrap race)", () => {
    const store = createStore();
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });

  it("passes when the user holds the required permission", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.warehouse.read] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });

  it("passes when the user holds at least one of an array of required permissions", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.supplier.fragranceRead] }));
    expect(() =>
      requirePermission(store, [PERMISSIONS.supplier.read, PERMISSIONS.supplier.fragranceRead]),
    ).not.toThrow();
  });

  it("redirects when the user lacks the required permission", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: [] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).toThrow();
  });

  it("bypasses the check for a wildcard-permission super-admin", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ permissions: ["*"] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });

  it("bypasses the check for the developer super-admin role", () => {
    const store = createStore();
    store.set(currentUserAtom, makeUser({ role: "developer", permissions: [] }));
    expect(() => requirePermission(store, PERMISSIONS.warehouse.read)).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `cd apps/web && bun run test -- src/test/auth/require-permission.test.ts`
Expected: PASS (6 tests). This should pass immediately since `require-permission.ts` already exists and is unchanged — this task is pure test-authoring, not TDD-red-then-green, because the function under test predates this plan.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/test/auth/require-permission.test.ts
git commit -m "test(web): add coverage for requirePermission (previously untested dead code)"
```

---

## Task 5: Export `SYSTEM_ADMIN_PERMS` from `sidebar.config.ts`

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts:22`

**Interfaces:**
- Produces: `SYSTEM_ADMIN_PERMS: PermissionKey[]` (exported) — consumed by Task 6's `settings/index.tsx`.

- [ ] **Step 1: Export the const**

In `apps/web/src/components/layout/sidebar.config.ts`, change:

```ts
const SYSTEM_ADMIN_PERMS: PermissionKey[] = [
```

to:

```ts
export const SYSTEM_ADMIN_PERMS: PermissionKey[] = [
```

(No other change — same array, same 3 values, still used at line 134 for the "Pengaturan" sidebar item.)

- [ ] **Step 2: Run the sidebar test to confirm no regression**

Run: `cd apps/web && bun run test -- src/test/layout/sidebar.permissions.test.ts`
Expected: PASS, unchanged.

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts
git commit -m "refactor(web): export SYSTEM_ADMIN_PERMS for settings route guard"
```

---

## Task 6: Wire `requirePermission` into the 14 route files (Part A)

**Files:**
- Modify: `apps/web/src/app/(application)/warehouse/index.tsx`
- Modify: `apps/web/src/app/(application)/warehouse/$slug/index.tsx`
- Modify: `apps/web/src/app/(application)/outlet/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/fg/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/fg/import/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/rm/index.tsx`
- Modify: `apps/web/src/app/(application)/inventory/rm/import/index.tsx`
- Modify: `apps/web/src/app/(application)/suppliers/index.tsx`
- Modify: `apps/web/src/app/(application)/suppliers/import/index.tsx`
- Modify: `apps/web/src/app/(application)/suppliers/fragrance/index.tsx`
- Modify: `apps/web/src/app/(application)/suppliers/fragrance/import/index.tsx`
- Modify: `apps/web/src/app/(application)/settings/index.tsx`
- Modify: `apps/web/src/app/(application)/user/index.tsx`
- Modify: `apps/web/src/app/(application)/activity-log/index.tsx`

**Interfaces:**
- Consumes: `requirePermission` from `@/features/auth/require-permission` (existing, tested in Task 4), `PERMISSIONS` from `@/shared/permissions` (Task 3), `SYSTEM_ADMIN_PERMS` from `@/components/layout/sidebar.config` (Task 5).

All 14 edits are the same mechanical pattern — add 2 imports and one `beforeLoad` line to each route's `createFileRoute(...)` config, verified one-by-one against the exact permission each file's underlying BE route already enforces (Task table in the spec). None of these files have an existing `beforeLoad` to merge with.

- [ ] **Step 1: `warehouse/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { QueryWarehouseSchema } from "@/features/warehouse/warehouse.schema";
import { WarehouseList } from "@/features/warehouse/components";

export const Route = createFileRoute("/(application)/warehouse/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.read),
    validateSearch: (search) => QueryWarehouseSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(warehouseQueries.list(deps.search)),
    component: () => <WarehouseList />,
});
```

- [ ] **Step 2: `warehouse/$slug/index.tsx`**

```tsx
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ApiClientError } from "@/lib/api";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { WarehouseDetail } from "@/features/warehouse/components/detail";

export const Route = createFileRoute("/(application)/warehouse/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.read),
    loader: ({ context, params }) =>
        context.queryClient.ensureQueryData(warehouseQueries.detail(params.slug)),
    component: WarehouseDetailPage,
    pendingComponent: WarehouseDetailPending,
    errorComponent: WarehouseDetailError,
});

function WarehouseDetailPage() {
    const { slug } = Route.useParams();
    return <WarehouseDetail slug={slug} />;
}

function WarehouseDetailPending() {
    return (
        <div className="flex flex-col gap-5">
            <div className="h-4 w-32 bg-slate-100 rounded animate-pulse" />
            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-6">
                    <div className="h-6 w-1/3 bg-slate-100 rounded animate-pulse" />
                </CardContent>
            </Card>
        </div>
    );
}

function WarehouseDetailError({ error }: { error: unknown }) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
            <AlertTriangle className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-bold text-foreground">
                {notFound ? "Gudang tidak ditemukan" : "Gagal memuat data gudang"}
            </p>
            <Button asChild variant="outline" size="sm">
                <Link to="/warehouse">Kembali ke Daftar</Link>
            </Button>
        </div>
    );
}
```

- [ ] **Step 3: `outlet/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { QueryOutletSchema } from "@/features/outlet/outlet.schema";
import { OutletList } from "@/features/outlet/components";

export const Route = createFileRoute("/(application)/outlet/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.read),
    validateSearch: (search) => QueryOutletSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(outletQueries.list(deps.search)),
    component: () => <OutletList />,
});
```

- [ ] **Step 4: `inventory/fg/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { QueryFGSchema } from "@/features/inventory/fg/fg.schema";
import { FGList } from "@/features/inventory/fg/components";

export const Route = createFileRoute("/(application)/inventory/fg/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgRead),
    validateSearch: (search) => QueryFGSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryFgQueries.list(deps.search)),
    component: FGListPage,
});

function FGListPage() {
    return <FGList />;
}
```

- [ ] **Step 5: `inventory/fg/import/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { FGImportWizard } from "@/features/inventory/fg/import/components";

export const Route = createFileRoute("/(application)/inventory/fg/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.fgRead),
    component: FGImportPage,
});

function FGImportPage() {
    return <FGImportWizard />;
}
```

- [ ] **Step 6: `inventory/rm/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { QueryRMSchema } from "@/features/inventory/rm/rm.schema";
import { RMList } from "@/features/inventory/rm/components";

export const Route = createFileRoute("/(application)/inventory/rm/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.rmRead),
    validateSearch: (search) => QueryRMSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryRmQueries.list(deps.search)),
    component: RMListPage,
    // The flamboyan RM list is gated `inventory:rm:read`; the route guard renders
    // route-error.tsx "Akses Ditolak" on a 403 (sidebar <Can> + BE 403 pattern).
});

function RMListPage() {
    return <RMList />;
}
```

- [ ] **Step 7: `inventory/rm/import/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { RMImportWizard } from "@/features/inventory/rm/import/components";

export const Route = createFileRoute("/(application)/inventory/rm/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.inventory.rmRead),
    component: RMImportPage,
});

function RMImportPage() {
    return <RMImportWizard />;
}
```

- [ ] **Step 8: `suppliers/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { supplierQueries } from "@/features/suppliers/supplier.queries";
import { QuerySupplierSchema } from "@/features/suppliers/supplier.schema";
import { SupplierList } from "@/features/suppliers/components";

export const Route = createFileRoute("/(application)/suppliers/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.read),
    validateSearch: (search) => QuerySupplierSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(supplierQueries.list(deps.search)),
    component: SupplierListPage,
});

function SupplierListPage() {
    return <SupplierList />;
}
```

- [ ] **Step 9: `suppliers/import/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { SupplierImportWizard } from "@/features/suppliers/import/components";

export const Route = createFileRoute("/(application)/suppliers/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.read),
    component: SupplierImportPage,
});

function SupplierImportPage() {
    return <SupplierImportWizard />;
}
```

- [ ] **Step 10: `suppliers/fragrance/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import { QueryFragranceSchema } from "@/features/suppliers/fragrance/fragrance.schema";
import { FragranceList } from "@/features/suppliers/fragrance/components";

export const Route = createFileRoute("/(application)/suppliers/fragrance/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.fragranceRead),
    validateSearch: (search) => QueryFragranceSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(fragranceQueries.list(deps.search)),
    component: FragranceListPage,
});

function FragranceListPage() {
    return <FragranceList />;
}
```

- [ ] **Step 11: `suppliers/fragrance/import/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { FragranceImportWizard } from "@/features/suppliers/fragrance/import/components";

export const Route = createFileRoute("/(application)/suppliers/fragrance/import/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.supplier.fragranceRead),
    component: FragranceImportPage,
});

function FragranceImportPage() {
    return <FragranceImportWizard />;
}
```

- [ ] **Step 12: `settings/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { SYSTEM_ADMIN_PERMS } from "@/components/layout/sidebar.config";
import { RbacSettingsPage } from "@/features/rbac/components";

export const Route = createFileRoute("/(application)/settings/")({
    beforeLoad: ({ context }) => requirePermission(context.store, SYSTEM_ADMIN_PERMS),
    component: RbacSettingsPage,
});
```

- [ ] **Step 13: `user/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { userQueries } from "@/features/user/user.queries";
import { QueryUserSchema } from "@/features/user/user.schema";
import { UserManagementPage } from "@/features/user/components";

export const Route = createFileRoute("/(application)/user/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.user.read),
    validateSearch: (search) => QueryUserSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(userQueries.list(deps.search)),
    component: UserManagementPage,
});
```

- [ ] **Step 14: `activity-log/index.tsx`**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import {
    activityLogQueries,
    ACTIVITY_LOG_DEFAULT_PARAMS,
} from "@/features/activity-log/activity-log.queries";
import { ActivityLogPage } from "@/features/activity-log/components";

export const Route = createFileRoute("/(application)/activity-log/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.activityLog.read),
    loader: ({ context }) =>
        context.queryClient.ensureQueryData(activityLogQueries.list(ACTIVITY_LOG_DEFAULT_PARAMS)),
    component: ActivityLogPage,
    pendingComponent: () => (
        <div className="p-8 text-center text-slate-400">Memuat log aktivitas…</div>
    ),
});
```

- [ ] **Step 15: Run the full FE test suite**

Run: `cd apps/web && bun run test`
Expected: PASS. No existing test renders these routes through the router with a permission-lacking user, so this step confirms no import/typecheck regressions; the redirect behavior itself is covered by Task 4's unit tests plus the manual check below.

- [ ] **Step 16: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: no errors.

- [ ] **Step 17: Manual verification**

Run: `cd apps/web && bun run dev`
- Log in as an account whose role lacks `warehouse:read` (or temporarily strip it from the seeded role's permission list).
- Navigate directly to `http://localhost:3001/warehouse`.
- Expected: redirected to `/` — confirms the guard fires on direct URL entry, not just sidebar hiding.
- Repeat for `/settings` with an account lacking all 3 `SYSTEM_ADMIN_PERMS` keys.

- [ ] **Step 18: Commit**

```bash
git add "apps/web/src/app/(application)/warehouse/index.tsx" \
        "apps/web/src/app/(application)/warehouse/\$slug/index.tsx" \
        "apps/web/src/app/(application)/outlet/index.tsx" \
        "apps/web/src/app/(application)/inventory/fg/index.tsx" \
        "apps/web/src/app/(application)/inventory/fg/import/index.tsx" \
        "apps/web/src/app/(application)/inventory/rm/index.tsx" \
        "apps/web/src/app/(application)/inventory/rm/import/index.tsx" \
        "apps/web/src/app/(application)/suppliers/index.tsx" \
        "apps/web/src/app/(application)/suppliers/import/index.tsx" \
        "apps/web/src/app/(application)/suppliers/fragrance/index.tsx" \
        "apps/web/src/app/(application)/suppliers/fragrance/import/index.tsx" \
        "apps/web/src/app/(application)/settings/index.tsx" \
        "apps/web/src/app/(application)/user/index.tsx" \
        "apps/web/src/app/(application)/activity-log/index.tsx"
git commit -m "feat(web): wire requirePermission route guard into 14 gated pages"
```

---

## Task 7: Global 403 (Forbidden) handling in the API bridge (Part C, step 1)

**Files:**
- Modify: `apps/web/src/lib/api.ts`
- Modify: `apps/web/src/features/auth/auth.bridge.ts`
- Modify: `apps/web/src/test/lib/api.test.ts`

**Interfaces:**
- Produces: `AuthBridge.onForbidden: () => void` — implemented in `auth.bridge.ts`, consumed by Task 8's dashboard route via the `?notice=forbidden` URL it sets.

- [ ] **Step 1: Extend the existing test to expect `onForbidden`**

In `apps/web/src/test/lib/api.test.ts`, update `makeBridge` to default `onForbidden`, and extend the existing 403 test:

```ts
function makeBridge(overrides: Partial<AuthBridge> = {}): AuthBridge {
  return {
    getToken: () => null,
    refresh: async () => {},
    onAuthFail: () => {},
    onAccountInactive: () => {},
    onForbidden: () => {},
    ...overrides,
  };
}
```

Replace the test `"on 403 permission-denied does NOT call onAccountInactive (stays logged in)"` with:

```ts
  it("on 403 permission-denied calls onForbidden, not onAccountInactive", async () => {
    const onAccountInactive = vi.fn();
    const onForbidden = vi.fn();
    setAuthBridge(makeBridge({ getToken: () => "TOK", onAccountInactive, onForbidden }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(403, { success: false, message: "Permission required: inventory:view" }),
    );

    await expect(apiFetch("/ping")).rejects.toBeInstanceOf(ApiClientError);
    expect(onAccountInactive).not.toHaveBeenCalled();
    expect(onForbidden).toHaveBeenCalledTimes(1);
  });

  it("on 403 'Account is not active' does NOT call onForbidden", async () => {
    const onForbidden = vi.fn();
    setAuthBridge(makeBridge({ getToken: () => "TOK", onForbidden }));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(403, { success: false, message: "Account is not active" }),
    );

    await expect(apiFetch("/ping")).rejects.toBeInstanceOf(ApiClientError);
    expect(onForbidden).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bun run test -- src/test/lib/api.test.ts`
Expected: FAIL — `onForbidden` doesn't exist on `AuthBridge` yet (type error) and is never called.

- [ ] **Step 3: Add `onForbidden` to the `AuthBridge` interface and wire the check**

In `apps/web/src/lib/api.ts`, extend the interface:

```ts
export interface AuthBridge {
  getToken: () => string | null
  refresh: () => Promise<void>
  onAuthFail: () => void
  /** Backend `requireActive` rejected a non-ACTIVE account (403). Clear session + redirect. */
  onAccountInactive: () => void
  /** Backend `requirePerm` rejected the request (403, not the inactive-account case). Redirect + toast; session stays valid. */
  onForbidden: () => void
}
```

Add a helper next to `handleInactive`:

```ts
/** Picu handler forbidden bila respons 403 BUKAN dari `requireActive` (mis. requirePerm). */
function handleForbidden(status: number, message: string): void {
  if (status === 403 && message !== ACCOUNT_INACTIVE_MESSAGE) {
    authBridge?.onForbidden()
  }
}
```

In `apiFetch`, right after the existing `handleInactive(res.status, message)` call:

```ts
  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && 'message' in payload
        ? String((payload as { message: unknown }).message)
        : `Request gagal (${res.status})`
    handleInactive(res.status, message)
    handleForbidden(res.status, message)
    throw new ApiClientError(res.status, message, payload)
  }
```

In `apiFetchBlob`, the same:

```ts
  if (!res.ok) {
    const payload: unknown = await res.json().catch(() => null)
    const message =
      payload && typeof payload === 'object' && 'message' in payload
        ? String((payload as { message: unknown }).message)
        : `Request gagal (${res.status})`
    handleInactive(res.status, message)
    handleForbidden(res.status, message)
    throw new ApiClientError(res.status, message, payload)
  }
```

- [ ] **Step 4: Implement `onForbidden` in the auth bridge**

In `apps/web/src/features/auth/auth.bridge.ts`:

```ts
// app/src/features/auth/auth.bridge.ts
import { setAuthBridge } from "@/lib/api";
import { jotaiStore } from "@/lib/store";
import * as authService from "./auth.service";
import { dedupRefresh } from "./auth.refresh-lock";
import { accessTokenAtom, clearSessionAtom, setTokensAtom } from "./auth.store";

let registered = false;

/**
 * Wires the auth store + service into the dependency-free API client.
 * Call once at startup (router.tsx getRouter). Idempotent.
 */
export function registerAuthBridge(): void {
  if (registered) return;
  registered = true;
  setAuthBridge({
    getToken: () => jotaiStore.get(accessTokenAtom),
    refresh: async () => {
      const tokens = await dedupRefresh(() => authService.refresh());
      jotaiStore.set(setTokensAtom, tokens);
    },
    onAuthFail: () => jotaiStore.set(clearSessionAtom),
    onAccountInactive: () => {
      jotaiStore.set(clearSessionAtom);
      // Hard redirect (bridge runs outside React, no router handle). Notice param
      // is parsed by the login route + shown as a banner.
      if (typeof window !== "undefined") {
        window.location.assign("/login?notice=inactive");
      }
    },
    onForbidden: () => {
      // No session clear — the user is still validly logged in, just lacks
      // this one permission. Hard redirect for the same reason as
      // onAccountInactive: this callback runs outside router/React context.
      if (typeof window !== "undefined") {
        window.location.assign("/?notice=forbidden");
      }
    },
  });
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/web && bun run test -- src/test/lib/api.test.ts`
Expected: PASS (all tests in the file, including the 2 new/updated ones).

- [ ] **Step 6: Run the full FE test suite + typecheck**

Run: `cd apps/web && bun run test && bun run typecheck`
Expected: PASS, no errors.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/lib/api.ts apps/web/src/features/auth/auth.bridge.ts apps/web/src/test/lib/api.test.ts
git commit -m "feat(web): add global onForbidden handling for permission-denied 403s"
```

---

## Task 8: Dashboard `?notice=forbidden` toast (Part C, step 2)

**Files:**
- Modify: `apps/web/src/app/(application)/index.tsx`

**Interfaces:**
- Consumes: `errorAtom` from `@/shared/store` (existing, drives the already-mounted `ErrorToastProvider`), the `/?notice=forbidden` URL set by Task 7's `onForbidden`.

- [ ] **Step 1: Add the search schema, toast-on-mount, and URL cleanup**

```tsx
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { z } from "zod";
import { Boxes, FileWarning, Package, ShoppingCart } from "lucide-react";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { usePageTitle } from "@/components/providers/page-title";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { formatNumber } from "@/lib/utils";
import { errorAtom } from "@/shared/store";

const DashboardSearchSchema = z.object({
    // Set by AuthBridge.onForbidden (lib/api.ts) on a 403 the route guard
    // didn't catch — a mid-session permission revoke, or an in-page action
    // gated by a different permission than the page's own read-gate.
    notice: z.enum(["forbidden"]).optional(),
});

export const Route = createFileRoute("/(application)/")({
    validateSearch: (search) => DashboardSearchSchema.parse(search),
    component: Dashboard,
});

function Dashboard() {
    usePageTitle("Dashboard");
    const { notice } = useSearch({ from: "/(application)/" });
    const navigate = useNavigate();
    const setError = useSetAtom(errorAtom);

    useEffect(() => {
        if (notice !== "forbidden") return;
        setError({ message: "Anda tidak memiliki akses untuk halaman/aksi tersebut." });
        void navigate({ to: "/", search: {}, replace: true });
    }, [notice, navigate, setError]);

    const today = new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
    });

    // Real counts from the live master endpoints (only `len` is used).
    const fg = useQuery(inventoryFgQueries.list({ take: 1 }));
    const rm = useQuery(inventoryRmQueries.list({ take: 1 }));

    return (
        <div className="flex w-full flex-col gap-6">
            <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
                    Ringkasan
                </span>
                <h1 className="text-2xl font-bold leading-tight tracking-tight text-foreground md:text-[28px]">
                    Dashboard
                </h1>
                <p className="text-sm text-muted-foreground">
                    Ringkasan operasional ERP Flamboyan &middot; per {today}.
                </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                    label="Produk Jadi (FG)"
                    value={formatNumber(fg.data?.total)}
                    hint="SKU finish goods terdaftar"
                    accent="info"
                    icon={Boxes}
                    loading={fg.isLoading}
                />
                <KpiCard
                    label="Bahan Baku (RM)"
                    value={formatNumber(rm.data?.total)}
                    hint="Item raw material terdaftar"
                    accent="success"
                    icon={Package}
                    loading={rm.isLoading}
                />
                <KpiCard
                    label="Outstanding AR"
                    value="Rp 312 Jt"
                    hint="Menunggu modul Piutang (BE)"
                    accent="warning"
                    icon={FileWarning}
                    placeholder
                />
                <KpiCard
                    label="Order Aktif"
                    value="47"
                    hint="Menunggu modul Pembelian (BE)"
                    accent="gold"
                    icon={ShoppingCart}
                    placeholder
                />
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Run the FE test suite**

Run: `cd apps/web && bun run test`
Expected: PASS — no existing test renders the dashboard through a router with `?notice=forbidden`, so this is a regression check on the unchanged KPI rendering, not new coverage. (Manual step below covers the new behavior; the plumbing itself — `errorAtom` → `ErrorToastProvider` — is already covered by that provider's existing usage elsewhere in the app.)

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && bun run typecheck`
Expected: no errors.

- [ ] **Step 4: Manual verification (end-to-end)**

Run: `cd apps/web && bun run dev`
- With the FE running against the real BE, log in, then manually navigate the browser to `http://localhost:3001/?notice=forbidden` directly.
- Expected: a red error toast reading "Anda tidak memiliki akses untuk halaman/aksi tersebut." appears, and the URL becomes `/` (the `notice` param is stripped) — confirms the toast fires once and a refresh won't re-show it.
- Then reproduce the real trigger: call an endpoint the logged-in account lacks permission for (e.g. via browser devtools console, `fetch('/api/app/user', {headers: {Authorization: 'Bearer <token>'}})` as an account without `user:read`, or simpler — temporarily strip a permission from the seeded role, trigger any action gated by it from within a page the account CAN otherwise view) — confirm the same hard-redirect-to-`/`-plus-toast fires from a real 403, not just the manually-typed URL.
- Confirm a 403 from `requireActive` (log in as a suspended/inactive account) still redirects to `/login?notice=inactive` with its existing banner — the message-based discriminator between the two 403 cases must not regress.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(application)/index.tsx"
git commit -m "feat(web): show toast + redirect on notice=forbidden from global 403 handler"
```

---

## Final check

- [ ] Run `bun run gate` (or `turbo run gate`) from the repo root to execute every workspace's typecheck + test suite together, confirming `packages/shared`, `apps/api`, and `apps/web` are all green in combination, not just individually.
- [ ] Re-read `docs/superpowers/specs/2026-07-17-rbac-fe-gating-design.md` end to end and confirm every Part A/B/C item has a corresponding completed task above.
