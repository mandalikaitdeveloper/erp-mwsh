# Suppliers — Remove Bulk Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove `DELETE /bulk` and `POST /bulk/restore` endpoints from the suppliers module, along with all supporting schema, service functions, controller handlers, route registrations, and tests.

**Architecture:** Pure deletion across 6 files — no new logic introduced. Schema deletion propagates naturally: remove `BulkSlugsSupplierSchema` from schema first, then service, then controller (which imports both), then route (which imports schema + controller). Tests updated to replace bulk-dependent setup with single-record operations.

**Tech Stack:** Bun, Hono, Prisma, Zod, bun:test

## Global Constraints

- Use `bun test` (never jest/vitest)
- Use `rtk tsc --noEmit` for type checking
- All commits on branch `feature/suppliers-remove-bulk`
- Conventional commit format (`refactor(suppliers): ...`)
- Run `rtk tsc --noEmit` to zero errors before each commit

---

## Files Changed

| Action | File |
|--------|------|
| Modify | `src/modules/application/suppliers/supplier.schema.ts` |
| Modify | `src/modules/application/suppliers/supplier.service.ts` |
| Modify | `src/modules/application/suppliers/supplier.controller.ts` |
| Modify | `src/modules/application/suppliers/supplier.route.ts` |
| Modify | `src/test/suppliers/supplier.service.test.ts` |
| Modify | `src/test/suppliers/supplier.routes.test.ts` |

---

### Task 1: Remove bulk from tests

**Files:**
- Modify: `src/test/suppliers/supplier.service.test.ts` (lines 224–240)
- Modify: `src/test/suppliers/supplier.routes.test.ts` (lines 159–203)

**Interfaces:**
- Consumes: nothing from earlier tasks
- Produces: clean test suite with no references to `bulkSoftDelete`/`bulkRestore`

- [ ] **Step 1: Remove `bulkSoftDelete & bulkRestore` describe block from service test**

In `src/test/suppliers/supplier.service.test.ts`, delete lines 224–240 (the entire block including the comment header):

```ts
    // ─── bulkSoftDelete & bulkRestore ─────────────────────────────────────────
    describe("bulkSoftDelete & bulkRestore", () => {
        it("should bulk soft delete and bulk restore", async () => {
            const s1 = await SupplierService.create({ name: "Bulk 1", source: "LOCAL", currency: "IDR" }, actor);
            const s2 = await SupplierService.create({ name: "Bulk 2", source: "LOCAL", currency: "IDR" }, actor);

            const delRes = await SupplierService.bulkSoftDelete([s1.slug, s2.slug], actor);
            expect(delRes.count).toBe(2);

            await expect(SupplierService.bulkSoftDelete(["unknown-1"], actor)).rejects.toThrow(NotFoundError);

            const restRes = await SupplierService.bulkRestore([s1.slug, s2.slug], actor);
            expect(restRes.count).toBe(2);

            await expect(SupplierService.bulkRestore(["unknown-1"], actor)).rejects.toThrow(NotFoundError);
        });
    });
```

The `// ─── cleanTrash` block at line 242 must remain untouched.

- [ ] **Step 2: Replace "Bulk Operations & Trash Clean" with "Trash Clean" in routes test**

In `src/test/suppliers/supplier.routes.test.ts`, replace the entire describe block at lines 159–204 with:

```ts
    describe("Trash Clean", () => {
        it("should clean all trashed suppliers", async () => {
            // Create a supplier and soft-delete it to populate trash
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, name: "Clean Target", phone: "08999" }),
            });
            await app.request("/api/app/suppliers/clean-target", {
                method: "DELETE",
                headers: auth(superToken),
            });

            // Clean trash
            const cleanRes = await app.request("/api/app/suppliers/trash/clean", {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(cleanRes.status).toBe(200);
            const cleanBody = (await cleanRes.json()) as { data: { deleted: number } };
            expect(cleanBody.data.deleted).toBeGreaterThanOrEqual(1);
        });
    });
```

- [ ] **Step 3: Run service tests to confirm they still pass**

```bash
bun test src/test/suppliers/supplier.service.test.ts
```

Expected: all remaining suites green (`create`, `list`, `detail`, `update`, `softDelete`, `restore`, `cleanTrash`, `race condition`). The bulk suite is gone — its absence is correct.

- [ ] **Step 4: Run routes tests — expect failures (bulk routes still exist, implementation not yet removed)**

```bash
bun test src/test/suppliers/supplier.routes.test.ts
```

Expected: "Trash Clean" suite passes. All other suites that existed before should still pass. No bulk-related failures because the bulk test code is now deleted.

- [ ] **Step 5: Commit**

```bash
rtk git add src/test/suppliers/supplier.service.test.ts src/test/suppliers/supplier.routes.test.ts
rtk git commit -m "test(suppliers): remove bulk soft-delete and bulk restore test suites"
```

---

### Task 2: Remove bulk from schema, service, controller, and route

**Files:**
- Modify: `src/modules/application/suppliers/supplier.schema.ts`
- Modify: `src/modules/application/suppliers/supplier.service.ts`
- Modify: `src/modules/application/suppliers/supplier.controller.ts`
- Modify: `src/modules/application/suppliers/supplier.route.ts`

**Interfaces:**
- Consumes: nothing — pure deletion
- Produces: 7-endpoint surface with no bulk exports

