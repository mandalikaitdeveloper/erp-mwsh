# Auth Hardening Remediation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` or `executing-plans` to implement this plan task-by-task. Backend tasks must load the required skill listed under each task before editing code.

**Goal:** Remove the validated auth security/correctness defects, reconcile the auth contract with the implementation, and add regression coverage for every changed invariant.

**Architecture:** Keep the current PASETO access-token and database-backed rotating refresh-token model. Centralize session invariants in small auth helpers: namespaced rate-limit keys, one refresh-token record validation path, constant-cost login verification, bounded device metadata, and explicit activity logging for business-significant auth mutations. Routine refresh rotation remains excluded from the activity table because it is high-frequency and already represented by `refresh_tokens`. Do not introduce a new session store or change the public token format.

**Tech Stack:** Hono, Bun, Prisma 7/PostgreSQL, Redis/ioredis, PASETO v3.local, Zod, `bun test`.

---

## Scope and validated findings

This plan covers the findings validated against the source at commit `d0affb2`.

| ID | Finding | Disposition |
|---|---|---|
| A1 | Global and `/refresh` rate limiters share Redis request/block keys | Fix. Namespaces are required for both request and temporary-block keys. |
| A2 | Logout revokes a family from any decryptable stale refresh token without checking its DB row | Fix. Only a currently active DB refresh-token row may revoke its family; stale/revoked/unknown tokens remain idempotent no-ops. |
| A3 | Logout deletion omits the production cookie domain | Fix. Reuse the exact cookie attributes, including domain, when clearing. |
| A4 | Login has no origin guard | No login-CSRF vulnerability is accepted as proven: JSON validation prevents a cross-site HTML form from submitting the required content type. Add a regression test and retain login as public. Origin guarding login is not required by this plan. |
| A5 | Login attempts are keyed only by email and increment before account lookup | Fix. Use a privacy-safe email+IP key and a per-IP limiter; never let one remote IP lock every login attempt for an account. |
| A6 | `findUniqueOrThrow` can expose a deleted-account race as HTTP 500 | Fix. Use nullable lookup and map missing/inactive accounts to the session 401 contract. |
| A7 | Raw User-Agent can exceed `VarChar(500)` | Fix. Truncate at the controller/device boundary before persistence. |
| A8 | `/refresh` blocking defaults to true outside tests | Fix. Configure the intended environment policy explicitly at the route. |
| A9 | Password verification is skipped for unknown/non-active accounts | Fix. Always perform one Argon2 verification using the real or a fixed dummy hash before returning the generic credential error. |
| A10 | Bare token-decryption catches hide operational failures | Fix observability without exposing token material: classify expected invalid-token paths, log safe diagnostic metadata, and validate PASETO configuration at startup. |
| A11 | Refresh has no activity log | Not a bug by design. Preserve the documented `refreshHandler` R002 exemption: routine refresh rotation is high-frequency, while `refresh_tokens` provides the session audit trail. Reuse/invalid-token anomalies remain security-log/metrics concerns, not activity mutations. |
| A12 | Expiry comment contradicts `<=` behavior | Fix the comment and test the exact-boundary behavior. Keep expired-at-or-before-now rejected. |
| A13 | TTL zero has inconsistent PASETO/DB behavior | Fix configuration validation to require positive TTLs and remove the falsy-zero fallback from expiry calculation. |
| A14 | Auth documentation has stale cookie/auth/path statements | Fix `apps/api/docs/AUTH.md` and `apps/api/docs/auth/README.md` together. |
| A15 | Local claim types are dead and diverge from PASETO claims | Fix by removing them and importing the canonical types from `lib/paseto.ts` where a claim type is needed. |

The broader observation about status checks being duplicated across `login`, `refresh`, and `me` is treated as a refactoring constraint, not as permission for a broad auth rewrite. The implementation should introduce one small account-session eligibility helper and preserve each endpoint's existing response contract.

## Non-goals

- Do not change PASETO version, token claims, cookie name, or refresh-token rotation format.
- Do not add Bearer authentication to logout; logout continues to accept the refresh cookie/mobile body token and remains idempotent for missing or invalid input.
- Do not make login-CSRF a required fix when the route only accepts validated JSON.
- Do not add a new database table for login attempts or sessions.
- Do not change frontend auth behavior except where tests or the corrected cookie contract require it.

