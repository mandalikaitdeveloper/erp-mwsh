# Replace Soft-Delete with Suspend — Design Spec

## Problem

The Account model uses `deleted_at` for soft-delete alongside `status` (ACTIVE/PENDING/SUSPENDED). This gives two parallel inactivation mechanisms. The project convention should use `status` only, eliminating `deleted_at` entirely.

## Solution

Remove `deleted_at` from the `Account` model. Replace soft-delete with **Suspend** (status = SUSPENDED + revoke tokens) and restore with **Unsuspend** (status = ACTIVE). Hard-delete requires status = SUSPENDED first.

## Scope

### In scope
- Account model: remove `deleted_at` column + migration
- Shared schema: remove `deleted` from `QueryUserSchema`
- API service: add `suspend`/`unsuspend`, rewrite `hardDelete`, remove `softDelete`/`restore`
- API controller/routes: add suspend/unsuspend handlers, remove soft-delete/restore
- API tests: update for new behavior
- FE data layer: remove `deleted`/`restore`/`softDelete`, add `suspend`/`unsuspend`
- FE UI: remove trash tab, SoftDeleteDialog, RestoreDialog; add SuspendDialog, UnsuspendDialog
- FE columns: action menu context-aware by `user.status`

### Out of scope
- Other models (RawMaterial, FinishedGood, Supplier, Fragrance) — keep existing `deleted_at`
- Register removal (already done, unrelated)
- Actor/developer list exclusion (already done, unrelated)

---

## Database

### Account model changes

Remove `deleted_at` and its index. `status` becomes the sole inactivation flag.

```prisma
model Account {
  id            String         @id @default(uuid())
  email         String         @unique @db.VarChar(100)
  password      String         @db.Text
  status        STATUS         @default(PENDING)
  position_id   String
  position      Position       @relation(fields: [position_id], references: [id])
  created_at    DateTime       @default(now())
  updated_at    DateTime       @updatedAt
  // REMOVE: deleted_at    DateTime?
  user          User?
  refreshTokens RefreshToken[]

  @@index([position_id])
  @@index([email, status])
  // REMOVE: @@index([deleted_at]])
  @@map("accounts")
}
```

**Migration**: `prisma migrate dev --name remove-account-deleted-at`

No new indexes needed. The existing `@@index([email, status])` covers status-filtered lookups.

### Account `fetchManageable` guard

The existing `fetchManageable` helper filters `where: { id, deleted_at: null }`. Since `deleted_at` is removed, this condition becomes a no-op. Change to `where: { id }` only — the function's purpose is existence + protected check, not status.

---

## API — Service (`user.service.ts`)

### `list(query, actorId)`

Remove `deleted_at` from where clause. Keep actor exclusion, developer exclusion, status filter, search, position filter.

```ts
const where: Prisma.AccountWhereInput = {
    id: { not: actorId },
    position: { slug: { not: "developer" } },
    ...(status && { status: status as import("@prisma/client").STATUS }),
    ...(position_id && { position_id }),
    ...(search && { OR: [ /* user first_name, last_name, email */ ] }),
};
```

### `suspend(id)`

Check manageability via `fetchManageable`, then set status to `SUSPENDED` and revoke all refresh tokens in a transaction.

```ts
export async function suspend(id: string): Promise<ResponseUserDTO> {
    await fetchManageable(id);
    return prisma.$transaction(async (tx) => {
        const result = await tx.account.update({
            where: { id },
            data: { status: "SUSPENDED", updated_at: new Date() },
            include: { position: { select: POSITION_SELECT }, user: { select: PROFILE_SELECT } },
        });
        await revokeAllTokens(tx, id);
        return mapResponse(result);
    });
}
```

### `unsuspend(id)`

Find account by id + status SUSPENDED. If not found → `NotFoundError`. Set status to ACTIVE.

```ts
export async function unsuspend(id: string): Promise<ResponseUserDTO> {
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { position: { select: POSITION_SELECT } },
    });
    if (!account) throw new NotFoundError("User tidak ditemukan atau tidak dalam status Suspend");
    if (isProtected(account.position)) throw new ForbiddenError("Tidak dapat mengelola user dengan posisi Developer atau System");

    const result = await prisma.account.update({
        where: { id },
        data: { status: "ACTIVE", updated_at: new Date() },
        include: { position: { select: POSITION_SELECT }, user: { select: PROFILE_SELECT } },
    });
    return mapResponse(result);
}
```

### `hardDelete(id)`

Require `status === "SUSPENDED"`. If not suspended → `ConflictError`. Check protected. Delete permanently.

```ts
export async function hardDelete(id: string): Promise<{ message: string }> {
    const account = await prisma.account.findFirst({
        where: { id, status: "SUSPENDED" },
        include: { position: { select: { slug: true, is_system: true } } },
    });
    if (!account) {
        const live = await prisma.account.findFirst({ where: { id }, select: { id: true } });
        if (live) throw new ConflictError("User harus di-suspend terlebih dahulu");
        throw new NotFoundError("User tidak ditemukan");
    }
    if (isProtected(account.position)) throw new ForbiddenError("Tidak dapat mengelola user dengan posisi Developer atau System");

    try {
        await prisma.account.delete({ where: { id } });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("User tidak ditemukan");
        throw err;
    }
    return { message: "User permanently deleted" };
}
```

