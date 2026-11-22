# Security Review — warehouse access scope, ERP backend track (T7–T10, row T11)

Scope: apps/api (`middleware/permission.ts`, `lib/rbac/role-assignment.ts`, `modules/application/warehouse/` with `stock/`, `modules/application/rbac/role/`, `modules/application/rbac/permission/`; tests under `src/test/middleware/`, `src/test/warehouse/`, `src/test/rbac/`)
Skill: backend-security-review
Reviewed range: `30477494e..HEAD` (T7 `1824f17dd`, T8 `cab375c87`, T9 `9a91e73f2`, T10 `c6b49d176`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE track review is another model family)
Findings: no must-fix. Three should-fix findings (F1 S05 default scope, F2 S12 float totals, F3 behavior change for Roles without `warehouse:read`) and four informational notes (F4–F7). Details below.
Remediation: F1 fixed in `a694fa258` (scope default and `ALL_WAREHOUSES` removed; six test call sites pass `{ all: true }`). F2 fixed in `512e24a0b` (numeric text plus a safe-number check, test first). F6 closed in `87cab1d1b` (AB7 removal assertion). F3 and F4 accepted by the orchestrator (see Dispositions). F5 and F7 need no change.
Re-review: after the fixes (host load back to normal): `check:conventions` 0 error, 1 existing warn; `check:arch` 31 pass (N1 passes); `typecheck:heap` clean; tests `warehouse/` 71 pass, `rbac/` 151 pass, `middleware/permission.test.ts` 19 pass, `auth/auth.service.test.ts` 23 pass, and the six touched files pass (3, 34, 4, 36, 7, 16); `check:parity` 0 error, 0 warn. No finding stays open. The orchestrator runs `check:security` (O7); this worker did not run it.
Status: PASS

## Dispositions

| Finding | Disposition | Reason or commit |
|---|---|---|
| F1 default scope | Fixed | `a694fa258`; a caller that omits the scope no longer compiles |
| F2 float totals | Fixed | `512e24a0b`; RED: the 16-digit balance returned a rounded value, GREEN: it throws `melebihi batas angka aman`; a two-decimal balance returns its exact value |
| F3 write key without read key | Accepted, release note | The rule is BR6 and the dependency map already requires `warehouse:read`. The orchestrator records the release note in the module docs. No code change |
| F4 catalog lists Warehouse names | Accepted by design | The editor needs the full list and blocks keys the actor may not delegate. Names are low-sensitivity master data |
| F5 guard prefix match | No change | The service ignores malformed keys (AC22) |
| F6 AB7 removal | Closed | `87cab1d1b`; characterization test, GREEN on the first run because the behavior already exists (no RED possible without breaking `sessionAccess`) |
| F7 stock search `ILIKE` | No change | Bounded by `location_id`, `period_month`, and `take` 100 |

## Routes reviewed: 12

`warehouse.route.ts`: `DELETE /clean`, `PATCH /restore/:slug`, `GET /`, `POST /`, `PUT /:slug`, `GET /:slug`, `DELETE /:slug`. `stock/stock.route.ts`: `GET /:slug/stock`. `permission.route.ts`: `GET /`. `role.route.ts` (touched through the service): `PUT /:id/permissions`, and the other Role routes as siblings.

## Findings

### 🟡 Should fix

**F1. `update`, `softDelete`, `restore` default their scope to all Warehouses (S05).**
`warehouse.service.ts` takes `scope: WarehouseScope = ALL_WAREHOUSES` for the three write functions (`warehouse.shared.ts`, `ALL_WAREHOUSES`). The controller always passes the actor's scope and AC7 proves it. A future caller that omits the argument is silently unscoped. The default exists only because six tests owned by other tracks call the functions with the old signature (`src/test/inventory/fg/stock/import/worker.test.ts:113`, `src/test/inventory/fg/stock/stock.service.test.ts:630`, `src/test/inventory/rm/stock/import/worker.test.ts:119`, `src/test/inventory/rm/stock/stock.service.test.ts:662`, `src/test/qc/handover/handover.receive.test.ts:179`, `src/test/qc/issue/issue.service.test.ts:248`).
Risk: a new internal caller skips the row scope. Fix: remove the default and the `ALL_WAREHOUSES` constant; pass `{ all: true }` at the six test call sites. This needs a launch that may write those test files.

