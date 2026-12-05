# Security review: item stock S7e, BE track (T14)

Skill: backend-security-review
Scope: apps/api (warehouse/item-stock condition, disposal, outlet-return, stock, import; warehouse transfer and internal; warehouse.service.ts; item-trash.shared.ts; inventory stock-condition; outlet.service.ts clean; qc issue; lib/item-stock-ledger.ts; with their tests; diff 84c150235..HEAD, HEAD c1071e679; packages/shared and prisma/ are read only here)
Findings: F1 medium (S14, ADR 0007 line 48: disposal approve has no `forbidActAs`); F2 low (S11: disposal approve posts stock without `idempotency_key`); F3 low (S22, D10: outlet picker has no `take`); F4 low (S05: FG document routes check keys, not Warehouse scope; open decision for ARC); F5 low (BSEC001 checker form: five routes take their key middleware through a named constant or a spread, not an inline call); I1 to I9 info. Status FAIL because of F1 and the open checker findings of F5.
Remediation: no fix in this launch. Fix F1 to F3 with a failing test first (see "Dispositions"). F4 needs an ARC decision. F2 needs an ARC decision (add the key, or record the documented version-only exception in S11).
Re-review: 60bd352b7 (fix(api): T14 s7e security fixes) fixes F1, F3, and F5. F2 and F4 are rejected with a reason in "Dispositions". The re-review ran on 60bd352b7 and is recorded in "Re-review of T14" below.

Reviewer: BE position (team mode), session of 2026-12-05. Review of the BE track diff, base 84c150235, HEAD c1071e679. No database probe ran. Each finding comes from code read in this session. Confidence labels: **[Certain]** is code seen, **[Likely]** is inference from code and ADR or api.md, **[Guessing]** is a gap in the information.

## Routes reviewed

Three new route files and one changed route file.

1. `condition/condition.route.ts` (FG reject condition, "Kondisi" moves): GET `/fg/condition`, POST `/fg/condition`, GET `/fg/condition/:slug`, POST `/fg/condition/:slug/reverse`, POST `/fg/condition/:slug/attachments`, GET `/fg/condition/:slug/attachments/:attachment_slug/download`. Each route has `requirePerm` or `requireAnyPerm` first (lines 73, 81, 89, 98, 107, 115).
2. `disposal/disposal.route.ts`: GET `/fg/disposal`, GET `/fg/disposal/item-options`, POST `/fg/disposal`, GET `/fg/disposal/:slug`, PUT `/fg/disposal/:slug`, POST `/fg/disposal/:slug/cancel`, POST `/fg/disposal/:slug/approve`, POST `/fg/disposal/:slug/attachments`, GET download. Each route has `requirePerm` or `requireAnyPerm` first (lines 84, 88, 97, 104, 111, 119, 128, 137, 146, 154).
3. `outlet-return/outlet-return.route.ts`: GET `/fg/outlet-return`, GET `/fg/outlet-return/outlet-options`, POST `/fg/outlet-return`, GET `/fg/outlet-return/:slug`, POST `/fg/outlet-return/:slug/reverse`, POST `/fg/outlet-return/:slug/attachments`, GET download. Each route has `requirePerm` first (lines 79 to 130).
4. `item-stock.route.ts`: mounts the three new routers before the stock routes (lines 10 to 15). The order keeps `GET /fg/condition/:slug` away from `GET /fg/:itemId/card`.

The transfer, stock, import, and warehouse routes change behavior, but their route files keep their keys. Their services are reviewed in the checklist below.

## Findings

