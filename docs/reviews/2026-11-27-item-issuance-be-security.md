# Security review: item issuance (track be)

Task: T11 (security row, launch 1: checkpoint) · Branch: `feature/item-issuance-be` · Base: fork `df20e5df4`
Reviewed: `git diff df20e5df4..HEAD -- apps/api` at HEAD `438b7f254` (T26 `39f421a8f`, T6 `836b330c5`, T7 `9c992bbfe`, T8 `384570c2c`, T9 `b9aabb912`, T10 `438b7f254`). 36 files, 4,125 insertions, 31 deletions.
Plan: [2026-11-27-item-issuance](../plans/2026-11-27-item-issuance.md), task T11
Module docs: `docs/modules/item/issuance/` (README BR1–BR20, Abuse cases AB1–AB7; `api.md`; `data.md`; `flow.md`)
Rules: S01, S02, S05, S06, S10–S15, S18, S22, S26, D04, D05, D09, D10, D12–D14, E04, H02–H04, J03, J04, J06, T11
Skill: backend-security-review

Scope: apps/api (`modules/application/item/issuance/**`, `item/shared/item-trash.shared.ts`, `item/retention/item-retention.service.ts`, `item/{fg,rm}` Clean Trash controllers, `inventory/issuance/channel/channel.route.ts` (N3 only), `config/queue.ts`, `worker.ts`, tests under `src/test/item/`, `src/test/migration/item-issuance.test.ts`, `src/test/setup*.ts`)
Findings: none high or medium. Two low (F1, F2) and one info (I1). F1 needs a fix. F2 and I1 follow a recorded precedent. Details in the section Findings.
Remediation: F1 fixed in `08560be5f` (SQLSTATE check in the item module). F2 fixed in `58bf1b76a` (route limiter on the eight report routes). I1: no fix, BR7 keeps the current behavior. Orchestrator dispositions: F1 and F2 accepted, I1 no fix.
Re-review: done at `58bf1b76a`. `item-trash.shared.ts`, `issuance.route.ts`, and the new test `item-trash-restrict.test.ts` re-read. Tests `item-trash`, `item-others-permanent` (AC19, AC20), and `retention` stay green. The orchestrator runs `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` (O7).
Status: PASS

## Routes reviewed

Count: 30 registrations in `issuance.route.ts` and `import/import.route.ts` (10 FG + 10 RM + 4 FG import + 4 RM import + 2 channel reads). Every one has `requirePerm` or `requireAnyPerm` as its first middleware. There is no public route and no S01 exception route in this change.

| Routes | Key | Check |
|---|---|---|
| `GET /item/issuance/{fg,rm}` (list), `GET .../rekap` | `item:{fg,rm}-issuance:read` | Type comes from the mount (`createIssuanceHandlers(type)`), never from the body or query (BR2) |
| `GET .../entry`, `GET .../items`, `PUT .../` (save) | `:write` | `readLiveItem` and the `FOR SHARE` read filter on `type = path type`: an item id of the other type answers 404 (AB1, API1) |
| `POST .../lock` | `:lock` | Own key (BR14); item of the other type or in Trash answers 404 |
| `POST .../report/print`, `POST .../rekap/report/print` | `:read` | `reportBodyLimit` (16 MiB) before `validate` (S06) |
| `POST .../report/csv`, `POST .../rekap/report/csv` | `:export` | Same limit; count before render; formula escape (S18) |
| `POST .../import/preview`, `GET .../import/preview/:id`, `POST .../import/execute`, `GET .../import/status/:id` | `:import` | `uploadLimit` before the multipart read; the cache owner is the token email (S05) |
| `GET /inventory/issuance/channel`, `GET .../:id` | adds `item:fg-issuance:read`, `item:rm-issuance:read` to `requireAnyPerm` (N3) | No new route; no change for the current keys (BR18). Test AC9/BR6 |

The static paths (`/report/*`, `/rekap`, `/entry`, `/items`, `/lock`) come before `/`. The mount `/item/issuance` comes before `/:type` routes (`item.route.ts`). Test `AC22` sends 401 to every route of both types. Tests `AC22`, `BR14`, `AC23` send 403 for the wrong type and the missing key.

## Findings

### F1 — Low — FIXED in `08560be5f` — Permanent delete and Clean Trash detect the FK refusal by message text (E04, D13, D14)

