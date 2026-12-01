---
name: backend-auth
description: Authentication and RBAC in the backend — PASETO access and refresh tokens, the authenticate and requireActive middleware, requirePerm / requireAnyPerm / requireSystem on routes, the shared permission registry (packages/shared/src/rbac/permissions.ts), is_system bypass, hasPerm for field gating, divisions/positions/roles and role assignment rules, ownership and scope checks (IDOR), integration API keys and scopes, and 401/403 tests. Use whenever you add a permission key, gate a new module or endpoint, pass the actor into a service, touch token or session handling, seed roles, write auth tests, or review access control — "tambah permission", "endpoint ini harus admin saja", "user hanya boleh lihat datanya sendiri", "kenapa 403", "add RBAC".
---

# Authentication and Authorization

Rules: S01 (explicit `requirePerm` on every route, with two exceptions below), S05 (scope checks), S14 (separation of
duties), T02 (401/403 tests). Code walk: `references/implementation.md`. Permission registry,
roles, and known gaps: `references/rbac.md`. Test tokens: `../backend-testing/references/http-helpers.md`.
UI gating (route guard, `<Can>`, sidebar) is `frontend-auth`. The backend is the security
boundary; the frontend only hides what the user cannot do.

## How a request is authorized

```
Authorization: Bearer <PASETO v3.local access token>
  → app.routes.ts: authenticate      no header / bad token / expired → 401
                                     valid → c.set("user", { id, role, perms, is_system, email })
  → app.routes.ts: requireActive     account missing → 401; status ≠ ACTIVE → 403
  → route: requirePerm(key)          key not in perms → 403 (is_system: true bypasses)
  → validate(...) → controller → service: scope check (S05) → 404 when out of scope
```

Public endpoints are only `/api/auth/*` (login, refresh, logout) and `/health`. Integration
clients use `/api/integration/v1/*` with an API key, `authenticateIntegration`, and
`requireScope(scope)`, never a user token.

**S01 exception, authenticated-only.** A self-service route under `modules/application/me/`
("my profile", "change my password", "my address") has no `requirePerm`; BSEC001 skips that
folder. It reads or writes only rows of the token's account, and another account's row returns
404 (S05). Use it only when no permission key fits. Tests: 401 without a token, and own-row
scope. No 403 test (`../backend-dev-flow/references/rules/security.md` → S01).

**S01 exception, global lookup read.** The `GET /` list route of a master lookup that holds
only reference data (unit, size, FG category, RM category, the latest exchange rates) has no
`requirePerm`, because many screens read it. `GLOBAL_LOOKUP_READ_ROUTES` in `scripts/check-security-quality.ts` lists the
route files; BSEC001 exempts only their `.get("/", ...)`. `GET /:id` and every write keep their
key. A new entry needs an owner decision in a plan. Tests: 401 without a token, and 200 for a
token without a permission (`is_system: false`). No 403 test for the list.

## Add a permission (checklist A)

1. Add the key to `CATALOG` in `packages/shared/src/rbac/permissions.ts`:
   `<leaf>: { key: "<module>:<feature>:<action>", description: "<Indonesian label>" }` (add
   `group` when the module groups its keys in the UI).
2. Key format: flat, colon-namespaced, lowercase (`supplier:read`, `inventory:fg-stock:reverse-reject`).
   No wildcards, no hierarchy.
3. The type `PermissionKey` now includes it; `requirePerm` and the frontend `PERMISSIONS` accept it.
   `isValidPermissionKey` makes role writes reject unknown keys (422).
4. Run the registry tests: `bun run --cwd packages/shared test` (`rbac/permissions.test.ts`).
5. System positions bypass every check, so they need no change. Non-system roles that should
   hold the key get it through the RBAC screens (`PUT /api/app/rbac/...`) or a seed update
   (`SEED_TARGET_DB=<database name> bun run --cwd apps/api db:seed:rbac`).
