# Backend security evidence — item FG Builder recipe step (F2, track be, T7–T8)

Skill: backend-security-review
Scope: apps/api, diff `git diff ff2985531..HEAD` (track be, T7 `2ecd81087` and T8 `4dd7ebba3`): `apps/api/src/lib/recipe-write.ts` (new), `apps/api/src/modules/application/item/shared/item.shared.ts`, `item/shared/item-log.shared.ts`, `item/fg/fg.controller.ts`, and the T7 caller edits under `apps/api/src/modules/application/production/recipe/` (`recipe-write.shared.ts`, `recipe-loop.shared.ts`, `recipe-read.shared.ts`, `recipe-lookup.shared.ts`, `recipe.service.ts`, `import/import.service.ts`, `import/bulk/bulk.upsert.ts`). Routes reviewed: `POST /api/app/item/fg` and `PUT /api/app/item/fg/:id` (changed), and every other route of `fg.route.ts` (unchanged, gates read). Contract schema `packages/shared/src/item/item.schema.ts` (commit `1d0c0246b`) was read for the input checks. This launch changed no code and ran no test; the tests were read by name and by body.
Findings:
1. Low — `apps/api/src/modules/application/item/shared/item-log.shared.ts:126` (S26, L139, [Likely]): `describeBuilderRecipe` writes the FG SKU raw: `` `Resep ${sku}: ${lineCount} bahan` ``. The other rows of the same save use `JSON.stringify(sku)` (`describeItemCreate`), which escapes control characters. `ItemSkuSchema` (`item.schema.ts:34-38`) checks only the first character for a formula prefix and trims the ends. A SKU such as `AB\nCD` passes the schema. The activity log (`activity-logger.ts:35-39`) does not strip control characters. An editor with `item:fg:write` and `production:recipe:write` can write a line break into one activity description and forge a second log line in a viewer or export. The impact is low: the description is capped at 255 characters and the SKU is the editor's own input. The recipe save (`recipe-log.shared.ts`, T0 code) has the same raw pattern; that code is outside this diff (pre-existing, not changed here). Proposed fix: in `describeBuilderRecipe`, strip control characters from `sku` (`/[\u0000-\u001f\u007f]/g`) before it enters the text; a normal SKU keeps the exact text `Resep <SKU>: n bahan`, so the A-F2-2 assertion in `builder-recipe.test.ts:643-646` stays. Add one route test: a FG create with the SKU `AB\nCD` and a recipe writes a recipe row with no control character. Put the strip helper in the shared place if the code review wants it for `describeRecipeSave` too.
   Disposition: open. Fix in the next launch of the be track.
2. Low — `apps/api/src/modules/application/item/fg/fg.controller.ts:62-66` (D09, S22): `logBuilderRecipe` awaits `logActivity` once per new RM item inside a loop. The loop has at most 100 iterations (`PRODUCTION_RECIPE_MAX_LINES`) and runs after the commit, so it holds no lock. One request can still run 100 sequential inserts on the request path, and the code comment argues the bound. D09 and the checklist say an argued bound is no cap. The 60 s request timeout stays on; the caller needs three permission keys for 100 new RM items. Proposed fix: write the rows in one statement. Add a batch helper next to `logActivity` that takes the descriptions and calls `loggingActivity.createMany` (fail-safe, same `describeFor` limit), keep the order: the RM rows first, then the recipe row. The test at `builder-recipe.test.ts:210-226` already pins the order.
   Disposition: open. Fix in the next launch of the be track, or reject with evidence from the code review if the shared helper is judged out of scope. The decision stays with the user.
3. Info — `apps/api/src/modules/application/item/shared/item.shared.ts:525,608` (D14, S22): a save with `recipe` takes the exclusive advisory lock `PRODUCTION_RECIPE_GRAPH` for the whole transaction (at most 30 s, `RECIPE_TX_OPTIONS`; the 60 s request timeout is longer). Every recipe save, import chunk, and Builder save with a recipe serializes on it. A slow save delays the others. This is the lock order that flow.md → Lock order sets, and the recipe save has the same cost. The caller needs `production:recipe:write`.
   Disposition: rejected, with evidence: the lock is the documented design (`flow.md` → Lock order; N3), the transaction timeout is below the request timeout, and `builder-recipe.race.test.ts:71-105` pins that an edit without `recipe` takes no graph lock.
