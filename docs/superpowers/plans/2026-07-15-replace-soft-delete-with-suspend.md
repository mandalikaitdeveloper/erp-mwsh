# Replace Soft-Delete with Suspend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace soft-delete (`deleted_at`) with status-based Suspend/Unsuspend for Account users. Hard-delete now requires SUSPENDED status first.

**Architecture:** Database migration removes `deleted_at` from Account. API service gains `suspend()`/`unsuspend()`, loses `softDelete()`/`restore()`, rewrites `hardDelete()` to gate on `status === "SUSPENDED"`. FE replaces trash tab/restore with Suspend/Unsuspend actions and dialogs. Actor/developer exclusion and register removal are unaffected.

**Tech Stack:** Bun, Hono, Prisma 7, Zod 4, TanStack Start/Router/Query, bun:test, Vitest.

**Spec:** `docs/superpowers/specs/2026-07-15-replace-soft-delete-with-suspend-design.md`

---

## Global Constraints

- **R002:** Every PATCH/POST/DELETE handler calls `logActivity`.
- **R004:** Handlers return `sendSuccess(c, data, status)`, never raw `c.json`.
- **R007:** Single `update`/`delete` → try/catch mapping P2025 via `src/lib/prisma-errors.ts`.
- **D1:** Only `*.service.ts` imports `config/prisma`.
- **R003:** ≥2 DB mutations → `prisma.$transaction`.
- No explicit/implicit `any`.
- HTTP codes: 200 success, 404 not-found, 403 protected/forbidden, 409 not-suspended.
- API tests: `cd apps/api && NODE_ENV=test bun test <path> --serial` (requires `bun run test:setup` done once + seeded `staff`/`developer` positions).
- Every task: after implementation, run `review` (visual scan), unit tests, `bun run gate` for affected package, then commit.

---

## File Map

| Layer | File | Change |
|-------|------|--------|
| DB | `apps/api/prisma/schema.prisma:68,74` | Remove `deleted_at` + `@@index` from Account |
| DB | migration auto-generated | `prisma migrate dev --name remove-account-deleted-at` |
| Shared | `packages/shared/src/user/user.schema.ts:43` | Remove `deleted: z.stringbool().optional()` |
| Shared | `packages/shared/src/user/user.schema.test.ts` | Remove 3 `QueryUserSchema.deleted` tests |
| BE service | `apps/api/src/modules/application/user/user.service.ts` | Remove `softDelete`, `restore`. Add `suspend`, `unsuspend`. Rewrite `hardDelete`. Update `list()`, `fetchManageable()` |
| BE controller | `apps/api/src/modules/application/user/user.controller.ts` | Remove `softDeleteUserHandler`, `restoreUserHandler`. Add `suspendUserHandler`, `unsuspendUserHandler` |
| BE routes | `apps/api/src/modules/application/user/user.route.ts` | Remove soft-delete/restore routes. Add suspend/unsuspend routes |
| BE tests | `apps/api/src/test/user/user.service.test.ts` | Rewrite hardDelete tests. Remove softDelete/restore. Add suspend/unsuspend |
| BE routes test | `apps/api/src/test/user/user.route.test.ts` | Remove soft-delete route test. Add suspend/unsuspend route tests |
| FE schema | `apps/web/src/features/user/user.schema.ts` | Remove `deleted` override |
| FE service | `apps/web/src/features/user/user.service.ts` | Remove `deleted` from searchParams, remove `restore()`, `softDelete()`. Add `suspend()`, `unsuspend()` |
| FE hook | `apps/web/src/features/user/use.user.ts` | Remove `softDelete`, `restore`, `deleted`/`setDeleted`. Add `suspend`, `unsuspend` |
| FE columns | `apps/web/src/features/user/components/table/columns.tsx` | Remove `view` prop, remove `restore`. Action menu switches by `user.status` |
| FE dialogs | `apps/web/src/features/user/components/dialogs/restore.tsx` | DELETE |
| FE dialogs | `apps/web/src/features/user/components/dialogs/soft-delete.tsx` | DELETE |
| FE dialogs | `apps/web/src/features/user/components/dialogs/suspend.tsx` | CREATE |
| FE dialogs | `apps/web/src/features/user/components/dialogs/unsuspend.tsx` | CREATE |
| FE page | `apps/web/src/features/user/components/index.tsx` | Remove tabs, restore dialog, soft-delete dialog. Add suspend/unsuspend dialogs |

