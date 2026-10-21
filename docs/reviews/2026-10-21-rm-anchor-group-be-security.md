# Security evidence — RM anchor groups, backend track (feature/rm-paper-tester-be)

Skill: backend-security-review
Scope: apps/api (modules/application/forecast/rm/anchor-group, forecast/rm/internal planning source, scope, read and open-po files, forecast/rm/rm-forecast.route.ts, scripts/backfill-paired-rm.ts, test setup), diff 84363344..fcf1212b
Findings: no high finding. Four medium (M1–M4) and three low (L1–L3). Details and proposed fixes below (unchanged from the first review).
Remediation:
- M1 fixed in `249e0468`: create answers 409 "Jumlah grup anchor sudah mencapai batas 200" at 200 groups; an advisory transaction lock stops parallel creates from passing the cap. Test seeds 200 groups; RED before the fix (create resolved).
- M2 Remediation: reverted to BR12 (400) after CODE r1 C1, commit `0bc78779`; accepted availability risk. Every read (list, count, report, export, detail, preview) answers 400 with a message that names the group, with no partial response. A planning admin with `forecast:rm:anchor-groups` can make the list answer 400 until the group is fixed. The settings list stays 200. The earlier skip fix `49d60092` is reverted. Route test AC11 covers both modes.
- M3 fixed in `ebf5acf3`: data migration `20261021090000_rm_anchor_group_permission` grants the key on `roles.permissions`. The migration test runs against the real schema and checks the grant and idempotence. (`b4dcc589` updated `positions`, which has no `permissions` column, and failed on a real database.)
- M4 fixed in `b55b6031`: `SELECT ... FOR UPDATE` on the group row in update and delete (404 when no row). Parallel update test (4 requests) was RED before the lock: 2 of 4 answered 409.
- L1 fixed in `084c510b`: `isPrismaUniqueErrorOn(error, "name")` replaces the message text check; route test asserts both 409 messages.
- L2, L3: accepted risks, unchanged.
Re-review: on head `b4dcc589`, run from the repo root.
- `bun run --cwd apps/api check:conventions` → exit 0, 0 error, 0 warn
- `bun run --cwd apps/api test src/test/forecast/rm/` → exit 0, 320 pass, 0 fail
- `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/scripts/backfill-paired-rm.test.ts` → exit 0, 6 pass
- `bun test --serial src/test/migration/rm-anchor-group-permission.migration.test.ts` (in `apps/api`) → exit 0, 2 pass
- `bun run --cwd apps/api test:migration` → exit 1: 125 pass, 1 fail in `purchase-index-plans.test.ts` (60 s hook timeout, a file this track did not touch; it fails alone too)
- `bun run check:parity` → exit 0, 0 error, 0 warn
- T10 mutation (not committed): the anchor eligibility branch `COALESCE(gi.eligible, false)` in the TESTER scope SQL was replaced with `false`. `rm-planning.anchor.test.ts` went 9 fail, 5 pass (for example AC6a: `rows.get(anchor.slug)` undefined). After the restore: 14 pass.
Not run by the worker: `tsc`, `check:security`, `prisma migrate deploy`.
Orchestrator verification on the merged branch `feature/rm-paper-tester` (after the CODE reviews, be r5 APPROVED at `13893eca`): both migrations applied on the track and test databases (`migrate status` up to date); `apps/api gate` exit 0 (typecheck included); full `bun run --cwd apps/api test` 3865 pass, 0 fail; `packages/shared gate` 883 pass; `check:parity --strict` 0 error.
Status: PASS

Routes reviewed: 7 (GET `/`, GET `/:id`, GET `/:id/preview`, POST `/`, PUT `/:id`, DELETE `/:id` under `/api/app/forecast/rm/anchor-groups`) plus the changed list, report, export, and detail reads of `/api/app/forecast/rm` (no route change, read logic change).

## Findings

### Medium (open)

**M1 — Every planning list read loads all anchor groups (S22, D09, D10).**
`fetchRmPlanningScope` calls `loadValidAnchorGroups(db, null)` on each request, for every group filter, not only `TESTER`. It loads all groups with all items and one recipe query over every member RM and FG. The number of groups has no cap, and each group holds up to 200 members.
Risk: a planning admin (or a script with that key) creates many groups, and every list, count, report, and export read gets slower for all users.
Proposed fix: cap the group count in the create service (for example 200 groups, 409 beyond it), or load groups only when `group` is `TESTER` or absent and a group item exists for the page. Add a test with the cap.

**M2 — One group that overflows the BOM guard breaks the whole list (S22, BR12).**
`convertSheets` throws 400 inside `loadRmPlanningSource`. That function now runs for every page that contains an RM of that group, and for the preview. A legal configuration (yield 0.000001 with a big FG forecast) answers 400 for the list of every user, not only for the preview of that group.
Proposed fix: keep 400 for the preview and the detail of the group RM. In the list, mark the group row with the error and return the other rows (or treat the group as inactive with a reason in the settings list). Needs a decision on BR12 wording from the user. A route-level test for AC11 is also missing (only the pure helper is tested): add one.

**M3 — Existing positions do not receive `forecast:rm:anchor-groups` (S01, S14; plan T7 "RBAC seed grant").**
`seedRbac` holds no per-key grants, and system positions bypass the check, so no seed edit applies. Positions that manage `forecast:rm:horizon-settings` today got it from a migration (`20261012160000_rm_recommendation_settings`). Non-system planning admins have no way to create groups until someone grants the key in the RBAC screens.
Proposed fix: a data migration under `prisma/migrations/` that appends the key to positions that hold `forecast:rm:horizon-settings` (same pattern, guarded by `NOT (permissions @> ...)`). `prisma/` is outside the be track ownership: assign this to the contract track or the orchestrator.

