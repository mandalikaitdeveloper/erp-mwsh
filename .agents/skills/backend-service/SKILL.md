---
name: backend-service
description: Use when writing or modifying `[feature].service.ts` in the ERP Flamboyan api — business logic, CRUD via Prisma, raw SQL ($queryRaw/unnest/ON CONFLICT), $transaction, and anti-bug patterns for N+1/race conditions (TOCTOU)/transaction timeout. Only layer that touches the database.
---

# Backend — Service Layer

Only layer that imports `config/prisma`. Functional exports (not static class). All mutations ≥2 → `$transaction` (R003). Single `update/delete/upsert` → try/catch P2025/P2002 (R007).

## Before writing any service code

1. Read spec in `apps/api/docs/superpowers/specs/<topic>-design.md`
2. Read one neighbor `.service.ts` from `docs/conventions/reference-features.md`
3. Identify: needs `$transaction`? needs P2025/P2002 mapping? needs `SELECT FOR UPDATE`?

## Signature pattern

```ts
import type { RequestUserDTO, ResponseUserDTO, QueryUserDTO } from "./user.schema.js";
import type { PaginatedResponse } from "../../../types/index.js";

export const create = async (data: RequestUserDTO, actorEmail: string): Promise<ResponseUserDTO> => { ... };
export const update = async (slug: string, data: Partial<RequestUserDTO>, actorEmail: string): Promise<ResponseUserDTO> => { ... };
export const list   = async (query: QueryUserDTO): Promise<PaginatedResponse<ResponseUserDTO, QueryUserDTO>> => { ... };
// list returns: { items, total, page, take, query } — echo-back query is SOP for all list endpoints
```

Name the param `data` → enables `prisma.X.update({ where: { slug }, data })` shorthand. Prisma skips `undefined` fields natively — no manual spread needed. `null` passes through for explicit clear.

Mutating functions (`create`, `update`, `delete`, `changeStatus`) take `actorEmail: string` as last param — sourced from controller via `(c.get("user") as RequestUser).email`. Pass to `updated_by` field and `logActivity`.

## List / Pagination SOP

All list functions MUST use `GetPagination` from `src/lib/utils/pagination.ts` — never manual `skip = (page-1) * take`.

```ts
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";

export const list = async (
    query: QueryUserDTO,
): Promise<PaginatedResponse<ResponseUserDTO, QueryUserDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 20));

    const where: Prisma.UserWhereInput = {
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && { name: { contains: query.search, mode: "insensitive" } }),
    };

    const [items, total] = await Promise.all([
        prisma.user.findMany({ where, skip, take, orderBy: { updated_at: "desc" } }),
        prisma.user.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,   // echo-back — FE uses this to restore filter state
    };
};
```

`GetPagination(page, take)` returns `{ skip, take }` — clamps both to min 1. Never recompute `skip` outside this util.

`PaginatedResponse<T, Q>` shape: `{ items: T[], total: number, page: number, take: number, query: Q }`. Import from `src/types/index.ts`.

## Raw SQL rules (when ORM is insufficient)

| Rule | Correct | Wrong |
|---|---|---|
| Parameterize | `` prisma.$queryRaw`WHERE id = ${id}` `` | `` $queryRawUnsafe(`WHERE id = '${id}'`) `` |
| Row type | `$queryRaw<Array<{ id: number; name: string }>>` | `$queryRaw<any[]>` |
| Dynamic identifier | `z.enum([...])` whitelist | raw string interpolation |
| Array param | `Prisma.join(values)` or `unnest(${ids}::int[])` | loop with `$executeRaw` per item |
| Multi-statement | inside `$transaction` | two `$executeRaw` outside tx |

## Anti-bug checklist

| Bug | Detection | Fix |
|---|---|---|
| **N+1** | `for/map` with `await prisma.*` inside | `include` or batch `IN` + in-memory map |
| **TOCTOU** | `findFirst` then `create` on same unique field | catch `P2002` instead of pre-check |
| **Counter race** | read → modify → write on stock/counter | `{ decrement: n }` + `where: { stock: { gte: n } }` |
| **Cross-table** | two mutations without tx | `prisma.$transaction(async tx => { ... })` |
| **Tx timeout** | bulk loop inside single tx | chunk to 500 rows, tx per chunk + `{ timeout: 120_000 }` |
| **Serial promises** | sequential `await` for independent ops | `Promise.all([...])` (only if no write conflict) |
| **Floating promise** | `prisma.log.create(...)` without `await` | always `await`; enable `no-floating-promises` eslint rule |
| **Verbose PATCH spread** | `...(data.x !== undefined && { x: data.x })` | `data` shorthand — Prisma skips `undefined` natively |

## Before commit

```bash
# Grep N+1 candidates
grep -nE "for .*await|map.*async.*await" src/modules/application/<scope>/
# Typecheck (especially raw SQL row types)
bun run typecheck
```

- Every `where`/`orderBy` column has `@@index` or `@unique` in schema
- Every `acquireLock` has `releaseLock` in `finally`
- Race condition test: 2 parallel requests → 1 success + 1 error 400

## Cross-references

`backend-database` — index design | `backend-schema-dto` — DTOs | `backend-import-pipeline` — Redis lock + chunked bulk upsert | `backend-type-safety` — no `any` in raw SQL rows | `backend-testing` — race condition tests