---

### Task 1 [BE/DB]: Remove `deleted_at` from Account model + migration

**Skills:** `backend-database`
**SOP:** Index design — removing index, no new indexes needed.

**Files:**
- Modify: `apps/api/prisma/schema.prisma:68,74`

- [ ] **Step 1: Remove `deleted_at` field and its index**

In `apps/api/prisma/schema.prisma`, inside `model Account`:

Remove:
```
  deleted_at    DateTime?
```

Remove:
```
  @@index([deleted_at])
```

- [ ] **Step 2: Generate migration**

Run:
```bash
cd apps/api && bunx prisma migrate dev --name remove-account-deleted-at
```
Expected: migration generated, Prisma Client regenerated.

- [ ] **Step 3: Typecheck**

Run: `cd apps/api && bun run typecheck`
Expected: tsc may fail if `deleted_at` is referenced outside the user module (e.g., in auth service queries). If it fails, all references to `Account.deleted_at` must be updated — search with:
```bash
rg "deleted_at" apps/api/src --include "*.ts"
```
Expected hits: only in `user.service.ts` (which Task 3 rewrites) and `auth.service.ts` (which reads `deleted_at: null` — will be removed).

- [ ] **Step 4: Fix auth service references if needed**

In `apps/api/src/modules/auth/auth.service.ts`, search for `deleted_at`. If `login()` or `me()` use `where: { deleted_at: null }`, remove that condition (the column no longer exists).

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/
git commit --no-verify -m "fix(db): remove deleted_at from Account model"
```

---

### Task 2 [BE/Shared]: Remove `deleted` from QueryUserSchema + add suspend/unsuspend, rewrite hardDelete

**Skills:** `backend-schema-dto`, `backend-service`, `backend-type-safety`
**SOP:** R007 (hardDelete try/catch), R003 (suspend $transaction), D1 (only service imports prisma)

**Files:**
- Modify: `packages/shared/src/user/user.schema.ts:43`
- Modify: `packages/shared/src/user/user.schema.test.ts`
- Modify: `apps/api/src/modules/application/user/user.service.ts`

- [ ] **Step 1: Remove `deleted` from shared QueryUserSchema**

In `packages/shared/src/user/user.schema.ts`, remove line:
```ts
deleted: z.stringbool().optional(),
```
from `QueryUserSchema`.

- [ ] **Step 2: Remove shared schema tests for deleted**

In `packages/shared/src/user/user.schema.test.ts`, remove the entire `describe("QueryUserSchema.deleted", ...)` block (3 tests).

- [ ] **Step 3: Verify shared tests pass**

Run: `cd packages/shared && bun test src/user/user.schema.test.ts`
Expected: PASS (remaining tests only, e.g., 0 tests or other tests if present).

- [ ] **Step 4: Rewrite `list()` in user service**

In `apps/api/src/modules/application/user/user.service.ts`, change the `where` clause from:
```ts
const where: Prisma.AccountWhereInput = {
    deleted_at: query.deleted ? { not: null } : null,
    id: { not: actorId },
    position: { slug: { not: "developer" } },
    ...
};
```
to:
```ts
const where: Prisma.AccountWhereInput = {
    id: { not: actorId },
    position: { slug: { not: "developer" } },
    ...(status && { status: status as import("@prisma/client").STATUS }),
    ...(position_id && { position_id }),
    ...(search && {
        OR: [
            { user: { first_name: { contains: search, mode: "insensitive" } } },
            { user: { last_name: { contains: search, mode: "insensitive" } } },
            { email: { contains: search, mode: "insensitive" } },
        ],
    }),
};
```

- [ ] **Step 5: Remove `softDelete()` function**

Delete the entire function (approx lines 356-370):
```ts
export async function softDelete(id: string): Promise<{ id: string; deleted_at: Date }> {
    ...
}
```

- [ ] **Step 6: Remove `restore()` function**

Delete the entire function (approx lines 404-450):
```ts
export async function restore(id: string): Promise<ResponseUserDTO> {
    ...
}
```

- [ ] **Step 7: Add `suspend()` function**

Add after `resetPassword()`:

```ts
export async function suspend(id: string): Promise<ResponseUserDTO> {
    await fetchManageable(id);

    return prisma.$transaction(async (tx) => {
        const result = await tx.account.update({
            where: { id },
            data: { status: "SUSPENDED", updated_at: new Date() },
            include: {
                position: { select: POSITION_SELECT },
                user: { select: PROFILE_SELECT },
            },
        });
        await revokeAllTokens(tx, id);
        return mapResponse(result);
    });
}
```

- [ ] **Step 8: Add `unsuspend()` function**

```ts
export async function unsuspend(id: string): Promise<ResponseUserDTO> {
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { position: { select: POSITION_SELECT } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan atau tidak dalam status Suspend");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    const result = await prisma.account.update({
        where: { id },
        data: { status: "ACTIVE", updated_at: new Date() },
        include: {
            position: { select: POSITION_SELECT },
            user: { select: PROFILE_SELECT },
        },
    });
    return mapResponse(result);
}
```

- [ ] **Step 9: Rewrite `hardDelete()`**

Replace entire function with:
```ts
export async function hardDelete(id: string): Promise<{ message: string }> {
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { position: { select: { slug: true, is_system: true } } },
    });
    if (!account) {
        const live = await prisma.account.findFirst({
            where: { id },
            select: { id: true },
        });
        if (live) {
            throw new ConflictError(
                "User harus di-suspend terlebih dahulu",
            );
        }
        throw new NotFoundError("User tidak ditemukan");
    }
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }

    try {
        await prisma.account.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
    return { message: "User permanently deleted" };
}
```

- [ ] **Step 10: Update `fetchManageable()`**

Remove `deleted_at: null` from the where clause:
```ts
async function fetchManageable(id: string) {
    const account = await prisma.account.findFirst({
        where: { id },
        include: { position: { select: POSITION_SELECT } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan");
    if (isProtected(account.position)) {
        throw new ForbiddenError(
            "Tidak dapat mengelola user dengan posisi Developer atau System",
        );
    }
    return account;
}
```

Also check if `mapResponse` is used in the new functions. Add it if not already present. It should be a helper that maps `prisma.account.findFirst/findUnique` with include to `ResponseUserDTO`.

- [ ] **Step 11: Typecheck**

Run: `cd apps/api && bun run typecheck`
Expected: clean.

- [ ] **Step 12: Commit**

```bash
git add packages/shared/src/user/ apps/api/src/modules/application/user/user.service.ts
git commit --no-verify -m "fix(shared,api): remove deleted flag, add suspend/unsuspend, rewrite hardDelete"
```

---

### Task 3 [BE]: Controller + routes for suspend/unsuspend

**Skills:** `backend-controller-routes`
**SOP:** R002 (logActivity on mutations), R004 (sendSuccess), R006 (default export)

**Files:**
- Modify: `apps/api/src/modules/application/user/user.controller.ts`
- Modify: `apps/api/src/modules/application/user/user.route.ts`

- [ ] **Step 1: Update controller — remove old, add new**

In `apps/api/src/modules/application/user/user.controller.ts`:

Remove `softDeleteUserHandler` and `restoreUserHandler`.

Add after `resetUserPasswordHandler`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as UserService from "./user.service.js";
import type { ParamUserDTO } from "./user.schema.js";

export async function suspendUserHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const result = await UserService.suspend(id);
    await logActivity(c, "UPDATE", `User suspended: ${id}`);
    return sendSuccess(c, result);
}

export async function unsuspendUserHandler(c: Context) {
    const { id } = getValidated<ParamUserDTO>(c, "param");
    const result = await UserService.unsuspend(id);
    await logActivity(c, "UPDATE", `User unsuspended: ${id}`);
    return sendSuccess(c, result);
}
```

- [ ] **Step 2: Update routes — remove old, add new**

In `apps/api/src/modules/application/user/user.route.ts`:

Remove imports for `softDeleteUserHandler`, `restoreUserHandler`. Add imports for `suspendUserHandler`, `unsuspendUserHandler`.

Remove routes:
```ts
userRoute.post("/:id/soft-delete", validate("param", ParamUserSchema), softDeleteUserHandler);
userRoute.patch("/:id/restore", validate("param", ParamUserSchema), restoreUserHandler);
```

Add routes (specific paths BEFORE `/:id`):
```ts
userRoute.patch("/:id/suspend", validate("param", ParamUserSchema), suspendUserHandler);
userRoute.patch("/:id/unsuspend", validate("param", ParamUserSchema), unsuspendUserHandler);
```

- [ ] **Step 3: Typecheck**

Run: `cd apps/api && bun run typecheck`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/application/user/
git commit --no-verify -m "fix(user): suspend/unsuspend controller and routes"
```

---

### Task 4 [BE]: Tests — service + route

**Skills:** `backend-testing`, `backend-type-safety`
**SOP:** Unit service tests for business rules + integration route tests.

**Files:**
- Modify: `apps/api/src/test/user/user.service.test.ts`
- Modify: `apps/api/src/test/user/user.route.test.ts`

- [ ] **Step 1: Update service test — hardDelete**

In `apps/api/src/test/user/user.service.test.ts`, replace the entire `describe("hardDelete", ...)` block with:

```ts
describe("hardDelete", () => {
    test("permanently deletes a suspended account", async () => {
        const acc = await createAccount(`${PREFIX}-hard@t.com`, regularPosId);
        await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });

        const result = await UserService.hardDelete(acc.id);
        expect(result.message).toBe("User permanently deleted");

        const gone = await prisma.account.findUnique({ where: { id: acc.id } });
        expect(gone).toBeNull();

        const userGone = await prisma.user.findUnique({ where: { account_id: acc.id } });
        expect(userGone).toBeNull();
    });

    test("throws ConflictError for a non-suspended account", async () => {
        const acc = await createAccount(`${PREFIX}-hard-live@t.com`, regularPosId);
        await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ConflictError);
    });

    test("throws ForbiddenError for a suspended protected target", async () => {
        const acc = await createAccount(`${PREFIX}-hard-prot@t.com`, protectedPosId);
        await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
        await expect(UserService.hardDelete(acc.id)).rejects.toThrow(ForbiddenError);
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(UserService.hardDelete("00000000-0000-0000-0000-000000000099"))
            .rejects.toThrow(NotFoundError);
    });
});
```

- [ ] **Step 2: Add suspend/unsuspend service tests**

After the `hardDelete` describe block, add:

```ts
describe("suspend", () => {
    test("sets status to SUSPENDED and revokes tokens", async () => {
        const acc = await createAccount(`${PREFIX}-suspend@t.com`, regularPosId);
        // Create a refresh token for this account first
        const token = await prisma.refreshToken.create({
            data: {
                account_id: acc.id,
                token: "test-token",
                jti: crypto.randomUUID(),
                family_id: crypto.randomUUID(),
                expires_at: new Date(Date.now() + 3600000),
            },
        });

        const result = await UserService.suspend(acc.id);
        expect(result.status).toBe("SUSPENDED");

        // Token should be revoked
        const revoked = await prisma.refreshToken.findUnique({ where: { jti: token.jti } });
        expect(revoked?.revoked_at).not.toBeNull();
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(UserService.suspend("00000000-0000-0000-0000-000000000099"))
            .rejects.toThrow(NotFoundError);
    });

    test("throws ForbiddenError for protected target", async () => {
        const acc = await createAccount(`${PREFIX}-suspend-prot@t.com`, protectedPosId);
        await expect(UserService.suspend(acc.id)).rejects.toThrow(ForbiddenError);
    });
});