6. Lock the key in the module docs (`docs/modules/<module>/api.md`) before the BE and FE tracks start.
7. **Cross-track item, owned by the `fe` track.** The key MUST also match a scope in
   `SCOPE_DEFINITIONS` of `apps/web/src/features/rbac/permission/permission-scopes.ts:16`
   (a `prefixes` or `exact` entry). Otherwise it falls into the `unknown` scope, and
   `apps/web/src/test/rbac/permission-scopes.test.ts:58-62` fails in `bun run --cwd apps/web gate`.
   The contract track never writes `apps/web`. Put this item in the plan as an `fe` task that
   depends on the contract commit. Run that test once in the contract track to see the gap.

## Gate an endpoint (checklist B)

- [ ] `requirePerm(PERMISSIONS.<group>.<leaf>)` is the first middleware of the registration
      (S01 exceptions: authenticated-only under `me/`, global lookup read).
      read/list/detail/export/preview/status → read key; create → create or write key; update →
      update or write key; delete → delete key; restore → restore key; sensitive action → its own key.
- [ ] Sub-routes (`/import/*`, `/export`, `/report/*`, `/sheet/*`, `/:slug/<action>`) are gated
      too. No route relies on another route or a parent router (BSEC001).
- [ ] Mutating service functions receive the actor (`actorEmail`, or `{ id, email }` when the
      service needs the account id) from `c.get("user")`, never from the body (S10).
- [ ] Data with an owner (an import preview, the actor's own account, a self-service record):
      the service checks scope and returns 404 when out of scope.
- [ ] A response field that only some readers may see is stripped with `hasPerm(c, key)` in the controller.
- [ ] `requireAnyPerm(...keys)` only when several roles legitimately read the same data; write the reason.
- [ ] The frontend gates the page, the actions, and the sidebar entry with the same key (`frontend-auth`).
- [ ] To list the routes or callers a guard must cover, read every write route and caller. Never use a verb grep (L181).
  For a stock guard, also grep direct writes of the balance tables (`fg_stocks`, `rm_stocks`), not only the helper callers (L181).
- [ ] Run the session-end cleanup on every path that rejects a session: timer, token expiry, and a failed guard (L184).

## Auth tests (checklist C)

Tokens come from `encryptAccess(...)` (`src/lib/paseto.ts`) with the seeded accounts
`TEST_SUPERADMIN_ID` / `TEST_STAFF_ID` (`src/test/setup.ts`). An arbitrary `sub` fails
`requireActive` with 401.

- [ ] No token → 401.
- [ ] Token **without** the key and `is_system: false` → 403. A system token bypasses
      `requirePerm`, so it can never prove a 403. (Not for a route under `me/`: it has no
      permission. Test 401 and own-row scope instead. Not for a global lookup read list: test
      200 for a token without a permission instead.)
- [ ] Token with exactly the needed key (`is_system: false`) → success. Use the system token only
      for setup and broad happy paths; it hides a wrong key choice.
- [ ] A read-only token on a write route → 403.
- [ ] Scope: another user's resource → 404; self-action blocked (`Tidak dapat mengelola akun sendiri`) → 403.
- [ ] A sensitive action (reverse, approve, role change) has its own key, not a generic write (S14).
- [ ] A new check that reads the actor from the database: grep the tests for fake actor emails and seed them first (L051).

## Common mistakes

| Mistake | Result | Fix |
|---|---|---|
| Route without `requirePerm` | Any active user can call it; `check:security` fails (BSEC001) | `requirePerm` first; a 403 test per endpoint, except a route under `me/` and a global lookup read list (S01 exceptions) |
| Read key on a write route | Read-only users can write | Map action → key (checklist B) |
| 403 test token with `is_system: true` | The test gets 200, or passes for the wrong reason | 403 tokens are always `is_system: false` |
| Scope check returns 403 | Confirms that the id exists | Return 404 |
| Key typed as a raw string outside the registry | Does not compile (`PermissionKey`), or users with real keys lose access | Add the key to `CATALOG` first |
| Assuming a new key works for superadmin because the seed enumerates keys | Fine today only because of the `is_system` bypass | The bypass is the guarantee; keep it |
| Actor taken from the request body | A user acts as someone else | `(c.get("user") as RequestUser).email` / `.id` |
| Permission checked only in the frontend | The API is open to any client | The backend `requirePerm` is the boundary |
| A role save drops the keys of a scope that a mode hides | The keys are lost when the mode flips back | The server keeps that scope's stored keys under the role lock (L357) |