- [ ] **Step 1: Remove `BulkSlugsSupplierSchema` and `BulkSlugsSupplierDTO` from schema**

In `src/modules/application/suppliers/supplier.schema.ts`, delete the last 4 lines:

```ts
export const BulkSlugsSupplierSchema = z.object({
    slugs: z.array(z.string().trim().min(1)).min(1, "Minimal 1 supplier harus dipilih"),
});
export type BulkSlugsSupplierDTO = z.input<typeof BulkSlugsSupplierSchema>;
```

The file should now end after `export type ParamSupplierDTO = z.input<typeof ParamSupplierSchema>;`.

- [ ] **Step 2: Remove `bulkSoftDelete` and `bulkRestore` from service**

In `src/modules/application/suppliers/supplier.service.ts`, delete lines 185–223:

```ts
export const bulkSoftDelete = async (
    slugs: string[],
    actorEmail: string,
): Promise<{ count: number }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug: { in: slugs }, deleted_at: null },
        data:  { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0) throw new NotFoundError("Tidak ada supplier aktif yang cocok untuk dihapus");
    return { count: result.count };
};

export const bulkRestore = async (
    slugs: string[],
    actorEmail: string,
): Promise<{ count: number }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug: { in: slugs }, deleted_at: { not: null } },
        data:  { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0) throw new NotFoundError("Tidak ada supplier di trash yang cocok untuk direstore");
    return { count: result.count };
};
```

The file should now end with `export const cleanTrash = ...`.

- [ ] **Step 3: Remove bulk handler and import from controller**

In `src/modules/application/suppliers/supplier.controller.ts`:

**Remove** `BulkSlugsSupplierDTO` from the import block. The import becomes:

```ts
import type {
    RequestSupplierDTO,
    QuerySupplierDTO,
    ParamSupplierDTO,
} from "./supplier.schema.js";
```

**Delete** the two bulk handler functions (lines 51–73):

```ts
export const bulkSoftDeleteHandler = async (c: Context) => {
    const { slugs } = getValidated<BulkSlugsSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.bulkSoftDelete(slugs, actorEmail);
    await logActivity(c, "DELETE", `Bulk soft deleted ${data.count} suppliers`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => { ... }  // keep this

export const bulkRestoreHandler = async (c: Context) => {
    const { slugs } = getValidated<BulkSlugsSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.bulkRestore(slugs, actorEmail);
    await logActivity(c, "UPDATE", `Bulk restored ${data.count} suppliers`);
    return sendSuccess(c, data, 200);
};
```

Keep `restoreHandler` and `cleanTrashHandler`. The final controller exports: `listHandler`, `detailHandler`, `createHandler`, `updateHandler`, `softDeleteHandler`, `restoreHandler`, `cleanTrashHandler`.

- [ ] **Step 4: Remove bulk routes and imports from route**

In `src/modules/application/suppliers/supplier.route.ts`:

**Remove** `BulkSlugsSupplierSchema` from the schema import:

```ts
import {
    RequestSupplierSchema,
    QuerySupplierSchema,
    ParamSupplierSchema,
} from "./supplier.schema.js";
```

**Remove** `bulkSoftDeleteHandler` and `bulkRestoreHandler` from the controller import:

```ts
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanTrashHandler,
} from "./supplier.controller.js";
```

**Delete** the two bulk route registrations and update the comment:

```ts
// Static routes MUST be registered before dynamic /:slug
supplierRoute.delete(
    "/trash/clean",
    requirePerm("supplier:delete"),
    cleanTrashHandler,
);
```

The `DELETE /bulk` and `POST /bulk/restore` route blocks are removed entirely. The route file ends with `export default supplierRoute;`.

- [ ] **Step 5: Type-check — must be 0 errors**

```bash
rtk tsc --noEmit
```

Expected output: `0 errors`

If any error appears, it means a reference to the deleted exports was missed. Fix before continuing.

- [ ] **Step 6: Run full test suite**

```bash
bun test src/test/suppliers/
```

Expected: all tests green. Count should be lower than before (bulk suites gone). No failures.

- [ ] **Step 7: Commit**

```bash
rtk git add src/modules/application/suppliers/supplier.schema.ts src/modules/application/suppliers/supplier.service.ts src/modules/application/suppliers/supplier.controller.ts src/modules/application/suppliers/supplier.route.ts
rtk git commit -m "refactor(suppliers): remove bulk soft-delete and bulk restore"
```

---

## Self-Review

**Spec coverage:**
- ✅ `BulkSlugsSupplierSchema` / `BulkSlugsSupplierDTO` deleted (Task 2 Step 1)
- ✅ `bulkSoftDelete` / `bulkRestore` service fns deleted (Task 2 Step 2)
- ✅ `bulkSoftDeleteHandler` / `bulkRestoreHandler` deleted (Task 2 Step 3)
- ✅ `DELETE /bulk` and `POST /bulk/restore` routes deleted (Task 2 Step 4)
- ✅ `bulkSoftDelete & bulkRestore` service test suite deleted (Task 1 Step 1)
- ✅ Routes test bulk setup replaced with single-op (Task 1 Step 2)
- ✅ TypeScript check enforced before commit (Task 2 Step 5)
- ✅ Full test suite run after implementation deletion (Task 2 Step 6)

**Placeholder scan:** No TBD/TODO. All steps have exact code.

**Type consistency:** No cross-task type references — pure deletion. N/A.