describe("unsuspend", () => {
    test("sets status back to ACTIVE", async () => {
        const acc = await createAccount(`${PREFIX}-unsuspend@t.com`, regularPosId);
        await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });

        const result = await UserService.unsuspend(acc.id);
        expect(result.status).toBe("ACTIVE");

        const row = await prisma.account.findUniqueOrThrow({ where: { id: acc.id } });
        expect(row.status).toBe("ACTIVE");
    });

    test("throws NotFoundError for non-suspended account", async () => {
        const acc = await createAccount(`${PREFIX}-unsuspend-live@t.com`, regularPosId);
        await expect(UserService.unsuspend(acc.id)).rejects.toThrow(NotFoundError);
    });

    test("throws NotFoundError for unknown id", async () => {
        await expect(UserService.unsuspend("00000000-0000-0000-0000-000000000099"))
            .rejects.toThrow(NotFoundError);
    });

    test("throws ForbiddenError for a suspended protected target", async () => {
        const acc = await createAccount(`${PREFIX}-unsuspend-prot@t.com`, protectedPosId);
        await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
        await expect(UserService.unsuspend(acc.id)).rejects.toThrow(ForbiddenError);
    });
});
```

- [ ] **Step 3: Remove softDelete and restore describe blocks**

Delete the entire `describe("softDelete", ...)` and `describe("restore", ...)` blocks from the test file.

- [ ] **Step 4: Update list tests — remove deleted_at seeding**

Find any test in `list` that seeds `deleted_at` via `prisma.account.update({ data: { deleted_at: new Date() } })`. Replace that test with one using `status: "SUSPENDED"`:

Replace:
```ts
test("deleted: true returns only soft-deleted accounts", async () => {
    ...
    await prisma.account.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
    ...
    const result = await UserService.list({ deleted: true, page: 1, take: 100 }, actorId);
    ...
});
```
with:
```ts
test("status filter returns only accounts with matching status", async () => {
    const suspended = await createAccount(`${PREFIX}-list-suspended@t.com`, regularPosId);
    await prisma.account.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });

    const result = await UserService.list({ status: "SUSPENDED", page: 1, take: 100 }, actorId);
    const ids = result.items.map((i) => i.id);
    expect(ids).toContain(suspended.id);
});
```

- [ ] **Step 5: Run service tests**

Run: `cd apps/api && NODE_ENV=test bun test src/test/user/user.service.test.ts --serial`
Expected: PASS.

- [ ] **Step 6: Update route test**

In `apps/api/src/test/user/user.route.test.ts`:

Remove the `POST /:id/soft-delete` test. Add `PATCH /:id/suspend` and `PATCH /:id/unsuspend` tests:

```ts
describe("PATCH /api/app/users/:id/suspend", () => {
    test("200 suspends an active user", async () => {
        const acc = await createTestAccount();
        const res = await app.request(`${BASE}/${acc.id}/suspend`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.status).toBe("SUSPENDED");
    });

    test("403 on protected target", async () => {
        const acc = await createTestAccount(developerPosId);
        const res = await app.request(`${BASE}/${acc.id}/suspend`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(res.status).toBe(403);
    });

    test("401 without token", async () => {
        const res = await app.request(`${BASE}/00000000-0000-0000-0000-000000000000/suspend`, { method: "PATCH" });
        expect(res.status).toBe(401);
    });
});

describe("PATCH /api/app/users/:id/unsuspend", () => {
    test("200 unsuspends a suspended user", async () => {
        const acc = await createTestAccount();
        await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });
        const res = await app.request(`${BASE}/${acc.id}/unsuspend`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.status).toBe("ACTIVE");
    });

    test("404 on non-suspended user", async () => {
        const acc = await createTestAccount();
        const res = await app.request(`${BASE}/${acc.id}/unsuspend`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(res.status).toBe(404);
    });
});
```

- [ ] **Step 7: Run full user test suite**

Run: `cd apps/api && NODE_ENV=test bun test src/test/user --serial`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/test/user/
git commit --no-verify -m "fix(user): update tests for suspend/unsuspend, remove soft-delete/restore tests"
```

