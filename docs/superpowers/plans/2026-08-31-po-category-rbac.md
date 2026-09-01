# Supplier-Derived Purchase Order RBAC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restrict every Purchase Order lifecycle operation independently to Fragrance, Import, or Local, deriving each PO's current category from its Supplier.

**Architecture:** Do not persist a PO category. A typed shared response category is derived from `Supplier.is_fragrance` and `Supplier.source` whenever a PO is read or authorized. Backend services remain the security boundary; the frontend consumes the derived response category only to hide controls that would predictably return 403.

**Tech Stack:** Bun, Prisma/PostgreSQL, Hono, Zod 4 in `@erp/shared`, PASETO RBAC, TanStack Start, React 19, TanStack Query, Vitest, React Testing Library.

---

## File map

| File | Responsibility |
|---|---|
| `packages/shared/src/enums.ts` | Wire-only `FRAGRANCE | IMPORT | LOCAL` category values and type. |
| `packages/shared/src/purchase/po/po.schema.ts` | Required derived category in every PO response; never in requests. |
| `packages/shared/src/rbac/permissions.ts` | 18 category/action permission keys and catalog group metadata. |
| `packages/shared/src/rbac/permission/permission.schema.ts` | Optional catalog group-label field. |
| `apps/api/src/modules/application/purchase/po/po.service.ts` | Supplier classification, list relation predicates, PO lifecycle authorization and response mapping. |
| `apps/api/src/modules/application/purchase/po/{po,receipt,open-by-rm,suppliers}/**` | Authenticated route entry; resolve current Supplier classification before data access/mutation. |
| `apps/api/src/modules/application/purchase/po/candidates/**` | Exact Fragrance/Import/Local read/write gates. |
| `apps/web/src/features/rbac/**`, `sidebar.config.ts`, purchase routes | Three permission groups, navigation and any-category guards. |
| `apps/web/src/features/purchase/po/**` | Category/action mapper and control visibility from derived `po.category`. |

## Global constraints

- **No database change:** do not add `PurchaseOrder.category`, a Prisma enum, migration, backfill, or category index.
- Classification is exactly `is_fragrance === true` → `FRAGRANCE`; otherwise `source === IMPORT` → `IMPORT`; otherwise `LOCAL`.
- Supplier changes intentionally reclassify all related POs, including historical POs.
- `PurchaseOrder.source` remains creation origin and is never used for RBAC.
- `category` is response-only. The client must never submit it.
- Use the existing `is_system` bypass. Every negative fixture sets `is_system: false`.
- No new keys are assigned to non-system Positions automatically. Supplier RBAC/pages are out of scope.
- Do not touch the unrelated existing `apps/web/package.json` modification.
- Backend list/detail/action services must derive authorization from Supplier data in the same query/transaction that resolves the PO. Frontend checks are UX only.

### Task 1: Remove the rejected snapshot experiment

**Files:**
- Restore: `apps/api/prisma/schema.prisma`
- Delete: `apps/api/prisma/migrations/20260831000000_add_purchase_order_category/migration.sql`
- Restore: `apps/api/src/test/purchase/po/po.database.test.ts`

- [ ] **Step 1: Remove only the uncommitted snapshot experiment**

Restore the three exploratory changes from their current branch baseline. Do not restore `apps/web/package.json`, the approved spec, or this plan.

- [ ] **Step 2: Roll back the locally applied test migration**

The exploratory migration was applied only to `flamboyan_test`. Run fixed SQL against that test database:

```sql
DROP INDEX IF EXISTS "purchase_orders_category_created_at_id_idx";
ALTER TABLE "purchase_orders" DROP COLUMN IF EXISTS "category";
DROP TYPE IF EXISTS "PurchaseOrderCategory";
DELETE FROM "_prisma_migrations"
WHERE migration_name = '20260831000000_add_purchase_order_category';
```

Use Prisma `$executeRawUnsafe` only as a one-off shell command with this fixed, non-user-controlled SQL; do not add it to application source.

- [ ] **Step 3: Verify the database model has no category snapshot**

Run from `apps/api/`:

```bash
bunx prisma generate
bun test src/test/purchase/po/po.database.test.ts
```

