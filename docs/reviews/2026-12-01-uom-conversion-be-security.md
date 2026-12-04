# Unit conversion backend security review

Scope: `apps/api` unit conversion track `be` (T7 `lib/unit-ratio.ts`, T8 service, T9 route and controller, T10 item create, edit, read, and import, T11 unit delete). Diff: `git diff 971a65c6e..HEAD -- apps/api scripts` at `b89c50038`. Skill: `backend-security-review`.

Findings: no high and no medium finding. Two low findings, both accepted: F1 (S26, L139) log text with control characters; F2 (S22) no trigram index on `unit_conversions.name`.

Remediation: F1 fixed in commit `96eed8446` (`fix(master): T12 F1 log text without control characters`). `unit-conversion.controller.ts` passes the conversion name and every unit name of the three activity logs through `withoutControlChars`. The route test "writes CREATE, UPDATE, and DELETE rows without the control characters of a name or a unit name" failed first (log held `\r\n` and `\t`) and passes after the fix. F2: accepted, fixed by the contract owner (migration), not in this track.

Remediation (branch CODE review r1, B3-F1, medium, an integrity fix): fixed in commit `c0a7696db` (`fix(item): branch r1 B3-F1 import conversion base after the lock`). The import lock statement read the conversion base unit through a JOIN under `FOR UPDATE OF items`. After a lock wait, READ COMMITTED re-reads the locked item rows but keeps the joined rows of the statement start, so a conversion assigned during the wait gave a stale base and one failed batch on `items_unit_conversion_id_unit_id_fkey`. `bulk.upsert.ts` now locks only the item rows, reads the base unit in a separate statement after the lock (only when a locked row has a conversion, so a batch without conversions keeps its statement count), and compares the resolved unit id with the base unit id before the UPDATE. A mismatch is a BR14 row error. The held-lock race test in `import.unit-conversion.test.ts` failed first on the old code (FK error 23503 for the whole batch, FG and RM) and passes after the fix. The low findings B2-F1, B2-F2, and B3-F2 are test and doc changes in commit `8e20bbb61`.

Re-review: run after commit `96eed8446`. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 80 pass, typecheck clean). `bun run --cwd apps/api test src/test/master/` exit 0 (146 pass, 0 fail). `bun run --cwd apps/api test src/test/item/` exit 0 (708 pass, 0 fail). `bun run --cwd apps/api test src/test/lib/unit-ratio.test.ts` exit 0 (15 pass). `bun test scripts/__tests__/check-security-quality.test.ts` exit 0 (31 pass). `bun run check:parity` exit 0 (0 error, 0 warn). `bun run check:security -- --base 971a65c6e --head HEAD` exit 0, output: `security-quality: PASS (23 changed files, 1 security scope(s))`.

Re-review: run after commit `8e20bbb61` (branch CODE review r1 fixes `c0a7696db` and `8e20bbb61`). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 80 pass, typecheck clean). `bun run --cwd apps/api test src/test/item/` exit 0 (710 pass, 0 fail). `bun run --cwd apps/api test src/test/master/` exit 0 (148 pass, 0 fail). `bun run check:security -- --base 1b53ef7c9 --head HEAD` exit 0, output: `security-quality: PASS (102 changed files, 2 security scope(s))`.
Re-review: final head after the merge of origin/staging (`a1ba20539`, review record `afa4be5e6`). No code changed after `e4f3c6356` except the merge. `git fetch origin main staging` exit 0; `bun run check:security -- --base d178e31a6 --head HEAD` exit 0: `security-quality: PASS (112 changed files, 2 security scope(s))`.

## Findings detail

Section result: 0 high, 0 medium, 2 low. F1 is fixed in `96eed8446`. F2 is accepted and fixed by the contract owner (migration), not in this track.

### Routes reviewed: 6

