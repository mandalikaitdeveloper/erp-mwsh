# Split Purchase Order (Open) by Category

**Date:** 2026-09-01
**Branch:** `feature/po-open-split`
**Status:** Approved design
**Scope:** Frontend-only. Replicate the existing PO Draft category split
(`/purchase/draft/{fragrance,import,local}`) onto the currently-unified
`/purchase/po` list, so Open PO navigation, routing, and RBAC gating mirror
Draft exactly. Backend, shared schema, and permission registry are unchanged.

## 1. Decision Summary

Purchase Order RBAC is already category-scoped end-to-end on the backend
([`2026-08-31-po-category-rbac-design.md`](./2026-08-31-po-category-rbac-design.md)):
`po.service.ts`'s `list()` translates an actor's readable categories into
Supplier-relation predicates, and every detail/action endpoint resolves the
PO's derived category before authorizing. The **Draft** list already exposes
this split as three routes (`/purchase/draft/fragrance|import|local`), each
gated by its own `purchase:po:{category}:read` key. The **Open** list
(`/purchase/po`) does not — it is a single unified route gated by the OR of
all three read keys, so a Fragrance-only buyer currently sees Import and
Local Open POs mixed into one table (list rows are still BE-filtered to their
own category server-side, but there's no route/sidebar boundary matching
Draft, and the URL doesn't scope to one category the way Draft does).

This design replicates the Draft pattern onto Open: three category routes,
each independently RBAC-gated, plus a redirect at the old `/purchase/po`
path and a sidebar restructure. No backend change, no new permission key, no
new shared schema — this is route/component/config work only.

## 2. Routes & RBAC

Mirror `draft-route.tsx` / `purchase/draft/{category}/index.tsx` exactly.

**New files:**
- `apps/web/src/features/purchase/po/components/open-route.tsx` — the
  `PurchaseOrderOpenPage` component + `validatePurchaseOrderOpenSearch`,
  structured identically to `draft-route.tsx`:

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

  Unlike Draft, Open does not pin `status`, so there is no `openScope`
  equivalent to Draft's `draftScope` — only `category` is forced.

- `apps/web/src/app/(application)/purchase/po/fragrance/index.tsx`,
  `.../po/import/index.tsx`, `.../po/local/index.tsx` — one per category,
  identical shape to `purchase/draft/{category}/index.tsx`:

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

  (swap `FRAGRANCE` for `IMPORT`/`LOCAL` in the other two files).

  These are **static** route segments (`fragrance`, `import`, `local`), so
  they coexist with the existing dynamic `/purchase/po/$slug` detail route —
  TanStack Router resolves static segments before dynamic params at the same
  depth, matching how `/purchase/draft/fragrance` already coexists with no
  conflicting dynamic sibling under `/purchase/draft`.

**Modified file:**
- `apps/web/src/app/(application)/purchase/po/index.tsx` — no longer renders
  the unified list. `beforeLoad` picks the first category (in
  FRAGRANCE → IMPORT → LOCAL order) the current user can read and redirects
  there; falls back to `/` if none. Add a small helper next to
  `requirePermission`'s logic so this stays testable and doesn't duplicate
  permission-reading:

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

  This mirrors `purchase/draft/index.tsx`'s existing redirect-only shape,
  except it picks a category instead of a fixed target, since (unlike the
  draft index, which safely redirects to `/purchase/po` regardless of
  permission) an unconditional redirect target doesn't exist for Open — the
  old `/purchase/po` route itself is being split.

  `firstReadablePurchaseOrderCategory(store)` (new export in
  `po-permissions.ts`) reads `currentUserAtom` / `isSuperAdminAtom` from the
  store exactly as `requirePermission` does (super-admin → first category;
  otherwise first category whose read key is in `user.permissions`; no user
  loaded or no match → `null`). This is safe because the parent
  `/(application)` shell route's `beforeLoad` already awaits `/me` and
  populates `currentUserAtom` before any child route's `beforeLoad` runs
  (`apps/web/src/app/(application)/route.tsx`), so there is no
  bootstrap-race window here the way `requirePermission`'s own doc comment
  describes for other contexts.

- `apps/web/src/features/purchase/po/po-permissions.ts` — add:
  ```ts
  export const purchaseOrderOpenRoute: Record<PurchaseOrderCategory, string> = {
      FRAGRANCE: "/purchase/po/fragrance",
      IMPORT: "/purchase/po/import",
      LOCAL: "/purchase/po/local",
  };

  export function firstReadablePurchaseOrderCategory(store: Store): PurchaseOrderCategory | null {
      if (isServer) return null;
      const user = store.get(currentUserAtom);
      if (!user) return null;
      if (store.get(isSuperAdminAtom)) return "FRAGRANCE";
      const perms = user.permissions ?? [];
      const order: PurchaseOrderCategory[] = ["FRAGRANCE", "IMPORT", "LOCAL"];
      return order.find((c) => perms.includes(poPermission(c, "read"))) ?? null;
  }
  ```
  (needs the same `Store`/`isServer`/`currentUserAtom`/`isSuperAdminAtom`
  imports `require-permission.ts` already uses).

`PurchaseOrderListPage` (`components/index.tsx`) and
`usePurchaseOrderTableState` (`use.po.ts`) already accept/forward `category`
and already strip `status: "DRAFT"` for non-draft modes — no changes needed
there; passing `category` through `mode="open"` is new usage of an existing
prop, not a new code path.

## 3. Sidebar

Mirror the "Purchase Draft" branch shape exactly. "Purchase Order" changes
from a single leaf link to a branch with three children, in
`apps/web/src/components/layout/sidebar.config.ts`:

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

All icons (`ClipboardList`, `FlaskConical`, `TruckElectric`, `Store`) are
already imported in this file for the Draft branch and Suppliers group — no
new imports. `filterSidebarItems`, `filterSidebarGroups`, `isPathActive`, and
`BLOCKED_SUBMODULES` are generic tree operations already exercised by the
Draft branch's identical shape; no changes needed. No new `BLOCKED_SUBMODULES`
entry is needed either: `fragrance`/`import`/`local` under `/purchase/po` are
themselves leaf nav targets (like under `/purchase/draft`), not sub-paths of
a parent link that also has its own separate nav item.

## 4. Impact on Other Pages

- **`apps/web/src/features/purchase/po/components/po-detail.tsx:47`** —
  `const listRoute = po.status === "DRAFT" ? purchaseOrderDraftRoute[po.category] : "/purchase/po";`
  changes to:
  `const listRoute = po.status === "DRAFT" ? purchaseOrderDraftRoute[po.category] : purchaseOrderOpenRoute[po.category];`
  so the back-link from a non-draft PO's detail page lands on that PO's own
  category list instead of the old unified path (which now just redirects
  again, adding an unnecessary hop and losing any list-page filter state).

- **`apps/web/src/features/purchase/po/components/po-edit.tsx:18`** —
  `<Link to={data.status === "DRAFT" ? purchaseOrderDraftRoute[data.category] : "/purchase/po"}>`
  changes the same way, to `purchaseOrderOpenRoute[data.category]`.

- **`apps/web/src/app/(application)/purchase/draft/index.tsx`** and
  **`apps/web/src/app/(application)/purchase/po/create.tsx`** — both already
  redirect to `/purchase/po` on entry. No change needed: they'll just pass
  through one extra redirect hop (the new category-picking `beforeLoad`)
  before landing on a concrete category route. Functionally identical to
  today, one more hop.

- **`apps/web/src/features/purchase/po/po.service.ts:18`** —
  `const BASE = "/purchase/po";` is the backend API path prefix, unrelated to
  FE routing. Not touched.

- No other `"/purchase/po"` string literals exist outside the files above
  (confirmed via `grep -rn '"/purchase/po"' apps/web/src`).

## 5. Tests

Mirror the existing Draft-route test coverage:
- Route guard: a user holding only one category's read permission is
  redirected away from the other two category routes and from `/`-fallback
  when they hold none.
- `/purchase/po` index redirects to the first readable category in
  FRAGRANCE → IMPORT → LOCAL order, and to `/` for a user with no PO read
  permission.
- Sidebar: "Purchase Order" branch renders its Fragrance/Import/Local
  children gated individually, collapses to nothing for a user with none of
  the three reads, and the branch itself is hidden (not just childless) in
  that case.
- Back-link regression: `po-detail.tsx` and `po-edit.tsx` navigate to the
  PO's own category route for non-draft POs, and to the matching draft route
  for draft POs (existing behavior, unchanged).

## 6. Non-goals

- Any backend, shared-schema, or permission-registry change — the category
  RBAC boundary is already enforced server-side per
  `2026-08-31-po-category-rbac-design.md`.
- A new `PurchaseOrderListMode` — `"open"` already exists and already
  supports a `category` prop end-to-end.
- Splitting Open-by-RM, Candidates, or any other PO surface not already
  split for Draft.
- Persisting a "default category" preference per user.

## 7. Monorepo Development Flow

No shared contract change — there is no fork point. This is a single FE
track: route files → `po-permissions.ts` helpers → sidebar config → two
back-link fixes, in that order (each step is a small, mostly-independent
diff; only the route files depend on `po-permissions.ts`'s new exports
existing first).

## 8. Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | New code uses the existing `PurchaseOrderCategory`/`PermissionKey`/`Store` types; no `any`. |
| Return type `unknown` — use specific DTO (F006) | yes | `firstReadablePurchaseOrderCategory` returns `PurchaseOrderCategory \| null`, not `unknown`. |
| Mutation-hook naming (F002) | N/A | No new mutation hooks; this design adds no `useMutation` calls. |
| Component ≤400 lines (F003, advisory) | yes | `open-route.tsx` is a small file mirroring `draft-route.tsx` (~20 lines); `PurchaseOrderListPage` is unmodified. |
| useMutation explicit generic (F004) | N/A | No new `useMutation` calls. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | `validatePurchaseOrderOpenSearch` reuses `QueryPurchaseOrderSchema` from `@erp/shared`; no local `z.object` for wire contracts. |
| No z.coerce.* — strict contract, FE converts at form boundary (F007, BLOCKING) | yes | No new schema or coercion introduced; existing `QueryPurchaseOrderSchema` usage unchanged. |
| No cross-feature .service.ts import (FS1) | yes | All new/changed files stay within the `purchase/po` feature and `components/layout` (sidebar config, which already imports `@/shared/permissions`, not a feature service). |
| Layer direction (FL1-FL3) | yes | `po-permissions.ts` (schema/permission layer) → `open-route.tsx`/route files (component/route layer) → sidebar config (app-level nav config); no upward imports. |
| Leaf-prefix naming (FN1) | yes | `open-route.tsx` follows the existing `draft-route.tsx` naming convention; no dotted-compound repeats. |