Expected: PASS; `PurchaseOrderCreateInput` does not require `category`, and the database test suite sees no rejected snapshot test.

### Task 2: Publish the derived category and permission contract

**Required skills:** `backend-schema-dto`, `frontend-schema-dto`, `rbac-permissions`, `test-driven-development`

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/rbac/permission/permission.schema.ts`
- Create: `packages/shared/src/purchase/po/po.schema.test.ts`
- Create: `packages/shared/src/rbac/permissions.test.ts`

- [ ] **Step 1: Write failing shared tests**

Require response `category`, reject its absence, and assert exactly 18 `purchase:po:` keys while all removed legacy PO/receipt/candidate keys are invalid:

```ts
test("PO response requires its Supplier-derived category", () => {
  expect(ResponsePurchaseOrderSchema.safeParse({ ...validPo, category: "LOCAL" }).success).toBe(true);
  expect(ResponsePurchaseOrderSchema.safeParse(validPo).success).toBe(false);
});

test("registry has only category-scoped PO lifecycle permissions", () => {
  expect(isValidPermissionKey("purchase:po:import:receive")).toBe(true);
  expect(isValidPermissionKey("purchase:po:read")).toBe(false);
  expect(getAllPermissionKeys().filter((key) => key.startsWith("purchase:po:")).length).toBe(18);
});
```

- [ ] **Step 2: Verify tests fail**

Run from `packages/shared/`:

```bash
bun test src/purchase/po/po.schema.test.ts src/rbac/permissions.test.ts
```

Expected: FAIL because category and replacement keys do not exist.

- [ ] **Step 3: Add the response-only category contract**

In `enums.ts` add:

```ts
export const PurchaseOrderCategory = ["FRAGRANCE", "IMPORT", "LOCAL"] as const;
export const PurchaseOrderCategoryEnumSchema = z.enum(PurchaseOrderCategory);
export type PurchaseOrderCategoryDTO = z.infer<typeof PurchaseOrderCategoryEnumSchema>;
```

Add `category: z.enum(PurchaseOrderCategory)` only to `ResponsePurchaseOrderSchema`; leave `RequestPurchaseOrderSchema` unchanged.

- [ ] **Step 4: Replace the purchase catalog with 18 leaves**

Create six leaves per category with exact keys:

```text
purchase:po:{fragrance|import|local}:{read|write|delete|order|receive|reverse}
```

Each leaf carries `group: "Purchase Order — Fragrance|Import|Local"`. Extend `flattenCatalog`'s leaf constraint with optional `group?: string`, return `group` from `getAllPermissions()`, and add `group: z.string().max(100).optional()` to `ResponsePermissionItemSchema`. Do not alter non-Purchase catalog leaves.

- [ ] **Step 5: Verify and commit the contract gate**

```bash
bun test src/purchase/po/po.schema.test.ts src/rbac/permissions.test.ts
bun run check
```

Expected: PASS.

### Task 3: Centralize Supplier-derived authorization in the PO service

**Required skills:** `backend-service`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`

- [ ] **Step 1: Write failing classification and dynamic reclassification tests**

```ts
test("fragrance classification takes precedence over Supplier source", () => {
  expect(derivePurchaseOrderCategory({ is_fragrance: true, source: "IMPORT" })).toBe("FRAGRANCE");
  expect(derivePurchaseOrderCategory({ is_fragrance: false, source: "IMPORT" })).toBe("IMPORT");
  expect(derivePurchaseOrderCategory({ is_fragrance: false, source: "LOCAL" })).toBe("LOCAL");
});

test("Supplier changes dynamically reclassify an existing PO", async () => {
  const po = await createDraft(localDraft, ACTOR_EMAIL, localWriteActor);
  await prisma.supplier.update({
    where: { slug: localDraft.supplier_slug },
    data: { source: "IMPORT", is_fragrance: false },
  });
  await expect(detail(po.slug, localReadActor)).rejects.toThrow(ForbiddenError);
  expect((await detail(po.slug, importReadActor)).category).toBe("IMPORT");
});

test("list returns only POs whose current Suppliers are readable", async () => {
  const result = await list({ page: 1, take: 25 }, importReadActor);
  expect(result.items.every((po) => po.category === "IMPORT")).toBe(true);
});
```