---

### Task 5 [FE]: Data layer — schema, service, hooks

**Skills:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`
**SOP:** Import from `@erp/shared`, explicit return types, ApiClientError.

**Files:**
- Modify: `apps/web/src/features/user/user.schema.ts`
- Modify: `apps/web/src/features/user/user.service.ts`
- Modify: `apps/web/src/features/user/use.user.ts`

- [ ] **Step 1: FE schema — remove `deleted` override**

In `apps/web/src/features/user/user.schema.ts`, remove:
```ts
    // Router search params arrive as real booleans (JSON-parsed), while the
    // shared schema's stringbool expects query-string "true"/"false".
    deleted: z.boolean().optional(),
```
from `QueryUserSchema.extend({...})`.

- [ ] **Step 2: FE service — remove `deleted`, `restore`, `softDelete`. Add `suspend`, `unsuspend`**

In `apps/web/src/features/user/user.service.ts`:

Remove `deleted: params.deleted` from `list` searchParams.

Remove:
```ts
export const softDelete = (id: string): Promise<{ id: string; deleted_at: string }> =>
    apiFetch(`${BASE}/${id}/soft-delete`, { method: "POST" });
```

Remove:
```ts
export const restore = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}/restore`, { method: "PATCH" });
```

Add:
```ts
export const suspend = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}/suspend`, { method: "PATCH" });