**F2. RM totals and quantities go through `float8` (S12, L108).**
`stock/stock.service.ts` sums `rm_stocks.qty` (`Decimal(18,2)`) and casts to `float8`. A balance above about 9e13 loses cents in a double. Real balances are far lower, so the risk is theoretical today.
Fix: select the sums as `numeric` text and convert with a safe-number check, as `outlet/stock/stock.service.ts` does with `toSafeNumber` for bigint, or fail loudly above the safe range.

**F3. Roles with a write key but no read key lose access (BR6, behavior change).**
Before: `warehouse:update|delete|restore` worked alone. Now the service scope comes from `warehouse:read` or a scoped key, so a Role with only a write key gets 404 on update, delete, and restore. This is the documented rule (README BR6, and the dependency map already requires `warehouse:read` for these keys), but a Role that was saved before the map existed may exist.
Fix: no code change expected. Before release, list Roles that hold a write key without `warehouse:read` in each deployment database (a read-only query on `roles.permissions`), and add the read key where needed. Add a release note.

### ℹ Informational

**F4. The permission catalog lists active Warehouse slugs and names to every RBAC reader (S03).** `GET /rbac/permissions` is gated by `RBAC_READ_KEYS`, not by `warehouse:read`. The editor needs the full list, and the editor blocks keys the actor may not delegate. Warehouse names are low-sensitivity master data. Accepted by design; if the owner disagrees, filter the items to the actor's delegable keys.

**F5. The guard accepts any key that starts with `warehouse:read:`, including `warehouse:read:*`.** `requirePerm(..., { scoped: true })` checks the prefix only (AC22). The service parses the keys with `parseWarehouseReadKey`, so a wildcard or a malformed key grants nothing. Tests: `permission.test.ts` (guard passes), `warehouse.routes.test.ts` AC22 (empty list, 404). No fix.

**F6. AB7 (stale token): covered for key addition, not for key removal.** `src/test/auth/auth.service.test.ts` ("refresh reads the current Role keys") proves that a refreshed access token carries the current Role keys, and `act-as` tests cover the per-request database read. The removal direction uses the same code path (`sessionAccess(role)` in `auth.service.ts`) but has no direct assertion. The old token lives at most `ACCESS_TOKEN_TTL_SEC` (900 s). Fix (optional): add one assertion that a removed key is absent after refresh. The test file is outside this track's ownership.

**F7. Stock search uses `ILIKE '%…%'` on item code and name (S22).** The pattern is bound and escaped (`likePattern`). The scan is bounded by `location_id` and `period_month` (index `fg_stocks(period_month, location_id, …)`), and `take` is capped at 100. No fix. The 429 case cannot run in tests: `rateLimiter` skips when `NODE_ENV=test`. The QA black box covers it (plan L190).

## Business rules and abuse cases

| Rule | Test |
|---|---|
| BR1–BR3 | `warehouse.routes.test.ts` AC1–AC3; `warehouse.service.test.ts` `resolveWarehouseScope`, `list` |
| BR4 | AC4, AC12 (same code and status as a missing Warehouse) |
| BR5 | AC5; `permission.test.ts` |
| BR6, BR7 | AC6–AC9 |
| BR8, BR9 | `stock.routes.test.ts` AC10–AC12; `stock.service.test.ts` AC13, AC14 |
| BR10 | `role.route.test.ts` AC15, AC16, AC21; `role.service.test.ts` |
| BR11 | AC17, AC18; `role.service.test.ts` held-lock and parallel tests |
| BR13 | AC20 |
| BR15 | AC25–AC28; `role.service.test.ts` `missingPermissions` |
| AB1–AB6 | AB1 AC4/AC12, AB2 AC7, AB3 list filter test, AB4 AC15/AC21/AC22, AB5 AC26, AB6 AC17 |
| AB7 | See F6 |
| BR12, BR14, AC19, AC23, AC24 | Frontend and shared contract tracks; not in this track |

## Coverage (owasp.md)

