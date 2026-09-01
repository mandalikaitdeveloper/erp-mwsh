# Split Purchase Order (Open) by Category Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the unified `/purchase/po` (Open PO) list into three category-scoped, independently RBAC-gated routes (`/purchase/po/fragrance|import|local`), mirroring the existing PO Draft split exactly.

**Architecture:** Mirror the Draft pattern file-for-file: a new `open-route.tsx` page component (parallel to `draft-route.tsx`) forces only `category` (not `status`, unlike Draft); three new static category route files each gated by `requirePermission` on that category's read key; the old `/purchase/po/index.tsx` becomes redirect-only, picking the first category the user can read via a new `firstReadablePurchaseOrderCategory` helper; the sidebar's "Purchase Order" leaf becomes a three-child branch; two back-link fixes route non-draft POs to their own category's Open list instead of the old unified path.

**Tech Stack:** TanStack Router (file-based routes, `beforeLoad`, `redirect`), Jotai (`currentUserAtom`, `isSuperAdminAtom`), Zod (`QueryPurchaseOrderSchema` from `@erp/shared`), React Query, Bun test + `@testing-library/react`.

**Source spec:** `docs/superpowers/specs/2026-09-01-po-open-split-design.md`

---

## Global Constraints

- **F005 (BLOCKING):** No local schema mirrors. All search validation reuses `QueryPurchaseOrderSchema` from `@erp/shared/purchase/po/po.schema` — never redefine it.
- **F007 (BLOCKING):** No `z.coerce.*`. `open-route.tsx`'s `validatePurchaseOrderOpenSearch` calls `QueryPurchaseOrderSchema.parse` unchanged from the Draft pattern — no new coercion.
- **No Contract-First fork point applies.** This is frontend-only, single-track work (per spec §7: `@erp/shared`, backend, and permission registry are all unchanged) — tasks below run sequentially by file dependency, not BE/FE parallel.
- **No new npm dependency.** Every file mirrors an existing pattern (`draft-route.tsx`, `purchase/draft/{category}/index.tsx`, `purchase/draft/index.tsx`, `require-permission.ts`).
- Follow existing local test-helper conventions (`makeUser`, `routeContext`, `expectDashboardRedirect` defined per test file) — do not extract a shared test-utils module.

---

### Task 1: `po-permissions.ts` — open-route map + first-readable-category helper

**REQUIRED SKILL:** `rbac-permissions`

**Files:**
- Modify: `apps/web/src/features/purchase/po/po-permissions.ts`
- Test: `apps/web/src/test/purchase/po/rbac.test.tsx`

- [ ] **Step 1: Write the failing tests**

Add to `apps/web/src/test/purchase/po/rbac.test.tsx`. Extend the existing import line 12 and add `createStore`-based tests plus a new `isSuperAdminAtom`/`is_system` case:

Change line 12 from:
```ts
import { poPermission } from "@/features/purchase/po/po-permissions";
```
to:
```ts
import { firstReadablePurchaseOrderCategory, poPermission } from "@/features/purchase/po/po-permissions";
```

Append this new `describe` block at the end of the file (after the closing `});` of `"Purchase PO routes — beforeLoad guard"`):

```tsx
describe("firstReadablePurchaseOrderCategory", () => {
    test("returns null for an unauthenticated store", () => {
        const store = createStore();
        expect(firstReadablePurchaseOrderCategory(store)).toBeNull();
    });

    test("returns null for a user with no PO category read permission", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser());
        expect(firstReadablePurchaseOrderCategory(store)).toBeNull();
    });

    test("prefers FRAGRANCE over IMPORT and LOCAL when the user holds all three", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({
            permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead],
        }));
        expect(firstReadablePurchaseOrderCategory(store)).toBe("FRAGRANCE");
    });

    test("falls back to the only category the user holds", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ permissions: [PERMISSIONS.purchase.localRead] }));
        expect(firstReadablePurchaseOrderCategory(store)).toBe("LOCAL");
    });

    test("bypasses to FRAGRANCE for a super-admin (is_system) user", () => {
        const store = createStore();
        store.set(currentUserAtom, makeUser({ is_system: true }));
        expect(firstReadablePurchaseOrderCategory(store)).toBe("FRAGRANCE");
    });
});
```