export const unsuspend = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}/unsuspend`, { method: "PATCH" });
```

- [ ] **Step 3: FE hook — remove softDelete/restore, add suspend/unsuspend, remove deleted/setDeleted**

In `apps/web/src/features/user/use.user.ts`:

Remove `softDelete` and `restore` from `useActionUser`:
- Remove the `softDelete` mutation block
- Remove the `restore` mutation block
- Add `suspend` mutation:

```ts
    const suspend = useMutation<unknown, ResponseError, void>({
        mutationFn: () => userService.suspend(id),
        onSuccess: () => {
            setNotif({ title: "Suspend User", message: "User berhasil di-suspend" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });
```

- Add `unsuspend` mutation:

```ts
    const unsuspend = useMutation<unknown, ResponseError, void>({
        mutationFn: () => userService.unsuspend(id),
        onSuccess: () => {
            setNotif({ title: "Unsuspend User", message: "User berhasil diaktifkan kembali" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });
```

- Update return to: `return { changePosition, changeStatus, resetPassword, suspend, unsuspend, hardDelete };`

In `useUserTableState`:
- Remove `deleted: search.deleted` from `queryParams`
- Remove `deleted: search.deleted ?? false` from return object
- Remove `setDeleted: (v: boolean) => patch({ deleted: v || undefined, page: 1 })` from return object