## Target invariants

1. Redis keys from independent limiters cannot consume one another's request quota or temporary block.
2. A stale refresh token cannot revoke a family merely because its PASETO decrypts successfully.
3. The clear-cookie `Set-Cookie` attributes match the issue-cookie scope in production.
4. Unknown, inactive, and wrong-password login paths perform equivalent password-verification work and return the same public error.
5. No single email-only counter can lock an account from an unrelated IP.
6. Invalid/deleted sessions return 401, never a raw Prisma 500.
7. Persisted `user_agent` is always at most 500 characters.
8. Every successful mutating auth handler satisfies the activity-log policy, except the documented high-frequency `refreshHandler` R002 exemption.
9. PASETO and database expiry use the same strictly positive configured TTL.
10. Auth docs describe the actual route, cookie, middleware, status, and test contracts.

## File map

| File | Planned responsibility |
|---|---|
| `apps/api/src/middleware/rate.limit.ts` | Accept a namespace and include it in request/block Redis keys. |
| `apps/api/src/app.ts` | Configure the global limiter namespace explicitly. |
| `apps/api/src/modules/auth/auth.route.ts` | Configure the refresh limiter namespace and environment blocking policy explicitly. |
| `apps/api/src/modules/auth/auth.controller.ts` | Bound device metadata and reuse full cookie options when deleting. |
| `apps/api/src/modules/auth/auth.service.ts` | Centralize account eligibility, login-attempt keys, stale-token validation, and safe error handling. |
| `apps/api/src/lib/paseto.ts` | Make expiry use exact TTL semantics and canonical claim types. |
| `apps/api/src/config/env.ts` | Enforce positive access/refresh TTL configuration and validate the PASETO key. |
| `apps/api/src/modules/auth/auth.schema.ts` | Remove unused divergent claim aliases; retain only shared wire schemas and BE-only device metadata. |
| `apps/api/prisma/schema.prisma` | Preserve the existing activity enum; no `REFRESH` value or migration is needed. No refresh-token index change is expected. |
| `apps/api/src/lib/activity-logger.ts` | Keep existing login/logout activity logging; do not add routine refresh activity writes. |
| `apps/api/src/test/auth/auth.service.test.ts` | Service regression tests for stale logout, account race mapping, login lockout, timing-path setup, and TTL/session behavior. |
| `apps/api/src/test/auth/auth.route.test.ts` | HTTP tests for cookie deletion/domain, refresh blocking policy, JSON-only login behavior, and refresh activity. |
| `apps/api/src/test/auth/auth.schema.test.ts` | Contract tests for unchanged request schemas and bounded device behavior where applicable. |
| `apps/api/src/test/middleware/rate.limit.test.ts` | Redis-key namespace isolation tests. |
| `apps/api/docs/AUTH.md` | Correct global auth contract. |
| `apps/api/docs/auth/README.md` | Correct detailed implementation/test contract and remove stale path statements. |

## Implementation plan

### Task 1: Establish failing security regression tests

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`

**Files:**
- Create/modify: `apps/api/src/test/middleware/rate.limit.test.ts`
- Modify: `apps/api/src/test/auth/auth.service.test.ts`
- Modify: `apps/api/src/test/auth/auth.route.test.ts`

- [ ] Add tests that prove global and refresh limiter state are independent.
- [ ] Add a service test that rotates a token, calls logout with the old token, and verifies the current family token still refreshes successfully.
- [ ] Add a route test that runs logout in production configuration with a domain-scoped cookie and asserts the clear-cookie attributes include the same domain and path.
- [ ] Add tests for login attempts from two IPs using the same email; attempts from one IP must not consume the other IP's quota.
- [ ] Add a test for a missing account during refresh that expects 401 rather than a Prisma error.
- [ ] Add a test with a User-Agent longer than 500 characters and assert the persisted value is bounded.
- [ ] Add a test proving a cross-site form-style request without JSON content is rejected by the login validator; do not assert that login must use `originGuard`.

Verification:

```bash
cd apps/api
NODE_ENV=test bun test --serial src/test/middleware/rate.limit.test.ts src/test/auth/auth.service.test.ts src/test/auth/auth.route.test.ts
```

Expected before implementation: the new behavior-specific tests fail; existing tests must remain runnable once PostgreSQL and Redis are available.

### Task 2: Namespace all rate-limit state

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`

