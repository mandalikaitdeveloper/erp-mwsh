# RBAC Division/Position — Slug Auto-Generate & Immutable

**Date:** 2026-07-08
**Branch:** `feature/rbac-slug-immutable`
**Scope:** `src/modules/application/rbac/division/**`, `src/modules/application/rbac/position/**`

## Problem

`slug` is currently a client-supplied field in `RequestDivisionSchema` /
`RequestPositionSchema`. This violates the project-wide slug-immutable rule
(see memory `feedback-slug-immutable`): slug must be generated server-side
from a source field at create time and never change afterward, since it's
used as a stable external reference (URL, cache key).

Today a client can set an arbitrary slug on create, and can change it on
update (`RequestDivisionSchema.partial()` / `RequestPositionSchema.omit({
permissions: true }).partial()` both currently accept `slug`). This breaks
reference stability and is inconsistent with `FinishGood`, which already
generates slug server-side via `normalizeSlug()`.

## Goal

- Remove `slug` from both request schemas entirely (not user input).
- Service generates slug from `name` at create time using the existing
  `normalizeSlug()` util (`src/lib/utils/normalize-slug.ts`).
- Service never writes slug on update, under any circumstance.
- Because `name` is not unique today, generating slug from `name` needs a
  duplicate-name guard to avoid slug collisions.

## Non-Goals

- No Prisma migration. `slug @unique` already exists on both `Division` and
  `Position` models.
- No change to `division_id` FK behavior, permissions array handling, or
  visibility (`hide`/`show`) / hard-delete flows.
- No shared/reusable duplicate-name helper — logic is inlined per service
  (see Design Decisions).

## Design Decisions

1. **Slug collision strategy: reject duplicate name at the service layer,
   no schema migration.** `name` stays non-unique in Prisma, but
   create/update reject a duplicate name with `ConflictError` before slug
   generation is attempted. Rationale: avoids a migration, keeps slug
   deterministic (no numeric suffixing), keeps `name` semantically the
   source of truth for the slug.

2. ~~**Position duplicate-name scope is per-`division_id`,** not global. Two
   Positions in different Divisions may share the same name (e.g.
   "Manager" in Sales and "Manager" in Marketing) since slug uniqueness
   comes from the DB `@unique` constraint on `slug`, and the app-level
   duplicate-name check exists to keep slug generation deterministic per
   scope, not to enforce global name uniqueness.~~

   **Superseded during implementation (2026-07-08).** This assumed slug
   collisions across divisions wouldn't happen in practice, but they do:
   slug is generated from `name` alone (`normalizeSlug(data.name)`), with no
   division component, so two Positions named "Manager" in different
   Divisions produce the identical slug and collide on the DB's global
   `slug @unique` constraint regardless of the app-level per-division
   check. Making the constraint itself division-scoped
   (`@@unique([division_id, slug])`) was considered and rejected: `slug` is
   used as a global, division-independent system identifier elsewhere —
   `src/modules/auth/auth.service.ts` looks up the default registration
   Position via `prisma.position.findUniqueOrThrow({ where: { slug:
   "staff" } })`, and `src/modules/application/user/user.service.ts` does
   the same. A composite unique key would break that lookup's type
   signature and the registration flow. **Corrected decision: Position
   duplicate-name scope is global**, identical to Division — two Positions
   may not share a name regardless of `division_id`. `assertPositionNameAvailable`
   in `position.service.ts` checks `name` globally (no `division_id` filter).

3. **Duplicate-name check also runs on update** (rename), not just create.
   Renaming Division "Sales" to "Marketing" when "Marketing" already exists
   is rejected. The check excludes the record's own `id`.

4. **Duplicate-name check includes soft-deleted (hidden) records** — i.e.
   does NOT filter `deleted_at: null`. A name used by a hidden Division/Position
   cannot be reused until the old record is hard-deleted. This mirrors how
   `slug @unique` already behaves at the DB level (unique constraint is not
   scoped by `deleted_at` either).

5. **No shared helper for the duplicate-name check.** Both Division and
   Position check global name uniqueness, but they live in separate
   service files with separate error messages — a cross-module helper adds
   indirection for two call sites per module. Each module extracts its own
   local helper instead (`assertNameAvailable` in `division.service.ts`,
   `assertPositionNameAvailable` in `position.service.ts`) to de-duplicate
   its own create/update call sites, without sharing across modules.

## Schema Layer (`backend-schema-dto`)

`division.schema.ts`:
- `RequestDivisionSchema`: drop the `slug` field entirely. Only `name`
  remains as required input.
- `ResponseDivisionSchema`: unchanged — still `.extend()`s from
  `RequestDivisionSchema` and adds `id`, `created_at`, `updated_at`,
  `deleted_at`. Since `slug` is no longer on the base schema, `slug` must
  be added explicitly to `ResponseDivisionSchema`'s extension (it's a
  DB-generated field the client reads but never writes).