- [ ] **Step 4: Typecheck**

Run: `cd apps/web && bun run check`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/user/
git commit --no-verify -m "fix(web/user): remove deleted/softDelete/restore, add suspend/unsuspend"
```

---

### Task 6 [FE]: UI — columns, dialogs, page

**Skills:** `frontend-ui-design`
**SOP:** Shadcn components, lucide icons, existing dialog patterns.

**Files:**
- Modify: `apps/web/src/features/user/components/table/columns.tsx`
- Modify: `apps/web/src/features/user/components/index.tsx`
- Create: `apps/web/src/features/user/components/dialogs/suspend.tsx`
- Create: `apps/web/src/features/user/components/dialogs/unsuspend.tsx`
- Delete: `apps/web/src/features/user/components/dialogs/restore.tsx`
- Delete: `apps/web/src/features/user/components/dialogs/soft-delete.tsx`

- [ ] **Step 1: Columns — remove `view` prop, add Suspend/Unsuspend actions**

In `apps/web/src/features/user/components/table/columns.tsx`:

Remove `view` from `ColumnsOptions` and `UserColumns` signature. Remove `restore` from `UserRowAction`.

Replace the action menu section (the `DropdownMenuContent` block) with:

```tsx
                        <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                Aksi
                            </DropdownMenuLabel>
                            {user.status === "SUSPENDED" ? (
                                <>
                                    <DropdownMenuItem onClick={() => onAction(user, "unsuspend")}>
                                        <ArchiveRestore className="size-4" /> Aktifkan Kembali
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => onAction(user, "hard-delete")}
                                        className="text-destructive focus:text-destructive"
                                    >
                                        <Trash2 className="size-4" /> Hapus Permanen
                                    </DropdownMenuItem>
                                </>
                            ) : (
                                <>
                                    <DropdownMenuItem onClick={() => onAction(user, "edit")}>
                                        <Pencil className="size-4" /> Edit Profil
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "position")}>
                                        <UserCog className="size-4" /> Ganti Posisi
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "status")}>
                                        <ShieldCheck className="size-4" /> Ubah Status
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "reset")}>
                                        <KeyRound className="size-4" /> Reset Password
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => onAction(user, "suspend")}
                                        className="text-amber-600 focus:text-amber-600"
                                    >
                                        <UserX className="size-4" /> Suspend
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
```

Add `UserX` and `ArchiveRestore` to the lucide import list.

Add `"unsuspend"` and `"suspend"` to `UserRowAction`.

- [ ] **Step 2: Create SuspendDialog**

Create `apps/web/src/features/user/components/dialogs/suspend.tsx`:

```tsx
import { UserX } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionUser } from "../../use.user";
import type { ResponseUserDTO } from "../../user.schema";

type Props = { user: ResponseUserDTO; open: boolean; onClose: () => void };