**Files:**
- Modify: `apps/api/src/middleware/rate.limit.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/src/modules/auth/auth.route.ts`

- [ ] Add a required `namespace: string` option to `RateLimiterOptions`.
- [ ] Build request keys as `ratelimit:req:${namespace}:${ip}`.
- [ ] Build block keys as `ratelimit:block:${namespace}:${ip}`.
- [ ] Pass `namespace: "global"` from `app.ts`.
- [ ] Pass `namespace: "auth-refresh"` from `/refresh`.
- [ ] Keep the existing trusted `getConnInfo()` IP source and test bypass behavior.
- [ ] Set `/refresh` blocking explicitly to production-only, matching the global policy. Keep the request quota active in development and QA, but never create a temporary block there.
- [ ] Ensure the Lua script receives no raw user input other than the trusted IP-derived Redis key and generated member value.

Verification:

```bash
cd apps/api
bun run check:conventions
NODE_ENV=test bun test --serial src/test/middleware/rate.limit.test.ts
```

### Task 3: Harden refresh-token logout and account eligibility

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`

**Files:**
- Modify: `apps/api/src/modules/auth/auth.service.ts`
- Modify: `apps/api/src/test/auth/auth.service.test.ts`

- [ ] Add one internal helper that converts a missing or non-`ACTIVE` account into `UnauthorizedError("Invalid credentials")` for login-session operations.
- [ ] In `refresh`, replace `findUniqueOrThrow` with `findUnique`; if absent, return the same 401 contract and do not expose Prisma details.
- [ ] In `logout`, after decrypting, look up the refresh row by `jti` and require `revoked_at === null` and `replaced_by_id === null` before revoking the family.
- [ ] Use the persisted row's `account_id` for account lookup; do not trust `payload.sub` as the family owner.
- [ ] Preserve idempotency: missing, unknown, expired, revoked, or replaced logout tokens return no-op success after cookie clearing.
- [ ] Keep refresh rotation's existing atomic `updateMany` guard and family reuse detection unchanged unless a regression test demonstrates a conflict.
- [ ] Keep all multi-row mutations inside `$transaction` where the existing function already performs multiple mutations.

Verification:

```bash
cd apps/api
NODE_ENV=test bun test --serial src/test/auth/auth.service.test.ts
```

### Task 4: Normalize device metadata and cookie lifecycle

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-security-review`

**Files:**
- Modify: `apps/api/src/modules/auth/auth.controller.ts`
- Modify: `apps/api/src/test/auth/auth.route.test.ts`

- [ ] Truncate `user-agent` to 500 characters in `getDevice`; retain the fallback `unknown`.
- [ ] Keep IP bounded to the database's existing `VarChar(45)` contract.
- [ ] Change logout cookie deletion to reuse `cookieOptions(0)` or an equivalent full option object containing the same `path`, `domain`, `secure`, and `sameSite` attributes as issuance.
- [ ] Do not delete cookies with a broader path or user-controlled domain.
- [ ] Preserve `sendSuccess` and the existing 200 logout response.

Verification:

```bash
cd apps/api
NODE_ENV=test bun test --serial src/test/auth/auth.route.test.ts
```