Path: `apps/api/src/lib/prisma-errors.ts:36-40` (used at `apps/api/src/modules/application/item/shared/item-trash.shared.ts:65` and `:102`).
Evidence: the DELETE runs as `$queryRaw`. A raw query never yields P2003, so `isPrismaForeignKeyError` matches the text `violates` + `foreign key constraint` of the driver message. The SQLSTATE is not read. A database with a non-English `lc_messages` gives another text; the refusal then becomes a 500 instead of 409 `ITEM_HAS_ISSUANCE` (AB7, BR13). The match also maps any other FK on `items` to `ITEM_HAS_ISSUANCE`. Today only `item_issuances` references `items(id, type)`. [Kemungkinan Besar] the text is stable on the current English server; no data is lost either way, because the FK still refuses the delete.
Impact: wrong status code under a changed server locale or a later FK on `items`. No data exposure, no integrity loss.
Proposed fix: in `item-trash.shared.ts`, test the SQLSTATE `23001` or `23503` (P2010 `meta.driverAdapterError.cause.originalCode`, as `isPrismaSerializationError` does for 40001) instead of the message. Keep the P2003 branch. Add one unit test with a fake P2010 error. This is the `item-trash.shared.ts` copy only; do not edit the shared helper that other modules use.
Disposition: accepted by the orchestrator. Fixed in `08560be5f`: `isItemRestrictViolation` in `item-trash.shared.ts` reads P2003, or P2010 with `meta.driverAdapterError.cause.originalCode` of `23001` or `23503`. Both delete paths use it. Test first (`item-trash-restrict.test.ts`, RED: export missing; GREEN: 5 pass), including a Spanish and an Indonesian message. AC19 and AC20 stay green, so the real driver error carries the SQLSTATE. `lib/prisma-errors.ts` is untouched.

### F2 — Low — FIXED in `58bf1b76a` — The four report routes per type have only the global rate limit (S15, S22, S18)

Path: `apps/api/src/modules/application/item/issuance/issuance.route.ts:33-36` and `:50-53`.
Evidence: each report reads up to `REPORT_MAX_ROWS` (50,000) rows in a read-only transaction of at most 45 s. `app.ts:93` limits every client to 100 requests per 15 s. No per-route limiter exists, as in slice 1 (`item-foundation-be-security.md` F2, accepted).
Impact: a user with `:export` or `:read` can start many large reads. The 60 s request timeout and the pool bound each one.
Disposition: the first review accepted it as is. The orchestrator reversed this: no deferred low finding. Fixed in `58bf1b76a`: `rateLimiter({ namespace: "item-issuance-report", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false })` sits after `requirePerm` on the eight report routes (print, CSV, rekap print, rekap CSV, per type), as `sales-analytics.route.ts:15`. NODE_ENV=test skips the limiter (L190), so no 429 test exists. QA black box must check the 429 on the 31st request in a minute.

### I1 — Info — Unlock needs no reason and writes no before/after row (S14)

Path: `issuance.service.ts:415-445`, `issuance.controller.ts:68-79`.
Evidence: lock and unlock use one key `:lock` and one log row each (AC26). The current issuance has the same behavior (BR18, BR7). The docs ask for no reason.
Disposition: accepted as is, no fix (orchestrator: BR7 keeps the current behavior). Not a design gap of this change.

## Coverage (owasp.md)