All non-system negative actors explicitly set `is_system: false`.

- [ ] **Step 2: Run focused tests and verify failure**

```bash
bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="classification|reclassify|readable"
```

Expected: FAIL because helper, actor parameters and response category do not exist.

- [ ] **Step 3: Add one typed authorization utility**

Use `PurchaseOrderCategoryDTO` from shared and an exhaustive permission table—no computed-key cast:

```ts
type PurchaseOrderAction = "read" | "write" | "delete" | "order" | "receive" | "reverse";

export function derivePurchaseOrderCategory(supplier: {
  is_fragrance: boolean;
  source: "LOCAL" | "IMPORT";
}): PurchaseOrderCategoryDTO {
  if (supplier.is_fragrance) return "FRAGRANCE";
  return supplier.source === "IMPORT" ? "IMPORT" : "LOCAL";
}

export function assertPurchaseOrderPermission(
  user: RequestUser,
  supplier: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" },
  action: PurchaseOrderAction,
): void {
  const category = derivePurchaseOrderCategory(supplier);
  const permission = PURCHASE_ORDER_PERMISSIONS[category][action];
  if (user.is_system || user.perms.includes(permission)) return;
  throw new ForbiddenError(`Permission required: ${permission}`);
}
```

Also add a typed `supplierCategoryWhere(readableCategories)` helper returning Prisma Supplier relation predicates. Preserve fragrance precedence by requiring `is_fragrance: false` for Import and Local.

- [ ] **Step 4: Thread Supplier classification through PO reads and writes**

1. Add Supplier `source` and `is_fragrance` to list/detail/locked PO payloads.
2. Map `category` from those Supplier fields into every PO response.
3. `createDraft`: classify the locked selected Supplier and require `write`.
4. `replaceDraft`: require `write` for the existing PO's current locked Supplier and for the newly selected locked Supplier.
5. `list(query, actor)`: translate readable category keys into `supplier: { is: { OR: [...] } }`; zero readable categories returns an empty page without querying PO rows.
6. `detail(slug, actor)`: resolve PO+Supplier then require `read` before mapping.
7. `deleteDraft`, `orderPurchaseOrder`, `amendPurchaseOrder`, `cancelPurchaseOrder`: accept actor and require the matching action from the locked PO's current Supplier before mutation.

- [ ] **Step 5: Verify PO service behavior**

```bash
bun test src/test/purchase/po/po.service.test.ts
```

Expected: PASS, including Supplier reclassification and system bypass.

### Task 4: Enforce dynamic category authorization on routes and derived PO data

**Required skills:** `backend-controller-routes`, `backend-service`, `backend-testing`, `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/po.{route,controller}.ts`
- Modify: `apps/api/src/modules/application/purchase/po/receipt/receipt.{route,controller,service}.ts`
- Modify: `apps/api/src/modules/application/purchase/po/open-by-rm/open-by-rm.{route,controller,service}.ts`
- Modify: `apps/api/src/modules/application/purchase/po/suppliers/suppliers.{route,controller,service}.ts`
- Modify: corresponding tests under `apps/api/src/test/purchase/po/`

- [ ] **Step 1: Write failing route isolation tests**

Cover 401, non-system 403, exact-category success and system bypass. Include Supplier reclassification after PO/receipt creation:

```ts
test("moving a PO Supplier from Local to Import changes detail authorization", async () => {
  await prisma.supplier.update({ where: { id: supplierId }, data: { source: "IMPORT" } });
  expect((await app.request(`/api/app/purchase/po/${poSlug}`, { headers: auth(localReadToken) })).status).toBe(403);
  expect((await app.request(`/api/app/purchase/po/${poSlug}`, { headers: auth(importReadToken) })).status).toBe(200);
});
```

- [ ] **Step 2: Verify route tests fail**

```bash
bun test src/test/purchase/po/po.routes.test.ts src/test/purchase/po/suppliers/suppliers.routes.test.ts
```

Expected: FAIL because routes/controllers use deleted generic keys and do not pass actors.

- [ ] **Step 3: Make data-dependent PO routes authenticate-only**