4. Info — `item.shared.ts:506-513` (A01, API3): after a P2002 on `sku`, `skuTakenOf` reads which of the sent SKUs exist, Trash included, and names each at its path in the 409 `details[]`. The caller learns that a SKU exists in the item table. Today's `skuTaken` already gives the same answer for the FG SKU, and the caller needs `item:fg:write` (and `item:rm:write` for a new item). The read uses the plain client after the rollback, so no row lock is held.
   Disposition: rejected, with evidence: api.md → F2 delta → Error cases documents the per-SKU issues (AC55, AB26), and SKU is not secret master data for an item writer.
Remediation: findings 1 and 2 stay open and are listed above with their fixes. Findings 3 and 4 need no change.
Re-review: not run. This launch writes the evidence and does not fix a finding (T9 security row, outcome checkpoint). The `check:security` scan ran on `ff2985531..HEAD` after this commit without `git fetch`; its exit code and output are in the worker report. Run the scan again after findings 1 and 2 have a fix commit and a disposition.

### Routes reviewed: 2 changed, 9 unchanged (`fg.route.ts`)

- `POST /api/app/item/fg`: `requirePerm(item:fg:write)` first, then `bodyLimit` 512 KiB, then `validate("json", RequestCreateFgItemBodySchema)`.
- `PUT /api/app/item/fg/:id`: `requirePerm(item:fg:write)`, `validate("param")`, `bodyLimit` 512 KiB, `validate("json", RequestUpdateFgItemBodySchema)`.
- Unchanged and still gated: `GET /`, `GET /:id`, the report routes, `DELETE /:id`, `PATCH` restore, the three bulk routes, `DELETE /trash`.

### Must fix

None.

### Should fix

Findings 1 and 2 above.

### Coverage (owasp.md)

- Idempotency: not found — the two endpoints write master data and a recipe, not stock, money, or a posted document (S11 scope). A repeated create answers 409 `SKU_TAKEN` by the unique key on `sku` (race tests `AB26`, `builder-recipe.race.test.ts:107-151`). A repeated edit answers 409 `STALE_VERSION` by the version check (`AC75`, `AB27`). Neither endpoint had an `idempotency_key` before this change.
- Race conditions: not found — one transaction; the graph lock, then the supplier locks, then `lockItemsInOrder` over the FG id and every existing component in one id-ordered statement (D14), then the conversions `FOR SHARE`, then the writes. The version check follows the row lock. Tests: lock order, `AB26` (held insert and two parallel creates), `AB27` (Builder against the sheet, both orders, and against a plain edit), `AB5` (Trash and Others while the save waits).
- N+1: found, low (finding 2: the log loop). The writes are batched: one `createManyAndReturn` for the new RM items, `findOrCreateItemCategories` and `findOrCreateUnits` in two statements each, one `createMany` for the lines, one recursive query for the loop check, one read for `SKU_TAKEN`. No `await` in a loop over rows in the service.
- A01 Access control / API1 / API5 / API7: not found — `requirePerm(item:fg:write)` on both routes; the controller adds `production:recipe:write` for any `recipe` and `item:rm:write` for any `new_item` line before the service call (`assertRecipeAccess`), with tests for AC72, AC111, AB17, AB24 and a test that the 403 writes no log. The actor comes from `c.get("user")`. The FG id is from the path and checked as a live FG row under the lock (404 for RM, Trash, or an unknown id). No outbound call. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — body limit 512 KiB stays before `validate`; no env, CORS, or header change; no new route.
- A03 Supply chain: n/a — no dependency or lockfile change in the diff (`bun run check:audit` not needed).
- A04 Cryptography: n/a — no secret, token, or password code touched.
- A05 Injection: not found — raw SQL only as tagged templates (`lockItemsInOrder`, `lockConversionsInOrder`, `findRecipeLoop`, `readReachableLoopEdges`, `lockEditRows`); ids bind as arrays (`ANY(${ids}::text[])`); no `$queryRawUnsafe`. The new SKU follows `ItemSkuSchema` with the formula guard (`item.schema.test.ts`, "the SKU follows the item SKU rule"). Log injection: found, low (finding 1).
- A06 Insecure design / API6: not found — abuse-case walk below; the server decides item id, version, status of the new RM items (ACTIVE), recipe header, and actor; every invariant has a service check and a table constraint (unique `sku`, recipe line keys).
- A07 Authentication / API2: n/a — no auth, session, or rate-limit code touched; the route group keeps the PASETO access token (`401` test at `builder-recipe.test.ts:110-123`).
- A08 Data integrity: not found — the FG item, the new RM items, and the recipe commit together or not at all (AB13 tests); activity log rows follow the commit (A-F2-2); no history table gains an update or delete path; `replaceRecipe` is the move of the existing recipe replace.
- A09 Logging and alerting: found, low (finding 1). The rows carry the SKU, the line count, and no secret. A failed log write is logged and swallowed (`logActivityFor`); the save stays.
- A10 Exceptional conditions: not found — errors are `AppError` subclasses (`ValidationError` 400, `ConflictError` 409, `ForbiddenError` 403, `NotFoundError` 404); the `new Error(...)` throws in `insertNewItems` and `writeBuilderRecipe` guard states that the code cannot reach (a missing returned row) and render as the generic 500. No Prisma text reaches the client: a P2002 on `sku` maps to `SKU_TAKEN`; the retry on a `slug` P2002 stays on create, and `skipDuplicates` leaves no slug P2002 on edit.
- API3 Object properties: not found — the request schemas are `.strict()` at the body, the recipe, the line, and the new item (AB25, AC113 tests); `unit_id` on a new line, `suppliers`, a conversion, Others, status, and min stock on a new item are refused with 422. The response is the existing mapped item DTO; the recipe adds no response field.
- API4 Resource consumption: not found — at most 100 lines (`PRODUCTION_RECIPE_MAX_LINES`), SKU 100, name 255, category 100, unit 100 characters, description 500; body 512 KiB; transaction timeout 30 s against the 60 s request timeout; `maxWait` 10 s. The `SKU_TAKEN` read has at most 101 SKUs. The log loop: finding 2.
- API9 Inventory: n/a — no new path, no new permission key; the Postman collection and `openapi.v1.json` are not in scope (no integration route).
- API10 Third-party APIs: n/a — no third-party call.

