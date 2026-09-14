# RBAC Review Findings

Review basis: source on branch `bugfix/rbac-review-remediation` at commit
`6c6601a`, after `main` was synchronized with `origin/main`.

Scope: `apps/api/src/modules/application/rbac/**`,
`apps/web/src/features/rbac/**`, the `/settings` route and sidebar gate,
`packages/shared/src/rbac/**`, Prisma Division/Position models, authentication
claims, module documentation, and existing RBAC tests. This document combines
the Claude code-review findings with an independent FE/BE code, security, UI,
and type-safety review. It records findings only; it does not modify the base
implementation.

The remediation plan is maintained separately in
[`docs/superpowers/plans/2026-09-11-rbac-review-remediation.md`](../superpowers/plans/2026-09-11-rbac-review-remediation.md).

## Summary

| ID | Severity | Area | Status |
|---|---|---|---|
| RBAC-01 | Urgent | FE/BE slug contract | Confirmed functional bug and documented-contract regression |
| RBAC-02 | Urgent | Shared validation | Confirmed empty-slug data-integrity bug |
| RBAC-03 | Urgent | RBAC permission composition | Confirmed Position-only access bug |
| RBAC-04 | Urgent | Authorization boundary | Confirmed writable system-bypass flag; policy lock required |
| RBAC-05 | Urgent | BE foreign-key handling | Confirmed documented P2003-to-500 bug |
| RBAC-06 | Urgent | BE route validation | Confirmed unvalidated account path parameter |
| RBAC-07 | Urgent | FE schema SSOT (F005) | Confirmed local response mirror and convention-gate loophole |
| RBAC-08 | Urgent | Test coverage | Confirmed missing UI/security regression coverage |
| RBAC-09 | Suggestion | FE design system | Confirmed raw-control/Shadcn inconsistency |
| RBAC-10 | Suggestion | Delete UX | Confirmed UI/backend behavior mismatch |
| RBAC-11 | Suggestion | Self-lockout UX | Confirmed warning mislabeled as a guard |
| RBAC-12 | Suggestion | Deleted-record lifecycle | Confirmed FE reachability gap; follow-up decision required |
| RBAC-13 | Suggestion | Router/query state | Confirmed loader and URL-state pattern gap |
| RBAC-14 | Suggestion | Settings navigation | Confirmed empty page for account-assign-only users |

## Urgent issues

### RBAC-01 — Manual slug fields are discarded by the backend

**Confidence: [Certain]**

Files:

- `apps/web/src/features/rbac/division/division.schema.ts:13-19`
- `apps/web/src/features/rbac/division/components/index.tsx:179-180,191-212,237-244`
- `apps/web/src/features/rbac/position/position.schema.ts:18-24`
- `apps/web/src/features/rbac/position/components/position-form.tsx:17-22,36-64,99-106`
- `packages/shared/src/rbac/division/division.schema.ts:4-10`
- `packages/shared/src/rbac/position/position.schema.ts:4-19`
- `apps/api/src/modules/application/rbac/division/division.service.ts:21-27`
- `apps/api/src/modules/application/rbac/position/position.service.ts:30-39`

The FE extends each shared request schema with a required `slug` and renders it
as editable form data. The shared request schemas do not contain `slug`; Hono's
Zod validation strips it before the controller, and both services generate the
persisted value from `name`. A user therefore edits data that can never affect
the result.

This directly contradicts the current module contracts:

- `apps/api/docs/application/rbac/division/frontend-integration.md:372`
- `apps/api/docs/application/rbac/position/frontend-integration.md:382`
- `apps/api/docs/superpowers/specs/2026-07-08-rbac-slug-immutable-design.md:21-27`

The duplicated `divisionSlugify` and `positionSlugify` functions are a symptom
of the same regression, not a helper that should be retained.

**Suggested fix**

- Remove `slug` from both FE form schemas, default values, submit values, and
  rendered controls.
- Delete both client slugify functions.
- Import request schemas and DTOs directly from `@erp/shared`.
- Keep slug visible only as read-only response data in tables/details.
- Replace the FE tests that require or transmit a manual slug.

### RBAC-02 — Accepted names can normalize to an empty slug

**Confidence: [Certain]**

Files:

- `packages/shared/src/rbac/division/division.schema.ts:4-9`
- `packages/shared/src/rbac/position/position.schema.ts:8-11`
- `apps/api/src/lib/utils/normalize-slug.ts:1-8`

The request schemas use `min(1)` without trimming and do not require any ASCII
letter or number. `normalizeSlug("   ")` and `normalizeSlug("!!!")` both return
an empty string. The first such insert can persist `slug = ""`; later records
then collide with the unique constraint. The current manual FE slug happens to
block some of these inputs, but the backend and direct API remain unsafe.