### Task 5: Remove email-only lockout and close login timing gap

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-security-review`

**Files:**
- Modify: `apps/api/src/modules/auth/auth.service.ts`
- Modify: `apps/api/src/test/auth/auth.service.test.ts`

- [ ] Normalize the already-lowercased email and derive a privacy-safe Redis key from email plus trusted IP; do not store the raw email in Redis key names.
- [ ] Apply the login-attempt counter to the email+IP tuple, not email alone.
- [ ] Add a bounded per-IP login limiter so an attacker cannot cheaply distribute unlimited attempts.
- [ ] Preserve reset-on-success for the tuple that successfully authenticates.
- [ ] Define one fixed Argon2id dummy hash in the auth service or password helper and always call `verifyPassword` once, using the real hash only when an account exists.
- [ ] Perform the `ACTIVE` decision after password verification, and return the same `UnauthorizedError("Invalid credentials")` for unknown, inactive, and wrong-password cases.
- [ ] Keep 429 behavior for the rate-limit path and 401 behavior for credential failure.

Verification:

```bash
cd apps/api
NODE_ENV=test bun test --serial src/test/auth/auth.service.test.ts
```

### Task 6: Make TTL and PASETO configuration consistent

**REQUIRED SKILL:** `backend-database`, `backend-service`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/config/env.ts`
- Modify: `apps/api/src/lib/paseto.ts`
- Modify: `apps/api/src/test/auth/auth.service.test.ts`
- Modify/create: `apps/api/src/lib/paseto.test.ts`

- [ ] Require `ACCESS_TOKEN_TTL_SEC > 0` and `REFRESH_TOKEN_TTL_SEC > 0` during environment validation.
- [ ] Remove `ttlSeconds || 3600`; calculate expiry from the validated TTL exactly.
- [ ] Keep database `expires_at` calculation on the same validated refresh TTL.
- [ ] Correct the refresh expiry comment to state that `<= now` rejects the exact boundary.
- [ ] Add tests for positive TTL behavior and configuration rejection of zero/negative values.
- [ ] Validate the PASETO key length/format during startup without logging its value.

Verification:

```bash
cd apps/api
bun run typecheck
NODE_ENV=test bun test --serial src/lib/paseto.test.ts src/test/auth/auth.service.test.ts
```

### Task 7: Reconcile claims and activity logging with the SOP

