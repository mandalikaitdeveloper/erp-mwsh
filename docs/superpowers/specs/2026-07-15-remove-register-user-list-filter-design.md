# Spec — Remove Public Register + User Management List Filter

**Date:** 2026-07-15
**Branch:** `bugfix/auth-register-user-management`
**Status:** Approved design (brainstorming 2026-07-15)

## Problem

1. **Public register endpoint exists on an internal app.** `POST /api/auth/register`
   is unauthenticated; anyone reaching the API can create an account. Account
   creation already exists in Management User (`POST /api/app/users`, gated by
   `requireSystem`), so the public register flow is redundant and a security
   liability.
2. **Management User list shows the actor and developer accounts.** `list()` in
   `apps/api/src/modules/application/user/user.service.ts` applies no exclusion,
   so the logged-in user sees their own row and `developer`-slug rows — all
   rendered with a lock icon (`is_restricted`) because the backend refuses to
   manage them anyway. Noise, no action possible.
3. **Hard delete bypasses soft delete — and soft-deleted accounts are
   unpurgeable orphans.** `hardDelete` requires `deleted_at: null`, i.e. it only
   works on _live_ accounts (and the FE exposes "Hapus Permanen" directly on
   active rows to match). Inverted from the intended flow (soft delete → clean).
   Worse: once soft-deleted, an account can never be hard-deleted, is hidden by
   the list filter, and its email stays locked by `@unique` — creating a user
   with that email throws `ConflictError` forever.

Out of scope (confirmed during brainstorming): the per-row lock for non-developer
`is_system` positions stays — it is correct behavior. Sidebar/permission access
for the Developer role is already correct (`SUPER_ADMIN_ROLES` bypass) — no change.

## Fix 1 — Remove register end-to-end

### Backend (`apps/api`)

| File                                  | Change                                                                                                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/modules/auth/auth.route.ts`      | Delete the `POST /register` route line and the `RequestRegisterSchema` import.                                                                                                                                                                                                    |
| `src/modules/auth/auth.controller.ts` | Delete `registerHandler` and the `RequestRegisterDTO` import.                                                                                                                                                                                                                     |
| `src/modules/auth/auth.service.ts`    | Delete `register()`, `DEFAULT_POSITION_SLUG`, and the `RequestRegisterDTO` import.                                                                                                                                                                                                |
| `src/test/auth/auth.route.test.ts`    | Delete the `POST /api/auth/register` describe block. Replace the `registerUser()` helper (which POSTs `/register` to seed accounts for login/refresh/logout tests) with direct account creation via the test Prisma client (hash password with `hashPassword`, position `staff`). |
| `src/test/auth/auth.service.test.ts`  | Delete `register()` unit tests; seed accounts directly where register was used as setup.                                                                                                                                                                                          |

After removal `POST /api/auth/register` falls through to the framework 404 —
correct for a route that no longer exists.

### Shared (`packages/shared`)

| File                      | Change                                                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/auth/auth.schema.ts` | Delete `RequestRegisterSchema` + `RequestRegisterDTO`. Grep for remaining importers before removal (expected: none after BE/FE cleanup). |

### Frontend (`apps/web`)

| File                                             | Change                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `src/app/(auth)/register.tsx`                    | Delete file (route).                                                                                  |
| `src/features/auth/components/register-page.tsx` | Delete file.                                                                                          |
| `src/features/auth/components/register-form.tsx` | Delete file.                                                                                          |
| `src/features/auth/components/index.ts`          | Remove the two register exports.                                                                      |
| `src/features/auth/auth.service.ts`              | Remove `register()` and register DTO imports.                                                         |
| `src/features/auth/use.auth.ts`                  | Remove the `register` mutation from the WRITE hook; return `{ login }` only. Update callers.          |
| `src/features/auth/auth.schema.ts`               | Remove local `RequestRegisterSchema`, `RequestRegisterDTO`, `RegisterAccount`, `ResponseRegisterDTO`. |
| `src/features/auth/components/login-page.tsx`    | Remove the "Daftar" link to `/register`.                                                              |
| `src/features/auth/components/login-form.tsx`    | Remove the `!next.startsWith("/register")` guard (route gone).                                        |
| `src/test/auth/auth.schema.test.ts`              | Remove the `RequestRegisterSchema` describe block and import.                                         |
| `src/routeTree.gen.ts`                           | Regenerated by TanStack Router on build/dev — do not hand-edit.                                       |

