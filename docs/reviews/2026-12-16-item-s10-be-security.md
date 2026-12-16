# Backend security review — item S10 Outlet (be track)

Scope: apps/api/src/modules/application/outlet/ (outlet.route.ts, upload/, view/, safety-stock/, deleted stock/), apps/api/src/test/outlet/, apps/api/src/test/inventory/fg/stock/reject/reject.routes.test.ts, apps/api/src/test/warehouse/stock/outlet/outlet.routes.test.ts (diff `1a59b054c..HEAD`, tasks T7–T8)
Skill: backend-security-review
Findings: 1 test finding, 🟡, no security finding. (1) `apps/api/src/test/warehouse/stock/outlet-sales/outlet-sales.isolation.test.ts` (AC176, BR95) fails 2 tests after T7: the fixture seeds an old `finishGood` (`OLD_FG`) and uploads it through the old upload, but T7 made the upload read FG items by SKU, so the old upload finds no valid row (`NO_VALID_ROWS`) and the safety stock read has no row. The file is outside the be-track ownership of this launch. Proposed fix: seed an FG item with the SKU `OLD_FG` (as `upload.execute.test.ts` does after T7) in that file, and keep the `fg_stocks` assertions on the old row. Disposition left to the orchestrator.
Remediation: finding 1 accepted and fixed in commit f4bc8bf41 (fixture seeds an FG item with the SKU `OLD_FG` in `apps/api/src/test/warehouse/stock/outlet-sales/outlet-sales.isolation.test.ts`). The benchmark fixture regression that T7 caused is fixed in commit 2d35fb908. No finding of 🔴 class.
Re-review: hand-read of the diff `1a59b054c..HEAD` in the scope paths. Added-line check for `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw(`, `c.req.json(`, `z.coerce`, `as any`, `console.`: no hit. `bun run check:security` runs in the orchestrator (O7). Track checks: `bun run --cwd apps/api test src/test/outlet src/test/inventory/fg/stock/reject src/test/warehouse/stock/outlet` 482 pass, 2 fail (finding 1); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (check:conventions 0 error, check:arch 126 pass, tsc clean); `bun run check:parity` exit 0, 2 warn (old web outlet stock folder, until the fe track merges). After the fix dispatch for finding 1 (benchmark fixture now seeds one FG item per benchmark FG, SKU = finish_goods code, in one batched INSERT; cleanup deletes items, category, unit, size). Checks: `benchmark-runner.test.ts` 29 pass, 0 fail; `benchmark-imports.test.ts` 10 pass, 0 fail; `bun run --cwd apps/api test src/test/outlet src/test/inventory/fg/stock/reject src/test/warehouse/stock/outlet src/test/warehouse/stock/outlet-sales src/test/warehouse/warehouse.old-item-stock-paths.test.ts` 494 pass, 0 fail on the second run (the first run had one flaky race test in `outlet.service.test.ts`, 3 of 3 solo reruns pass); gate exit 0; `check:parity` exit 0, 2 warn (old web outlet stock folder).
Status: PASS

## Routes reviewed: 17

| Route | Key | Other middleware |
|---|---|---|
| GET `/outlet`, GET `/outlet/:slug` | `outlet:read` | `validate("query"\|"param")` |
| POST `/outlet`, PUT `/outlet/:slug` | `outlet:create`, `outlet:update` | `outletWriteBodyLimit`, `validate("json")`, `logActivity` |
| DELETE `/outlet/:slug`, DELETE `/outlet/clean` | `outlet:delete` | param, `logActivity` |
| PATCH `/outlet/restore/:slug` | `outlet:restore` | param, `logActivity` |
| POST `/outlet/{sales,bardat}/upload/…` (preview), GET (preview read), POST (execute) | `outlet:sales:upload` / `outlet:bardat:upload` | unchanged in structure; T7 changed the master lookup only |
| GET `/outlet/{sales,bardat}/grid` | `outlet:sales:read` / `outlet:bardat:read` | T7 changed the product name lookup only |
| GET `/outlet/sales/safety-stock`, `/summary` | `outlet:sales:read` | `limitReads`, `validate("query")` |
| GET `/outlet/stock`, GET `/outlet/stock/:slug` | removed (T8) | The path now falls to `GET /outlet/:slug` (`outlet:read`) or to no route: 404 (AC12) |

## Checklist

| Area | Result |
|---|---|
| Business rules (§0) | BR9 and AC12 have a route test (`outlet.routes.test.ts`, token with every `outlet:` key, both paths 404). BR13 and AC18: the S8 forecast read and the integration outlet paths are not in the diff. The AC144 test of the warehouse outlet file now reads `fg_stocks` rows directly, so the old rows are still proven to stay |
| Authorization (S01, S05) | Every remaining route registers its key first (BSEC001). The removal deletes a gated route and adds no route. `GET /outlet/stock` reaches `GET /:slug` with `outlet:read`: the service answers 404 for an unknown slug, so the old stock payload is never served |
| SQL (D04, D05, D09) | The diff adds no raw SQL. The new item lookups use Prisma `findMany` with bound `in` lists, 1000 codes per query. The loop awaits one query pair per 1000-code chunk, not per row (D09) |
| Input (H02, H03, S06) | No schema change in the be track. The upload keeps its body and row limits |
| Data exposure (H04, E04) | The view and safety stock responses return the same DTO fields; only the source table changed (name, status, category slug from `items`). No new field |
| Integrity (S10–S14, D12–D14) | No new write path. Upload execute still revalidates the master under its existing flow (`revalidateMaster`) and answers 409 when the master changed. The removal deletes no data: `fg_stocks` rows stay (BR9) |
| Exports (S18) | No export in the diff |
| Third party (S23) | No outbound call |
| Logs (S26) | No new log line |
| Organization scope (S09) | No new boundary |
| Dependencies | No new package; `check:audit` n/a |

The permission key `outlet:stock:read` stays in the registry and the roles until T16 (N2, N4). A role that holds it gains no route from it after T8.

## Coverage (owasp.md)

- Idempotency: not found. No new stock, money, or document write in the diff.
- Race conditions: not found. Checked the upload revalidation (unchanged flow) and the removal; no new check-then-act.
- N+1: not found. Checked `loadAvailableMasters`, `loadMasters`, `view.grid`: chunked batch reads.
- A01 Access control / API1 / API5 / API7: not found. 17 routes gated; the removed routes leave no ungated path. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found. CORS and headers unchanged.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no secret handling in the diff.
- A05 Injection: not found. No raw SQL in the diff.
- A06 Insecure design / API6: not found. See the abuse-case walk.
- A07 Authentication / API2: n/a, no auth code changed.
- A08 Data integrity: not found. No `fg_stocks` write or delete.
- A09 Logging and alerting: not found. No new log.
- A10 Exceptional conditions: not found. The upload keeps `BadRequestError` and `ConflictError`.
- API3 Object properties: not found. No request schema change.
- API4 Resource consumption: not found. Lookups are chunked at 1000 codes; the upload row cap is unchanged.
- API9 Inventory: not found. Two routes are removed; no route is added; the integration outlet paths are untouched.
- API10 Third-party APIs: n/a, no third-party call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/outlet/{sales,bardat}/upload` (execute) | ok (rows come from the stored preview, master revalidated) | ok (unchanged flow) | ok (403 test exists) | ok (preview owner check unchanged) | n/a | n/a | ok (unchanged validation) |
| GET `/outlet/stock`, `/outlet/stock/:slug` | n/a (removed) | n/a | ok (404 for every key, AC12) | n/a | n/a | n/a | n/a |