`GET /`, `GET /:id`, `GET /:id/convert`, `POST /`, `PUT /:id`, `DELETE /:id` of `master/unit-conversion/unit-conversion.route.ts`, mounted at `/api/app/master/unit-conversion` behind `authenticate` and `requireActive`. Also the two item routes that T10 changed (`POST` and `PUT` of `item/fg` and `item/rm`), the item import preview and worker, and `DELETE` and bulk delete of `master/unit`.

### 🟡 Should fix (low)

1. **F1 (fixed in `96eed8446`) — `unit-conversion.controller.ts:18-76` — the activity log holds user text with control characters (S26, L139).**
   `createHandler`, `updateHandler`, and `deleteHandler` put the conversion name and the unit names in the log description. The name schema (`.trim().min(1).max(100)`) allows line breaks, tabs, and other control characters. The log row is stored as text and the log viewer shows it. A user with `master:unit:create` or `update` can forge a second log line in the description.
   Risk: log forging, low impact (the row is still in the actor's own identity; no secret leaks).
   Fix: apply `withoutControlChars` (`apps/api/src/lib/log-text.ts`) to the conversion name and to each unit name in `levelText`, `describeChange`, and the three `logActivity` calls. L139 says to strip in every log of the controller. Add one route test with a name that carries `\n`.

2. **F2 (accepted, fixed by the contract owner (migration), not in this track) — `unit-conversion.service.ts:199` — free-text `search` on `name` has no trigram index (S22, D10).**
   `list` runs `name contains ..., mode insensitive` on `unit_conversions`, and the table has only the `lower(name)` unique index. The query is bounded (`take` max 100, `withListWindow` caps `page × take` at 10,000, fixed order). The table is small master data, so the scan is cheap today.
   Risk: low. A large table would make each search a sequential scan.
   Fix: either add a `gin_trgm_ops` index on `name` in a later migration (the migration owner is another task), or record in `docs/modules/master/unit-conversion/` that the table stays small. This launch owns no migration and changes no doc; the orchestrator decides.

### Informational (no finding)

- `ResponseUnitConversionSchema` carries `updated_by` (an email). `GET /:id` is open to `master:unit:read` or an item write key. The item responses already carry `updated_by` to the same holders. Same exposure level.
- A conversion `PUT` that changes the levels of a conversion in use changes the meaning of the item's units. BR9 requires the log with old and new values, and the log exists. A reason field is not in the contract (S14 does not apply to master data without stock or money).
- In `item.shared.ts`, a composite-FK violation on an item save maps to "Konversi tidak ditemukan" (422), also when the conversion exists but its base unit changed in parallel. The status code is safe; only the text is less exact.

### Coverage (owasp.md)

- Idempotency: not found. Checked: none of the six routes posts stock, money, or a document (S11 scope). `POST /` is master data; the unique index `unit_conversions_name_lower_key` makes a double create one 201 and one 409 (AB2, test `unit-conversion.routes.test.ts` "AB2" and the service parallel test). `PUT` carries `version` (D12). `DELETE` repeats as 404.
- Race conditions: not found. Checked: `update` uses one conditional `updateMany` on `version` and replaces the levels in the same transaction; a loser gets 409 `STALE_VERSION`. `remove` and an item save that selects the conversion meet at the composite FK `items_unit_conversion_id_unit_id_fkey` (`ON DELETE/UPDATE RESTRICT`); the delete gets 409 or the item save gets 422 (AB3, D14). A base unit change with items attached is blocked by the same FK. The import locks the item rows `FOR UPDATE` before it reads the conversion base unit in its own statement, so a parallel item edit waits and the read sees its result (B3-F1; held-lock race test in `import.unit-conversion.test.ts`). The held-lock race for a base unit change (`update`) is in `unit-conversion.service.test.ts`. A unit delete races the same way and maps P2003 to 409 `UNIT_IN_USE`. Tests: service AB3, `item-unit-conversion.test.ts` AB3 (two cases), `unit.service.test.ts`.
- N+1: not found. Checked: `list` runs one `findMany` with `_count` plus one `count` in `Promise.all`; `detail`, `convert`, and the item read use one query with `include`; `unknownUnitIssues` checks all unit ids with one `findMany` (D09); the import preview reads the stored conversion base unit in the same `findMany`, and the worker reads it in one statement after the item lock, only when a locked row has a conversion. No `await` in a loop over rows. The hand review is recorded here (T09: no statement-count helper in ERP).
- A01 Access control / API1 / API5 / API7: not found. Checked: `GET /` has no `requirePerm` (S01 global lookup read exception; the file is in `GLOBAL_LOOKUP_READ_ROUTES`; the list returns names, the base unit, and two counts only); `GET /:id` uses `requireAnyPerm(master:unit:read, item:fg:write, item:rm:write)`; `GET /:id/convert` uses `master:unit:read`; `POST`, `PUT`, `DELETE` use `master:unit:create`, `update`, `delete`. Each gate is the first middleware. The actor email comes from `c.get("user")`. Tests: 401 on every endpoint, 200 on `GET /` without a key, 403 cases with `is_system: false` (AB1). Tenant isolation: n/a (S09). SSRF (API7): n/a, the change makes no outbound request.
- A02 Misconfiguration / API8: not found. Checked: no CORS, header, or body-limit change; no new env variable; no debug or documentation route. The item bodies keep the existing `bodyLimit` (route test shows 413).
- A03 Supply chain: n/a. The diff adds no dependency and changes no lockfile, so `check:audit` does not apply.
- A04 Cryptography: n/a. The change touches no secret, token, password, or key.
- A05 Injection: found, low (F1). Checked: no `$queryRawUnsafe`; the only raw SQL (`bulk.upsert.ts` lock statement, `LockedItemRow` read) is a tagged template with a bound `ANY(${...}::text[])`; `search` uses the Prisma `contains` binding; no `orderBy` from user input (fixed order). The control characters in the activity description (F1, S26, L139) are fixed in `96eed8446`. CSV and sheet formula escaping: n/a, no export.
- A06 Insecure design / API6: not found. Checked: abuse-case walk below; the server computes every factor and value (the strict request schemas refuse a computed field, AB7); `Decimal(16,6)` columns with CHECK constraints from T4; exact `bigint` ratio arithmetic with no `Number` on a value (`unit-ratio.ts`). Rate limit on a scriptable flow: n/a, no login, export, or message route.
- A07 Authentication / API2: n/a. The change adds no login, refresh, token, or credential path. The route group keeps one identity: PASETO access token behind `authenticate` (S20).
- A08 Data integrity: not found. Checked: every `POST`, `PUT`, `DELETE` handler writes `logActivity` with the old and new values (BR9); the 255-character column is safe because `describeFor` cuts at 252 characters plus an ellipsis, so a 19-level conversion does not fail the log; no posted record or history table gains an update or delete path. Gap (J02): no outbox; the change enqueues no job.
- A09 Logging and alerting: found, low (F1). Checked: the log descriptions hold names and unit names, no secret; `updated_by` is an email, not a secret. Control characters (F1) are fixed in `96eed8446`. Alerting: no rule exists; nothing added.
- A10 Exceptional conditions: not found. Checked: all failures are `AppError` subclasses (`ConflictError`, `NotFoundError`, `ValidationError`, `BadRequestError`); P2002 on the name index, P2003 (restricting FK), and P2025 map to 409, 422, and 404; an unknown Prisma error rethrows to `errorHandler`; no hand-thrown 500; no internal text in a message. `foreignKeyUpdateError` and `foreignKeyDeleteError` read the current row to pick the right 409.
- API3 Object properties: not found. Checked: every body goes through `validate("json", ...)` with `.strict()` schemas; responses are mapped DTOs (`mapDetail`, list item map); no credential field; the optional `unit_conversion_id` of the item body is a number, null, or omitted (N3), and the server writes `unit_id` from the unit name, not from the body.
- API4 Resource consumption: found, low (F2). Checked: `take` max 100, `withListWindow` (`page × take` ≤ 10,000), at most 19 levels, 100-character name, quantity ≤ 1,000,000,000 with at most 6 decimals; the 60 s request timeout stays; the transaction has no custom timeout; `bigint` work for 19 levels stays small. Open here: no trigram index for `search` (F2). The contract owner fixes it with a migration, outside this track.
- API9 Inventory: not found. Checked: the new route is under `/api/app/master/unit-conversion`, no public route, no integration route (so no `openapi.v1.json` change). Postman collection: the plan row for it belongs to another task; not checked here.
- API10 Third-party APIs: n/a. The change calls no third-party API.

### ✅ Checked, no issue

- Authorization: 6 routes gated with 401 and 403 tests (403 token `is_system: false`); 1 global lookup read list (`GET /`) with the 401 test and the 200-without-permission test; 0 self-service routes. `scripts/check-security-quality.ts` adds the route file to `GLOBAL_LOOKUP_READ_ROUTES`, and `scripts/__tests__/check-security-quality.test.ts` covers it (31 tests pass).
- SQL and N+1: see Coverage. Raw SQL is one tagged template. No `await` in a loop.
- Input: `z.coerce.*` absent. Params and query go through `validate` with `zQueryNumber`. Every string has a max and every number a range in the shared schema. `GET /:id/convert` bounds `quantity` with the same rules as a level number; an exponent text such as `1e-7` fails `parseRatio` with 400 `INVALID_UNIT_RATIO`.
- Data exposure: DTOs only; no Prisma text in an error; no secret in a log.
- Fraud and integrity: server-computed values (S10), CHECK and FK constraints back every service check (D13), race tests exist (T07), each Abuse cases row has a test (T11): AB1, AB2, AB3, AB7 in route and service tests; AB5 and AB6 in `packages/shared/src/master/unit-conversion/unit-conversion.schema.test.ts`.
- Unit delete (T11): `unit.service.ts` counts all six relations (`items`, `finishGoods`, `rawMaterials`, `unit_conversions`, both level relations) and maps a racing FK error to 409 `UNIT_IN_USE`. Bulk delete does the same in one transaction.
- Item write paths: the only writers of `items.unit_id` and `items.unit_conversion_id` are `item.shared.ts` (create, edit) and `bulk.upsert.ts` (import). Both check BR7 and BR14 before the write; the composite FK is the last guard.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /unit-conversion | ok (strict schema, AB7) | ok (unique name, one 201 and one 409, AB2) | ok (403 without `master:unit:create`, AB1) | n/a (AB4, no scope) | ok (0, negative, over 1e9, more than 6 decimals, 20+ units: 422, AB5) | n/a | n/a |
| PUT /unit-conversion/:id | ok (strict schema, `updated_by` from the token) | ok (`version`, loser 409 `STALE_VERSION`) | ok (403, AB1) | n/a | ok (as POST) | n/a (base unit locked while an item uses it, BR11) | n/a |
| DELETE /unit-conversion/:id | ok (id from the path only) | ok (second delete 404) | ok (403, AB1) | n/a | n/a | ok (409 while an item uses it, BR12; AB3 race ends 409 or 422) | n/a |
| GET /unit-conversion/:id/convert | ok (read only; server computes the value) | n/a (read) | ok (403 without `master:unit:read`) | n/a | ok (quantity 0 or over 1e9: 422) | n/a | n/a |
| GET /unit-conversion, GET /:id | n/a (read) | n/a | ok (list: S01 exception; detail: 403 without a key) | n/a | n/a | n/a | n/a |
| POST, PUT item (`unit_conversion_id`) | ok (id checked in the transaction; unit must equal the base unit, BR7, BR14) | ok (item version, existing) | ok (existing item write keys) | n/a | n/a | n/a | n/a |
| Item import (BR14) | ok (a row that moves the unit away from the conversion base is a row error) | ok (existing batch lock) | ok (existing import key) | ok (existing owner check on the cache) | n/a | n/a | ok (existing file checks; no new cell is written as formula) |

Status: PASS