Note: `auth.bridge.ts` `registerAuthBridge` is unrelated (event-bridge naming) — untouched.

## Fix 2 — Exclude self + developer from user list

### Service — `src/modules/application/user/user.service.ts`

`list()` gains a required `actorId: string` parameter. `where` gains:

```ts
id: { not: actorId },
position: { slug: { not: "developer" } },
```

merged into the existing `Prisma.AccountWhereInput` (alongside `deleted_at: null`,
status/position/search filters). `count` uses the same `where`, so `total` and
pagination stay consistent. Search `OR` block is untouched (exclusions are
top-level `AND` conditions).

Non-developer `is_system` positions remain listed (and locked via `is_restricted`)
— per design decision. `getById` unchanged: direct fetch of a developer account
stays possible for read; mutations already 403 via `fetchManageable`.

### Controller — `src/modules/application/user/user.controller.ts`

```ts
export async function listUsersHandler(
  c: Context<{ Variables: { user: RequestUser } }>,
) {
  const query = getValidated<QueryUserDTO>(c, "query");
  return sendSuccess(c, await UserService.list(query, c.var.user.id));
}
```

Actor id comes from the authenticated context (`RequestUser.id`), same pattern as
`meHandler`. No schema change — exclusion is not client-controllable.

### Tests — `src/test/user/user.service.test.ts`

- `list` excludes the account whose id equals `actorId`.
- `list` excludes accounts whose position slug is `developer`.
- `list` still includes non-developer `is_system` accounts (with `is_restricted: true`).
- `total` reflects the filtered count.

Precedent: `listMasterUsers` (`src/test/master/user/service.test.ts`) already
tests a developer-slug exclusion — mirror its seeding approach (upsert `developer`
position; slug is `@unique`).

## Fix 3 — Soft delete → clean flow (trash view + restore)

Decision: trash tab with **purge + restore**. Filtering uses `deleted_at` only —
the existing `status` query param keeps filtering the `STATUS` business enum and
is not overloaded.

### Shared schema — `packages/shared/src/user/user.schema.ts`

`QueryUserSchema` gains:

```ts
deleted: z.stringbool().optional(), // zod v4: parses "true"/"false" query strings correctly
```

(`z.boolean()` is wrong for query strings — `Boolean("false") === true`.)
Base-pair rule preserved: modifies the existing `QueryUserSchema`, no derived export.

### Service — `user.service.ts`

- `list(query, actorId)`: `deleted_at: query.deleted ? { not: null } : null`
  replaces the hardcoded `deleted_at: null`. Fix 2 exclusions (self, developer)
  apply to both views.
- `hardDelete(id)`: invert the guard — fetch `where: { id, deleted_at: { not: null } }`.
  If no soft-deleted row exists: live row present → `ConflictError`
  ("User harus dihapus (soft delete) terlebih dahulu"), else `NotFoundError`.
  `isProtected` guard stays (defense in depth; protected accounts can't be
  soft-deleted anyway).
- `restore(id)`: new function — fetch soft-deleted row (404 if none), set
  `deleted_at: null`. Single mutation → try/catch P2025 per R007. `isProtected`
  guard for symmetry.

`getById` unchanged (active accounts only); the trash tab renders from list data.

### Routes/controller

- `PATCH /:id/restore` → `restoreUserHandler`: `validate("param", ParamUserSchema)`,
  calls `UserService.restore`, `logActivity(c, "UPDATE", ...)`, `sendSuccess` 200.
- `DELETE /:id/hard` unchanged shape; only service behavior changes.

### Frontend — `apps/web/src/features/user/`

- Tab switch "Aktif" / "Terhapus" on the list page, driving the `deleted` query param
  (TanStack Router search param, same pattern as existing filters).
- Active tab row actions: remove "Hapus Permanen" — soft "Hapus" remains terminal.
- Trash tab row actions: "Pulihkan" (restore) + "Hapus Permanen" (purge) only.
- `user.service.ts` + `use.user.ts`: add `restore` call/mutation; `user.queries.ts`
  key includes `deleted` so tabs don't share cache entries.