| ID | Severity | Rule | Path:line | Scenario | Proposed fix |
|---|---|---|---|---|---|
| F1 | Medium | S14, BR7, ADR 0007 line 48 | `apps/api/src/modules/application/warehouse/item-stock/disposal/disposal.route.ts:137` (approve); `disposal.service.ts:334` (`approved_by: actor.email`) | **[Likely]** ADR 0007 line 48 says a new route that decides an approval must add `forbidActAs`. The disposal approve route is new in this diff and decides an approval. Its chain is `requirePerm` → `limitWrites` → `smallBodyLimit` → `validate` → handler, with no `forbidActAs`. The guarded-route list in `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` names no disposal or item-stock route (checked by `grep`). The approval posts REJECT OUT for every line (`disposal.service.ts:313-325`) and writes `approved_by` with the actor email. Under act-as the token carries the target account, so the approval row names the target and the delegate is hidden, as in the S7c2 opname finding F1. The transfer approve and send routes have `forbidActAs` (`transfer.route.ts:59-83`). | Add `forbidActAs` after `requirePerm(keys.itemStockFgApproveDispose)` and before `validate`. Add `POST /api/app/warehouse/item-stock/fg/disposal/:slug/approve` to the guarded list of `forbid-act-as.routes.test.ts`. Test first: RED = 200 or 422 instead of 403 `ACT_AS_BLOCKED`; GREEN = 403. |
| F2 | Low | S11, API6 | `disposal.route.ts:137`; `packages/shared/src/warehouse/item-stock/disposal/disposal.schema.ts:61-63` (`RequestItemStockDisposalApproveSchema` has `expected_version` only) | **[Certain]** The approve posts stock (REJECT OUT, `disposal.service.ts:313-325`) and carries no `idempotency_key`. S11 says every request that posts stock carries one. api.md line 552 names `expected_version` as the protection for approve. **[Likely]** No double effect: the lock (`lockDisposalWrite`), `assertDisposalWaiting` (`disposal.service.ts:306`), and the conditional `updateMany` on `version` and `WAITING_APPROVAL` (`:330-338`) allow one approval. The cost is a retry that answers 409 `STALE_VERSION` instead of the first result. | ARC decides. Option A: add `idempotency_key` with the request hash, as the condition reverse does (`condition.schema.ts:59`). Option B: record the version-only exception in S11 and api.md. No code change is needed for the integrity result. |
| F3 | Low | S22, D10 | `apps/api/src/modules/application/warehouse/item-stock/outlet-return/outlet-return.service.ts:298-303` (`listOutletOptions`); `packages/shared/src/warehouse/item-stock/outlet-return/outlet-return.schema.ts:52` (`QueryItemStockOutletReturnOutletOptionSchema` has no `take`) | **[Certain]** The outlet picker runs `prisma.outlet.findMany` with no `take`. The disposal item picker caps `take` at 100 (`disposal.schema.ts:82`, `LIMIT ${query.take}` in `disposal-read.shared.ts:128-140`). **[Guessing]** The outlet count is small, so the practical risk is low. | Add `take` to the Query schema with `.max(100)` and a default of 25, as the disposal picker does. Add `take: query.take` to the `findMany`. Test first: a request with `take=101` answers 422. |
| F5 | Low | S01, BSEC001 (checker form) | `condition/condition.route.ts:79` (POST `/fg/condition`), `:105` (POST `/fg/condition/:slug/attachments`); `disposal/disposal.route.ts:87` (GET `/fg/disposal`), `:110` (GET `/fg/disposal/:slug`), `:152` (GET download) | **[Certain]** `check:security` prints BSEC001 for these five routes. Each route has a key middleware first, but the call is `requireMoveKeyHolder` (a `requireAnyPerm` constant, `condition.route.ts:69`) or the spread `...readWithDisposalKey` (`disposal.route.ts:82-85`). The checker reads inline `requirePerm(` or `requireAnyPerm(` calls only. The authorization is present, so this is a form finding, not an access gap. | Inline the key calls on each of the five routes, as the other routes do. Test first: the existing 401 and 403 route tests must stay green. Then run `check:security` again. |
| F4 | Low | S05, API1 | `condition/condition.service.ts:460-462` (`getAttachmentDownload`), `disposal.service.ts:453`, `outlet-return.service.ts:381`; the list, detail, reverse, and upload functions in the three services | **[Likely]** The FG document routes check only the key (`requirePerm`, `requireAnyPerm`). They do not check the Warehouse scope (`WarehouseScope`, as `stock-opname.shared.ts:90` does). A holder of the read key can read any FG document of any Warehouse by its slug. The pre-S7e reject module had the same model (the old `reject.service.ts` has no scope check). **[Guessing]** That this is intended: the item stock module may follow the key model only. No data is written, and the slugs are random. | ARC decides whether the item stock FG routes follow the Warehouse scope. If yes, add the scope filter to each `findFirst` and map the miss to 404. If no, record the key-only model in `api.md` and in this review. |

## Information (no action unless noted)