### Removed

- `softDelete()` — replaced by `suspend()`
- `restore()` — replaced by `unsuspend()`

### `fetchManageable(id)`

Remove `deleted_at: null` from where filter since the column no longer exists.

---

## API — Controller (`user.controller.ts`)

| Handler | Change |
|---------|--------|
| `softDeleteUserHandler` | REMOVE |
| `restoreUserHandler` | REMOVE |
| `suspendUserHandler` | ADD — `logActivity(c, "UPDATE", ...)` |
| `unsuspendUserHandler` | ADD — `logActivity(c, "UPDATE", ...)` |
| `hardDeleteUserHandler` | KEEP (signature unchanged, service behavior changed) |

---

## API — Routes (`user.route.ts`)

| Route | Change |
|-------|--------|
| `DELETE /:id/hard` | KEEP — no change |
| `POST /:id/soft-delete` | REMOVE |
| `PATCH /:id/restore` | REMOVE |
| `PATCH /:id/suspend` | ADD |
| `PATCH /:id/unsuspend` | ADD |

Route ordering: specific paths before `/:id`.

---

## API — Tests

### Service tests
- `list`: Remove `deleted_at: true` test. Update `deleted_at` seeding to use `status`.
- Remove `describe("softDelete")`, `describe("restore")`
- Add `describe("suspend")`, `describe("unsuspend")`
- Rewrite `describe("hardDelete")` to check SUSPENDED status

### Route tests
- Remove soft-delete route test
- Add suspend/unsuspend route tests

---

## FE — Data Layer

### Schema (`user.schema.ts`)

Remove `deleted: z.boolean().optional()` override. `QueryUserDTO` no longer carries `deleted`.

### Service (`user.service.ts`)

- Remove `deleted` from `list` searchParams
- Remove `restore()`, `softDelete()`
- Add `suspend(id): Promise<ResponseUserDTO>`, `unsuspend(id): Promise<ResponseUserDTO>`

### Hook (`use.user.ts`)

- `useActionUser`: Remove `softDelete`, `restore`. Add `suspend`, `unsuspend` mutations.
- `useUserTableState`: Remove `deleted`, `setDeleted`.

---

## FE — UI

### Columns (`columns.tsx`)

- Remove `view` prop from `ColumnsOptions` and `UserColumns`
- Remove `restore` from `UserRowAction`
- Action menu switches by `user.status`:
  - **ACTIVE / PENDING**: Edit Profil, Ganti Posisi, Ubah Status, Reset Password, **Suspend**
  - **SUSPENDED**: **Unsuspend**, **Hapus Permanen**

### Dialogs

| File | Change |
|------|--------|
| `restore.tsx` | DELETE |
| `soft-delete.tsx` | DELETE |
| `hard-delete.tsx` | KEEP (messaging already correct) |
| `suspend.tsx` | CREATE — confirmation dialog, calls `suspend` mutation |
| `unsuspend.tsx` | CREATE — confirmation dialog, calls `unsuspend` mutation |

### Page (`index.tsx`)

- Remove Tabs import
- Remove `view` derivation
- Pass plain `UserColumns({ onAction })` (no `view`)
- Remove `RestoreDialog`, `SoftDeleteDialog`
- Add `SuspendDialog`, `UnsuspendDialog`

---

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | N/A | Schema changes are removals, no new schemas |
| Mutation handler logActivity (R002) | Yes | `suspendUserHandler` and `unsuspendUserHandler` call `logActivity(c, "UPDATE", ...)` |
| ≥2 mutations → $transaction (R003) | Yes | `suspend()` uses `$transaction` for status update + revokeTokens |
| Single mutation try/catch (R007) | Yes | `hardDelete()` wraps `prisma.account.delete()` in try/catch for P2025 |
| ApiResponse not c.json (R004) | Yes | All handlers use `sendSuccess(c, data, code)` |
| Route default export (R006) | N/A | No route changes that affect export |
| DB-isolation — only service touches prisma (D1) | Yes | Only `*.service.ts` imports `config/prisma` |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Standard module structure, no new files |
| Index design (backend-database) | N/A | Removing index, not adding |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL |
| HTTP status codes (backend-controller-routes) | Yes | 200 success, 404 not found, 409 not-suspended, 403 protected |
| Type safety — no any (backend-type-safety) | Yes | All types from Prisma generated client and Zod DTOs |
| Testing — unit + integration (backend-testing) | Yes | Service unit tests for suspend/unsuspend/hardDelete; route integration tests |
| Import pipeline (backend-import-pipeline) | N/A | No import changes |
| Export CSV (backend-export-csv) | N/A | No export changes |

---

## Implementation Order

```
Task 1 [DB]      Remove deleted_at from Account model + migration
Task 2 [BE+SHARED]  Shared: remove deleted flag. API: add suspend/unsuspend, rewrite hardDelete, remove softDelete/restore
Task 3 [BE]      Controller + routes for suspend/unsuspend
Task 4 [BE]      Tests: service + route
Task 5 [FE]      Schema, service, hooks
Task 6 [FE]      UI: columns, dialogs, page
```