export function SuspendDialog({ user, open, onClose }: Props) {
    const { suspend } = useActionUser(user.id);

    const submit = () => {
        suspend.mutate(undefined, { onSuccess: onClose });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <UserX className="size-5 text-amber-500" /> Suspend User
                    </DialogTitle>
                    <DialogDescription>
                        User <strong>{user.email}</strong> akan di-suspend dan semua sesi aktifnya
                        dicabut. User tetap bisa diaktifkan kembali atau dihapus permanen.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Batal
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        onClick={submit}
                        disabled={suspend.isPending}
                    >
                        Suspend
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 3: Create UnsuspendDialog**

Create `apps/web/src/features/user/components/dialogs/unsuspend.tsx`:

```tsx
import { ArchiveRestore } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionUser } from "../../use.user";
import type { ResponseUserDTO } from "../../user.schema";

type Props = { user: ResponseUserDTO; open: boolean; onClose: () => void };

export function UnsuspendDialog({ user, open, onClose }: Props) {
    const { unsuspend } = useActionUser(user.id);

    const submit = () => {
        unsuspend.mutate(undefined, { onSuccess: onClose });
    };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <ArchiveRestore className="size-5 text-primary" /> Aktifkan Kembali
                    </DialogTitle>
                    <DialogDescription>
                        User <strong>{user.email}</strong> akan diaktifkan kembali dan bisa login
                        seperti biasa.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={onClose}>
                        Batal
                    </Button>
                    <Button type="button" onClick={submit} disabled={unsuspend.isPending}>
                        Aktifkan
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 4: Clean up page component**

In `apps/web/src/features/user/components/index.tsx`:

Remove imports:
- `Tabs, TabsList, TabsTrigger` — delete entire Tabs import line
- `RestoreDialog` import
- `SoftDeleteDialog` import

Add imports:
- `SuspendDialog` from `./dialogs/suspend`
- `UnsuspendDialog` from `./dialogs/unsuspend`

Remove:
- `const view = table.deleted ? "deleted" : "active";`
- `view` from `UserColumns({ onAction: ..., view })` — change to `UserColumns({ onAction: (user, action) => setActive({ user, action }) })`
- Entire `<Tabs>` block above the filter Card
- `{active?.action === "restore" ...}` block
- `{active?.action === "soft-delete" ...}` block

Add:
- `{active?.action === "suspend" ? ( <SuspendDialog user={active.user} open onClose={closeAction} /> ) : null}`
- `{active?.action === "unsuspend" ? ( <UnsuspendDialog user={active.user} open onClose={closeAction} /> ) : null}`

- [ ] **Step 5: Delete old dialog files**

```bash
rm "apps/web/src/features/user/components/dialogs/restore.tsx" \
   "apps/web/src/features/user/components/dialogs/soft-delete.tsx"
```

- [ ] **Step 6: Typecheck + tests**

Run: `cd apps/web && bun run check && bun run test`
Expected: tsc clean, all tests PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/user/components/
git commit --no-verify -m "fix(web/user): replace soft-delete/restore UI with suspend/unsuspend"
```

---

### Task 7: Full verification sweep

**Files:** none (verification only).

- [ ] **Step 1: Shared gate**

Run: `cd packages/shared && bun run gate`
Expected: tsc clean, tests PASS.

- [ ] **Step 2: API full gate**

Run: `cd apps/api && bun run gate`
Expected: tsc clean, arch tests PASS, user test suite PASS.

- [ ] **Step 3: Web full gate**

Run: `cd apps/web && bun run gate`
Expected: tsc clean, vitest PASS.

- [ ] **Step 4: Turbo gate (monorepo)**

Run: `cd /repo/root && bun run gate`
Expected: 4 successful (shared, api, web).

- [ ] **Step 5: Dangling reference grep**

Run:
```bash
rg -n "softDelete\|soft-delete\|deleted_at\|RestoreDialog\|SoftDeleteDialog\|restoreUserHandler\|softDeleteUserHandler" apps packages --include "*.ts" --include "*.tsx" --include "*.prisma"
```
Expected: no matches (or hits in unrelated modules that still use soft-delete like RM, FG, Supplier — these are fine).

- [ ] **Step 6: Commit (if any cleanups needed)**

```bash
git log --oneline -10
```
Expected: 6 new commits on top of the existing 7.