**M4 — No row lock on the group row during update (D12, D14).** [Likely] Read from the code; no test reproduced it.
`update` deletes the items and recreates them in a transaction. It locks the RM rows `FOR SHARE`, not the group row. Two parallel updates of the same group can interleave: the later delete does not see the items that the earlier transaction just inserted, so it fails on the unique `rm_id` and answers 409. No bad data is stored (the unique indexes hold), but the loser gets a misleading 409.
Proposed fix: `SELECT ... FROM rm_anchor_groups WHERE id = ${id} FOR UPDATE` at the start of the transaction. Add a parallel-update test (AB2 variant).

### Low (open)

**L1 — The 409 classification reads error text (E01).** `conflictFor` decides "name taken" or "RM taken" from the P2002 meta text and message. The route tests check the status only. Proposed fix: use `isPrismaUniqueErrorOn(error, "name")` and assert the message in the tests.

**L2 — Errors list RM names and slugs.** 404 and 409 messages carry slugs and names the caller sent or can already read through the planning list. No secret. Accepted; keep it so.

**L3 — Group list search has no trigram index.** `contains` on `name` uses a sequential scan. Acceptable at the expected size (tens of groups). Add a GIN trigram index only if the group count grows (S22).

## Coverage (owasp.md)

- Idempotency: n/a. No stock, money, or document post. Create is protected by the unique group name (AB2 test: one 201, one 409).
- Race conditions: found M4. Create races (same name, same RM in two groups, one RM as anchor and member) are covered by the unique `rm_id`, the partial unique anchor index, and the parallel tests AB2 and AB3.
- N+1: not found. Checked the list (count and page in one `Promise.all`, validity in one batched recipe query), the planning source (one batched read for stock, open PO, FG stock, and overrides for all groups), the scope SQL (one `unnest` join), and the backfill (one `SELECT`, one `UPDATE ... FROM UNNEST`). The existing 1,000-row batch loop in the scope sort is unchanged and calls the source once per batch. M1 is a cost finding, not an N+1.
- A01 Access control / API1 / API5 / API7: not found. All 6 new routes have `requirePerm` or `requireAnyPerm` first (read: `forecast:read` or `forecast:rm:read`; write: `forecast:rm:anchor-groups`). 401 and 403 tests exist (403 with `is_system: false`). Groups have no row scope (AB4 n/a, S09). No outbound URL.
- A02 Misconfiguration / API8: not found. No CORS, header, or debug change. No new route outside `/api/app`.
- A03 Supply chain: not found. No dependency added (`package.json` gains one script line). `bun audit` not needed.
- A04 Cryptography: n/a. No secret, key, or token code.
- A05 Injection: not found. Raw SQL uses tagged templates and `Prisma.sql` only. The `unnest` arrays and the search text are bound parameters. The sort of the `TESTER` order is a fixed SQL string. No `$queryRawUnsafe`.
- A06 Insecure design / API6: found M2 (availability). Abuse cases AB1 (strict body), AB2, AB3, AB5 have tests; AB6 has a helper test only (see M2).
- A07 Authentication / API2: not found. PASETO access token only through the existing `/api/app` middleware. No credential change.
- A08 Data integrity: not found. Activity log on create, update, and delete (route test checks the three rows). Group rows are configuration, hard delete by design (D11). Invariants are in the database (unique, partial unique, CHECK from the contract migration) as well as in the service.
- A09 Logging and alerting: not found. Activity descriptions carry the group name and counts only. No secret field.
- A10 Exceptional conditions: found L1, M2. All errors are `AppError` subclasses. No hand-thrown 500.
- API3 Object properties: not found. The body schema is strict (AB1). Responses are parsed through the shared response schema. No credential or internal flag. The client cannot set `updated_by`, sheets, or need.
- API4 Resource consumption: found M1, L3. `take` max 100, `search` max 150, members max 200, bounded `month` and `year`. The preview reads one month with horizon 2.
- API9 Inventory: not found. No public or integration route added. The Postman collection and docs belong to task T16 (docs track).
- API10 Third-party APIs: n/a. No outbound call.

## Checked, no issue

- Authorization: 6 routes gated, 401 and 403 tests per route family, AC10 read-key matrix tested.
- SQL: tagged templates only; the group search and the scope join bind their input.
- Fraud and integrity: server computes sheets, packs, need, and actor (`updated_by` from the token); preview ignores saved overrides and writes no row (tested); backfill dry run writes 0 rows and its update is guarded by `paired_fg_id IS NULL` (tested).
- Backfill script: runs only by hand, needs `--apply` to write, uses the app database connection of `.env`. It prints the target counts before writing. No new secret.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/anchor-groups` | ok (strict body, 422) | ok (unique name, one 201) | ok (403 tests) | n/a (S09) | ok (422 bounds, CHECK) | n/a | n/a |
| PUT `/anchor-groups/:id` | ok | M4 (409 on a parallel update) | ok | n/a | ok | n/a | n/a |
| DELETE `/anchor-groups/:id` | n/a | ok (second delete 404) | ok | n/a | n/a | n/a | n/a |
| GET list, detail, preview | n/a | n/a | ok (key matrix) | n/a | M2 (overflow 400) | n/a | n/a |

Not run in this launch: `bun run check:security` before this file existed; the typecheck (`tsc` ends with heap out of memory in this worker; the orchestrator re-runs it).
