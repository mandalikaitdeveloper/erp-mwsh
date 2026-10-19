# Soft Delete — Trash, Restore, Clean Trash, Suspend (D11)

Soft delete is not the default. Use it only when users must restore data, or when history still
references the row (suppliers, FG, RM, divisions). Posted records are never deleted; they change
status or get a reversal (S13). Everything else uses hard delete with the activity log as history.
Accounts use status (suspend) instead of `deleted_at`.

## Lifecycle

```
active (deleted_at IS NULL)
  │  DELETE /:slug  → updateMany({ where: { slug, deleted_at: null }, data: { deleted_at: new Date() } })
  ▼
trashed (deleted_at IS NOT NULL)   ← POST /:slug/restore sets deleted_at = null
  │  DELETE /trash/clean → deleteMany({ where: { deleted_at: { not: null } } })   (manual, permissioned)
  ▼
gone
```

ERP has no archive table and no retention job. Clean trash is a user action with the module's
delete permission and an activity log entry (`CLEAN`).

## 1. Schema

```prisma
model Supplier {
  // ...
  slug       String    @unique
  deleted_at DateTime?
  updated_by String?

  @@index([deleted_at])
  @@index([deleted_at, updated_at])     // the default list order
  @@index([deleted_at, name])           // the name sort
  @@index([source, name], where: raw("is_fragrance = false AND deleted_at IS NULL"), map: "suppliers_general_active_source_name_idx")
  @@map("suppliers")
}
```

Checklist:
- [ ] `deleted_at DateTime?`.
- [ ] List indexes lead with `deleted_at` (equality) and end with the sort column, or are partial
      on `deleted_at IS NULL`.
- [ ] A unique column that must be reusable after delete uses a partial unique index
      (`@@unique([field], where: raw("deleted_at IS NULL"), map: "...")`). Otherwise the create
      and restore paths map P2002 to a business error.
- [ ] `onDelete: Restrict` on relations from history tables, so clean trash cannot delete a
      referenced row (map P2003 to 409).

## 2. Service reads

Every normal read filters `deleted_at: null`. The trash list reads `deleted_at: { not: null }`:

```ts
deleted_at: query.trash ? { not: null } : null,
```

A detail lookup treats a trashed row as missing: `if (!row || row.deleted_at !== null) throw new NotFoundError(…)`.
Workers that must see trashed rows (the sheet sync delete branch) read without the filter and say so in a comment.

## 3. Soft delete and restore

```ts
export const softDelete = async (slug: string, actorEmail: string): Promise<{ deleted: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at !== null) throw new BadRequestError("Supplier sudah ada di trash");

    // conditional write: a parallel delete cannot run twice (D12)
    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: null },
        data: { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0) throw new BadRequestError("Supplier sudah ada di trash");
    void enqueueSupplierSheetSync({ action: "delete", supplierId: existing.id, slug });
    return { deleted: true };
};
```

Restore is the mirror: `where: { slug, deleted_at: { not: null } }`, `data: { deleted_at: null }`.
Map P2002 on restore when another active row now owns a unique value.

Routes (register static paths before `/:slug`):

| Route | Permission | Activity |
|---|---|---|
| `DELETE /:slug` | `<module>:delete` | `DELETE` |
| `POST /:slug/restore` | `<module>:restore` (or `:delete` when the module has no restore key) | `UPDATE` |
| `DELETE /trash/clean` | `<module>:delete` | `CLEAN` |
| `GET /?trash=true` | `<module>:read` | — |

## 4. Status instead of `deleted_at` (accounts)

`Account` has no `deleted_at`. `status` is `PENDING | ACTIVE | SUSPENDED` (`enum STATUS`).
- Suspend and unsuspend are conditional status updates; a suspended account fails `requireActive` (403).
- Hard delete is allowed only from `SUSPENDED`, re-checked in the write:
  `deleteMany({ where: { id, status: "SUSPENDED" } })`, `count === 0` → 404 (TOCTOU guard).
- An actor cannot suspend or delete their own account, and protected roles stay under system control.

## 5. Tests

- A trashed row is absent from the list and the detail (404), and present in `?trash=true`.
- Delete twice → 400 the second time; restore of an active row → 400.
- Two parallel deletes → one success (T07).
- Clean trash removes only trashed rows; a referenced row returns 409 and stays.
- A unique value of a trashed row: reusable (partial unique) or a clear 400 (full unique), as the module decided.