- Idempotency: n/a. The stock endpoint is a read. The Role save sets a whole key list and repeats with the same result; it posts no stock, money, or document.
- Race conditions: found, handled. The Role save (`RBAC_GRANT`, Role row, `FOR SHARE` on each Warehouse row) and the Warehouse soft delete (`FOR UPDATE` on the Warehouse row, then a read of `roles`) share only the Warehouse row, so no deadlock. Tests: a save waits behind a delete, a delete waits behind a save, and six parallel rounds that never leave a trashed Warehouse with a key (`role.service.test.ts`, T07). Residual: the database has no foreign key between a key string and a Warehouse (ADR 0008); the invariant lives in the two locked paths.
- N+1: not found. The Role save checks all Warehouse keys in one `ANY(...)` query. The catalog reads Warehouses in one query. The stock read runs two queries for any page size. The BR11 check is one query. Hand review; ERP has no statement-count helper (T09).
- A01 Access control / API1 / API5 / API7: found F1, F3 (should-fix), F5 (info). Every route has `requirePerm` first (BSEC001). Out-of-scope slugs answer 404. System positions bypass as before. No outbound request.
- A02 Misconfiguration / API8: not found. No config, CORS, or header change. No new env variable.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No secret or token format change.
- A05 Injection: not found. The stock SQL uses tagged templates and fixed `Prisma.sql` fragments; user text (`search`, ids, period) is bound; the sort comes from a `z.enum` and a code map (D05). The Role save binds the slug array.
- A06 Insecure design / API6: found F3 (behavior change). Abuse cases AB1–AB6 have tests. The delete guard and the key validation close the forged-key and delete-and-recreate cases.
- A07 Authentication / API2: not found. No change to login, refresh, or token issue. AB7: see F6.
- A08 Data integrity: not found. The Role save and the Warehouse write routes keep their activity log (`logActivity` in the controllers, unchanged). The stock endpoint writes nothing.
- A09 Logging and alerting: not found. No new log line. Activity descriptions for Warehouse writes keep the slug only. Alerting: no rule exists.
- A10 Exceptional conditions: not found. New errors are `AppError` subclasses (`NotFoundError`, `ValidationError`, `ConflictError`); the 409 message names Role display names only.
- API3 Object properties: found F4 (info). Stock and catalog responses are mapped DTOs checked with `safeParse` of the shared schemas. No credential field.
- API4 Resource consumption: found F2 and F7 (info). `take` max 100; `search` max 100 characters; the 30 per minute read limit is in place but not testable under `NODE_ENV=test`.
- API7 SSRF: n/a. No user-supplied URL.
- API9 Inventory: found, info. `GET /api/app/warehouse/:slug/stock` is new; module docs list it (`api.md`). The Postman item belongs to the records task T19.
- API10 Third-party APIs: n/a. No outbound call.

## Checked, no issue

- Authorization: 12 routes gated, 401 and 403 route tests with `is_system: false` tokens for the new stock endpoint; the list and detail routes use the scoped option; write routes keep their static key.
- SQL and N+1: no `$queryRawUnsafe`; no query in a loop.
- Fraud and integrity: the actor and scope come from `c.get("user")`, not from the request. A holder of `warehouse:read` may add any Warehouse key; a non-system actor without it may add only keys it holds (read from the database in the transaction, S14). A wildcard, an empty slug, and a missing or trashed Warehouse are refused with 422.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /warehouse/:slug | ok (actor from token) | ok (idempotent) | ok (403 without key) | ok (404) | n/a | n/a | n/a |
| DELETE /warehouse/:slug | ok | ok (second delete 400) | ok | ok (404; 409 with a key) | n/a | n/a | n/a |
| PATCH /warehouse/restore/:slug | ok | ok | ok | ok (404) | n/a | n/a | n/a |
| GET /warehouse/:slug/stock | ok (read only) | ok | ok (403) | ok (404) | n/a | n/a | n/a |
| PUT /rbac/roles/:id/permissions | ok (actor from token; keys validated) | ok (same list, same result) | ok (403 for an undelegable key) | ok (422 for a missing Warehouse) | n/a | n/a | n/a |

## Verification notes