Remove `deriveDraftWriteAuthorization`, `DraftWriteAuthorization`, and deleted generic `requirePerm`/`requireAnyPerm` gates. Add one typed route-entry middleware that only rejects an absent user. Keep every existing `validate` middleware. Forward `c.get("user")` to list, detail, create, replace, delete, order, amend and cancel services. Preserve status codes and `logActivity`.

- [ ] **Step 4: Gate receipts and PO-derived reads through current Supplier data**

1. Receipt create/reverse lock queries join `purchase_orders` to `suppliers` and return `source` + `is_fragrance`.
2. Require `receive`/`reverse` before stock mutation.
3. Open-by-RM includes Supplier classification in its query and excludes unauthorized PO lines before computing/returning totals; never leak another category's metadata.
4. Supplier-comparison routes require the candidate scope's exact read key before returning comparison metadata.

- [ ] **Step 5: Verify integration behavior**

```bash
bun test src/test/purchase/po/po.routes.test.ts src/test/purchase/po/open-by-rm/open-by-rm.service.test.ts src/test/purchase/po/suppliers/suppliers.routes.test.ts
```

Expected: PASS.

### Task 5: Convert candidate endpoints to three exact category permissions

**Required skills:** `backend-controller-routes`, `backend-service`, `backend-testing`, `rbac-permissions`

**Files:**
- Modify: `apps/api/src/modules/application/purchase/po/candidates/**`
- Modify: `apps/api/src/test/purchase/po/candidates/**`

- [ ] **Step 1: Write failing cross-category candidate tests**

For Fragrance, Import and Local, assert exact read success plus two cross-category 403s. For add-to-draft, assert exact write success and that the central `createDraft(..., actor)` rechecks the selected Supplier classification transactionally.

- [ ] **Step 2: Verify candidate tests fail**

```bash
bun test src/test/purchase/po/candidates/buckets.routes.test.ts src/test/purchase/po/candidates/candidates.routes.test.ts
```

- [ ] **Step 3: Apply exact route mapping**

| Endpoint | Read | Draft write |
|---|---|---|
| `candidates/fragrance` | `fragranceRead` | `fragranceWrite` |
| `candidates/general/import` | `importRead` | `importWrite` |
| `candidates/general/local` | `localRead` | `localWrite` |

Add scoped Import/Local compare and add-to-draft handlers where used by the UI. Remove legacy combined candidate endpoints that depend on deleted generic keys. Every add action delegates to central `createDraft`, which derives category from the locked selected Supplier.

- [ ] **Step 4: Verify candidates**

```bash
bun test src/test/purchase/po/candidates
```

Expected: PASS.

### Task 6: Update frontend grouping, guards and category-aware controls

**Required skills:** `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`