### Tests

- Service: `hardDelete` rejects live account (Conflict), purges soft-deleted one;
  `restore` clears `deleted_at`, 404 on live/missing; `list({ deleted: true })`
  returns only soft-deleted rows (minus self/developer).
- Schema: `deleted=false` parses to `false` (stringbool regression guard).

## Error handling

Register removal deletes an endpoint (404 afterwards); list filter is a pure
`where` narrowing. New paths: `hardDelete` on a live account → 409
`ConflictError`; `restore` on a live/missing account → 404. Existing 403
(`requireSystem`, `fetchManageable`) flows unchanged.

## SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | yes      | No new schema files. `QueryUserSchema` extended in place with `deleted: z.stringbool().optional()` — base pair modified, no derived export. Register removal only deletes `RequestRegisterSchema`/DTO from shared + FE mirror.                                                                  |
| Mutation handler logActivity (R002)                              | yes      | New `restoreUserHandler` calls `logActivity(c, "UPDATE", ...)`. `registerHandler` (and its `logActivityFor`) deleted whole. `listUsersHandler` is GET — no log required.                                                                                                                        |
| ≥2 mutations → $transaction (R003)                               | N/A      | `restore` and inverted `hardDelete` are single-row writes; `register()`'s transaction is deleted, not modified.                                                                                                                                                                                 |
| Single mutation try/catch (R007)                                 | yes      | `restore` update wrapped try/catch mapping P2025 → `NotFoundError` via `src/lib/prisma-errors.ts`; `hardDelete` keeps its existing P2025 mapping.                                                                                                                                               |
| ApiResponse not c.json (R004)                                    | yes      | Touched/new handlers use `sendSuccess`; no raw `c.json` introduced.                                                                                                                                                                                                                             |
| Route default export (R006)                                      | yes      | `auth.route.ts` / `user.route.ts` keep `export default` Hono instance.                                                                                                                                                                                                                          |
| DB-isolation — only service touches prisma (D1)                  | yes      | List filter, `restore`, and `hardDelete` guard live in `user.service.ts`; controller only forwards `c.var.user.id` / params. Test seeding uses the test Prisma client inside `src/test/**` (allowed).                                                                                           |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes      | No new files; new route/handler/service function follow existing route→controller→service direction.                                                                                                                                                                                            |
| Index design (backend-database)                                  | yes      | Filter columns already indexed: `Account.id` (PK), `Position.slug` (`@unique`), `Account.deleted_at` (`@@index([deleted_at])`). No migration.                                                                                                                                                   |
| Raw SQL safety (backend-service §B)                              | N/A      | No raw SQL.                                                                                                                                                                                                                                                                                     |
| HTTP status codes (backend-controller-routes)                    | yes      | List 200; restore 200; `hardDelete` on live account → 409 `ConflictError`; removed register yields framework 404.                                                                                                                                                                               |
| Type safety — no any (backend-type-safety)                       | yes      | `actorId: string`; `deleted` typed by zod inference; existing `Prisma.AccountWhereInput` typing keeps the merged `where` checked.                                                                                                                                                               |
| Testing — unit + integration (backend-testing)                   | yes      | Unit: list-exclusion + `deleted: true` view, `hardDelete` conflict/purge, `restore` cases in `user.service.test.ts`; stringbool parse guard. Integration: auth route tests reworked to seed accounts directly (register endpoint gone); assert `res.status` unchanged for login/refresh/logout. |
| Import pipeline (backend-import-pipeline)                        | N/A      | No file import.                                                                                                                                                                                                                                                                                 |
| Export CSV (backend-export-csv)                                  | N/A      | No export.                                                                                                                                                                                                                                                                                      |

## Verification

- `bun test` in `apps/api` — auth + user suites green, conventions/arch gates green.
- `bun run test` (vitest) in `apps/web` — auth schema tests green.
- `rtk tsc` both apps — no dangling register imports.
- Manual: login as Developer → Manajemen User: own row and developer rows absent;
  active tab has no "Hapus Permanen"; soft-deleted user appears in "Terhapus" tab
  and can be restored or purged; `/register` returns 404 (API) and route not
  found (web).