- `QueryDivisionSchema`, `ChangeVisibilityQuerySchema`: unchanged.

`position.schema.ts`:
- `RequestPositionSchema`: drop the `slug` field. `division_id`, `name`,
  `is_system`, `permissions` remain.
- `ResponsePositionSchema`: same treatment — add `slug` explicitly since
  it's no longer inherited from the (now slug-less) request schema.
- `RequestPositionPermissionSchema`, `QueryPositionSchema`,
  `RequestPositionAssignSchema`: unchanged.

Route-level `.partial()` / `.omit({ permissions: true }).partial()` calls
in `division.route.ts` / `position.route.ts` need no change — they derive
from the now slug-less base schema automatically, per the project Iron Law
(no derived `RequestUpdate*` exports; consumers apply `.partial()`).

## Service Layer (`backend-service`)

### `division.service.ts`

**`createDivision(data: RequestDivisionDTO)`**
1. Duplicate-name guard: `prisma.division.findFirst({ where: { name: { equals: data.name, mode: "insensitive" } } })` (no `deleted_at` filter — see Design Decision 4). If found → `throw new ConflictError("Nama Division sudah digunakan")`.
2. `const slug = normalizeSlug(data.name)`.
3. `prisma.division.create({ data: { name: data.name, slug } })`.
4. Keep existing `try/catch` mapping `isPrismaUniqueError` → `ConflictError("Slug sudah digunakan")` as a race backstop (R007) — two concurrent creates with the same name could both pass the app-level check before either commits.