**Files:**
- Modify: `apps/web/src/features/rbac/permission/use.permission.ts`
- Modify: `apps/web/src/features/rbac/position/components/permissions-dialog.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Modify: `apps/web/src/app/(application)/purchase/**`
- Create: `apps/web/src/features/purchase/po/po-permissions.ts`
- Modify: `apps/web/src/features/purchase/po/**`
- Modify/create corresponding tests under `apps/web/src/test/`

- [ ] **Step 1: Write failing grouping, navigation and action tests**

Cover three independent permission-dialog groups; sidebar category leaves; list/detail any-read; create/edit any-write; and row/detail/receipt controls keyed from each response's derived category. Extend every PO fixture with `category`.

- [ ] **Step 2: Verify focused frontend tests fail**

```bash
bunx vitest run src/test/purchase/po/rbac.test.tsx src/test/layout/sidebar.permissions.test.ts src/test/rbac/permissions-grouping.test.tsx src/test/purchase/po/components src/test/purchase/po/receipt src/test/purchase/po/candidates
```

- [ ] **Step 3: Consume catalog groups and update route/sidebar gates**

Use `perm.group ?? existingFallbackLabel(perm.module)` for presentation. Use arrays of all three category reads for list/detail and all three writes for create/edit. Sidebar candidate leaves use their exact category read key. Preserve `isSuperAdminAtom` as the only frontend bypass.

- [ ] **Step 4: Add one frontend category/action mapper**

```ts
type Action = "read" | "write" | "delete" | "order" | "receive" | "reverse";
type Category = ResponsePurchaseOrderDTO["category"];

export const poPermission = (category: Category, action: Action): PermissionKey =>
  permissions[category][action];
```

Implement `permissions` as an exhaustive `Record<Category, Record<Action, PermissionKey>>`. Use it for list/detail/edit/delete/order/receipt/reversal controls. The returned `po.category` is a current server-derived value; backend authorization remains authoritative if Supplier changes after fetch.

- [ ] **Step 5: Split candidate scopes and endpoints**

Use `"fragrance" | "import" | "local"`, exact service functions/query keys and exact read/write props. Keep existing PO/candidate root invalidation; do not add a new cache namespace.

- [ ] **Step 6: Verify frontend behavior**

```bash
bunx vitest run src/test/purchase/po src/test/layout/sidebar.permissions.test.ts src/test/rbac/permissions-grouping.test.tsx
```

Expected: PASS.

### Task 7: Split Purchase Draft into exact category pages

**Required skills:** `backend-schema-dto`, `backend-service`, `backend-testing`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `rbac-permissions`

**Files:**
- Modify: `packages/shared/src/purchase/po/po.schema.ts`
- Modify: `packages/shared/src/purchase/po/po.schema.test.ts`
- Modify: `apps/api/src/modules/application/purchase/po/po.service.ts`
- Modify: `apps/api/src/test/purchase/po/po.service.test.ts`
- Modify: `apps/api/src/test/purchase/po/po.routes.test.ts`
- Replace: `apps/web/src/app/(application)/purchase/draft/index.tsx`
- Create: `apps/web/src/app/(application)/purchase/draft/{fragrance,import,local}/index.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Modify: `apps/web/src/features/purchase/po/components/{index,po-create,po-detail}.tsx`
- Modify: `apps/web/src/features/purchase/po/components/form/**`
- Modify: `apps/web/src/features/purchase/po/use.po.ts`
- Modify: corresponding frontend tests under `apps/web/src/test/purchase/po/**` and `apps/web/src/test/layout/sidebar.permissions.test.ts`

- [ ] **Step 1: Write failing shared/API query-filter tests**

Extend `QueryPurchaseOrderSchema` with an optional strict `category` query field using the existing wire-only category enum. Prove that category filtering follows the Supplier dynamically:

```ts
test("PO query accepts only exact Supplier-derived categories", () => {
  expect(QueryPurchaseOrderSchema.parse({ category: "FRAGRANCE" }).category).toBe("FRAGRANCE");
  expect(QueryPurchaseOrderSchema.safeParse({ category: "GENERAL" }).success).toBe(false);
});

test("category list filter follows current Supplier classification", async () => {
  const before = await list({ page: 1, take: 25, status: "DRAFT", category: "LOCAL" }, localReadActor);
  expect(before.items.some((po) => po.slug === poSlug)).toBe(true);
  await prisma.supplier.update({ where: { id: supplierId }, data: { source: "IMPORT" } });
  const after = await list({ page: 1, take: 25, status: "DRAFT", category: "IMPORT" }, importReadActor);
  expect(after.items.some((po) => po.slug === poSlug)).toBe(true);
});
```

- [ ] **Step 2: Run focused shared/API tests and verify RED**

```bash
# packages/shared
bun test src/purchase/po/po.schema.test.ts

# apps/api
bun test src/test/purchase/po/po.service.test.ts --test-name-pattern="category list filter"
```

Expected: FAIL because the query category does not exist and list cannot apply it.

- [ ] **Step 3: Implement minimal dynamic category filter**

Add `category: z.enum(PurchaseOrderCategory).optional()` to `QueryPurchaseOrderSchema`. In `po.service.list`, intersect the requested category with the categories readable by the actor. If the requested category is unreadable, return an empty page; otherwise add the existing Supplier relation predicate for exactly that category. Do not add a database column or trust client category for mutation authorization.

- [ ] **Step 4: Write failing frontend route/sidebar tests**

Prove:

```text
/purchase/draft/fragrance → status=DRAFT, category=FRAGRANCE, exact fragranceRead
/purchase/draft/import    → status=DRAFT, category=IMPORT, exact importRead
/purchase/draft/local     → status=DRAFT, category=LOCAL, exact localRead
```

Assert sidebar Purchase Draft has exactly three children, each with exact read permission. Assert `/purchase/draft` redirects to `/purchase/po` and never renders a combined draft list.

- [ ] **Step 5: Create the three draft routes and legacy redirect**

Each route parses search with forced scope last so URL search cannot escape category/status:

```ts
QueryPurchaseOrderSchema.parse({
  page: 1,
  take: 25,
  sort_by: "po_date",
  sort_order: "desc",
  ...search,
  status: "DRAFT",
  category: "FRAGRANCE", // route-specific
});
```

Use exact `PERMISSIONS.purchase.<category>Read` in `beforeLoad`. Keep `/purchase/draft` as a redirect-only route to `/purchase/po`; no combined list component remains.

- [ ] **Step 6: Restrict create action and Supplier options by route category**

Pass route category into `PurchaseOrderListPage` and the existing editor/drawer. Show **Buat Draft** only for the matching exact write key. Filter Supplier options by the current route category using Supplier `is_fragrance`/`source`; never use PO source. On submission, central backend `createDraft` remains authoritative and returns 403 if the Supplier changed category after fetch.

Do not duplicate the editor. Add a category prop to the existing component and one reusable Supplier classification helper/filter.

- [ ] **Step 7: Update create success, detail back-link and draft navigation**

Map the server-derived category to routes:

```ts
const draftRoute = {
  FRAGRANCE: "/purchase/draft/fragrance",
  IMPORT: "/purchase/draft/import",
  LOCAL: "/purchase/draft/local",
} as const;
```

After successful create, navigate using the returned PO category. Draft detail/edit back actions use the same map. Non-DRAFT POs continue returning to `/purchase/po`.

- [ ] **Step 8: Verify Task 7**

```bash
# shared
bun test src/purchase/po/po.schema.test.ts

# API
bun test src/test/purchase/po/po.service.test.ts src/test/purchase/po/po.routes.test.ts

# web
bunx vitest run src/test/purchase/po src/test/layout/sidebar.permissions.test.ts
bun run typecheck
```

Expected: all PASS; generated route tree contains the three category draft paths and no combined draft page behavior.

### Task 8: Full verification and authorization audit

**Required skills:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

- [ ] **Step 1: Run targeted suites and checks**

```bash
# packages/shared
bun run test
bun run check

# apps/api
bun test src/test/purchase/po
bun run typecheck
bun run check

# apps/web
bunx vitest run src/test/purchase/po src/test/layout/sidebar.permissions.test.ts src/test/rbac/permissions-grouping.test.tsx
bun run typecheck
bun run check
```

- [ ] **Step 2: Audit every backend path**

Confirm list filtering, detail, create/replace, delete, order/amend/cancel, receipt/reverse, candidates, Open-by-RM and supplier comparison all derive category from current Supplier data. Confirm no response leaks unauthorized PO metadata and all negative fixtures use `is_system: false`.

- [ ] **Step 3: Audit frontend enforcement**

Confirm route guards and sidebar use exact registry arrays, each PO action uses returned category, and no role/wildcard bypass is reimplemented outside `isSuperAdminAtom`.

- [ ] **Step 4: Prove no rejected snapshot or legacy key remains**

Search source/tests for `PurchaseOrder.category` persistence, migration names and deleted keys. References are allowed only in the approved spec's explicit non-goal and historical documentation updated as part of this feature.

- [ ] **Step 5: Run monorepo gate and inspect final diff**

```bash
bun run gate
git diff --check
git status --short
```

Expected: all exit 0; `apps/web/package.json` remains untouched by this feature.

## Plan self-review

- **Spec coverage:** shared response + 18-key contract (Task 2); dynamic Supplier classification and reclassification (Task 3); PO/receipt/derived routes (Task 4); candidates (Task 5); frontend grouping/guards/actions (Task 6); category-specific Draft pages/create flow (Task 7); security and regression gates (Task 8).
- **No database snapshot:** Task 1 removes the rejected experiment; all later tasks query Supplier fields.
- **No compatibility grant:** no seed or Position assignment changes are planned.
- **Type consistency:** response category is exactly `FRAGRANCE | IMPORT | LOCAL`; actions are exactly `read | write | delete | order | receive | reverse`.
- **YAGNI:** no new dependency, category table, cache, wildcard hierarchy, or realtime permission revocation.
