# RBAC assign escalation (#108) — backend security evidence

Scope: apps/api — `src/modules/application/rbac/position/position.service.ts` (`assignPositionToAccount`), `src/modules/application/rbac/position/position.controller.ts` (`assignPositionHandler`), and `src/test/rbac/account-position.route.test.ts`.

Skill: backend-security-review (checklist §1–§6) with rbac-permissions (Checklist C). Branch `bugfix/rbac-assign-escalation`. Diff: `git diff 787097ed..23ecbcc8 -- apps/api`.

Reviewer: implementer (Claude Code, claude-opus-5-5). This is a self-review. The cross-agent code review by Codex is a separate stage.

## Review

| Area | Check | Evidence | Result |
|---|---|---|---|
| §1 Authorization | Route has an inline `requirePerm` | `rbac.route.ts:21-27`: `requirePerm("system:account:assign")` on `PATCH /accounts/:id/position`. Not changed by this diff. | Pass |
| §1 Authentication | Mount is under `authenticate` and `requireActive` | `app.routes.ts:17` applies both to `/api/app/*`; `app.routes.ts:19` mounts `/rbac`. | Pass |
| §1 Escalation (the bug) | A non-system actor cannot assign a system Position | `position.service.ts:211-212`: 403 when the target Position or the current Position of the target is protected (`is_system` or slug `developer`) and the actor is not system. Test `403 when a non-system actor assigns a system Position` (RED returned 200 before the fix). | Pass |
| §1 Self-management | Actor cannot change the own account | `position.service.ts:201`. Test `403 when the actor changes the own account` (RED returned 200). Same rule as `user.service.ts:454`. | Pass |
| §1 Session | Target sessions end after the change | `position.service.ts:221-224`: refresh tokens revoked in the same `$transaction` as the update. Test `200 revokes the refresh tokens of the target account` (RED: 1 active token remained). | Pass |
| §1 Tests (Checklist C) | 401 without token; 403 with `is_system: false` | Existing tests `401 without token`, `403 without account assignment permission`; new 403 tests use tokens with `is_system: false`. System happy path uses `is_system: true`. | Pass |
| §2 Raw SQL | — | No raw SQL in the diff. | N/A |
| §3 Input validation | `validate()` on param and body | `rbac.route.ts:24-25`: `ParamUserSchema`, `RequestPositionAssignSchema`. Controller reads only `getValidated`. | Pass |
| §4 Exposure | Response fields | Response stays `{ id, email, position_id }`. No password, token, or audit fields. Error messages are fixed strings. | Pass |
| §5 File upload | — | None. | N/A |
| §6 Queue / worker | — | None. | N/A |
| Tests | RBAC suite | `bun test --serial src/test/rbac/`: 68 pass, 0 fail (baseline 63). | Pass |
| Gate | `apps/api` `bun run gate` | conventions 0 error, arch 21 pass, `tsc --noEmit` exit 0. | Pass |

Findings:

1. **Low — check-then-write race on the target account.** `position.service.ts:205-220`. The current Position of the target is read outside the transaction. If a system actor assigns a system Position to the same account between that read and the update, a non-system actor overwrites it. Exploit needs a concurrent action by a system actor; a non-system actor cannot create the window alone.
   Proposed fix: read the account inside the `$transaction`, and update with `where: { id: accountId, position_id: <position read in tx> }`. Map P2025 on that update to `ConflictError` (409, "Posisi akun berubah, muat ulang"). Add a service test that changes the Position between read and write (or a route test with the guarded `where`).
2. **Low (known gap, accepted in `rbac-permissions`) — access token stays valid after demotion.** The target keeps the old access token until expiry (`ACCESS_TOKEN_TTL_SEC` default 900 s, `config/env.ts:28`). Refresh tokens are revoked, so no new token is issued. Same behavior as `user.service.ts:changePosition`.
   Proposed fix: none in this bugfix. Real-time revocation is a separate feature.
3. **Informational — `system:position:manage` still allows self-grant.** A holder can add any key to the own Position through `PUT /rbac/positions/:id/permissions`. This is normal RBAC admin power and is out of scope; spec #109 separates `system:role:manage` and treats these keys as admin-level.
   Proposed fix: none in this bugfix.

## Disposition

The coordinator decided each finding with receiving-code-review. The user approved the disposition at the security gate (2026-10-16).

| Finding | Decision | Fix |
|---|---|---|
| 1 Low — check-then-write race | Accepted | `assignPositionToAccount` now locks the account row (`SELECT ... FOR UPDATE`) inside the `$transaction`, then reads the current Position, checks protection, updates, and revokes refresh tokens under the same lock. RED test `403 when a system Position is committed while the request waits` returned 200 before the fix (a parallel transaction holds the row and commits a system Position). |
| 2 Low — access token valid until expiry | Rejected as a code change; accepted risk | Known gap documented in `rbac-permissions` ("Permission changes propagate on refresh/re-login only"). Refresh tokens are revoked. |
| 3 Informational — self-grant through `system:position:manage` | Out of scope | Tracked in spec #109 (`system:role:manage`, admin-level keys). |

Remediation: Finding 1 fixed with TDD. RBAC suite `bun test --serial src/test/rbac/`: 69 pass, 0 fail. `apps/api` `bun run gate`: conventions 0 error, arch 21 pass, `tsc --noEmit` exit 0.

Re-review: the implementer re-checked §1–§4 on the final diff. The raw query is a tagged template with a bound parameter (`position.service.ts`); no `$queryRawUnsafe`. Cross-agent code review by Codex follows as a separate stage.

Status: PASS