**Suggested fix**

- Trim Division/Position names at the shared-contract boundary.
- Require at least one character that survives the backend normalization
  (`[a-z0-9]`, matching the current normalizer).
- Add shared-schema, service, and route tests for whitespace-only and
  punctuation-only names.

### RBAC-03 — Position management secretly requires Division management

**Confidence: [Certain]**

Files:

- `apps/web/src/features/rbac/position/components/index.tsx:40`
- `apps/web/src/features/rbac/position/components/position-form.tsx:33`
- `apps/api/src/modules/application/rbac/division/division.route.ts:17-21`
- `apps/web/src/features/rbac/components/index.tsx:14-22,62-69`

The Position tab is intentionally available to a user with only
`system:position:manage`, but its filter and form fetch
`divisionQueries.list()`. The Division list route requires
`system:division:manage`. A position-only administrator can enter the Position
surface but cannot load the Division selector needed to create or edit a
Position. This is the classic “works only for superadmin” RBAC failure.

**Suggested fix**

- Permit the Division list read through an explicit any-of gate for
  `divisionManage` or `positionManage`, while keeping Division detail and all
  mutations gated by `divisionManage`.
- Add an integration test with `is_system: false` and only
  `system:position:manage`.
- Add an RTL test for the same permission shape.

### RBAC-04 — Public Position writes can promote `is_system`

**Confidence: [Certain] for the data path; [Likely] for unintended policy**

Files:

- `packages/shared/src/rbac/position/position.schema.ts:4-18`
- `apps/web/src/features/rbac/position/components/position-form.tsx:38,47,107-113`
- `apps/api/src/modules/application/rbac/position/position.route.ts:29-41`
- `apps/api/src/modules/application/rbac/position/position.service.ts:89-105`
- `apps/api/src/modules/auth/auth.service.ts:174-194`
- `apps/api/src/middleware/permission.ts:7-19`

`is_system` is accepted on create and update, exposed in the FE, and passed
directly to Prisma. On the next login or refresh, the flag is copied to the
PASETO access token. `requirePerm` then bypasses every key check. A holder of
`system:position:manage` can therefore make a Position permanently system-wide
and deletion-protected.

Position managers can already edit permission arrays and are necessarily
powerful. However, a durable future-permission bypass is a distinct security
policy and is not documented as delegable. Treating `is_system` as seed-owned
is the safer invariant.

**Suggested fix**

- Remove `is_system` from `RequestPositionSchema` and add it explicitly only
  to `ResponsePositionSchema`.
- Let Prisma default new Positions to `false`; seed system Positions directly.
- If runtime promotion is truly required later, expose a separate system-only
  operation with dedicated auditing rather than reusing generic Position
  update.
- Add route tests proving client-supplied `is_system` is ignored/rejected and
  cannot change the stored flag.

### RBAC-05 — Missing/hidden Division references are not handled safely

**Confidence: [Certain]**

File: `apps/api/src/modules/application/rbac/position/position.service.ts:30-44,89-111`

Create/update Position does not verify that `division_id` resolves to a visible
Division. A syntactically valid but nonexistent ID reaches Prisma and P2003 is
not mapped, yielding HTTP 500. A hidden Division still satisfies the FK and can
receive new Positions through a direct request. The P2003 behavior is already
recorded as technical debt in
`apps/api/docs/application/rbac/position/README.md:287`.

**Suggested fix**

- Check `{ id: division_id, deleted_at: null }` before create or division move.
- Map P2003 with the existing `isPrismaForeignKeyError` helper as a race
  backstop.
- Return the documented 404 contract for a missing/unavailable Division.

### RBAC-06 — Account assignment omits param validation

**Confidence: [Certain]**

Files:

- `apps/api/src/modules/application/rbac/rbac.route.ts:20-24`
- `apps/api/src/modules/application/rbac/position/position.controller.ts:71-76`

`PATCH /accounts/:id/position` validates only its JSON body. The controller
reads the account ID from raw `c.req.param()` even though
`@erp/shared/user/user.schema` already exports `ParamUserSchema`.

**Suggested fix**

- Add `validate("param", ParamUserSchema)` before body validation.
- Read the ID with `getValidated<ParamUserDTO>(c, "param")`.
- Add 422 and happy-path route tests for the complete assignment chain.

### RBAC-07 — Local permission schema violates F005 and escapes the gate

**Confidence: [Certain]**

Files:

- `apps/web/src/features/rbac/permission/permission.schema.ts:1-11`
- `packages/shared/src/rbac/permission/permission.schema.ts:3-8`
- `apps/web/scripts/conventions/f005-no-schema-mirror.ts:4,46-64`

