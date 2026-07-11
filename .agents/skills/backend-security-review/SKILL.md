---
name: backend-security-review
description: Use when a backend feature in apps/api/src/modules/application/ is done (after backend-dev-flow Step E) and needs a security gate before commit — especially when the feature adds new routes, file imports, raw SQL, or queue workers. Catches authorization gaps, SQL injection, data exposure, and file upload abuse in the Hono + Prisma + Bun stack.
---

# Backend Security Review

Security gate after `backend-dev-flow` Step E (Routes), before `backend-testing`.

```
Step A→B→C→D→E (Routes) → [backend-security-review] → backend-testing
```

## Checklist

### 1. Authorization — per route (REQUIRED)

Every route in `application/` must have explicit `requirePerm`. No inherited auth from parent router.

| Route type | Required middleware |
|---|---|
| GET list/detail | `requirePerm(P.VIEW.key)` |
| POST create | `requirePerm(P.CREATE.key)` |
| PATCH/PUT | `requirePerm(P.UPDATE.key)` |
| DELETE | `requirePerm(P.DELETE.key)` |
| POST preview/dry-run/status | `requirePerm(P.VIEW.key)` |
| GET export | `requirePerm(P.VIEW.key)` |
| POST import execute | `requirePerm(P.CREATE.key)` + `requirePerm(P.UPDATE.key)` |

**Most common miss — preview/status sub-routes:**
```ts
// ❌ data leak — no requirePerm
importRoute.post("/preview", previewHandler);

// ✅ explicit on every sub-route
importRoute.post("/preview", requirePerm(P.VIEW.key), previewHandler);
importRoute.get("/status/:import_id", requirePerm(P.VIEW.key), getStatusHandler);
```

### 2. Database safety

| Check | Safe | Unsafe |
|---|---|---|
| Raw SQL | `` Prisma.sql`WHERE code = ${input}` `` | `` $queryRaw(`WHERE code = '${input}'`) `` |
| Dynamic ORDER BY | `z.enum(["name","created_at"])` | `z.string()` piped to `orderBy` |
| Bulk params | `Prisma.join(validatedArray)` | string concat from user input |

Every `$queryRaw`/`$executeRaw` — all interpolations must use `Prisma.sql` template literal.

### 3. Input validation

- [ ] Every route has `validate("json", Schema)` or `validate("query", QuerySchema)` — no handler reads `c.req.json()` directly
- [ ] `sortBy`/`orderBy` only from `z.enum([...])`
- [ ] ID from `c.req.param("id")` parsed/validated by Zod before entering query

### 4. Sensitive data exposure

- [ ] Response DTO does not expose: `password_hash`, `refresh_token`, raw FKs, `deleted_at` to non-admin
- [ ] Error handler does not return stack traces or raw DB messages to client
- [ ] Logger does not record request bodies containing credentials/tokens

### 5. File upload / import

- [ ] MIME type validated before parsing (`text/csv` / `application/vnd.openxmlformats...`)
- [ ] File size limit applied before parsing, not after
- [ ] S3 key not derived from user filename — use `crypto.randomUUID()` + hard-coded extension
- [ ] Worker does not `eval()` or dynamic `require()` from file content

### 6. Queue / worker

- [ ] Job payload re-validated with Zod inside worker (not only at enqueue time)
- [ ] Redis keys do not accept raw user input — use entity IDs already validated by Zod

## Common mistakes

| Mistake | Fix |
|---|---|
| Sub-route (preview/status) missing `requirePerm` | Add explicitly — see §1 table |
| `$queryRaw` with string interpolation | Switch to `Prisma.sql` template |
| `sortBy: z.string()` | Whitelist with `z.enum` |
| S3 key from `file.name` | `crypto.randomUUID() + ".webp"` |
| Worker skips job payload validation | Add `JobPayloadSchema.parse(job.data)` at top of worker |

## Cross-references

`backend-controller-routes` — `requirePerm` and validate middleware | `backend-service` — raw SQL safety, transaction patterns | `backend-import-pipeline` — worker payload and Redis key patterns | `backend-code-review` — general quality review (non-security)
