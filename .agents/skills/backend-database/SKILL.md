---
name: backend-database
description: Use when defining or modifying Prisma models in `schema.prisma` for ERP Mandalika — new models, relations, enums, soft-delete, index design (@@index/@@unique/composite/GIN trgm), or migrations. First layer of backend-dev-flow; must be done before schema/service.
---

# Backend — Database Model & Index Design

Foundation layer of `backend-dev-flow`. Wrong model/index design causes N+1, full table scans, or expensive future migrations.

**Location:** `apps/api/prisma/schema.prisma`

## Before Writing Code

1. Read spec: `apps/api/docs/superpowers/specs/<topic>-design.md`
2. Read one neighbor model block as reference (e.g., `Outlet*` for master data)
3. Identify index needs: which columns appear in `where`/`orderBy`/`join`?
4. State contract: fields, relations, enums, soft-delete, composite key

## Index Design Rules

**Every column used in `where` / `orderBy` / `join` must have an index before merge.**

| Query pattern | Required index |
|---------------|----------------|
| `where: { unique_col: x }` | `@unique` (Prisma auto-creates) |
| `where: { fk_id: x }` | `@@index([fk_id])` on child model |
| `orderBy: { updated_at: "desc" }` with pagination | `@@index([updated_at])` |
| `where: { status: x }` + `orderBy: { updated_at }` | `@@index([status, updated_at])` composite |
| `where: { deleted_at: null }` (soft-delete) | `@@index([deleted_at])` |
| `where: { name: { contains: q, mode: "insensitive" } }` | GIN trigram index (raw SQL migration) |
| `where: { name: { startsWith: q } }` | B-tree sufficient (anchored prefix is sargable) |

## GIN Trigram Index (for full-text search)

```sql
-- prisma/migrations/<ts>_add_search_indexes/migration.sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "table_name_trgm" ON "table_name" USING GIN (name gin_trgm_ops);
```

Use `prisma migrate dev --create-only` then manually edit migration SQL for raw GIN indexes.

## Checklist Before Commit

1. All `where`/`orderBy` columns have `@@index` or `@unique`
2. Run `EXPLAIN ANALYZE` on new list/search endpoints — no `Seq Scan` on large tables
3. Re-generate Prisma Client after model changes: `bunx prisma generate`

## Cross-References

- `backend-dev-flow` — end-to-end orchestrator
- `backend-schema-dto` — Zod schema layer (next after database)
- `backend-service` — queries that use these indexes; verify N+1 and race conditions
- `backend-type-safety` — no `any` in raw SQL row types