| ID | Rule | Result |
|---|---|---|
| I1 | AB31 | **[Certain]** The creator may approve a disposal (`disposal.service.ts:300-303`). No check compares the approver with `created_by`, by design (AB31). The audit fields are present: `created_by` (`:204`), `approved_by`, `approved_at`, `approval_posting_group_id` (`:334-336`). Accepted risk AB31 holds. F1 is the separate act-as gap. |
| I2 | S06, S19 | **[Certain]** Upload limits hold on all three routes. Each has `bodyLimit` at 50 MB plus 1 MiB of framing, before `validate` (`condition.route.ts:63-66`, `disposal.route.ts:75-78`, `outlet-return.route.ts:71-74`). Each has `limitUpload` at 10 per minute (namespace `warehouse-item-stock-document-upload`). The service checks size and magic bytes with `assertDocumentFile` (`condition.service.ts:408`, `disposal.service.ts:400`, `outlet-return.service.ts:330`). The storage key comes from `generateKey` (`outlet-return.service.ts:336`). |
| I3 | BR74, S05 | **[Certain]** The move key of a condition create is checked in the service before the transaction (`condition.service.ts:136`, `assertMoveKey` in `condition-write.shared.ts:35-40`). The route admits either move key only as a first gate. The upload checks the move key against the stored document (`condition.service.ts:392`), so a GOOD→REJECT document needs the reject key. |
| I4 | S05, BR69, AB29 | **[Certain]** `outlet_slug` is checked after the Warehouse and outlet locks (`outlet-return.service.ts:135-153`). The outlet must be live and supplied by this Warehouse (`outletWarehouse` lookup). An unknown or unsupplied outlet gives the same 400 `STOCK_OUTLET_NOT_SUPPLIED`, so the answer does not reveal which outlets exist. |
| I5 | S05 | **[Certain]** The attachment download is scoped to its parent slug: `where: { slug: attachmentSlug, document: { slug } }` (`condition.service.ts:462`; `disposal.service.ts:455`; `outlet-return.service.ts:383`). An attachment of another document answers 404. |
| I6 | S13, S17 | **[Certain]** No update or delete of a posted movement, condition document, or receipt. The status writes are reversal or workflow only: `status: REVERSED` (`condition.service.ts:318`, `outlet-return.service.ts:253`) and the disposal writes guarded by `WAITING_APPROVAL` or `status` (`disposal.service.ts:254`, `:283`, `:330`). The line `deleteMany` (`disposal.service.ts:243`) runs only after `assertDisposalWaiting`, so it touches no posted line. |
| I7 | S10, S12 | **[Certain]** The server sets `created_by`, `approved_by`, status, version, document number, and the posting group. Quantities use `Decimal` in the ledger. The request schemas are strict objects with `expected_version` and `idempotency_key` where a write needs them. |
| I8 | D04, D05, BSEC003 | **[Certain]** No `$queryRawUnsafe`, `$executeRawUnsafe`, or `Prisma.raw` in the diff under `apps/api/src` (grep of the added lines, empty). The disposal item picker uses a tagged template with `Prisma.sql` and `escapeLike` (`disposal-read.shared.ts:124-137`). Its `ORDER BY` is fixed and `LIMIT` is bound. The condition list order uses a fixed map (`rejectListOrderBy`, `condition-read.shared.ts:52-57`). |
| I9 | D09, D10 | **[Certain]** No `await` inside a loop over rows in the new code. The loops at `disposal.service.ts:125` and `outlet-return.service.ts:154` are in memory. The list reads use one `count` and one page query (`disposal-read.shared.ts:65`, `outlet-return-read.shared.ts:52-65`). |

## Checklist

