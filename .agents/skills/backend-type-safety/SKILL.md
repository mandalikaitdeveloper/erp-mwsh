---
name: backend-type-safety
description: Use when writing or reviewing any TypeScript in ERP Flamboyan backend (api/ — schema, service, controller, routes, lib, worker) — avoiding explicit/implicit `any`, lazy `unknown`, forced casts; narrowing via type guards/Zod; Prisma generated types, Prisma.TransactionClient, $queryRaw row types. Cross-cutting rule across all backend-dev-flow layers.
---

# Backend — Type Safety

Applies to all layers: schema, service, controller, routes, lib, worker.

## Prohibited

- ❌ `any` — explicit (`x: any`) or implicit (unannotated params, untyped callbacks)
- ❌ Lazy `unknown` — allowed only as initial type from truly unknown sources (JSON.parse, error catch); must be narrowed before use
- ❌ Forced cast — `as any`, `as unknown as X` without a `// reason: <technical limitation>` comment
- ❌ `z.coerce.*` in any schema — `z.coerce.number()` / `.boolean()` / `.date()` silently convert and mask type bugs. Use strict `z.number()`/`z.boolean()` at the JSON-body contract and explicit `z.string().transform(...).pipe(<strict>)` only at string boundaries (URL query/param) or for wire dates. See `backend-schema-dto` "Strict Schemas — NO `z.coerce()`".

## Replacements

| Case | Anti-pattern | Use instead |
|---|---|---|
| Transaction client | `tx: any` | `tx: Prisma.TransactionClient` |
| Generic Prisma delegate (upsert helpers) | `model: any` | Explicit type literal with `upsert` signature |
| `$queryRaw` result | `$queryRaw<any[]>` | `$queryRaw<Array<{ id: number; name: string }>>` or `Array<Record<string, unknown>>` + Zod narrow |
| Nested relation access | `(item.product_type as any)?.name` | Use Prisma `include` — relations are strongly typed from generated client |
| Hono body | `c.get("body") as any` | `getValidated<RequestFeatureDTO>(c, "json")` |
| Error catch | `catch (e: any)` | `catch (e)` (TS default `unknown`) → narrow via `instanceof Prisma.PrismaClientKnownRequestError` / `instanceof Error` |

## Last-resort hierarchy

1. `Record<string, unknown>` or explicit type literal — always prefer
2. `unknown` + narrow — not `any`
3. `any` — prohibited; write `@types/...` declaration in `src/types/` instead

## Verify before commit

```bash
bun run typecheck
```

No new errors allowed. Never disable `noImplicitAny`.

## Cross-references

`backend-service` — `$queryRaw` row types, `Prisma.TransactionClient`, P2002 error narrowing | `backend-controller-routes` — `getValidated<RequestFeatureDTO>` | `backend-import-pipeline` — narrowing `job.returnvalue`/`job.progress`