**`updateDivision(id, data: Partial<Omit<RequestDivisionDTO, never>>)`** — note `data` type no longer includes `slug` at all now that it's removed from `RequestDivisionDTO`.
1. `await getDivision(id)` (existing 404 guard, unchanged).
2. If `data.name` is provided: duplicate-name guard scoped to exclude self — `prisma.division.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id } } })`. If found → `ConflictError("Nama Division sudah digunakan")`.
3. `prisma.division.update({ where: { id }, data: { name: data.name } })` — slug is never part of the update payload, full stop, regardless of what the caller passes (moot now since the type doesn't carry it).
4. Keep existing P2002 catch as backstop.

### `position.service.ts`

> **Corrected per Design Decision 2 addendum:** Position's duplicate-name
> guard is global, not scoped to `division_id` — matching Division's shape
> exactly. The `division_id`-scoped guard described in earlier drafts of
> this section was superseded during implementation; see Design Decision 2.

**`createPosition(data: RequestPositionDTO)`**
1. Duplicate-name guard, global: `prisma.position.findFirst({ where: { name: { equals: data.name, mode: "insensitive" } } })`. If found → `ConflictError("Nama Position sudah digunakan")`.
2. `const slug = normalizeSlug(data.name)`.
3. `prisma.position.create({ data: { ...data, slug }, include: { division: true } })`.
4. Keep existing P2002 catch backstop.

**`updatePosition(id, data: Partial<Omit<RequestPositionDTO, "permissions">>)`**
1. `await getPosition(id)` (existing 404 guard, unchanged).
2. If `data.name` is provided: guard scoped to exclude self — `prisma.position.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, NOT: { id } } })`. If found → `ConflictError("Nama Position sudah digunakan")`.
3. `prisma.position.update({ where: { id }, data, include: { division: true } })` — `data` no longer carries `slug` (removed from `RequestPositionDTO`), so this is unchanged mechanically but now provably can't leak a slug write.
4. Keep existing P2002 catch backstop.

`updatePositionPermissions`, `softDeletePosition`, `hardDeletePosition`,
`assignPositionToAccount`: unchanged — out of scope.

## Controller / Route Layer

No structural change. `createDivisionHandler` / `updateDivisionHandler` /
`createPositionHandler` / `updatePositionHandler` already just pass the
validated body through — validation now strips `slug` upstream (Zod object
schemas without `.passthrough()` strip unknown keys by default), so even if
a client sends `slug` in the body, it's discarded before reaching the
service. `logActivity` calls, `sendSuccess` status codes: unchanged.

## Error Handling

- Duplicate name (create or update, app-level check) → `ConflictError`,
  HTTP **409** (existing `ConflictError` → 409 mapping in `lib/errors.ts`,
  matches existing "409 on duplicate slug" test expectations).
- Race backstop (P2002 on slug) → `ConflictError`, HTTP 409 — same as
  today, just now unreachable in the common path since the app-level check
  catches it first; kept per R007 for the concurrent-request edge case.
- 404 on missing `id`: unchanged (`NotFoundError` via existing
  `getDivision`/`getPosition` guards).

## Testing Impact (`backend-testing`)

Existing tests that send `slug` in create/update payloads must be updated
to stop doing so (schema will reject/strip it, and asserting `body.data.slug
=== <client-sent value>` would now fail since the value is server-generated):

- `src/test/rbac/division.service.test.ts`
- `src/test/rbac/division.route.test.ts`
- `src/test/rbac/position.service.test.ts`
- `src/test/rbac/position.route.test.ts`

New test cases required:

**Division (service + route):**
- Create with `name` only → response `slug` equals `normalizeSlug(name)`.
- Rename via update → `slug` unchanged after update (core immutability
  assertion — compare before/after `slug` value).
- Create with duplicate `name` (case-insensitive, e.g. "Sales" vs "sales")
  → `ConflictError` / 409.
- Create with a `name` matching a **hidden** (soft-deleted) Division's name
  → still `ConflictError` / 409 (Design Decision 4).
- Update renaming to a `name` already used by another Division → 409.
- POST/PATCH with a client-supplied `slug` in the body → ignored; response
  slug is server-generated, not the client value.

**Position (service + route):**
- Create with `name` only → slug auto-generated.
- Rename → slug unchanged.
- Duplicate `name` → 409 (global, per corrected Design Decision 2 — same
  `name` in a **different** `division_id` is also rejected, not allowed;
  this reverses the original plan, which assumed per-division scope
  before the global `slug @unique` conflict was discovered).
- Update renaming to a name collision (regardless of division) → 409.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema 4-pair + Iron Law (R005) | Partial | Existing Request/Response/Query pairs kept; Param schema N/A (no separate param schema in this module, uses raw `c.req.param()` — pre-existing pattern, not introduced by this change). No derived `RequestUpdate*` export added — route continues using `.partial()`/`.omit()` on the base schema. |
| Mutation handler logActivity (R002) | Yes | `createDivisionHandler`/`updateDivisionHandler`/`createPositionHandler`/`updatePositionHandler` already call `logActivity` post-mutation; unchanged by this design. |
| ≥2 mutations → $transaction (R003) | N/A | Each service function performs a single Prisma mutation (one `create` or one `update`); the duplicate-name check is a read (`findFirst`), not a mutation. No `$transaction` needed. |
| Single mutation try/catch (R007) | Yes | `createDivision`/`updateDivision`/`createPosition`/`updatePosition` each wrap their single `create`/`update` call in try/catch mapping `isPrismaUniqueError` → `ConflictError` (existing pattern, retained as race backstop). |
| ApiResponse not c.json (R004) | Yes | Controllers unchanged — continue using `sendSuccess(c, ...)`. |
| Route default export (R006) | Yes | `division.route.ts` / `position.route.ts` unchanged — already `export default`. |
| DB-isolation — only service touches prisma (D1) | Yes | Duplicate-name check and slug generation both live in `division.service.ts` / `position.service.ts`; no Prisma import added to controller/schema/route. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | No new files, no new cross-feature imports. `normalizeSlug` import from `src/lib/utils/` (business-agnostic, no `src/modules/**` import — satisfies B1). |
| Index design (backend-database) | N/A | No new columns, no new query patterns needing an index. `slug @unique` and `division_id` index already exist; duplicate-name `findFirst` on `name` has no index today (pre-existing — `name` was already queried via `contains` search in `listDivisions`/`listPositions` without an index), not introduced by this change. |
| Raw SQL safety (backend-service §B) | N/A | No raw SQL used. |
| HTTP status codes (backend-controller-routes) | Yes | 409 for duplicate-name conflict (via `ConflictError`, matches existing project convention and existing test expectations), 404 for missing record (unchanged), 201 create / 200 update (unchanged). |
| Type safety — no any (backend-type-safety) | Yes | `RequestDivisionDTO`/`RequestPositionDTO` types now simply exclude `slug` (derived automatically via `z.input`); no `any`/`unknown` introduced. |
| Testing — unit + integration (backend-testing) | Yes | See Testing Impact section — unit (service) + integration (route via `app.request`) tests updated and added for both modules. |
| Import pipeline (backend-import-pipeline) | N/A | No import/export/file-upload endpoint in this module. |
| Export CSV (backend-export-csv) | N/A | No CSV export endpoint in this module. |

## Files Changed

- `src/modules/application/rbac/division/division.schema.ts`
- `src/modules/application/rbac/division/division.service.ts`
- `src/modules/application/rbac/position/position.schema.ts`
- `src/modules/application/rbac/position/position.service.ts`
- `src/test/rbac/division.service.test.ts`
- `src/test/rbac/division.route.test.ts`
- `src/test/rbac/position.service.test.ts`
- `src/test/rbac/position.route.test.ts`

No changes to `division.controller.ts`, `position.controller.ts`,
`division.route.ts`, `position.route.ts`, or `prisma/schema.prisma`.
