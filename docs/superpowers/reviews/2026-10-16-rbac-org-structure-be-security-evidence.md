# RBAC org structure (#109) — backend security evidence

Scope: `apps/api` changes of plan Tasks 3–11 (`docs/superpowers/plans/2026-10-16-rbac-org-structure.md`).
Files: `src/lib/rbac/**`, `src/modules/application/rbac/**`, `src/modules/application/user/**`,
`src/modules/auth/auth.service.ts`, `src/modules/application/me/**`,
`src/modules/application/master/user/user.service.ts`, `prisma/seed-rbac.ts`,
`prisma/seed-data/rbac.ts`, `prisma/seed.ts`, `scripts/rbac-migration-snapshot.ts`.

Skill: backend-security-review (checklist §1–§6) with rbac-permissions (Checklist B and C).
Branch `feature/rbac-org-structure`. Base `769a50a6`. The contract is not committed (user
decision), so the diff is the working tree: `git diff 769a50a6 -- apps/api` plus untracked
files under `apps/api`.

Reviewer: BE implementer (Claude Code, claude-opus-5-5). This is a self-review. The
cross-agent code review is a separate stage. Findings are not fixed in this launch.

## Review

Line numbers refer to the working tree at the time of this review.

| # | Area | Check | Evidence | Result |
|---|---|---|---|---|
| 1 | §1 Authorization | Every RBAC and User route has its own gate | `division.route.ts:24,26,27` `READ_ANY`; `:29-54` `requirePerm("system:division:manage")` on POST, PATCH, PATCH visibility, DELETE hard. `position.route.ts:22` `READ_ANY`; `:24-28` `requireAnyPerm(position:manage, role:manage)` on POST; `:30-48` `requirePerm("system:position:manage")` on PUT order, PATCH, DELETE. `role.route.ts:17-18` `READ_ANY`; `:19-27` `requirePerm("system:role:manage")` on POST, PUT permissions, DELETE. `account.route.ts:11-18` `requirePerm("system:account:assign")` on GET and PATCH role. `permission.route.ts:8` `READ_ANY`. `user.route.ts:24-72` `requirePerm("user:*")` on every route. `rbac.shared.ts` defines `READ_ANY` with the four keys of spec §8. | Pass |
| 1 | §1 Authentication | Mounts are under `authenticate` and `requireActive` | `app.routes.ts:17` applies both to `/api/app/*`; `:19` mounts `/rbac`, `:22` mounts `/users`. `rbac.route.ts` also applies `authenticate`. | Pass |
| 1 | §1 Tests (Checklist C) | 401 and 403 (`is_system: false`) per RBAC route | `division.route.test.ts` ("401 without a token and 403 …", all 7 endpoints); `position.route.test.ts` (GET + 4 mutations); `role.route.test.ts` (5 endpoints); `account.route.test.ts` (GET and PATCH); `permission.route.test.ts`; `rbac-access.route.test.ts` (`account:assign` only: reads 200, 11 mutations 403). User routes: see finding F5. | Pass (F5) |
| 2 | §4 Exposure | `READ_ANY` responses hold no Account e-mail or name | `division.service.ts:97,107` tree selects Division and Position fields and an account count only. `role.service.ts:21-30` `ROLE_SELECT` has `_count.accounts`, no Account fields. `position.service.ts:16-25` no Account relation. Tests: `role.route.test.ts` "account:assign reads Roles without Account data" (no `@test.local`, no `"email"`); `role.service.test.ts` "counts Accounts without exposing them". | Pass |
| 2 | §4 Exposure | `/rbac/accounts` holds only `ResponseRbacAccountSchema` fields | `account.service.ts:13-25` selects `id`, `email`, `user.first_name/last_name`, Role `id/slug/division.name/position.name/is_system`; no password, token or status. Test `account.route.test.ts` "filters by role_id and returns only non-sensitive fields" asserts the exact key set. | Pass |
| 3 | §1 Delegation | Actor keys and `is_system` come from the DB | `role-assignment.ts:37-44` `readActorAccess` reads Account → Role → Position in the same `tx`; no token claim is read. Tests: `role-assignment.test.ts` "reads the actor's keys from the DB, not from a token"; `role.route.test.ts` "stale token …"; `account.route.test.ts` "stale token …". | Pass |
| 3 | §1 Delegation | All assign paths call the helper after `RBAC_GRANT` in one transaction | `account.service.ts:67-69` (PATCH `/rbac/accounts/:id/role`, `via: "rbac"`); `user.service.ts:139-141` (POST `/users`, `via: "user"`); `user.service.ts:198-200` (PATCH `/users/:id/role`, `via: "user"`). `role.service.ts:132-145` PUT permissions: `RBAC_GRANT`, `FOR UPDATE`, then `assertPermissionsDelegable` on the added keys. `role.service.ts:157-158` DELETE takes `RBAC_GRANT`. | Pass |
| 3 | §1 Protection (#108) | Own account, system Role, protected target, row lock | `role-assignment.ts:57-59` rule 1; `:83-85` rule 5 (User module); `:87-89` rule 3; `:92-94` rule 2 before the subset check; `:70` `FOR UPDATE` on the target row. Tests: `role-assignment.test.ts` (11 cases incl. "waits for the target row lock"), `account.route.test.ts` "protection (#108)" and "row lock", `user.route.test.ts` and `user.service.test.ts` system Role 403 for every actor. | Pass (F1) |
| 4 | Concurrency | `DIVISION_TREE` on the four Division mutations | `division.service.ts:148` create, `:163` update, `:201` visibility (then `:204` `RBAC_GRANT`), `:240` hard delete. Each lock is the first statement in the `$transaction`. Test `division.route.test.ts` "two parallel moves …: one 200, one 409, no cycle in the DB". | Pass |
| 4 | Concurrency | `POSITION_ORDER` on Position mutations | `position.service.ts:77` create, `:102` update, `:122` order, `:137` delete. Test `position.service.test.ts` "two parallel creates … get ranks 1 and 2". | Pass |
| 4 | Concurrency | Plan review r5 F1: `createRole` takes `DIVISION_TREE` then `POSITION_ORDER` first | `role.service.ts:86-87`, the first two statements of the `$transaction`. Test `role.service.test.ts` "a create that waits behind a Division delete gets 404, not an FK error". | Pass |
| 4 | Concurrency | Hide ‖ assign and grant ‖ assign | `division.service.ts:201-204` hide takes `DIVISION_TREE` → `RBAC_GRANT` (D6). Tests `account.route.test.ts` "RBAC_GRANT: an assign that waits behind a permission change …" (403) and "hide ‖ assign …" (409 `ROLE_DIVISION_HIDDEN`). Lock order is fixed (`locks.ts`); no path takes a later key before an earlier key. | Pass |
| 5 | §2 Raw SQL | Tagged templates only, typed rows, no unsafe API | `locks.ts:12` `pg_advisory_xact_lock(${key}::bigint)` with a constant key; `role-assignment.ts:70` and `role.service.ts:135` `FOR UPDATE` with a bound id and `Array<{ id: string }>`; `position.service.ts:58-62` `unnest(${ids}::text[], ${ranks}::int[])`. `grep -rn "queryRawUnsafe\|executeRawUnsafe" src scripts prisma/seed*.ts prisma/seed-data/rbac.ts` matches only pre-existing test files outside this scope. | Pass |
| 5 | §3 Input validation | `validate()` on every param, query and body | Route files above: `ParamDivisionSchema`, `QueryDivisionSchema`, `ChangeVisibilityQuerySchema`, `RequestDivisionSchema(.partial())`, `QueryPositionSchema`, `RequestPositionSchema(.partial())`, `RequestPositionOrderSchema`, `ParamPositionSchema`, `QueryRoleSchema`, `ParamRoleSchema`, `RequestRoleSchema`, `RequestRolePermissionSchema`, `QueryRbacAccountSchema`, `ParamRbacAccountSchema`, `RequestRbacAccountRoleSchema`, `RequestUserSchema.pick({ role_id })`. `GET /divisions/tree` and `GET /permissions` take no input. Permission keys are checked against the registry: `role.service.ts:128-129` (422). No `orderBy` comes from user input. | Pass (F3) |
| 6 | Token handling | Refresh tokens revoked on every Role change | `account.service.ts:71-74` and `user.service.ts:206` in the same transaction as the update. Tests: `account.route.test.ts` "200 assigns the Role … and revokes refresh tokens"; `user.service.test.ts` "updates the Role and revokes refresh tokens". | Pass (F2) |
| 6 | Token handling | Claims come from `role.slug` and `role.position.is_system` | `auth.service.ts:30-37` `sessionAccess`; `:120-123` login; `:225-229` refresh reads the Role from the DB. Tests `auth.service.test.ts` "Role claims" (4 cases). | Pass |
| 7 | Seeders | Guarded, create-only, no deployment data | `seed-rbac.ts:8` `assertSeedTarget`. `seed-data/rbac.ts` has only `findFirst`, `create` and `aggregate`; no `update` or `upsert`; it never touches `account`. `grep -niE "supply\|ppic\|mandalika\|flamboyan\|purchas" prisma/seed-data/rbac.ts prisma/seed-rbac.ts` prints nothing. Test `seed-rbac.test.ts` "a second run creates nothing and changes nothing". | Pass |
| 8 | Dump-check script | Read-only, local only, e-mails stay outside the repo | `rbac-migration-snapshot.ts:21,26,93-97` are `SELECT` only. `:132-134` refuses a host that is not local (smoke run: `--url postgresql://u@db.example.com:5432/x` exit 2). `:136` drops the query string, so `?host=` cannot point the client elsewhere. The header comment tells the operator to keep snapshots outside the repo. | Pass (F6) |
| 9 | §4 Error messages | No data the actor cannot read | 403 delegation messages list registry keys only (`role-assignment.ts:97,125`). 404/409 messages are fixed strings. P2002/P2003/P2025 map to 409/404 (`division.service.ts`, `position.service.ts`, `role.service.ts`, `user.service.ts`). | Pass |
| — | §5 File upload, §6 Queue | — | No upload, import, queue or worker in this scope. | N/A |

## Findings

1. **F1 — Low (spec gap) — a non-system actor can lower the access of a more powerful non-system Account.**
   `role-assignment.ts:86-99` checks the keys of the destination Role and protects only system
   targets. A holder of `system:account:assign` (or `user:update`) can move a non-system Account
   whose current Role holds keys the actor lacks to a smaller Role. A holder of
   `system:role:manage` can also remove any key from any non-system Role (`role.service.ts:144-145`;
   spec §8 says removal is free). This is a reduction of access, not an escalation.
   Proposed fix: let the user decide. Option A: accept as risk (spec §8 as approved). Option B:
   add a rule in `assertRoleAssignable` for non-system actors, "the current Role of the target
   holds no key outside the actor's keys" (403), with tests on all three assign paths. This
   changes spec §8, so it needs approval and a spec update first.

2. **F2 — Low (known gap, accepted in rbac-permissions) — route gates honor a revoked key until the access token expires.**
   `requirePerm` reads token claims. After a key is removed from a Role in the DB, the holder can
   still use the routes that do not read the DB actor, for up to `ACCESS_TOKEN_TTL_SEC` (900 s):
   Division mutations, Position mutations, `POST /rbac/roles`, `DELETE /rbac/roles/:id`.
   `PUT /rbac/roles/:id/permissions` does not revoke the sessions of the Role holders. Grant
   paths read the DB actor, so a revoked key cannot be delegated (finding check 3).
   Proposed fix: no code change in #109. Record as accepted risk, the same as the
   "Permission changes propagate on refresh/re-login only" gap in rbac-permissions.

3. **F3 — Low — unbounded arrays in two admin request bodies.**
   `RequestRolePermissionSchema.permissions` (`packages/shared/src/rbac/role/role.schema.ts:12-16`)
   and `RequestPositionOrderSchema.ids` (`packages/shared/src/rbac/position/position.schema.ts:11-16`)
   have no `.max()`. The RBAC routes have no `bodyLimit`. Only holders of an admin key can send
   them, and the service work is linear (Set and registry lookups).
   Proposed fix: add `.max(500)` to both arrays in the shared contract (contract change, owned by
   the coordinator), or add `bodyLimit({ maxSize: 64 * 1024 })` on `PUT /roles/:id/permissions`
   and `PUT /positions/order` in the BE routes. Add a 422/413 route test.

4. **F4 — Informational — two protection checks for a Role.**
   `updateRolePermissions` blocks only a Role with a system Position (`role.service.ts:141-143`),
   while `deleteRole` uses `isProtectedRole` (slug `developer` or system Position,
   `role.service.ts:161`). A `developer` Role with a non-system Position does not occur after the
   migration (`is_system` moves 1:1) or the seeder.
   Proposed fix: select `slug` and use `isProtectedRole` in `updateRolePermissions` (422), with a
   service test. Optional.

5. **F5 — Informational (pre-existing at base) — some User routes have no 401/403 tests.**
   `GET /users/:id`, `PATCH /users/:id/profile` and `POST /users/:id/reset-password` have no 401
   or 403 test; `DELETE /users/:id/hard` has no 401 test. The file at base `769a50a6` has the same
   gap. The routes are gated (`user.route.ts:33-72`). Spec §14 asks for 401/403 tests on every route.
   Proposed fix: add the missing 401/403 cases to `src/test/user/user.route.test.ts` in Task 13.

6. **F6 — Informational — the IPv6 loopback entry in the snapshot script never matches.**
   `rbac-migration-snapshot.ts:18` lists `"::1"`, but `new URL(...).hostname` returns `"[::1]"`.
   The script refuses IPv6 loopback, so it fails safe.
   Proposed fix: replace `"::1"` with `"[::1]"`, or remove the entry.

7. **F7 — Informational (accepted by spec) — the Account list shows every status and system Accounts.**
   `GET /rbac/accounts` returns Accounts of every status, also with system Roles (D8, spec §8).
   The gate is `system:account:assign` only, and the fields are limited (check 2).
   Proposed fix: none.

## Verification

| Command (from `apps/api`) | Exit | Result |
|---|---|---|
| `bun run check:conventions` | 0 | 0 error, 0 warn |
| `bunx tsc --noEmit` | 0 | — |
| `bun test --serial --timeout 60000 src/test/rbac src/test/user src/test/auth src/test/me src/test/master` | 0 | 317 pass, 0 fail |
| `bun test --serial --timeout 60000 src/test/migration/rbac-org-structure.migration.test.ts` | 0 | 2 pass, 0 fail |
| `NODE_ENV=test ARCH_ONLY=1 bun test src/test/arch/dependencies.arch.test.ts` | 0 | 3 pass (B1, C2) |

## Disposition

Coordinator disposition (receiving-code-review, 2026-10-16, mode 1 orchestrated clause).

| Finding | Decision | Reason and action |
|---|---|---|
| F1 Low — demotion of a more powerful non-system Account | Rejected as a code change; accepted risk | Spec §8 (user-approved) limits delegation to grants; removal and downgrade are free by design. It reduces access, never escalates. Reported to the user; a change needs a spec update. |
| F2 Low — revoked key honored until token expiry | Accepted risk | Known gap in `rbac-permissions`; grant paths already read the DB actor (spec §8). No code change in #109. |
| F3 Low — unbounded arrays | Accepted (BE fix) | Add `bodyLimit` (64 KiB) on `PUT /rbac/roles/:id/permissions` and `PUT /rbac/positions/order`, with a 413 route test each. No contract change (shared contract is frozen for the tracks). |
| F4 Info — two protection checks | Accepted (BE fix) | `updateRolePermissions` uses `isProtectedRole` (422), with a service test. |
| F5 Info — missing 401/403 User route tests | Accepted (Task 13) | Add the missing 401/403 cases in `src/test/user/user.route.test.ts`. |
| F6 Info — IPv6 loopback entry | Accepted (BE fix) | Replace `"::1"` with `"[::1]"` and add a unit case. |
| F7 Info — Account list shows every status | No change | D8 and spec §8. |

The continuation launch applies F3–F6, then fills Remediation and Re-review and sets the status.

Findings: 7 (F1-F7). See the Findings section and the Disposition table.

Remediation: Continuation launch, 2026-10-16, BE executor. The changes stay in the working tree (commit policy).
- F3: `rbac.shared.ts:17` adds `RBAC_BODY_LIMIT` (`bodyLimit`, 64 KiB, `PayloadTooLargeError` → 413). `role.route.ts:23` and `position.route.ts:33` apply it after `requirePerm`. Tests: `role.route.test.ts:117`, `position.route.test.ts:51`.
- F4: `role.service.ts:138-141` selects `slug` and uses `isProtectedRole` (422). Test: `role.service.test.ts:115` (the `developer` Role on a non-system Position).
- F5: `user.route.test.ts:204` adds 401 for `GET /users/:id`, `PATCH /users/:id/profile`, `POST /users/:id/reset-password`, `DELETE /users/:id/hard`, and 403 for the first three.
- F6: `rbac-migration-snapshot.ts:18` uses `"[::1]"`. `:33` adds `isLocalDatabaseUrl`, and `:135` calls it. Test: `rbac-migration-snapshot.test.ts:68`.
- F1, F2, F7: no code change (Disposition table).

Re-review: The BE executor checked F3-F6 again against the code and the tests.
- RED before the fix: `bun test --serial --timeout 60000 src/test/rbac/role.route.test.ts src/test/rbac/position.route.test.ts src/test/rbac/role.service.test.ts src/test/scripts/rbac-migration-snapshot.test.ts` exit 1, 30 pass, 4 fail (413 expected, 200 and 422 received; promise resolved; `[::1]` false).
- GREEN after the fix: the same command exit 0, 34 pass. F5 cases pass on the first run (the routes were already gated).
- `bun test --serial --timeout 60000 src/test/rbac src/test/user src/test/auth src/test/me src/test/master src/test/lib src/test/scripts` exit 0, 426 pass. `bun run gate` exit 0.
- Result: F3-F6 are closed. No new security finding.

Outcome: succeeded

Status: PASS