- `check:arch` N1 (`naming.arch.test.ts`) timed out at its fixed 120 s on the first launch (host load average about 100 from other workers). It passed in the continuation launch once the load fell (31 pass).
- The findings F1 and F2 above describe the state at the first review; the Dispositions table gives the current state.

## Revision 2026-11-21

Scope: apps/api, diff `88ee3f92a..HEAD` (T31 `c6970f118`, T32 `aed55d383`). `modules/application/warehouse/warehouse.route.ts` (all 7 routes read, sibling `stock/stock.route.ts` unchanged), `modules/application/rbac/role/role.service.ts` → `updateRolePermissions` and its only caller `role.controller.ts` → `PUT /:id/permissions`; tests under `src/test/warehouse/` and `src/test/rbac/`.
Skill: backend-security-review
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review is another model family)
Findings: no must-fix and no should-fix. Two informational notes (R1, R2) below.
Remediation: none needed. No fix in this launch.
Re-review: not needed (no finding to fix). Evidence: `warehouse/` 89 pass, `rbac/` 153 pass, `middleware/permission.test.ts` 19 pass, `apps/api gate` exit 0 (conventions, arch 31 pass, typecheck), `check:parity` exit 0. The orchestrator runs `check:security` (O7); this worker did not run it.
Status: PASS

### Checks

- **S01, S05, AB8 (scoped clean).** `DELETE /clean`, `DELETE /:slug`, `PATCH /restore/:slug`, `POST /`, and `PUT /:slug` now stack the static `requirePerm("warehouse:read")` (no `scoped` option) before the action key. A token with only `warehouse:read:<slug>` plus `warehouse:delete` gets 403 on clean, so a Role of one Warehouse can no longer hard-delete trashed Warehouses outside its scope (QA finding Q4, AC29). Test: `AC29/AB8` checks the 403 and that the trashed row stays. `GET /` and `GET /:slug` keep `{ scoped: true }` (BR1).
- **AB2 (scoped write).** A scoped token with `warehouse:update`, `warehouse:delete`, and `warehouse:restore` gets 403 on `gfg-sby`-style in-scope and out-of-scope slugs, with no row change (AC7). The old answer 404 is gone: 403 is the revised AC. The guard runs before `validate`, so an out-of-scope slug leaks no existence signal.
- **Order and bypass.** `requirePerm` is the first middleware on each route (BSEC001). The system-position bypass is unchanged (AC18, AC20 tests pass). `requirePerm` is a pure AND stack: no route gets wider.
- **BR17 refusal (AC31, S05, A02).** `updateRolePermissions` calls `holdsMasterKeyWithoutWarehouseRead` from `@erp/shared/rbac/warehouse-access` on the deduplicated key list before the transaction. A master key held without `warehouse:read` answers `ValidationError` (422, "Kelola master gudang butuh cakupan Semua gudang."). The Role keys stay unchanged. The check applies to every actor, including a system actor. The check reads only the request, so it has no race and needs no lock. A scoped key never meets it, so a Warehouse key cannot grant master actions.
- **Legacy Roles.** A Role saved before BR17 keeps its keys until the next save. The route guard now refuses those keys at request time (AC7), so no master action runs for such a Role. No other code path writes `roles.permissions` with a master key: `createRole` writes `[]`, and the seed data holds no `warehouse:update|create|delete|restore` key (searched `apps/api/prisma`).
- **T02, T07.** 401 and 403 per route stay in the matrix (the 403 token has `is_system: false` and holds every other Warehouse key). Tests cover the two BR17 happy paths (`warehouse:read` + `warehouse:update`, and a scoped read key + `warehouse:stock:read`).
- **Other classes.** No new SQL, no new input, no new response field, no new log line, no new dependency. No N+1 or resource change.

### Notes

| Note | Disposition | Reason |
|---|---|---|
| R1 BR17 check runs before the Role lookup | No change | An unknown Role id with a bad key list answers 422, not 404. The actor already holds `system:role:manage`, and the answer shows no Role data |
| R2 a key set with a master key and no read key stays in the database for a legacy Role | Accepted by design | The README states it (BR17, flow.md → Role save: level check). The guard of each master route is the control. The editor shows the mark of BR18 (FE track) |
