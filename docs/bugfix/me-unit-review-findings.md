# Me dan Master Unit — Review Findings

**Date:** 2026-09-14  
**Branch:** `bugfix/me-unit-remediation`  
**Review mode:** Evidence review plus remediation record. Original findings are retained below; implementation status is appended at the end.

## Executive Summary

The `me` pages use the project's UI primitives, but their mutations still use the legacy `FetchError`/`ResponseError` path. Field validation errors therefore do not reach the relevant forms. The sidebar user dropdown also contains two non-interactive items.

`master/unit` is an existing but incomplete module. The Prisma model, shared schema, backend list endpoint, frontend list UI, and selector hook already exist. Frontend CRUD calls have no backend routes, the form requires a slug it never supplies, and FE sorting is not accepted by the BE. FG and RM currently create-or-reuse units through `getOrCreateUnit`; that backward-compatible behavior is intentionally retained.

## Finding Count

| Severity | Count | Summary |
|---|---:|---|
| Urgent | 6 | Legacy form errors, dead sidebar actions, upload request limit, missing Unit CRUD, Unit authorization gap, Unit sorting mismatch |
| Medium | 3 | Missing address coverage, inconsistent loading UX, no-op service catches |
| Documentation / policy | 1 | Self-scoped `me` authorization exception needs explicit documentation |

## Confirmed Findings

### ME-01 — Urgent — Legacy mutation errors bypass field-level forms

**Evidence:** `apps/web/src/features/me/use.me.ts:6,23-57`, `apps/web/src/features/me/address/use.address.ts:6,21-58`, `apps/web/src/features/me/components/index.tsx:94-98,177-183`, `apps/web/src/features/me/address/components/index.tsx:183-190`.

`ResponseError` and `FetchError` remain in both hooks. Profile and address submit handlers call `mutateAsync()` without catching errors and calling `handleApiFormError(error, form.setError)`.

**Impact:** Backend 400/422 field details appear only as a global error, not beside the invalid field.

**Remediation:** Use `ApiClientError` mutation generics; map field errors in the form component; route non-field errors to `errorAtom`.

### ME-02 — Urgent — User dropdown actions are no-ops

**Evidence:** `apps/web/src/components/layout/sidebar.tsx:108-115`.

`Profil Saya` and `Pengaturan` have no navigation or click handler.

**Remediation:** Link `Profil Saya` to `/me` and `Pengaturan` to `/settings`. The latter must be permission-aware because `/settings` requires system-admin permissions. `/me/address` is already a separate navigation item at `sidebar.config.ts:405-406`.

### ME-03 — Urgent — Photo upload parses before applying the size limit

**Evidence:** `apps/api/src/modules/application/me/me.route.ts:25`, `me.controller.ts:24-28`, `me.service.ts:93-102`.

`parseBody()` runs before the service checks `file.size`. MIME, file size, image conversion, and generated S3 keys are checked later, but there is no route-level `bodyLimit` or content-length guard before multipart parsing.

**Remediation:** Add route-level `bodyLimit` and pre-parse content-length validation; retain service checks as defense-in-depth.

### UNIT-01 — Urgent — FE CRUD calls target nonexistent BE endpoints

**Evidence:** `apps/api/src/modules/application/master/unit/unit.route.ts:6-8`, `apps/web/src/features/master/unit/unit.service.ts:17-30`.

The backend exposes only `GET /master/unit`, while FE calls POST, detail, PUT, DELETE, and bulk DELETE, producing 404 responses.

**Remediation:** Complete the existing `master/unit` module with validated CRUD handlers, routes, service methods, activity logging, Prisma error mapping, and integration tests.

### UNIT-02 — Urgent — Unit form requires a slug but never supplies one

**Evidence:** `packages/shared/src/master/unit/unit.schema.ts:23-26`, `apps/web/src/features/master/unit/components/unit-form-dialog.tsx:33-40`.

`RequestUnitSchema` requires `slug`, but the form only has `name`.

**Approved decision:** Request input becomes `name` only; BE generates a normalized unique slug. FG/RM keep using `getOrCreateUnit`.

### UNIT-03 — Urgent — Unit sorting is advertised by FE but ignored by BE

**Evidence:** `apps/web/src/features/master/unit/unit.schema.ts:16-21`, `packages/shared/src/master/unit/unit.schema.ts:4-8`, `apps/api/src/modules/application/master/unit/unit.service.ts:14-20`.

FE sends `sortBy`/`sortOrder`, but the shared/backend query schema does not define them and the backend always orders by `name ASC`.

