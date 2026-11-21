# QA: warehouse access scope

Date: 2026-11-21 · Branch: `feature/warehouse-access-scope` · Plan: [2026-11-20-warehouse-access-scope](../plans/2026-11-20-warehouse-access-scope.md)
Modules: [warehouse/access-scope](../modules/warehouse/access-scope/README.md), [rbac](../modules/rbac/README.md)
Head commit: `ec89391a7` · Team mode: solo · QA holder: Mikael Aditya N
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API: not started by the agent; the API cases ran through `app.request()` in `bun test`.
  Web: not started by the agent. Database: `flamboyan_whscope_be_test` on 127.0.0.1 (a test
  database; never the production database), `REDIS_DB` 11.
- Accounts per role: test tokens built in the tests (system position, `warehouse:read`, one
  scoped key, two scoped keys, no key). No real account was used.
- Tools: `bun test` 1.3.14 (API route and service tests), Vitest (web logic and UI tests). No
  browser run: it needs the user's yes (FQ06).

## Black box

The agent ran the API cases as route tests. The screen cases are not run: the user runs them in
the web app and signs at the end stop. Steps for a screen case use the Role permission editor
to give the keys, then a login with an account of that Role.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `GET /api/app/warehouse` with `warehouse:read` | 200, every Warehouse | 200, both fixtures and others listed | PASS | `warehouse.routes.test.ts` → "AC1: warehouse:read lists every Warehouse" |
| BB2 | AC2 | main | Same request with only `warehouse:read:<slug A>` | 200, Warehouse A alone, `total` 1 | as expected | PASS | → "AC2: one scoped key lists that Warehouse alone, total 1" |
| BB3 | AC3 | main | Same request with two scoped keys | 200, those two | as expected | PASS | → "AC3: two scoped keys list those two" |
| BB4 | AC4 | negative | `GET /api/app/warehouse/<slug B>` with only the key of A | 404 `NOT_FOUND` | 404, same as a missing slug | PASS | → "AC4/AB1: a Warehouse outside the scope answers 404, like a missing one" |
| BB5 | AC5 | permission | List and detail with no warehouse read key | 403 | 403 on both | PASS | → "AC5: no Warehouse read key answers 403 on list and detail" |
| BB6 | AC5 | permission | Each of the 7 warehouse routes without a token, then without its key | 401, then 403 | as expected for all 7 | PASS | → "<route>: 401 without a token", "<route>: 403 for a token without <key>" |
| BB7 | AC6 | main | `PUT /api/app/warehouse/<slug A>` with the key of A and `warehouse:update` | 200 | 200 | PASS | → "AC6: a scoped key plus warehouse:update updates the Warehouse in scope" |
| BB8 | AC7 | negative | Update, delete, restore of B with the key of A and the write keys | 404, B unchanged | 404 three times, B unchanged | PASS | → "AC7/AB2: update, delete, and restore outside the scope answer 404 and change nothing" |
| BB9 | AC8 | permission | Update of A with the key of A and no `warehouse:update` | 403 | 403 | PASS | → "AC8: a scoped key without warehouse:update answers 403 on update" |
| BB10 | AC9 | main | `POST /api/app/warehouse` with `warehouse:create` and one scoped key | 201 | 201 | PASS | → "AC9/BR7: create needs only its key, whatever the scope" |
| BB11 | AC2 | boundary | List with search, sort, and trash filters that match B, key of A only | Only rows in scope; total counts them | as expected | PASS | → "AB3: search, sort, and trash filters never widen the scope" |
| BB12 | AC10 | main | `GET /api/app/warehouse/<slug A>/stock` with the key of A and `warehouse:stock:read` | 200, body valid against the shared schema | as expected | PASS | `stock.routes.test.ts` → "AC10: a scoped key plus warehouse:stock:read returns a contract-valid body" |
| BB13 | AC11 | permission | Stock request without `warehouse:stock:read`; and without a token | 403; 401 | as expected | PASS | → "AC11: 403 for a token without warehouse:stock:read, whatever its read keys", "401 without a token" |
| BB14 | AC12 | negative | Stock of B with the key of A and the stock key | 404 | 404 | PASS | → "AC12/AB1: a Warehouse outside the scope answers 404, like a missing one" |
| BB15 | AC12 | boundary | Stock request with `warehouse:stock:read` and no read key | 404 for every Warehouse | 404 | PASS | → "warehouse:stock:read alone, with no read key, reaches no Warehouse" |
| BB16 | AC13 | main | Stock of an FG Warehouse for one period month | FG rows with GOOD and REJECT of that month | as expected | PASS | `stock.service.test.ts` → "AC13: an FG Warehouse returns FG rows with GOOD and REJECT of the exact period month" |
| BB17 | AC13 | boundary | Zero rows with `include_zero`; an RM balance with two decimals; a balance above the safe range | Zero rows show only with the flag; exact decimals; a loud failure above the range | as expected | PASS | → "include_zero shows zero rows; a trashed FG never shows", "S12: an RM balance with two decimals keeps its exact value, in rows and totals", "S12: a balance above the safe range fails loudly instead of losing cents" |
| BB18 | AC14 | main | Stock of an RM Warehouse | RM rows with HOLD, no FG row | as expected | PASS | → "AC14: an RM Warehouse returns RM rows with HOLD, code falls back to the slug without a barcode" |
| BB19 | AC15 | negative | Save a Role with the key of a missing or trashed Warehouse | 422, nothing saved | as expected | PASS | `role.route.test.ts` → "AC15/AB4: a key of a missing or trashed Warehouse answers 422 and nothing is saved" |
| BB20 | AC16 | main | Open the permission catalog; save a Role with the key of an active Warehouse | One item per active Warehouse; save 200 | as expected | PASS | `permission.route.test.ts` → "adds one warehouse:read:<slug> item per active Warehouse, none for a trashed one (AC16)"; `role.route.test.ts` → "AC16/AC28: a system position saves the key of an active Warehouse" |
| BB21 | AC17 | negative | Soft-delete a Warehouse whose key a Role holds | 409, the message names the Role | as expected | PASS | `warehouse.routes.test.ts` → "AC17/AB6: soft delete is refused with 409 while a Role holds the key, and the message names the Role" |
| BB22 | AC18 | main | Soft-delete a Warehouse whose key no Role holds | 200, moved to the trash | as expected | PASS | → "AC18: soft delete works when no Role holds the key" |
| BB23 | AC18 | boundary | Two parallel deletes of one Warehouse | Exactly one succeeds | as expected | PASS | `warehouse.service.test.ts` → "two deletes that wait on the row lock: exactly one succeeds, the other answers already in trash" |
| BB24 | AC20 | permission | List, detail, and stock as a system position with no keys | 200 on all | as expected | PASS | `warehouse.routes.test.ts` → "AC20: a system position with no keys lists and opens every Warehouse"; `stock.routes.test.ts` → "AC20: a system position with no keys reads the stock" |
| BB25 | AC21 | negative | Save a Role with `warehouse:read:*`, `warehouse:read:`, or a malformed slug | 422 | 422 | PASS | `role.route.test.ts` → "AC21/AB4: a wildcard, an empty slug, or a malformed slug answers 422" |
| BB26 | AC22 | negative | List and detail with a token that holds the literal `warehouse:read:*` | Empty list; 404 on detail | as expected | PASS | `warehouse.routes.test.ts` → "AC22: a literal warehouse:read:* key grants nothing" |
| BB27 | AC25 | main | An actor with `warehouse:read` adds the key of any Warehouse to a Role | 200 | 200 | PASS | `role.route.test.ts` → "AC25: an actor with warehouse:read adds the key of any Warehouse" |
| BB28 | AC26 | negative | An actor with only the key of A adds the key of B to a Role | 403, the Role unchanged | as expected | PASS | → "AC26/AB5: an actor with only another Warehouse key is refused 403 and the Role is unchanged" |
| BB29 | AC27 | main | The same actor adds the key of A | 200 | 200 | PASS | → "AC27: the same actor adds the key it holds" |
| BB30 | AC28 | main | A system position with no keys adds a Warehouse key | 200 | 200 | PASS | → "AC16/AC28: a system position saves the key of an active Warehouse" |
| BB31 | AC19 | main | Web: login as a Role with only the key of one Warehouse; look at the sidebar and open `/warehouse` | The Gudang menu shows; the list shows that Warehouse alone | not run by the agent | PENDING (user) | Logic cover only: `sidebar.permissions.test.ts`, `require-permission.test.ts` |
| BB32 | AC4 | negative | Web: the same login opens `/warehouse/<slug of another Warehouse>` by URL | Redirect away or the not-found state; no data of that Warehouse | not run by the agent | PENDING (user) | Logic cover only: `require-permission.test.ts` (exact scoped key) |
| BB33 | AC10, AC11 | permission | Web: open a Warehouse detail with and without `warehouse:stock:read` | The Stok section shows only with the key | not run by the agent | PENDING (user) | UI test cover only: `detail.test.tsx` |
| BB34 | AC13, AC14 | main | Web: Stok section of an FG Warehouse and of an RM Warehouse; change Periode, search, the zero toggle, the page, and a sort column | FG rows without HOLD; RM rows with HOLD; the URL keeps the state; numbers align right | not run by the agent | PENDING (user) | UI test cover only: `stock-section.test.tsx` |
| BB35 | AC13 | state | Web: Stok section loading, empty period, search without a match, a failed request | Skeleton in the table; "Belum ada stok pada periode ini."; "Tidak ada item yang cocok dengan pencarian."; the error `Alert` with retry | not run by the agent | PENDING (user) | UI test cover only: `stock-section.test.tsx` (L192) |
| BB36 | AC13 | boundary | API: more than 30 stock reads in 60 s with one account | 429 `TOO_MANY_REQUESTS`; the section shows the server message | not run by the agent: `rateLimiter` skips under `NODE_ENV=test` (L190) | PENDING (user) | `stock.route.ts:12` (limit 30 per 60 s); UI test "shows the server message for 429" |
| BB37 | AC16, AC23, AC24 | main | Web: Role permission editor: the panel "Warehouse — Akses per Gudang"; select one Warehouse, then "Edit gudang"; clear the Warehouse and select "Edit gudang" again | One checkbox per active Warehouse with the note; no `warehouse:read` added in the first case; `warehouse:read` added and listed in the second | not run by the agent | PENDING (user) | Logic and UI test cover only: `permission-selection.test.ts`, `permissions-dialog.test.tsx` |
| BB38 | AC26 | permission | Web: an admin with only the key of A opens the editor | The key of B shows "Tidak bisa didelegasikan"; the save is refused by the server | not run by the agent | PENDING (user) | UI test cover only: `permissions-dialog.test.tsx` → "an actor with only another Warehouse key is blocked for this Warehouse (AC26)" |
| BB39 | AC17 | negative | Web: "Hapus" on a Warehouse whose key a Role holds | Error toast with the server message that names the Role; the Warehouse stays | not run by the agent | PENDING (user) | API cover: BB21 |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/warehouse/warehouse.shared.ts:10` | `warehouse:read` → scope all | `warehouse.service.test.ts` → "resolveWarehouseScope: system and warehouse:read grant all; scoped keys give their slugs; a wildcard gives none" | PASS | |
| WB2 | BR2 | `packages/shared/src/rbac/scoped-keys.ts` (`buildScopedKey`, `parseScopedKey`) | valid slug, wildcard, empty, colon, uppercase, 255 and 256 characters | `scoped-keys.test.ts` → "builds the Warehouse read key from a slug (AC16)", "refuses a wildcard, an empty slug, a colon, uppercase, and a slug over 255 characters (AC21)" | PASS | |
| WB3 | BR3 | `warehouse.service.ts:128` (`list` with `warehouseScopeWhere`) | scope all, scope with slugs, empty scope | `warehouse.service.test.ts` → "list returns only the Warehouses in scope; an empty scope returns none" | PASS | |
| WB4 | BR4 | `warehouse.service.ts:159` (`detail` with `scopedSlugWhere`) | in scope, out of scope → `NotFoundError` | `warehouse.service.test.ts` → "detail, update, softDelete, and restore answer NotFound outside the scope and change nothing" | PASS | |
| WB5 | BR5 | `apps/api/src/middleware/permission.ts` (`requirePerm` with `scoped`), `warehouse.route.ts:31`, `:51` | static key, scoped key, neither, other prefix, no option | `permission.test.ts` → "200 when user holds one scoped key of the static key prefix", "403 when user holds neither the static key nor a scoped key", "scoped key is not accepted without the option" | PASS | |
| WB6 | BR6 | `warehouse.service.ts:191` (`update`), `:252` (`softDelete`), `restore` | scope required by the signature; out of scope → 404 | WB4 test; `warehouse.routes.test.ts` → "AC7/AB2: …" | PASS | The scope argument has no default (security F1) |
| WB7 | BR7 | `warehouse.route.ts:37` (`warehouse:create`), `:16` (clean) | key only, no scope | `warehouse.routes.test.ts` → "AC9/BR7: create needs only its key, whatever the scope" | PASS | |
| WB8 | BR8 | `stock/stock.route.ts:16`, `stock/stock.service.ts:63` | no stock key → 403; stock key without scope → 404 | `stock.routes.test.ts` → "AC11: …", "AC12/AB1: …", "warehouse:stock:read alone, with no read key, reaches no Warehouse" | PASS | |
| WB9 | BR9 | `stock/stock.service.ts:63-130` | FG branch, RM branch, `item_type` not a type → 422, exact period, zero rows, safe-number check, tie-break | `stock.service.test.ts` → "AC13: …", "AC14: …", "include_zero shows zero rows; a trashed FG never shows", "S12: …" (two), "D10: rows with the same code and the same sort value keep a stable order by item id, across pages" | PASS | |
| WB10 | BR10 | `apps/api/src/modules/application/rbac/role/role.service.ts:158-173`, `:193` | form check (wildcard, empty), missing or trashed Warehouse, active Warehouse, one query for many keys | `role.route.test.ts` → "AC15/AB4: …", "AC21/AB4: …", "AC16/AC28: …"; `role.service.test.ts` → "a Warehouse key is checked in one query for any number of keys" | PASS | |
| WB11 | BR11 | `warehouse.service.ts:238` (`assertNoRoleHoldsWarehouseKey`), `:271-274` (lock, trash re-check) | a Role holds the key → 409; no Role → delete; lock order with the Role save | `warehouse.service.test.ts` → "softDelete is refused with 409 naming every Role that holds the key; other keys do not block", "two deletes that wait on the row lock: …"; `role.service.test.ts` → "a save waits behind a delete …", "a delete waits behind a save …", "parallel save and delete never leave a trashed Warehouse with a key in a Role" | PASS | |
| WB12 | BR12 | `apps/web/src/features/auth/use.permissions.ts` (`holdsScopedKey`), `require-permission.ts` (`orScoped`, `orScopedKey`), `components/layout/sidebar.config.ts` | static key, one scoped key, wildcard literal, exact key of this Warehouse, key of another Warehouse | `sidebar.permissions.test.ts`, `require-permission.test.ts` | PASS | UX only; the backend is the authority |
| WB13 | BR13 | `permission.ts` (`is_system` bypass), `warehouse.shared.ts:11` | system position → scope all | `warehouse.routes.test.ts` → "AC20: …"; `stock.routes.test.ts` → "AC20: …" | PASS | |
| WB14 | BR14 | `packages/shared/src/rbac/permission-dependencies.ts:192` (`isPrerequisiteMet`), `apps/web/src/features/rbac/role/permission-selection.ts:64`, `:100` | scoped key meets the prerequisite; no scoped key → `warehouse:read` added; clearing the last Warehouse key clears dependents | `permission-dependencies.test.ts`; `permission-selection.test.ts`; `use.permission-editor.test.tsx` | PASS | |
| WB15 | BR15 | `apps/api/src/lib/rbac/role-assignment.ts:35` (`missingPermissions`), `permission-selection.ts:113` (`canDelegatePermission`) | system position, same key, `warehouse:read`, another Warehouse key, no key | `role.service.test.ts` → "missingPermissions: warehouse:read covers every Warehouse key and nothing else (BR15)"; `role.route.test.ts` → "AC25: …", "AC26/AB5: …", "AC27: …", "an actor with no Warehouse key cannot add one, and keeps removing free"; `permissions-dialog.test.tsx` (AC25–AC28) | PASS | |
| WB16 | AB7 | `apps/api/src/modules/auth/auth.service.ts` (refresh reads the Role keys) | key added, key removed | `auth.service.test.ts` → the AB7 removal case added in `87cab1d1b` | PASS | The old token works until it expires, at most 900 s |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-20-warehouse-access-scope-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-20-warehouse-access-scope-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna`, effort `medium`. Track be: round 2
`APPROVED` (`docs/reviews/2026-11-20-warehouse-access-scope-code-be-r2.md`). Track fe: round 2
`APPROVED` (`…-code-fe-r2.md`). Whole branch: round 2 `APPROVED` at `96e2977f0`
(`…-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | CODE branch r1, slice 2 F1 | Two RM rows share a table row id when the barcode of one RM equals the slug of another | FE | open, accepted risk; waits for the user's answer |
| Q2 | low | be security F3 | A Role with a warehouse write key and no read key now gets 404 on that action | BE | accepted as a release note (module README → Release notes) |
| Q3 | low | be security F4 | The permission catalog shows active Warehouse names to every RBAC reader | BE | accepted by design |

## Sign-off

- [ ] Every BB and WB row is PASS. (BB31–BB39 wait for the user.)
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending. Black box sign-off (solo mode): pending (user).