**REQUIRED SKILL:** `backend-controller-routes`, `backend-database`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/auth/auth.schema.ts`
- Modify: `apps/api/src/lib/paseto.ts` only if a canonical type import is needed
- Modify: `apps/api/prisma/schema.prisma` and migration if `LogActivities` is a Prisma enum
- Modify: `apps/api/src/modules/auth/auth.controller.ts`
- Modify: `apps/api/scripts/conventions/r002-log-activity.ts` if the exemption becomes obsolete
- Modify: `apps/api/src/test/auth/auth.route.test.ts`

- [ ] Remove unused local `AccessClaims` and `RefreshClaims` aliases from `auth.schema.ts`.
- [ ] Use the canonical PASETO claim types wherever claims are referenced.
- [ ] Preserve the existing `refreshHandler` R002 exemption and its reason: refresh rotation is high-frequency and the `refresh_tokens` rows already provide the relevant session audit trail.
- [ ] Do not add a `REFRESH` activity enum value, migration, or successful-refresh activity write.
- [ ] Add/retain a convention test asserting the documented exemption remains in force.
- [ ] Do not log raw tokens, passwords, Redis keys, or PASETO error contents.

Verification:

```bash
cd apps/api
bun run check:conventions
NODE_ENV=test bun test --serial src/test/auth/auth.route.test.ts
```

### Task 8: Document the corrected auth contract

**REQUIRED SKILL:** `module-documentation`, `backend-controller-routes`

**Files:**
- Modify: `apps/api/docs/AUTH.md`
- Modify: `apps/api/docs/auth/README.md`

- [ ] Document the actual default cookie name `REFRESH-TOKEN` and note that it is configurable through `REFRESH_COOKIE_NAME`.
- [ ] Document logout as refresh-cookie/body-token based and idempotent, without Bearer requirement.
- [ ] Document the actual cookie path `/api/auth` and production domain-clearing behavior.
- [ ] Document namespaced global/refresh rate limiting and the production-only temporary block policy.
- [ ] Document login attempt dimensions without exposing the Redis key construction.
- [ ] Document 401 behavior for missing/deleted/inactive refresh accounts.
- [ ] Document that routine successful refresh is intentionally not written to `logging_activities`; `refresh_tokens` is the session audit trail and invalid-token/reuse anomalies belong in security logging/metrics.
- [ ] Correct stale `Path=/auth`, `record.expiresAt`, old migration, and old “only global limiter” statements.
- [ ] Keep code snippets synchronized with the shared schema and current route middleware.

Verification:

```bash
rg -n 'refresh_token|Path=/auth|Bearer required|record\.expiresAt|only rate limiter|TBD' apps/api/docs/AUTH.md apps/api/docs/auth/README.md
```

Expected: no stale contract hits remain, except intentionally named Postman variable `refresh_token` if retained as a client-side variable and clearly distinguished from the cookie name.

### Task 9: Security review and full gates

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `verification-before-completion`

**Files:**
- Review all changed files from Tasks 1–8.

- [ ] Verify every auth mutation route has JSON validation before its handler.
- [ ] Verify logout remains intentionally public-by-refresh-token and cannot revoke a family from a stale DB row.
- [ ] Verify no token/password/user-agent raw value is written to logs.
- [ ] Verify all Redis keys are namespaced and no raw email is used as a key.
- [ ] Verify migrations are applied for any enum/schema change and no new `where` field lacks an index.
- [ ] Run the backend conventions, architecture, typecheck, and auth test suites with PostgreSQL and Redis available.
- [ ] Run the full backend gate before claiming completion.

Verification:

```bash
cd apps/api
bun run gate
NODE_ENV=test bun test --serial src/test/auth src/test/middleware/rate.limit.test.ts
```

Expected: conventions `0 error`, architecture all pass, typecheck pass, and all auth/rate-limit tests pass.

## SOP Compliance

| Rule (ID) | Applies? | How this plan satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | No new wire schema is added. `auth.schema.ts` remains a re-export of shared request schemas; only BE-internal `DeviceMeta` remains. |
| Schema 4-pair + Iron Law (R005) | yes | Existing login/refresh request contract is preserved; no derived request/response exports are introduced. |
| Mutation handler logActivity (R002) | yes | Login/logout and other business mutations log activity; the existing documented `refreshHandler` exemption is preserved because routine refresh is high-frequency and audited through `refresh_tokens`. |
| ≥2 mutations → `$transaction` (R003) | yes | Existing rotation transaction remains; logout only uses one `updateMany`. Any new multi-write activity operation will use a transaction where the existing activity API requires it. |
| Single mutation try/catch (R007) | yes | Missing-account/session errors are mapped explicitly; no raw Prisma `P2025` reaches the HTTP handler. |
| ApiResponse not `c.json` (R004) | yes | Controller changes retain `sendSuccess`. |
| Route default export (R006) | yes | `auth.route.ts` continues to default-export the Hono instance. |
| DB isolation — only service touches Prisma (D1) | yes | Controller only handles cookie/device/activity orchestration; Prisma lookups remain in `auth.service.ts`. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Existing auth/infra layout is retained; no repository or cross-feature layer is introduced. |
| Index design | yes | No new database lookup column is introduced; `jti`, `family_id`, and `account_id` already have unique/index support. |
| Raw SQL safety | N/A | No raw SQL is needed. |
| HTTP status codes | yes | Credential/session failures remain 401, rate limiting remains 429, successful actions remain 200. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | yes | New helpers use explicit types and canonical claim types. |
| No `z.coerce.*` — strict contract + shared helpers (R009/F007) | yes | No schema coercion is introduced. |
| Testing — unit + integration | yes | Service, middleware, and `app.request()` regression tests are required before completion. |
| Import pipeline | N/A | Auth remediation does not add file imports or workers. |
| Export CSV | N/A | Auth remediation does not add export endpoints. |

## Gate and handoff criteria

The implementation is not complete until all of the following are true:

1. `bun run gate` passes from `apps/api`.
2. Auth and rate-limit tests pass with PostgreSQL and Redis running.
3. The stale-token logout regression test proves an old rotated token cannot revoke the current family.
4. Production cookie deletion is verified with matching path/domain attributes.
5. R002 retains the documented `refreshHandler` exemption, with the architecture decision recorded in the findings, plan, convention source, and tests.
6. Both auth documents match the source code and tests.

No code implementation is included in this document's current step; this file is the approved execution plan for the subsequent bugfix session.
