---
name: rbac-permissions
description: Use when adding a permission key, gating a new module/endpoint/page, seeding roles, writing 401/403 tests, or reviewing auth — covers the shared permission registry, PASETO claims, BE requirePerm/is_system bypass, and the FE enforcement layers (route guard, <Can>, sidebar) in ERP Flamboyan.
---

# RBAC Permissions — Registry to UI

## Overview

One permission model, enforced twice: **BE is the security boundary** (`requirePerm`),
**FE is UX** (hide what the user can't do). Both read the same registry.

```
packages/shared/src/rbac/permissions.ts   ← single source of truth (CATALOG)
        │
        ├── apps/api/src/lib/permissions.ts      (re-export)
        │     └─ requirePerm("key") per route — THE security boundary
        └── apps/web/src/shared/permissions.ts   (re-export + WILDCARD + SUPER_ADMIN_ROLES)
              └─ beforeLoad guard · <Can> · sidebar filter · apiFetch 403 → redirect
```

**Flow:** login (`auth.service.ts`) reads `position.permissions[]` + `position.is_system`
→ encrypts into PASETO access token → `authenticate` middleware sets `c.get("user")`
→ `requirePerm` checks `perms.includes(key)` — **unless `is_system: true`, which
bypasses every key check** (`middleware/permission.ts`). FE receives `permissions[]`
+ `is_system` from login/me and derives `isSuperAdminAtom` from it.

## Checklist A — New permission key

- [ ] Add to `CATALOG` in `packages/shared/src/rbac/permissions.ts` — key format
  `module:feature:action` (flat, colon-namespaced, no wildcards/hierarchy)
- [ ] Re-run seed (`apps/api/prisma/seed.ts` upserts superadmin/developer with
  `ALL_PERM_KEYS`) **or rely on the `is_system` bypass** — system positions do not
  need the new key enumerated, but non-system roles that should hold it need a
  position update via `PUT /rbac/positions/:id/permissions`
- [ ] Never invent a key outside the registry — `createPosition` and
  `updatePositionPermissions` both reject unregistered keys (422); the FE
  `PermissionKey` type won't compile them either

## Checklist B — New gated feature (every item, both sides)

**BE — every route explicitly, including sub-routes (preview/status/export):**
- [ ] `requirePerm("module:feature:read")` on GET list/detail/summary/export
- [ ] `requirePerm("module:feature:write")` on POST/PATCH/PUT
- [ ] `requirePerm("module:feature:delete")` on DELETE/restore
- [ ] No route inherits auth from a parent router — gate each one

**FE — all three, or the feature is broken for non-admin users:**
- [ ] Route entry: `beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.module.featureRead)`
  (`@/features/auth/require-permission`) — without it the page shell renders before the BE 403s
- [ ] Write-only controls wrapped: `<Can perm={PERMISSIONS.module.featureWrite}>…</Can>`
  (`@/components/auth/can`) — read-only users must not see buttons that always 403
- [ ] Sidebar entry in `sidebar.config.ts` with `perm:` (single key or array =
  any-of). Branch groups gate on the union of their leaves' keys — an empty
  branch is pruned automatically

Reference implementation: `apps/web/src/app/(application)/inventory/fg/index.tsx`
(guard) + `apps/web/src/features/inventory/fg/components/index.tsx` (`<Can>` usage).

## Checklist C — Auth tests

- [ ] 401 test: request without token
- [ ] 403 test: token minted with the permission stripped **and `is_system: false`** —
  a system claim bypasses `requirePerm`, so an `is_system: true` fixture can
  never produce a 403 and silently proves nothing
- [ ] Happy-path token: `perms: ALL_PERMS, is_system: true` (see any
  `*.routes.test.ts` `superToken`)

## is_system semantics

| Context | Behavior |
|---|---|
| BE `requirePerm` | `is_system: true` claim → skip key check entirely |
| FE `isSuperAdminAtom` | `user.is_system === true` OR wildcard `*` perm OR role in `SUPER_ADMIN_ROLES` |
| Seed | superadmin/developer positions: `is_system: true` + full enumeration (enumeration is belt-and-braces, bypass is the guarantee) |
| Position CRUD | `is_system` positions cannot be deleted (`position.service.ts`) |

FE derives every bypass from **one atom** (`isSuperAdminAtom`) — route guard,
`<Can>`, and sidebar all read it. Do not re-derive wildcard/role logic inline.

## Common mistakes (each one shipped once)

| Mistake | Consequence | Fix |
|---|---|---|
| Plan/spec wires BE `requirePerm` but no FE layer | Read-only users see pages/buttons that 403; feature "works" only for superadmin | Checklist B, FE section — all three items |
| Gating nav on a key not in the registry (`inventory:view`) | Users holding real keys lose the whole nav group | Only `PERMISSIONS.*` from the shared re-export; TS type blocks raw strings |
| 403 fixture minted with `is_system: true` | Test asserts 403, gets 200 after bypass — or worse, passes today and rots | Checklist C — 403 fixtures are always `is_system: false` |
| Assuming superadmin works because seed has all keys | New key + no re-seed = superadmin 403 (pre-bypass behavior) | Bypass is authoritative; seed enumeration is convenience |
| New sub-route (preview/status) without `requirePerm` | Data leak past authorization | Checklist B — every route explicitly |
| FE route guard treated as security | Guard is best-effort (`ssr: false`, bootstrap race — documented in `require-permission.ts`) | BE 403 is the boundary; guard is UX |

## Known gaps (accepted, do not "fix" silently)

- `requireActive` does a DB hit per request (status check). Redis caching was
  evaluated and **deferred** — it requires invalidation wiring in every
  status-change path. Raise it as its own feature if it becomes a bottleneck.
- Permission changes propagate on refresh/re-login only (token-embedded perms).
  No real-time revocation; `requireActive` catches suspended accounts, not
  permission edits.

## Cross-references

`backend-controller-routes` — route/middleware layering | `backend-security-review`
— §1 authorization audit table | `frontend-dev-flow` — route entry structure |
`module-documentation` — locking the permission contract before BE/FE build