`createStore` is already imported at the top of this file (line 6: `import { createStore } from "jotai";`), and `currentUserAtom`, `makeUser`, `PERMISSIONS` are already in scope. `is_system` is a valid `Partial<AuthUser>` override (`AuthUser.is_system?: boolean`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test apps/web/src/test/purchase/po/rbac.test.tsx`
Expected: FAIL — `firstReadablePurchaseOrderCategory` is not exported from `po-permissions.ts`.

- [ ] **Step 3: Implement**

In `apps/web/src/features/purchase/po/po-permissions.ts`, change the import block (lines 1-2) from:
```ts
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
```
to:
```ts
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS, type PermissionKey } from "@/shared/permissions";
import { isServer } from "@/lib/ssr";
import type { jotaiStore } from "@/lib/store";
import { currentUserAtom, isSuperAdminAtom } from "@/features/auth/auth.store";

type Store = typeof jotaiStore;
```

Then, immediately after the existing `purchaseOrderDraftRoute` export (after line 55, before `supplierMatchesPurchaseOrderCategory`), add:
```ts
export const purchaseOrderOpenRoute: Record<PurchaseOrderCategory, string> = {
    FRAGRANCE: "/purchase/po/fragrance",
    IMPORT: "/purchase/po/import",
    LOCAL: "/purchase/po/local",
};

const CATEGORY_PRIORITY: PurchaseOrderCategory[] = ["FRAGRANCE", "IMPORT", "LOCAL"];

/**
 * First PO category (FRAGRANCE > IMPORT > LOCAL) the current user can read.
 * Used by `/purchase/po`'s redirect-only index route. Mirrors
 * `requirePermission`'s server/no-user skip and super-admin bypass.
 */
export function firstReadablePurchaseOrderCategory(store: Store): PurchaseOrderCategory | null {
    if (isServer) return null;
    const user = store.get(currentUserAtom);
    if (!user) return null;
    if (store.get(isSuperAdminAtom)) return CATEGORY_PRIORITY[0]!;
    const perms = user.permissions ?? [];
    return CATEGORY_PRIORITY.find((category) => perms.includes(poPermission(category, "read"))) ?? null;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test apps/web/src/test/purchase/po/rbac.test.tsx`
Expected: PASS (all tests in the file, including the 5 new ones).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/po-permissions.ts apps/web/src/test/purchase/po/rbac.test.tsx
git commit -m "feat(purchase): add PO open-route map and first-readable-category helper"
```

---

### Task 2: Open category routes — `open-route.tsx` + three route files

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/features/purchase/po/components/open-route.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/fragrance/index.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/import/index.tsx`
- Create: `apps/web/src/app/(application)/purchase/po/local/index.tsx`
- Test: `apps/web/src/test/purchase/po/routes.test.ts`

- [ ] **Step 1: Write the failing tests**

In `apps/web/src/test/purchase/po/routes.test.ts`, add three new route imports after line 9 (`import { Route as LocalDraftRoute } ...`):
```ts
import { Route as FragranceOpenRoute } from "@/app/(application)/purchase/po/fragrance/index";
import { Route as ImportOpenRoute } from "@/app/(application)/purchase/po/import/index";
import { Route as LocalOpenRoute } from "@/app/(application)/purchase/po/local/index";
```

Add this new `it.each` block and loader test immediately after the existing Draft `it.each` block (after line 175, before the `"uses exact status searches for open POs"` test):
```ts
    it.each([
        [FragranceOpenRoute, "FRAGRANCE", PERMISSIONS.purchase.fragranceRead],
        [ImportOpenRoute, "IMPORT", PERMISSIONS.purchase.importRead],
        [LocalOpenRoute, "LOCAL", PERMISSIONS.purchase.localRead],
    ] as const)("forces %s scope without pinning status and requires its exact read permission", (route, category, permission) => {
        const validateSearch = route.options.validateSearch;
        if (typeof validateSearch !== "function") throw new Error("Open PO route must validate search");

        expect(validateSearch({ status: "RECEIVED" })).toMatchObject({ status: "RECEIVED", category, page: 1 });
        expect(validateSearch({})).toMatchObject({ category });

        const wrongPermission = category === "LOCAL" ? PERMISSIONS.purchase.fragranceRead : PERMISSIONS.purchase.localRead;
        expectDashboardRedirect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [wrongPermission] })) as never),
        );
        expect(() =>
            route.options.beforeLoad?.(routeContext(makeUser({ permissions: [permission] })) as never),
        ).not.toThrow();
    });

    it("open category route loader prefetches the exported poQueries.list option", async () => {
        const loader = FragranceOpenRoute.options.loader;
        if (typeof loader !== "function") throw new Error("Open PO route must define a loader");
        await loader({
            context: { queryClient: { ensureQueryData: (option: unknown) => option } },
            deps: { search: { page: 1, take: 25, category: "FRAGRANCE" } },
        } as never);
        expect(listQueryMock).toHaveBeenCalledWith({ page: 1, take: 25, category: "FRAGRANCE" });
    });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test apps/web/src/test/purchase/po/routes.test.ts`
Expected: FAIL — cannot resolve `@/app/(application)/purchase/po/fragrance/index` (module not found).

- [ ] **Step 3: Implement**

Create `apps/web/src/features/purchase/po/components/open-route.tsx`:
```tsx
import { useNavigate } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema, type QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderListPage } from ".";
import { purchaseOrderOpenRoute, type PurchaseOrderCategory } from "../po-permissions";