- Idempotency: found, no gap. The item issuance writes no stock, money, or document. Save is an absolute upsert of one quantity per (item, channel, year, month): a replay writes the same value (`ON CONFLICT … DO UPDATE`). Import execute is the S11 flow of this change: `SET NX` on the status key (`createIssuanceImportStatus`), then `jobId = import_id` (J03). A repeat finds the status and answers 202 with the same job. Test AB5 covers parallel and repeated executes. A status that expired while the preview lives would re-run the same absolute values: no second effect.
- Race conditions: found, no gap. Save locks the item `FOR SHARE`, then one `INSERT … ON CONFLICT … WHERE locked_at IS NULL`; a row count below the sent channels rolls back with 409 `ISSUANCE_LOCKED`. Channels are written in id order. The import batch locks the items `FOR SHARE` in id order and the records `FOR UPDATE` in key order, then one `INSERT … SELECT`. Clean Trash locks the Trash rows `FOR UPDATE` in id order. Retention adds `NOT EXISTS` and keeps the Restrict FK as the last guard. The composite FK and the CHECKs back each rule (D13). Tests: AB4 (parallel saves, lock against save), held-lock tests for Clean Trash and retention.
- N+1: found, no gap. List and rekap use one paged id statement plus two `findMany`. Reports run a fixed number of statements, with `chunk(ids, 1000)` (at most 50 statements at 50,000 rows, not one per row). Preview runs one item query and one record query. The worker batch runs four statements per 500 entries (N5). Clean Trash runs two statements. No `await` inside a loop over rows. I did not find a statement-count helper (T09); this is a hand review.
- A01 Access control / API1 / API5 / API7: not found. Every route has the key of its type (BR14). An item id of the other type or a Trash item answers 404. Import preview, status, and execute check the cache owner and the type of the import (a FG preview on the RM route answers 404). No URL from a user (API7: n/a). Tenant isolation: n/a (S09). No role or identity is read from the request.
- A02 Misconfiguration / API8: not found. Body limits on the reports (16 MiB) and on the import upload (10 MiB + 64 KiB framing) come before the read. No CORS, header, or debug change.
- A03 Supply chain: n/a. The change adds no dependency (`package.json` untouched).
- A04 Cryptography: n/a. No secret, token, or key handling changes.
- A05 Injection: not found. All raw SQL is a tagged template or `Prisma.sql` (no `$queryRawUnsafe`). The sort comes from a `z.enum` and a fixed expression map (`LIST_ORDER_EXPR`, `REKAP_ORDER_EXPR`). The `ILIKE` pattern escapes `\`, `%`, `_` and binds the value. `Prisma.raw` is not used. CSV cells, headers, and channel names pass `escapeCell` (AB6, S18). Activity descriptions carry the channel code of a row that exists in the channel master, the item id, year, and month; the import and report logs carry no SKU or cell text.
- A06 Insecure design / API6: not found. See the abuse-case walk. Quantity ranges (FG whole 0 to 2,147,483,647; RM up to 1e15 with two decimals), array caps (100 channels, 50,000 entries, 5,000 rows), and DB CHECKs hold. F2 notes the rate limit.
- A07 Authentication / API2: n/a. No login, refresh, or credential change. The mounts keep `authenticate` and `requireActive`.
- A08 Data integrity: found, no gap. Every mutation writes one activity row in the controller: save, lock, unlock, preview, execute, print, CSV (BR17; tests AC26). The worker writes none, because execute logged the queueing. No update or delete path for history tables is added. Permanent delete and retention keep an item with issuance (BR13, AB7). The queue has no outbox (J02): a lost job after the status write is re-queued by the next execute (status `queued`).
- A09 Logging and alerting: not found. Logs carry ids and counts only. The worker logs `error.message` of a failed batch to winston, never to the client. The status holds the fixed text `FAILED_REASON` (E04).
- A10 Exceptional conditions: found F1. Errors are `AppError` subclasses with fixed Indonesian messages. The only match on driver text is F1. The 60 s timeout stays; report transactions end at 45 s + 10 s wait; the import batch transaction is 60 s inside a worker, not a request path.
- API3 Object properties: not found. Bodies are `.strict()` schemas through `validate("json", …)`; the save body has no actor, owner, status, lock, or timestamp field. The server sets `created_by`, `updated_by`, `locked_by`, `locked_at`. The multipart fields go through `RequestPreviewItemIssuanceImportSchema`. Responses are mapped DTOs.
- API4 Resource consumption: found F2. `take` max is 50 or 100 and the list window is capped (D10); `search` max 100; reports refuse over 50,000 rows after `COUNT(*)` and before reading; the import caps bytes, rows, entries, and warnings; header and SKU text is cut to 100 characters in messages. No database `statement_timeout` exists (S22 gap, not new).
- API9 Inventory: not found. No integration route and no public route is added. `docs/integration/openapi.v1.json` is untouched.
- API10 Third-party APIs: n/a. No outbound call.

## Checked, no issue

- Authorization: 30 routes gated with 401/403 tests (`issuance.routes.test.ts`, `import.routes.test.ts`); 0 self-service routes; 0 global lookup reads. The 403 tokens carry the other type's keys.
- SQL and N+1: see Coverage. No `await` in a loop over rows.
- Input: every body, query, and param goes through `validate`, except the multipart import, which reads the file through `GetUploadedFile` and parses the fields with a Zod schema (`import.controller.ts:26-33`). No `z.coerce.*`. No `c.req.json()` in a controller.
- Jobs: the worker parses `job.data` with `ItemIssuanceImportJobPayloadSchema` before use (BSEC005). The payload holds `import_id`, `type`, `actorEmail` only; the entries stay in the Redis preview. The cache and status values are parsed with a schema on read, and the owner is stored with them. The lock `item-issuance-import:<id>` has a token and a Lua release in `finally`. The failed handler writes a fixed reason.
- Fraud and integrity: server-set actor and times; DB CHECKs (`qty >= 0`, FG whole number) and the composite FK `(item_id, item_type)` give the type rule at the database (BR2); `Decimal` read as text (`qty::text`) in the batch.
- Routes outside this change: `channel.route.ts` gains two keys on the two read routes only. The write routes keep `inventory:issuance-channel:manage`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| `PUT /item/issuance/{type}` | ok: `.strict()` body, server sets actor and time (S10) | ok: absolute upsert, one row (AB4) | ok: 403 on read-only token | ok: other-type item id is 404 (AB1) | ok: 422 for decimals on FG, over max, negative; DB CHECK | ok: locked record gives 409 `ISSUANCE_LOCKED`, nothing written | n/a |
| `POST /item/issuance/{type}/lock` | ok: no lock field in body | ok: update is idempotent | ok: 403 without `:lock` | ok: other-type item 404 | n/a | n/a (the lock is the control; I1 for unlock) | n/a |
| `POST .../import/preview` | ok: type from the path; fields parsed | ok: each preview gets a new id | ok: 403 without `:import` | ok: cache keyed by owner | ok: bad qty is a row error; rows and entries capped | n/a | ok: 10 MiB cap before read; header, SKU cut at 100; CSV parsed, no formula run |
| `POST .../import/execute` | ok: body is `import_id` only; period and channel come from the preview | ok: `SET NX` status plus `jobId` (AB5) | ok: 403 | ok: another owner or type answers 404 | n/a | ok: locked records skipped with a warning (AB3) | n/a |
| `GET .../import/{preview,status}/:id` | n/a | n/a | ok: 403 | ok: 404 for another owner or type | n/a | n/a | n/a |
| `POST .../report/{print,csv}` and rekap | ok: columns whitelisted by the schema; `selected_ids` must match the filter (409 otherwise) | n/a (read) | ok: 403 on the wrong key | ok: type filter in the SQL; other-type ids make the count differ, 409 | ok: over 50,000 rows gives 400 | n/a | ok: `escapeCell` on headers and cells (AB6); F2 for rate |
| `DELETE /item/{type}/:id/permanent` | ok | ok: second call gives 404 or 409 | ok: 403 | ok: other-type id is 404 | n/a | ok: item with issuance gives 409 `ITEM_HAS_ISSUANCE` (AB7); F1 for the SQLSTATE | n/a |
| `DELETE /item/{type}/trash` | ok | ok: second call counts 0 | ok: 403 | ok: type filter | n/a | ok: rows with issuance counted as `skipped`, not deleted | n/a |
| Retention job | n/a | ok: lock plus `NOT EXISTS` | n/a | n/a | n/a | ok: item with issuance never a candidate (AB7) | n/a |

## Business rule coverage (section 0)

BR2, BR13, BR14, BR17, BR18, and AB1, AB3–AB7 each name a test (see the test names listed in `issuance.routes.test.ts`, `issuance.service.test.ts`, `import.routes.test.ts`, `issuance-report.test.ts`, `item-trash.test.ts`, `item-retention.test.ts`). BR18 (no change to current issuance) rests on the full API suite of T11: green in the continuation launch (8701 pass, 0 fail; see the T11 ledger row). No other rule was found without a test.

## Re-review (continuation)

- F1: both delete paths (`deleteTrashedItem`, `cleanItemTrash`) call `isItemRestrictViolation`. No message text is read. Other SQLSTATEs and plain errors are not mapped.
- F2: `limitReports` follows `requirePerm` and precedes `reportBodyLimit` on all eight report routes. Unauthorized callers still answer 401/403 first, so they do not spend the quota.
- No new finding.