### Checked, no issue

- Authorization: 2 changed routes gated; tests: 401 (create and edit), 403 per key (`production:recipe:write`, `item:rm:write`, with and without the item write key), no 403 for a save without `recipe`. No `me/` route and no global lookup list in the diff.
- SQL: all raw queries are tagged templates; the recursive loop query is bounded by `CHAIN_DEPTH_LIMIT` 100 and runs under the graph lock; no dynamic `orderBy`.
- Input: every body passes `validate("json", …)`; no `z.coerce.*`; every string and array has a maximum; the repeat-SKU and repeat-name checks run in the schema (AC112) and the unique key decides at the database.
- Data exposure: no new response field; the 400 `INVALID_RECIPE_COMPONENT` names a line index and a reason only, as the recipe save does (an editor with `production:recipe:write`).
- Configuration: no secret, env, or dependency change.
- Jobs: no queue, worker, or Redis key in the diff.
- Organization scope (S09): the change adds no tenant boundary and claims no isolation.
- Lock order against the other writers (D14): the plain item edit and the Trash take one item row and no graph lock; the recipe save and the import take the graph lock first, as the Builder does. A plain edit waits for a Builder lock on the FG row and holds no lock the Builder needs, so no cycle. The `update` path does not need `retryOnMasterSlugRace`: the category and unit inserts use `skipDuplicates` (`ON CONFLICT DO NOTHING`), which waits for a concurrent insert and raises no unique error.
- T7 move (N2): the diff removes the moved functions from `recipe-write.shared.ts` and `recipe-loop.shared.ts` and re-points the callers. `lib/recipe-write.ts` imports only `@prisma/client` types, `@erp/shared`, and `./errors.js` (A08). Every function takes the transaction client, so the move adds no transaction boundary and no lock.
- Tests read: `builder-recipe.test.ts` (route tests for every AC and AB of the T8 row), `builder-recipe.race.test.ts` (lock order, AB26, AB27, AB5), `recipe-write.test.ts` (the moved functions). The suites were not run in this launch.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /api/app/item/fg with `recipe` | ok (S10: strict schemas, server sets status, actor, header) | ok (409 `SKU_TAKEN` by the unique key; AB26 race test) | ok (403 without `production:recipe:write` or `item:rm:write`; AB17, AB24) | n/a (create) | ok (quantity range in the line schema; 100-line cap) | n/a | ok (SKU formula guard; log text: finding 1) |
| PUT /api/app/item/fg/:id with `recipe` | ok (S10; `version` is the only client state) | ok (409 `STALE_VERSION`; AB27 race test) | ok (403 as above; AC72) | ok (404 for RM, Trash, or unknown id; no organization scope, S09) | ok | n/a (a recipe has no posted state; the status NEW_LAUNCHING is refused at 422, AC119) | ok (as create) |

Status: OPEN