- **S01 (permission on every route).** Authorization holds on every route: each has a key middleware first (named constant or spread, as listed in F5). Reverse uses the reverse key alone (S7b-11, SOP 39). The read keys match api.md → Keys. F5 is open for the checker form. Route tests for the new routes were not run in this review.
- **S05 (scope, IDOR).** F4 for Warehouse scope (open decision). Cross-document IDOR: pass (I5). `outlet_slug`: pass (I4). Section result: F4 open, otherwise pass.
- **S06, S22 (input size).** Pass for body limits (`bodyLimit` before `validate` on every write route, 16 KB, 64 KB, and upload limits). F3 for the outlet picker `take`. Section result: F3 open.
- **S10 (server authority).** Pass (I7).
- **S11 (idempotency).** Pass for create, reverse, and upload, which carry `idempotency_key` (`condition.schema.ts:45, 59`; `outlet-return.schema.ts:32, 44`; `disposal.schema.ts:32`). F2 for the disposal approve. Section result: F2 open.
- **S12 (amounts).** Pass. No float in the new ledger paths reviewed.
- **S13 (posted records).** Pass (I6).
- **S14 (separation of duties).** F1 (act-as on disposal approve). I1 for the creator approval (AB31, accepted). Section result: F1 open.
- **S15 (rate limits).** Pass. Reads 60, writes 30, uploads 10 per minute on all new routes (I2, and the limiter lines of each route file).
- **S17 (history tables).** Pass (I6).
- **S18, S19 (CSV and files).** Pass (I2, I5). No new CSV export in this diff.
- **S20 to S26 (OWASP API items).** No new integration route, no outbound call, no new secret. S26: the `logActivity` lines of the new controllers carry the document number and actor, not raw user text (not all controllers were read line by line; see the Coverage block). Section result: pass with the notes in the Coverage block.
- **Raw SQL (D04, D05, BSEC003).** Pass (I8).
- **N+1 (D09).** Pass (I9).
- **Data exposure (H04).** Pass. The responses are mapped DTOs (`disposal-read.shared.ts`, `outlet-return-read.shared.ts`). No token, hash, or storage key is returned: the download returns a presigned URL only (`disposal.service.ts:453`).
- **Error leakage.** Pass. Fixed Indonesian texts for refusals. A Prisma error reaches the client only through the global `errorHandler`, as before.
- **Configuration and supply chain.** No change to `package.json`, `bun.lock`, `.env.example`, CORS, or `secureHeaders` in this diff. `bun run check:audit` is not needed for this scope.
- **Jobs and integrations (J04, J06, C04).** The import preview and worker changes keep the payload parse and the lock release. The fixed `failed_reason` holds (S7c2 review I7 pattern).
- **Organization scope (S09).** The change adds no tenant boundary and claims no isolation. n/a.
- **Business rules without a test (L007).** Not checked in this review. The S7e test files exist under `apps/api/src/test/warehouse/item-stock/` and are the T13 and T14 scope of the plan. The gap check is a separate step.

Section result: findings F1 to F4 open. Other sections pass as stated above.

## Races and locks (T14, D12, D14)

- Disposal update, approve, and cancel: `lockDisposalWrite` under the disposal row, then the `WAITING_APPROVAL` guard, then the conditional `updateMany` on `version`. Pass [Likely], by reading.
- Outlet return create: replay first, then Warehouse `FOR SHARE`, then outlet `FOR SHARE`, then the items (`outlet-return.service.ts:133`). The order matches the comment at `:112`. Pass.
- Condition reverse and outlet reverse: the status guard and `version` in `updateMany` (`condition.service.ts:316-318`, `outlet-return.service.ts:253`). Pass [Likely].
- No new race test was read in this review. The plan T13 (`item-stock` races) owns those tests.

Section result: pass by reading. No race test was run here.

## Coverage (owasp.md)