**Remediation:** Add an enum-backed shared sorting contract and backend whitelist, retaining the FE sorting controls.

### UNIT-04 — Urgent — Unit management has no explicit authorization boundary

**Evidence:** `unit.route.ts:6-8`, `apps/web/src/app/(application)/master/unit/index.tsx:6-12`, `apps/web/src/components/layout/sidebar.config.ts:169`.

The BE route has no explicit `requirePerm`; the FE route has no `beforeLoad`, write controls have no `<Can>`, and the sidebar item has no permission key.

**Remediation:** Add dedicated Unit permissions for read/create/update/delete, gate BE routes explicitly, add the FE route guard and write-control gates, and gate the sidebar entry. This is separate from the documented self-scoped exception for `me`.

### ME-04 — Medium — Address and Unit regression coverage is incomplete

Existing profile/photo route and service tests are present, and the FE Unit hook test passes. No complete equivalent route/service coverage was found for address mutations or Unit CRUD.

**Remediation:** Add backend service and `app.request()` tests for address ownership/default behavior and Unit CRUD, plus FE logic/RBAC tests for mutation error mapping and Unit write visibility.

### ME-05 — Medium — Loading states are visually inconsistent

`MeProfilePage` uses Skeletons, while `MeAddressListPage` and its route pending component use raw text containers.

**Remediation:** Use a shared address skeleton/loading presentation and verify loading, empty, error, keyboard, and responsive states in browser review.

### ME-06 — Medium — `me.service.ts` contains no-op try/catch blocks

`apps/web/src/features/me/me.service.ts:9-60` catches and immediately rethrows every error without adding context or transformation.

**Remediation:** Remove the wrappers and retain explicit service return types.

### ME-07 — Documentation / policy — Self-scoped route exception is implicit

`me` and `me/address` are protected by inherited authentication/active-account middleware and resolve resources from the authenticated account. They do not expose arbitrary account IDs. Existing design documentation treats them as intentionally ungated by business permission.

**Remediation:** Document the self-scoped exception and keep ownership tests. Do not add artificial business permissions to self-service routes in this remediation.

## What Is Not a Finding

- `me/components` and `me/address/components` use the project Form and UI primitives; the original shadcn violation claim is rejected.
- `master/unit` is not a missing module; it is an existing incomplete module.
- FG/RM auto-creating a Unit is retained. `getOrCreateUnit` normalizes the slug and upserts the shared record in the existing transaction.

## Approved Remediation Order

1. Shared Unit request/query contract and permission decisions.
2. Backend Unit service and CRUD routes, including slug generation and conflict handling.
3. Backend `me` upload hardening and address/Unit tests.
4. Frontend Unit service/hooks/form/RBAC and tests.
5. Frontend `me` error handling, sidebar links, loading UX, and tests.
6. Security review, code review, full verification, and documentation update.

## Implementation Status — 2026-09-14

Completed on `bugfix/me-unit-remediation`:

- `4c6a8ae` — shared Unit name-only request, enum-backed sorting, Unit permissions, and Unit name indexes/migration.
- `30234b1` — typed Unit service CRUD, generated unique slugs, reference-safe deletion, explicit RBAC routes/controllers, activity logging, and backend tests.
- Working-tree continuation — atomic authorized Unit bulk delete endpoint, shared bounded ID contract, FE transport/hook tests, and typed `me` error-mapping tests.
- `0e2e560` — photo multipart body limit, FE `ApiClientError`/field mapping for `me` and `me/address`, no-op catch removal, Unit FE contract/RBAC/UI alignment, sidebar links, and Skeleton loading.

Validation evidence:

- Shared Unit tests: 5 focused tests passed in the final continuation; the earlier full shared suite passed as recorded in the plan.
- Unit service tests: 9 passed; Unit route tests: 4 passed; both reached real PostgreSQL/Redis through escalated execution.
- `me` photo route tests: 12 passed; address route/service tests passed.
- FE Unit transport/hook/form/layout/me logic tests: 11 passed; FE typecheck/conventions passed.
- Backend security gate found no unguarded Unit route, unsafe dynamic sort, raw SQL, sensitive response exposure, or pre-parse upload-limit gap after the fix.

Remaining verification item: interactive browser verification for dropdown navigation, responsive/loading states, and Unit read-only/write-control visibility. The browser-control tool is unavailable in this execution environment. Sandbox-only backend test attempts still cannot reach local PostgreSQL/Redis (`ECONNREFUSED`); the relevant suites were rerun successfully in the escalated terminal.
