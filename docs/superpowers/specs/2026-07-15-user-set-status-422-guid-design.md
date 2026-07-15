# Fix: Management User → Set Status returns 422 (strict UUID vs Postgres GUID)

- **Date:** 2026-07-15
- **Branch:** `bugfix/user-set-status-422`
- **Status:** Approved (design), pending implementation plan

## Problem

`PATCH /api/app/users/:id/status` returns **422** for user
`aaaaaaaa-0000-0000-0000-000000000002` even though the body
(`{ "status": "SUSPENDED" }`) is valid.

## Root Cause

1. The 422 fires at `validate("param", ParamUserSchema)` in
   `apps/api/src/modules/application/user/user.route.ts` — **before** the body
   validator and the service. `user.service.ts` is not involved.
2. `ParamUserSchema.id` uses `z.string().guid()`. In **Zod 4**, `.guid()` is
   strict RFC 9562: the version nibble must be `1–8` and the variant nibble
   `[89ab]` (nil/max UUIDs special-cased). The ID above has version `0` →
   rejected. Verified by direct `safeParse` test.
3. The row exists in the dev DB because integration-test fixtures
   (`TEST_SUPERADMIN_ID` / `TEST_STAFF_ID`, emails `*@test.local`, defined in
   `apps/api/src/test/setup.ts`) leaked into the dev database while
   `test:setup` still pointed at the wrong DB (fixed separately in `ae760ef`).
4. **Contract mismatch:** Postgres `uuid` columns accept any hex
   `8-4-4-4-12` value with no version check. The API therefore rejects IDs the
   database legally holds. Every per-id route in every module that validates
   with `.guid()` is affected (user, rbac division/position, suppliers,
   master, me/address, inventory imports, …). For the leaked rows this is
   operationally dead-ended: they cannot be suspended or hard-deleted via the
   UI at all.

Rows created normally are unaffected (Prisma `@default(uuid())` emits valid
v4), and route tests are unaffected (factories use real v4; the nil UUID used
in 404-tests is special-cased valid).

## Decision

Option C — relax ID validation to match Postgres semantics **and** purge the
leaked fixture rows from the dev DB. Scope: **all shared schemas**, not just
the user module.

## Design

### 1. Schema layer — `.guid()` → `.guid()`

Replace every ID-field validator:

- `z.string(...).guid("msg")` → `z.string(...).guid("msg")` (messages kept)
- `z.guid()` → `z.guid()`

Zod 4's `guid` accepts any hex `8-4-4-4-12` (exactly Postgres `uuid`
semantics) and still rejects malformed strings. Verified working on
`zod@^4.4.3` in both chained and top-level form.

Files (~21 occurrences):

- `packages/shared/src/user/user.schema.ts`
- `packages/shared/src/master/user/user.schema.ts`
- `packages/shared/src/master/exchange-rate/exchange-rate.schema.ts`
- `packages/shared/src/rbac/division/division.schema.ts`
- `packages/shared/src/rbac/position/position.schema.ts`
- `packages/shared/src/suppliers/import/import.schema.ts`
- `packages/shared/src/me/address/address.schema.ts`
- `packages/shared/src/inventory/fg/import/import.schema.ts`
- `packages/shared/src/inventory/rm/import/import.schema.ts`
- `packages/shared/src/index.ts`
- `apps/api/src/modules/application/inventory/fg/sheet/sheet.schema.ts`
- `apps/api/src/modules/application/inventory/rm/sheet/sheet.schema.ts`

No DTO shape changes (string in/out), no new schema exports, no service /
controller / route / database changes. The frontend imports these shared
schemas directly, so it inherits the fix with no FE change.

### 2. Data purge — one-off script (NOT a migration)

Delete the leaked fixture accounts from the **dev** database:

```sql
DELETE FROM "Account"
WHERE id IN ('aaaaaaaa-0000-0000-0000-000000000001',
             'aaaaaaaa-0000-0000-0000-000000000002')
  AND email LIKE '%@test.local';
```

- The `email LIKE '%@test.local'` guard ensures the real dev login created by
  `prisma/seed.ts` can never be hit.
- `User` and `RefreshToken` rows cascade (`onDelete: Cascade`).
- Run once as a throwaway bun script; not committed as a Prisma migration.

### 3. Regression tests

- `apps/api/src/test/user/user.route.test.ts`:
  - `PATCH /:id/status` with a non-RFC-version GUID that matches no row
    (e.g. `bbbbbbbb-0000-0000-0000-000000000099`) → expect **404**, not 422.
  - `PATCH /:id/status` with a malformed id (`not-a-uuid`) → still **422**.
- Shared schema unit test: `ParamUserSchema` accepts a non-RFC-version GUID
  and rejects a non-hex string.

### Error handling

Unchanged. Malformed IDs still 422 via `ValidationError`; well-formed but
unknown IDs fall through to the service and 404 (`NotFoundError`).

### Out of scope

- Hardening `test:setup` against pointing at the wrong DB (already fixed in
  `ae760ef`).
- Frontend changes (contract inherited from `@erp/shared`).
- Renaming test fixture IDs to RFC-valid UUIDs (unnecessary once `guid` is
  the contract).

## SOP Compliance

| Rule                                                              | Gate                        | How this design satisfies it                                                                                                       |
| ----------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| DB: new where/orderBy columns need index + migration              | —                           | N/A — no schema.prisma change, no new columns.                                                                                     |
| Schema: base pairs `Request/Response/Query/Param` + DTO only      | R005                        | Unchanged — only the string-format validator inside existing schemas changes; no new or derived exports.                           |
| Schema: no derived `RequestCreate*`/`RequestUpdate*` exports      | R005                        | N/A — no new exports introduced.                                                                                                   |
| Schema: `z.input` for Request/Query/Param, `z.infer` for Response | —                           | Unchanged — existing type exports untouched.                                                                                       |
| Service: functional exports, only layer importing prisma          | D1                          | N/A — service untouched (bug never reaches it).                                                                                    |
| Service: ≥2 mutations → `$transaction`                            | R003                        | N/A — no service change. Purge is a one-off script outside `src/`.                                                                 |
| Service: single update/delete → P2025/P2002 mapping               | R007                        | N/A — no service change.                                                                                                           |
| Raw SQL: parametrized, typed rows                                 | —                           | N/A — purge script is throwaway, not app code; uses fixed literal IDs + email guard.                                               |
| Controller: thin, `logActivity`, `sendSuccess`, status codes      | R002/R004                   | N/A — controller untouched.                                                                                                        |
| Routes: `export default` Hono, `validate()` middleware            | R006                        | Unchanged — same `validate("param", ParamUserSchema)` middleware, schema internals relaxed.                                        |
| Structure: file naming, layer import direction                    | N1/N2, L1–L3, B1, S1, C1/C2 | Unchanged — edits stay inside existing schema files.                                                                               |
| Import pipeline / Export CSV                                      | —                           | N/A.                                                                                                                               |
| Type safety: no `any`, typed rows                                 | —                           | Holds — validator change is string→string; no type changes.                                                                        |
| Testing: unit service + integration routes via `app.request`      | —                           | Integration regression tests added to `user.route.test.ts` (404 for unknown GUID, 422 for malformed id) + shared schema unit test. |