export const validatePurchaseOrderOpenSearch = (category: PurchaseOrderCategory, search: Record<string, unknown>) =>
    QueryPurchaseOrderSchema.parse({ page: 1, take: 25, sort_by: "po_date", sort_order: "desc", ...search, category });

export function PurchaseOrderOpenPage({ category }: { category: PurchaseOrderCategory }) {
    const navigate = useNavigate();
    return (
        <PurchaseOrderListPage
            mode="open"
            category={category}
            onPatchSearch={(next) =>
                void navigate({
                    to: purchaseOrderOpenRoute[category],
                    search: (current) => QueryPurchaseOrderSchema.parse({ ...current, ...next, category }) as QueryPurchaseOrderDTO,
                })
            }
        />
    );
}
```

Create `apps/web/src/app/(application)/purchase/po/fragrance/index.tsx`:
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderOpenPage, validatePurchaseOrderOpenSearch } from "@/features/purchase/po/components/open-route";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/fragrance/")({
    validateSearch: (search) => validatePurchaseOrderOpenSearch("FRAGRANCE", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("FRAGRANCE", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: () => <PurchaseOrderOpenPage category="FRAGRANCE" />,
});
```

Create `apps/web/src/app/(application)/purchase/po/import/index.tsx` (same shape, `IMPORT`):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderOpenPage, validatePurchaseOrderOpenSearch } from "@/features/purchase/po/components/open-route";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/import/")({
    validateSearch: (search) => validatePurchaseOrderOpenSearch("IMPORT", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("IMPORT", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: () => <PurchaseOrderOpenPage category="IMPORT" />,
});
```

Create `apps/web/src/app/(application)/purchase/po/local/index.tsx` (same shape, `LOCAL`):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderOpenPage, validatePurchaseOrderOpenSearch } from "@/features/purchase/po/components/open-route";
import { poQueries } from "@/features/purchase/po/po.queries";
import { poPermission } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/local/")({
    validateSearch: (search) => validatePurchaseOrderOpenSearch("LOCAL", search),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, poPermission("LOCAL", "read")),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: () => <PurchaseOrderOpenPage category="LOCAL" />,
});
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test apps/web/src/test/purchase/po/routes.test.ts`
Expected: PASS for the new `it.each` block and loader test. (The pre-existing `"list loader prefetches..."` and `"uses exact status searches for open POs"` tests still target the old `/purchase/po/index.tsx` shape and will now FAIL — that's expected here and is fixed in Task 3, not this task.)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/open-route.tsx \
  "apps/web/src/app/(application)/purchase/po/fragrance/index.tsx" \
  "apps/web/src/app/(application)/purchase/po/import/index.tsx" \
  "apps/web/src/app/(application)/purchase/po/local/index.tsx" \
  apps/web/src/test/purchase/po/routes.test.ts
git commit -m "feat(purchase): add category-scoped Open PO routes"
```

---

### Task 3: Redirect-only `/purchase/po` index route

**REQUIRED SKILL:** `rbac-permissions`

**Files:**
- Modify: `apps/web/src/app/(application)/purchase/po/index.tsx`
- Test: `apps/web/src/test/purchase/po/routes.test.ts`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/purchase/po/routes.test.ts`, replace the `"list route requires any category read permission"` test (lines 71-87) with:
```ts
    it("index route redirects to the first readable category (FRAGRANCE > IMPORT > LOCAL)", () => {
        try {
            PurchaseOrderListRoute.options.beforeLoad?.(routeContext(makeUser()) as never);
            expect.fail("Expected route guard to throw a redirect");
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/" } });
        }
        try {
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({ permissions: [PERMISSIONS.purchase.localRead] })) as never,
            );
            expect.fail("Expected route guard to throw a redirect");
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/purchase/po/local" } });
        }
        try {
            PurchaseOrderListRoute.options.beforeLoad?.(
                routeContext(makeUser({
                    permissions: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.fragranceRead],
                })) as never,
            );
            expect.fail("Expected route guard to throw a redirect");
        } catch (error) {
            expect(error).toMatchObject({ options: { to: "/purchase/po/fragrance" } });
        }
    });
```

Also remove the now-obsolete `"list loader prefetches the exported poQueries.list option"` test (lines 143-151) and the `"uses exact status searches for open POs"` test (lines 177-184) — both asserted `loader`/`validateSearch` on `PurchaseOrderListRoute`, which the redirect-only route no longer defines. (Equivalent coverage for those concerns now lives in Task 2's `it.each` block and loader test, scoped to the category routes.)

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/web/src/test/purchase/po/routes.test.ts`
Expected: FAIL — `PurchaseOrderListRoute.options.beforeLoad` does not throw `{ options: { to: "/" } }` for a no-permission user (current `beforeLoad` uses `requirePermission` with the OR-of-three-keys shape and redirects on `redirectTo ?? "/"` only when none match — this part already matches, but redirecting to `/purchase/po/local` for a `localRead`-only user does not, since the current implementation never throws for that user at all).

- [ ] **Step 3: Implement**

Replace the full contents of `apps/web/src/app/(application)/purchase/po/index.tsx` with:
```tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { firstReadablePurchaseOrderCategory, purchaseOrderOpenRoute } from "@/features/purchase/po/po-permissions";

export const Route = createFileRoute("/(application)/purchase/po/")({
    beforeLoad: ({ context }) => {
        const category = firstReadablePurchaseOrderCategory(context.store);
        throw redirect({ to: category ? purchaseOrderOpenRoute[category] : "/" });
    },
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/web/src/test/purchase/po/routes.test.ts`
Expected: PASS — all tests in the file, including `"keeps the legacy draft route redirect-only to the PO list"`, the Task 2 `it.each`/loader tests, and this new redirect test.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(application)/purchase/po/index.tsx" apps/web/src/test/purchase/po/routes.test.ts
git commit -m "feat(purchase): make /purchase/po redirect to the first readable category"
```

---

### Task 4: Sidebar — "Purchase Order" becomes a three-child branch

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Test: `apps/web/src/test/layout/sidebar.permissions.test.ts`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/layout/sidebar.permissions.test.ts`, add this test immediately after the existing `"configures Purchase Draft as exactly three category-scoped children"` test:
```ts
    it("configures Purchase Order as exactly three category-scoped children", () => {
        const purchase = SIDEBAR_GROUPS.flatMap((group) => group.items).find((item) => item.title === "Purchase");
        const openPo = purchase?.items?.find((item) => item.title === "Purchase Order");

        expect(openPo?.url).toBeUndefined();
        expect(openPo?.items).toEqual([
            expect.objectContaining({ title: "Fragrance", url: "/purchase/po/fragrance", perm: PERMISSIONS.purchase.fragranceRead }),
            expect.objectContaining({ title: "Import", url: "/purchase/po/import", perm: PERMISSIONS.purchase.importRead }),
            expect.objectContaining({ title: "Local", url: "/purchase/po/local", perm: PERMISSIONS.purchase.localRead }),
        ]);
    });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/web/src/test/layout/sidebar.permissions.test.ts`
Expected: FAIL — `openPo?.url` is currently `"/purchase/po"` (not `undefined`), and `openPo?.items` is currently `undefined`.

- [ ] **Step 3: Implement**

In `apps/web/src/components/layout/sidebar.config.ts`, find the "Purchase Order" item (the single leaf-link entry with `url: "/purchase/po"`) and replace it with:
```ts
{
  title: "Purchase Order",
  icon: ClipboardList,
  perm: [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead],
  items: [
    { title: "Fragrance", url: "/purchase/po/fragrance", icon: FlaskConical, perm: PERMISSIONS.purchase.fragranceRead },
    { title: "Import", url: "/purchase/po/import", icon: TruckElectric, perm: PERMISSIONS.purchase.importRead },
    { title: "Local", url: "/purchase/po/local", icon: Store, perm: PERMISSIONS.purchase.localRead },
  ],
},
```
`ClipboardList`, `FlaskConical`, `TruckElectric`, and `Store` are already imported at the top of this file (used by the Draft branch and Suppliers group) — no new imports needed.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/web/src/test/layout/sidebar.permissions.test.ts`
Expected: PASS — all tests in the file, including the new one and every pre-existing test that only checked "Purchase Order" title-membership (unaffected by the shape change).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/layout/sidebar.permissions.test.ts
git commit -m "feat(purchase): split Purchase Order sidebar entry into category children"
```

---

### Task 5: `po-detail.tsx` back-link fix

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-detail.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-detail.test.tsx`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, replace the `"back link targets the open list for a non-draft PO"` test (lines 306-310) with:
```ts
    test("back link targets the PO's own category open list for a non-draft PO", () => {
        render(<PurchaseOrderDetail po={po} />, { wrapper });
        expect(document.querySelector('[data-to="/purchase/po/local"]')).not.toBeNull();
        expect(document.querySelector('[data-to="/purchase/po"]')).toBeNull();
        expect(document.querySelector('[data-to="/purchase/draft"]')).toBeNull();
    });
```
(The fixture `po` in this file has `category: "LOCAL"`, `status: "PARTIALLY_RECEIVED"` — see lines 52-54.)

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/web/src/test/purchase/po/components/po-detail.test.tsx`
Expected: FAIL — the rendered link's `data-to` is still `/purchase/po`, not `/purchase/po/local`.

- [ ] **Step 3: Implement**

In `apps/web/src/features/purchase/po/components/po-detail.tsx`, change the import (line 19) from:
```ts
import { poPermission, purchaseOrderDraftRoute } from "../po-permissions";
```
to:
```ts
import { poPermission, purchaseOrderDraftRoute, purchaseOrderOpenRoute } from "../po-permissions";
```

Then change line 47 from:
```ts
  const listRoute = po.status === "DRAFT" ? purchaseOrderDraftRoute[po.category] : "/purchase/po";
```
to:
```ts
  const listRoute = po.status === "DRAFT" ? purchaseOrderDraftRoute[po.category] : purchaseOrderOpenRoute[po.category];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/web/src/test/purchase/po/components/po-detail.test.tsx`
Expected: PASS — all tests in the file, including the updated back-link test and the unaffected `"back link targets the draft list for a DRAFT PO"` test.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-detail.tsx apps/web/src/test/purchase/po/components/po-detail.test.tsx
git commit -m "fix(purchase): point po-detail back-link to the PO's own category Open list"
```

---

### Task 6: `po-edit.tsx` back-link fix

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-edit.tsx`
- Test: `apps/web/src/test/purchase/po/components/po-edit.test.tsx`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/purchase/po/components/po-edit.test.tsx`, add this test immediately after the existing `"shows an ordered PO as read-only with a link to its detail"` test:
```ts
    test("Kembali ke Daftar targets the PO's own category open list for a non-draft PO", () => {
        detailMock.mockReturnValue({ data: po("ORDERED"), isLoading: false, isError: false });

        render(<PurchaseOrderEditPage />);

        expect(screen.getByRole("link", { name: /kembali ke daftar/i }).getAttribute("href")).toBe("/purchase/po/local");
    });
```
(The `po()` fixture factory always sets `category: "LOCAL"` — see line 29.)

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/web/src/test/purchase/po/components/po-edit.test.tsx`
Expected: FAIL — the "Kembali ke Daftar" link's `href` is still `/purchase/po`, not `/purchase/po/local`.

- [ ] **Step 3: Implement**

In `apps/web/src/features/purchase/po/components/po-edit.tsx`, change the import (line 5) from:
```ts
import { poPermission, purchaseOrderDraftRoute } from "../po-permissions";
```
to:
```ts
import { poPermission, purchaseOrderDraftRoute, purchaseOrderOpenRoute } from "../po-permissions";
```

Then change lines 18-20 from:
```tsx
            <Link to={data.status === "DRAFT" ? purchaseOrderDraftRoute[data.category] : "/purchase/po"}>
                Kembali ke Daftar
            </Link>
```
to:
```tsx
            <Link to={data.status === "DRAFT" ? purchaseOrderDraftRoute[data.category] : purchaseOrderOpenRoute[data.category]}>
                Kembali ke Daftar
            </Link>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/web/src/test/purchase/po/components/po-edit.test.tsx`
Expected: PASS — all tests in the file, including the new one and the unaffected `"mounts the editor for a draft PO"` test (still asserts `/purchase/draft/local`).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-edit.tsx apps/web/src/test/purchase/po/components/po-edit.test.tsx
git commit -m "fix(purchase): point po-edit back-link to the PO's own category Open list"
```

---

### Task 7: Manual browser verification

**REQUIRED SKILL:** `frontend-testing`

**Files:** none (verification only)

- [ ] **Step 1: Start the dev server**

Run: `cd apps/web && bun run dev`
Expected: Vite dev server starts on port 3001.

- [ ] **Step 2: Verify the redirect and category routes**

In a browser, log in as a user holding only `purchase:po:local:read` and navigate to `/purchase/po`.
Expected: redirected to `/purchase/po/local`, showing only LOCAL-category Open POs. Attempting `/purchase/po/fragrance` directly redirects to `/`.

Log in as a super-admin (or a user holding all three category reads) and navigate to `/purchase/po`.
Expected: redirected to `/purchase/po/fragrance` (first in priority order); all three `/purchase/po/{fragrance,import,local}` routes load without redirect.

- [ ] **Step 3: Verify the sidebar**

With the local-read-only user from Step 2, open the sidebar.
Expected: "Purchase Order" is a branch (not a direct link) with a single visible child, "Local", pointing to `/purchase/po/local`.

- [ ] **Step 4: Verify the back-links**

Open a non-draft (e.g. `ORDERED`) LOCAL PO's detail page and its edit page.
Expected: both "Kembali ke Daftar" back-links point to `/purchase/po/local`, not the old unified `/purchase/po`.

- [ ] **Step 5: Stop the dev server**

Stop the `bun run dev` process once verification is complete.

---

## Self-Review

**1. Spec coverage** — checked against `docs/superpowers/specs/2026-09-01-po-open-split-design.md`:
- §2 Routes & RBAC (`open-route.tsx`, 3 category route files, redirect-only index, `po-permissions.ts` additions) → Tasks 1-3.
- §3 Sidebar restructure → Task 4.
- §4 Impact on other pages (po-detail.tsx, po-edit.tsx back-links; draft/index.tsx and po/create.tsx pass-through unchanged; po.service.ts BASE untouched) → Tasks 5-6; the two "no change needed" items are intentionally not tasks.
- §5 Tests (route guard, index redirect, sidebar, back-link regression) → covered by each task's test step plus Task 7 manual pass.
- §6 Non-goals → none of them appear as tasks, confirming no scope creep.
- §7 Monorepo flow (single FE track, sequential by file dependency) → reflected in Global Constraints and task ordering (Task 1 before Task 2/3 which import its exports; Task 5/6 after Task 1 for `purchaseOrderOpenRoute`).
- §8 SOP Compliance → F005/F007 BLOCKING carried into Global Constraints; no `any`, no new mutation hooks, file sizes stay small — matches every task's code.

**2. Placeholder scan** — no "TBD"/"TODO"/"similar to Task N" found; every step shows complete code or an exact command with expected output.

**3. Type consistency** — `PurchaseOrderCategory`, `purchaseOrderOpenRoute`, `firstReadablePurchaseOrderCategory`, `validatePurchaseOrderOpenSearch`, `PurchaseOrderOpenPage` are named and typed identically everywhere they're referenced across Tasks 1, 2, 3, 5, and 6.

No gaps found. Plan is ready for execution.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-09-01-po-open-split.md`. Two execution options:

1. **Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

Which approach?