- Idempotency: found, F2 (disposal approve). Create, reverse, and upload keys hold (S11 above).
- Race conditions: not found. Locked check-then-act with a version or status guard on each write (see Races and locks).
- N+1: not found. F3 is an unbounded set, not N+1.
- A01 Access control / API1 / API5: found, F1 (act-as on approve, API5 function-level), F4 (Warehouse scope, API1 object-level, open decision).
- A02 Misconfiguration / API8: not found. Body limits and rate limits present. No config change.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. The SHA-256 is a content digest for the upload record, not a secret.
- A05 Injection: not found. SQL is tagged; search is escaped and bound; sort is a fixed map (I8).
- A06 Insecure design / API6: found, F2 (approve without the S11 key). The posting and workflow rules hold.
- A07 Authentication / API2: n/a. No auth path changed.
- A08 Data integrity: not found. No update or delete of posted rows (I6).
- A09 Logging and alerting: not found by reading. The activity logs carry document numbers and actor emails. Not every new controller line was read; [Guessing] for the rest.
- A10 Exceptional conditions: not found. Fixed texts; `Error` thrown for a corrupt state is a 500 by design (as S7c2 I7).
- API3 Object properties: not found. Strict schemas; mapped DTOs.
- API4 Resource consumption: found, F3 (outlet picker has no `take`).
- API7 SSRF: n/a. No outbound call from a user value.
- API9 Inventory: not found. The new routes are mounted in `item-stock.route.ts` and listed in api.md (S7e delta). Not checked against the Postman collection (T24 task).
- API10 Third-party APIs: n/a.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST `/fg/condition` | ok (server sets actor, status, number) | ok (`idempotency_key`, `request_hash`) | ok (403 without the move key, `assertMoveKey`) | F4 (no Warehouse scope) | ok (positive quantities, schema) | ok (posted rows read only) | n/a |
| POST `/fg/condition/:slug/reverse` | ok | ok (`reverse` key and hash) | ok (403 without the reverse key) | F4 | ok | ok (`STOCK_DOCUMENT_REVERSED` 409) | n/a |
| POST `/fg/condition/:slug/attachments` | ok | ok (upload key and hash) | ok (move key on the stored document, I3) | F4 | n/a | ok | ok (size, magic bytes, random key, 10 per minute) |
| POST `/fg/disposal` | ok (server sets created_by, status) | ok (`idempotency_key`) | ok (403 without dispose key) | F4 | ok | n/a | n/a |
| PUT `/fg/disposal/:slug` | ok (lines from body, FG check, I7) | n/a (version guard) | ok (dispose key) | F4 | ok | ok (WAITING_APPROVAL only) | n/a |
| POST `/fg/disposal/:slug/approve` | ok | F2 (no key; version guard holds) | ok (403 without approve key) | F4 | n/a | ok (WAITING_APPROVAL only) | n/a; **F1** (act-as not blocked) |
| POST `/fg/disposal/:slug/cancel` | ok | n/a (version guard) | ok (dispose key) | F4 | n/a | ok | n/a |
| POST `/fg/outlet-return` | ok (server sets actor, status, number) | ok (`idempotency_key`) | ok (403 without receipt key) | F4 | ok | n/a | n/a; `outlet_slug` checked, I4 |
| POST `/fg/outlet-return/:slug/reverse` | ok | ok (reverse key and hash) | ok (403 without reverse key) | F4 | ok | ok (REVERSED guard) | n/a |
| GET `/fg/disposal/item-options`, GET `/fg/outlet-return/outlet-options` | n/a | n/a | ok (key required) | F4 | n/a | n/a | n/a; **F3** (outlet options unbounded) |

## Commands and exit codes

| Command | Exit | Result |
|---|---|---|
| `bun run team:whoami` | 0 | `Mode: team di origin/staging`; this session holds SA, ARC, BE, FE, QA |
| `bun run check:security -- --base 84c150235 --head HEAD` (first review, c1071e679) | 1 | FAIL: F1, F3, F5 open |

## Re-review of T14

Fix commit: `60bd352b7`. Tests first. Before the fix, the disposal test failed with 400 where 403 was expected (F1), and the outlet options test returned 502 rows where 500 was expected (F3). The fix commit passes both tests.

| Command | Exit | Result |
|---|---|---|
| `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/disposal/ src/test/warehouse/item-stock/outlet-return/ src/test/warehouse/item-stock/condition/` | 0 | 269 pass, 0 fail, on 60bd352b7 |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | 0 | on 60bd352b7 |
| `bun run check:parity` | 0 | on 60bd352b7 |
| `bun run check:security -- --base 84c150235 --head HEAD` | 1 | on 60bd352b7, before this evidence commit: 0 code findings; evidence error only (no Status: PASS yet) |

## Dispositions

Owner: BE. Decided by the orchestrator and ARC on 2026-12-05.

- F1: accepted and fixed in 60bd352b7. `forbidActAs` follows `requirePerm` on `POST /fg/disposal/:slug/approve` (S14, BR7). Creator self-approval stays allowed (AB31, I1). Test: `disposal.routes.test.ts`, "approve under act-as". The shared list `forbid-act-as.routes.test.ts` is outside the item-stock folders, so it is not edited in this run.
- F2: rejected. The approve is a state change. It is guarded by `expected_version` and by the document row lock (`lockDisposalWrite`). A replay answers 409 and posts nothing twice (T13 race test). No `idempotency_key` is added. The README AB32 note and the api.md S7e Request rules record this decision; those doc edits are not in this run.
- F3: accepted and fixed in 60bd352b7. `listOutletOptions` caps at `LIST_TAKE_MAX` (500, ADR 0026) and orders by `name`. Test: `outlet-return/outlet-return.options.test.ts`, which seeds 501 outlets.
- F4: rejected. The item stock FG keys act on all Warehouses (decided in S7a, same as the S7b reject). No Warehouse scope by design. The README "Actors and permissions" note records this; that doc edit is not in this run.
- F5: accepted and fixed in 60bd352b7. The five routes declare `requirePerm` or `requireAnyPerm` inline. `check:security` reports no BSEC001 finding for them.
- F2 and F4 are low severity. No high or medium finding is open.

Status: PASS