`PermissionCatalogSchema` locally repeats the permission response shape and
omits the canonical optional `group` field. The production service bypasses
this file and imports the shared DTO, so the file is currently dead contract
code rather than the active runtime parser.

The F005 checker only matches names beginning with Request/Response/Query/Param;
`PermissionCatalogSchema` therefore passes with `0 warn` despite being a direct
`z.array(z.object(...))` mirror.

**Suggested fix**

- Delete the local permission schema and import the shared item schema/DTO.
- Delete the Division/Position local schema files after RBAC-01 removes their
  only legitimate FE-only extension.
- Strengthen F005 to reject exported direct `z.*` schema declarations ending
  in `Schema` inside feature schema files; imported-base `.extend()` remains
  the allowed form-only exception.

### RBAC-08 — Tests preserve the regression instead of the contract

**Confidence: [Certain]**

Files:

- `apps/web/src/test/rbac/rbac.schema.test.ts:10-13,26-33`
- `apps/web/src/test/rbac/position.service.test.ts:22-27`
- `apps/web/src/test/rbac/division.service.test.ts:22-35`
- `apps/api/src/test/rbac/position.route.test.ts`
- `apps/api/src/test/rbac/division.route.test.ts`

The FE schema test explicitly requires manual slug, and the Position service
test submits it. No RBAC panel/form/dialog RTL tests exist. Backend tests cover
server-generated/immutable slug, but do not cover the exact Position-only
permission shape, writable `is_system`, invalid assignment params, or invalid
and hidden Division references.

**Suggested fix**

- Replace the incorrect FE schema expectations with direct shared-contract
  tests.
- Add focused RTL tests for both forms, the Position-only permission path,
  Shadcn controls, self-lockout UX, and delete copy.
- Add backend unit/integration security tests before implementation changes.

## Suggestions for improvement

### RBAC-09 — RBAC UI is not consistently Shadcn-first

**Confidence: [Certain]**

Files:

- `apps/web/src/features/rbac/position/components/index.tsx:160-169`
- `apps/web/src/features/rbac/position/components/permissions-dialog.tsx:112-132`
- `apps/web/src/features/rbac/position/components/position-form.tsx:107-113`

The Position filter uses raw `<select>`, group toggles use raw `<button>`, and
checkbox captions use raw `<label>`. This loses the standard focus, active,
disabled, typography, and density behavior provided by the prepared
`SelectFilter`, `Button`, and `Label` components.

**Suggested fix**

- Use `SelectFilter` for the Division filter.
- Use `Button` with `ghost`/`sm` styling for group toggles.
- Use `Label` with explicit checkbox IDs for checkbox captions.
- Use the canonical save hover state `hover:bg-success/90`.

### RBAC-10 — Position delete confirmation contradicts backend behavior

**Confidence: [Certain]**

File: `apps/web/src/features/rbac/position/components/index.tsx:114-120`

The dialog says assigned accounts will lose their Position. The backend instead
rejects deletion while any account is assigned. The confirmation therefore
describes a cascade that does not happen.

**Suggested fix**

State that only unused Positions can be deleted and that the operation will be
rejected while accounts remain assigned.

### RBAC-11 — The self-lockout “guard” only warns

**Confidence: [Certain]**

File: `apps/web/src/features/rbac/position/components/permissions-dialog.tsx:32-35,75-81`

The comment calls this a guard, but it does not prevent or confirm removal of
`system:position:manage` from the current user's Position. Token-embedded
permissions make the effect visible after refresh/re-login rather than
necessarily during the current access-token lifetime.

**Suggested fix**

Keep server authorization unchanged, but require an explicit confirmation when
the current Position loses its management permission. Rename the comment and
copy to describe a warning rather than prevention.

### RBAC-12 — Soft-deleted records have no complete FE lifecycle

**Confidence: [Certain]**

Files:

- `apps/web/src/features/rbac/division/use.division.ts:57-80`
- `apps/web/src/features/rbac/division/components/index.tsx:85-121`
- `apps/web/src/features/rbac/position/use.position.ts:74-98`
- `apps/web/src/features/rbac/position/components/index.tsx:114-136`

The Division service supports `show`, but the hook and active-only list expose
only `hide`. Position exposes soft/hard-delete services, yet the UI only invokes
soft delete; once removed from the active list, the record is unreachable for
restore or hard deletion.

**Suggested fix**

Treat a trash/restore surface as a separately approved feature. Do not silently
expand this remediation into a new lifecycle UI without deciding retention,
restore, and permission semantics.

### RBAC-13 — Route prefetch and URL-state conventions are not applied

**Confidence: [Certain]**

Files:

- `apps/web/src/app/(application)/settings/index.tsx:6-9`
- `apps/web/src/features/rbac/division/components/index.tsx:32-41`
- `apps/web/src/features/rbac/position/components/index.tsx:27-38`

The route has no `loader`/`ensureQueryData`; search, page, and Division filters
are local state rather than typed URL search state. This is a navigation and
deep-link consistency gap, not a proven security defect.

**Suggested fix**

Handle this as a focused router-state follow-up after the correctness/security
remediation, because it changes page navigation behavior and test scope.

### RBAC-14 — `accountAssign` opens a settings page with no usable tab

**Confidence: [Certain]**

Files:

- `apps/web/src/components/layout/sidebar.config.ts:27-32,430-435`
- `apps/web/src/app/(application)/settings/index.tsx:4-8`
- `apps/web/src/features/rbac/components/index.tsx:14-22,37-43`

`SYSTEM_ADMIN_PERMS` includes `system:account:assign`, but `/settings` renders
only Division and Position tabs. An account-assign-only user sees the sidebar
entry and passes `beforeLoad`, then receives the no-access card.

**Suggested fix**

Restrict the Settings route/sidebar union to Division and Position management.
Account assignment belongs on the user-management surface that actually renders
the action.

## Claude review reconciliation

| Claude claim | Review verdict |
|---|---|
| Manual slug is discarded by BE | Confirmed; strengthened by explicit module docs and runtime schema parsing |
| Rename should regenerate slug | Refuted; slug immutability is an approved, tested design invariant |
| Raw `<button>` violates Shadcn-first | Confirmed |
| Raw `<label>` is inconsistent | Confirmed |
| Client slugify logic is duplicated | Confirmed; both functions should disappear with the dead input |
| Authorization is clean everywhere | Partially refuted by RBAC-03 and RBAC-04 |
| Assignment body validation makes the route fully validated | Refuted; the account path parameter is unvalidated |
| Self-lockout is prevented | Refuted; the current implementation only warns |

## Claims reviewed and not classified as bugs

- Slug staying unchanged after a rename is correct. It is the stable role/cache/
  external identifier and is locked by service tests and the July 8 design.
- No prohibited `any`, double assertion, `z.coerce`, raw SQL, controller
  `c.json`, token storage, open redirect, `dangerouslySetInnerHTML`, or secret
  `VITE_*` use was found in the reviewed RBAC scope.
- Every current RBAC sub-route has an explicit permission middleware; RBAC-03
  is a permission-composition defect, not an unauthenticated endpoint.
- Mutation handlers call `logActivity`, controller responses use
  `sendSuccess`, and backend schema files re-export `@erp/shared`.
- `enabled` on the Position detail query is not the combined-list/detail
  `refetch()` bug described by the frontend query-hook SOP; no combined refetch
  is exposed here.

## Verification evidence

Commands run from the reviewed commit:

```bash
cd apps/web && bun run typecheck
cd apps/api && bun run typecheck
cd apps/web && bun run check:conventions
cd apps/api && bun run check:conventions
cd apps/web && bun run test \
  src/test/rbac/division.service.test.ts \
  src/test/rbac/position.service.test.ts \
  src/test/rbac/permissions-grouping.test.ts \
  src/test/rbac/rbac.schema.test.ts \
  src/test/layout/sidebar.permissions.test.ts
cd apps/web && bun run test \
  src/test/arch/f005-schema-contract.arch.test.ts \
  src/test/arch/layers.arch.test.ts \
  src/test/arch/naming.arch.test.ts \
  src/test/arch/palette.arch.test.ts
```

Observed results:

- FE typecheck: pass.
- BE typecheck: pass.
- FE conventions: `0 error, 0 warn` (RBAC-07 explains the F005 blind spot).
- BE conventions: `0 error, 0 warn`.
- FE targeted tests: 45/45 pass.
- FE targeted architecture tests: 8/8 pass.
- Backend RBAC tests could not be verified because local PostgreSQL and Redis
  were unavailable (`ECONNREFUSED 127.0.0.1:5432/6379`). The resulting failures
  are environmental and are not counted as passing or as business assertions.
- The review itself left the base implementation unchanged.

## Recommended remediation order

1. Lock the shared contract: safe names, no request `slug`, and no request
   `is_system` (RBAC-01, RBAC-02, RBAC-04).
2. Add failing BE security/validation tests, then repair Division-list access,
   Division references, and account param validation (RBAC-03, RBAC-05,
   RBAC-06).
3. Remove FE schema drift and close the F005 checker blind spot (RBAC-07).
4. Remove dead form fields, apply Shadcn controls, correct delete/self-lockout
   UX, and fix Settings navigation (RBAC-08 through RBAC-11, RBAC-14).
5. Update module documentation and run complete shared/BE/FE gates with
   PostgreSQL and Redis available.
6. Keep trash/restore and router URL-state work as separately approved follow-up
   scope (RBAC-12, RBAC-13).
