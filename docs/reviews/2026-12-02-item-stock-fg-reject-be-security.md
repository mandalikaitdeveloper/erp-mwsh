# Security review: item stock FG reject, BE track (S7b T14)

Skill: backend-security-review
Scope: apps/api (warehouse/item-stock/reject with its tests, item-stock.route.ts, lib/item-stock-ledger.ts; diff fab9ca600..HEAD; packages/shared unchanged)
Findings: F1 medium (an identical create or reverse that commits during its pre-check answers a pre-check error, S11, D12); F2 low (the same at the 30-file attachment cap, S11); F3 low (search text `%` and `_` match every row, D05); F4 low (SKU and Warehouse slug reach the create log line unstripped, S26, L139); I1 to I4 info. No high finding.
Remediation: F1 to F4 fixed in commit 640bbe5e8 with a failing test first (reject.replay-race.test.ts, reject.search-escape.test.ts, reject.log-text.test.ts). F1: the create and reverse pre-checks start with the replay lookup inside their read snapshot. F2: the upload repeats the replay lookup before the cap pre-check. F3: rejectListWhere escapes the search text with escapeLike. F4: the create log strips control characters from the SKU and the Warehouse slug. I1 to I4: no action, reasons below.
Re-review: `bun run check:security -- --base fab9ca600 --head HEAD` on commit 544e7fdf1 printed `security-quality: PASS (32 changed files, 1 security scope(s))`. Before the evidence file existed the same command printed `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The test runs are in "Commands and exit codes".
Status: PASS

Reviewer: BE position (team mode), session of 2026-12-02. Review of the BE track diff, base db529f707 (fork fab9ca600). Probes and tests ran in the test slot flamboyan_s7b_be_test, Redis 6380 index 8.

## Routes reviewed

Six routes (reject.route.ts), all under /api/app/warehouse/item-stock/fg/reject:

1. GET `/fg/reject` (list): `requirePerm(itemStockFgRead)`, `requirePerm(itemStockFgReject)`, route lines 69-76.
2. POST `/fg/reject` (create): `requirePerm(itemStockFgReject)`, route lines 77-84.
3. GET `/fg/reject/:slug` (detail): read and reject keys, route lines 85-92.
4. POST `/fg/reject/:slug/reverse`: `requirePerm(itemStockFgReverseReject)`, route lines 93-102.
5. POST `/fg/reject/:slug/attachments` (upload): `requirePerm(itemStockFgReject)`, route lines 103-110.
6. GET `/fg/reject/:slug/attachments/:attachment_slug/download`: read and reject keys, route lines 111-118.

The key pairs match api.md rows 40 to 45 (checked 2026-12-02). Each route has `requirePerm` as its first middleware. The module has no self-service route and no global lookup read.

## Findings

| ID | Severity | Rule | Path:line | Scenario | Fix |
|---|---|---|---|---|---|
| F1 | Medium | S11, D12, T08 | `reject.service.ts:77-103` (create pre-check), `:119`; `:203-228` (reverse pre-check) | **[Certain]** The first replay lookup runs before the pre-check. An identical request (same key, same payload) that commits in between makes the pre-check read the new stock or the new state. The loser then answers `STOCK_INSUFFICIENT` (400) or `STALE_VERSION` (409) for a request whose twin already posted. Test: `reject.replay-race.test.ts`, RED on `db529f707`: `Saldo GOOD di gudang ini 4` and `Versi dokumen sudah berubah`. No double effect. | Fixed. The pre-check runs in one RepeatableRead snapshot that starts with `findRejectReplay`. The reverse pre-check does the same. GREEN in the same test file. |
| F2 | Low | S11 | `reject.service.ts:367-371` | **[Certain]** The cap pre-check of the upload runs before the replay lookup of the snapshot. At 30 files, an identical upload that committed in between answers `DOCUMENT_LIMIT_REACHED` (400). Test: `reject.replay-race.test.ts` (attachment case), RED: `Maksimal 30 lampiran per dokumen`. | Fixed. The second replay lookup runs before the cap pre-check. The winner's object stays; the loser puts no object. |
| F3 | Low | D05, S22 | `reject-read.shared.ts:21-30` | **[Certain]** Prisma does not escape `%` and `_` in `contains` (probe in the test). A search of `%` returned 2 of 2 rows, `_` returned 2 of 2. No data leaves the list (the FG list is open to the read key), but the search is wrong. Test: `reject.search-escape.test.ts`, RED: `Expected: 0 Received: 2`. | Fixed. The search text goes through `escapeLike` (`lib/sql-like.ts`). A lone backslash answers an empty page (the test passes on both versions). |
| F4 | Low | S26, L139 | `reject.controller.ts:48-51` | **[Certain]** The create log line writes the SKU and the Warehouse slug as read. A SKU with a line break (set by a user with the item key) reaches the activity text. Test: `reject.log-text.test.ts`, RED: the description holds `irj-fg-a\ninjeksi`. | Fixed. Both values pass `withoutControlChars`. The reverse and upload log lines use server values or stripped text already (see Checked). |
| I1 | Info | S11 | `reject.service.ts:364`, `reject-attachment.shared.ts:59-74` | The attachment replay scope is the document and the key, not the actor. api.md rows 208 to 209 set this scope: `(document_id, idempotency_key)`. A second actor with the same key and the same content hash receives the first attachment with `uploaded_by`. The key is a random UUID chosen by the first actor. | None. The contract sets the scope. The risk needs the first actor's key. |
| I2 | Info | S19, E04 | `reject.service.ts:414-415` | The warn log of a failed orphan delete holds the storage key. The key is `item-stock/reject/<document id>/<random UUID>.<ext>` in a private bucket. A presigned link needs the server credentials. The key is the only trace of the object for a manual cleanup. | None. The key carries no secret and no file name. |
| I3 | Info | S22, API4 | `reject.service.ts:352` | `file.arrayBuffer()` reads the whole upload (at most 50 MiB) before the checks. The body limit and the budget of 10 uploads per minute per account bound it. | None. |
| I4 | Info | S14 | `reject.route.ts:93-102` | No rule stops the actor who created a reject from reversing it. api.md sets no separation of duties for this document. The reverse key is the only gate. | None. A product decision for ARC. |

## Checklist

Each line gives the file and line, and the result.

- **S05 (scope, IDOR).** List, detail, reverse, upload, and download read FG documents by slug and `item_type: "FG"` (`reject.service.ts:350`, `:336`, `:208-209`, `:420-428`). A foreign or other-type slug answers 404. Pass.
- **S06 (body, length, range).** `bodyLimit` 16 KB on create and reverse (`reject.route.ts:56-59`, `:81`, `:98`). Upload `bodyLimit` 51 MiB (`:63-66`, `:107`). Strict schemas and `max` on every string (`reject.schema.ts`, `reject-attachment.schema.ts`). Pass.
- **S11 (idempotency).** Create scope `ITEM_STOCK_REJECT:<actor id>` (`reject-write.shared.ts:12`), reverse scope `ITEM_STOCK_REVERSE:<actor id>` (`:19`), hash with the payload (`:15-23`). Same key and other hash answer 409 (`reject-write.shared.ts:54-56`, `reject-attachment.shared.ts:70-72`). Attachment scope per document (I1). F1 and F2 fixed. Pass after the fix.
- **S13 (posted records).** The movements have no update or delete path. The reverse changes only the document status and version in one guarded `updateMany` (`reject.service.ts:288-291`, `where: { id, version, status: "POSTED" }`). Pass.
- **S15 (rate limits).** Reads 60 per minute (`reject.route.ts:33-39`), reject and reverse 30 per minute (`:40-46`), upload 10 per minute (`:47-53`). The limiter keys on the account (`middleware/rate.limit.ts:36-59`). Pass.
- **S19 (uploads).** Magic bytes and size before S3: `assertDocumentFile` (`reject.service.ts:367`). Random key `generateKey` with `randomUUID` (`lib/s3.ts:13-16`, `reject.service.ts:374`), no file name in the key. The response has no `file_key` (`reject-attachment.shared.ts:15-23`, `reject-read.shared.ts:117-130`). Download uses a presigned URL with `filename*=UTF-8''` (`reject.service.ts:427-428`). Pass.
- **S22 (bounds).** `take` max 100 (`reject.schema.ts`, `QueryItemStockRejectSchema`). `withListWindow` caps the window at 10,000 rows (`packages/shared/src/lib/boundary.ts:101-106`). The search is at most 100 characters. The transaction timeouts are 30 s (`ITEM_STOCK_READ_TX`, `WRITE_TX`); the request timeout is 60 s (`src/app.ts`, unchanged). Pass.
- **AB23 (upload limit order).** Order: `requirePerm`, limiter (`reject.route.ts:106`), `bodyLimit` (`:107`), `validate("param")` (`:108`), handler. Limit 51 MiB (`:63-66`). Type by magic bytes, cap 30 (`reject-attachment.shared.ts:78-83`, `ITEM_STOCK_REJECT_ATTACHMENT_MAX_COUNT`). The limiter comes before `bodyLimit`. Pass.
- **S3 cleanup.** The object is put before the transaction (`reject.service.ts:375`). The catch deletes it on any error (`:407-409`). A replay under the lock deletes the own object (`:405`). A replay before the put puts nothing. Pass.
- **Storage key in a response or log.** Not in any response (see S19). In the logs: I2 (info). Pass with the reason.
- **Log injection (S26, L139).** Reason, title, and SKU and slug in the create line are stripped (`reject.controller.ts:48-51`, `:84`, `:60`). The reverse and upload log lines carry `slug` from the path. Each slug names a stored `icd-`/`isda-` row, so it is server text. F4 fixed.
- **Raw SQL.** Two tagged templates with `FOR UPDATE` (`reject.service.ts:239`, `:380`). No `Unsafe` call in the diff. The ledger uses `Prisma.join` in tagged templates (`item-stock-ledger.ts`). Pass.
- **Sort whitelist (D05).** `z.enum(ITEM_STOCK_REJECT_SORT_KEYS)` and a fixed map to columns (`reject-read.shared.ts:11-15`, `:35-42`). Pass.
- **Search.** `contains` with `mode: insensitive`, now escaped (F3 fixed, `reject-read.shared.ts:21-30`). Pass after the fix.
- **Lock order (N3).** Create: Warehouse `FOR SHARE`, then item `FOR UPDATE` (`reject.service.ts:129-130`, ledger `lockItemStockWarehouse`, `lockItemStockItems`). Reverse: document `FOR UPDATE` (`:239`), then Warehouse, then item (`:242-243`). Upload: document `FOR UPDATE` (`:380`). Pass.
- **Read snapshot (L389).** List (`:319`, `:329`), detail (`:335`, `:339`), reverse pre-check (`:205`, `:228`), create pre-check (`:84`, `:103`), read after commit (`:185`). All use `beginItemStockRead` with `ITEM_STOCK_READ_TX` (RepeatableRead). F1 fixed. Pass.
- **Count and N+1.** The list uses one count and one page in the same snapshot (`:319-327`). No `await` in a row loop. Pass.
- **Error leakage.** Errors are `AppError` subclasses with fixed Indonesian texts. `resolveConcurrent` maps only Prisma unique errors (`:287-297`). Pass.
- **BR30.** `git diff --stat fab9ca600..HEAD -- apps/api/src/modules/application/inventory apps/api/src/lib/stock-ledger.ts` prints nothing (exit 0). Pass.

## Coverage (owasp.md)

- Idempotency: found, F1 and F2 (fixed). Scope per actor for create and reverse; per document for attachments (I1).
- Race conditions: found, F1 (fixed). Lock order N3 holds (see Checklist). Tests: `reject.race.test.ts`, `reject.reverse.race.test.ts`, `reject.replay-race.test.ts`, `attachment.race.test.ts`.
- N+1: not found. One count and one page; no `await` in a loop.
- A01 Broken Access Control: not found. Six routes with `requirePerm` first.
- A02 Security Misconfiguration: not found. Body limits before parse; limiter before the upload body limit.
- A03 Supply Chain: n/a. No dependency changed.
- A04 Cryptographic Failures: n/a. No secret, token, or credential.
- A05 Injection: found, F3 (wildcard meaning, not injection). Raw SQL is tagged.
- A06 Insecure Design: not found. The server sets the number, the date, the actor, and the status.
- A07 Authentication Failures: n/a. No auth path changed.
- A08 Software or Data Integrity Failures: not found. No update or delete on movements; the reverse guard is conditional.
- A09 Logging and Alerting: found, F4 (fixed); I2 (info).
- A10 Exceptional Conditions: not found. Errors map to fixed texts.
- API1 BOLA: not found. Warehouse-wide scope by design (api.md).
- API2 Broken Authentication: n/a.
- API3 Property Level: not found. Strict schemas; mapped DTOs; no `file_key`.
- API4 Unrestricted Resource Consumption: not found. Bounds in S22; I3 (info).
- API5 Function Level: not found. One key per route.
- API6 Sensitive Business Flows: not found. Per-route budgets.
- API7 SSRF: n/a. No outbound call.
- API8 Security Misconfiguration: not found. See A02.
- API9 Inventory: not found. The six routes match api.md rows 40 to 45. No debug route.
- API10 Unsafe Consumption: n/a. No third-party response.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET `/fg/reject` | n/a | n/a | ok (403 without the read or reject key) | n/a | n/a | n/a | search escaped (F3 fixed) |
| POST `/fg/reject` | ok (server sets GOOD→REJECT, number, date, actor) | ok after F1 fix (one effect, first answer) | ok (403) | ok (404 for an other-type or missing item or Warehouse) | ok (qty FG positive integer ≤ 1e9, `reject.schema.ts`) | n/a | n/a |
| GET `/fg/reject/:slug` | n/a | n/a | ok (403) | ok (404, `STOCK_DOCUMENT_NOT_FOUND`) | n/a | n/a | n/a |
| POST `/fg/reject/:slug/reverse` | ok (version and status checked, D12) | ok after F1 fix | ok (403) | ok (404) | n/a | ok (REVERSED guard; reversal only) | n/a |
| POST `/fg/reject/:slug/attachments` | ok (server sets key, size, type) | ok after F2 fix | ok (403) | ok (404) | ok (cap 30, under lock) | n/a | ok (magic bytes, 413, 400) |
| GET `/fg/reject/:slug/attachments/:attachment_slug/download` | n/a | n/a | ok (403) | ok (404) | n/a | n/a | ok (presigned, RFC 5987 name) |

## Notes (a) and (b)

**(a) Does Prisma escape `%` and `_` in `contains`? [Certain], no.** Test `reject.search-escape.test.ts` ran on the test database (flamboyan_s7b_be_test) before the fix. A search of `%` matched 2 of 2 FG documents. A search of `_` matched 2 of 2. The search of a lone backslash did not fail. Prisma 7 (client 7.9.1) binds the text but adds no escape. The fix escapes the text with `escapeLike` (`lib/sql-like.ts`), which the other modules already use for raw SQL. After the fix all four search cases pass (8 tests in the three new files: green). Other modules that pass raw search text to `contains` (forecast settings, outlet, warehouse integration) have the same gap. They are outside this diff and I did not change them.

**(b) Can a commit between the create pre-check reads give a wrong answer? [Certain], yes, for an identical retry; no, for a different request.**

Reasoning. The create pre-check reads the item, the Warehouse, and the GOOD balance in three statements. It takes no lock. Each refusal is a fact that held at its own read. The request is refused at a moment inside its own interval, so a refusal stays valid for a different key. The posting under the locks checks again (`applyDeltas`, `assertLiveTargets`, `lockItemStockItems`), so a pass never posts on stale state. The pre-check reads split across snapshots therefore cannot post a wrong result. They can only refuse with an error that was true at its read.

The wrong answer comes from another gap. The replay lookup ran before the pre-check, and the pre-check did not look again. An identical request that committed in between made the balance smaller. The pre-check then refused the retry with `STOCK_INSUFFICIENT` (test `create: an identical reject ...`, RED on `db529f707`). The reverse pre-check had the same gap (`STALE_VERSION`). So the fix is the replay lookup inside the snapshot, not one snapshot for the item, Warehouse, and balance. The one snapshot alone would not have fixed it: the replay lookup had to move inside the snapshot as well.

**Cap of attachments.** The cap pre-check of the upload had the same gap at 30 files (F2, fixed).

## Remediation

1. **F1 (fixed).** Create: `precheck` (`reject.service.ts:77-103`) runs inside `prisma.$transaction(..., ITEM_STOCK_READ_TX)`. It calls `beginItemStockRead`, then `findRejectReplay`, then the item, Warehouse, and balance checks. Reverse: the pre-check transaction (`:203-228`) calls `findRejectReplay` after `beginItemStockRead`. The caller returns the replay with `replayed: true`. Test-first: `reject.replay-race.test.ts`, two cases, RED then GREEN.
2. **F2 (fixed).** `uploadAttachment` (`reject.service.ts:369-371`) repeats `findRejectAttachmentReplay` before `assertRejectAttachmentCap`. Test-first: the attachment case of `reject.replay-race.test.ts`, RED (`Maksimal 30 lampiran`), then GREEN.
3. **F3 (fixed).** `rejectListWhere` (`reject-read.shared.ts:21-30`) escapes the search with `escapeLike`. Test-first: `reject.search-escape.test.ts`, RED (`Received: 2`), then GREEN.
4. **F4 (fixed).** `createRejectHandler` (`reject.controller.ts:48-51`) strips control characters from the SKU and the Warehouse slug with `withoutControlChars`. Test-first: `reject.log-text.test.ts`, RED (the line break in the description), then GREEN.
5. **I1 to I4 (no action).** Reasons in the Findings table. I4 goes to ARC as a product question.

## Commands and exit codes

Run from the worktree root. Test slot `flamboyan_s7b_be_test`, Redis 6380 index 8.

1. `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/reject/reject.search-escape.test.ts src/test/warehouse/item-stock/reject/reject.replay-race.test.ts src/test/warehouse/item-stock/reject/reject.log-text.test.ts`, before the fix: exit 1 (2 pass, 6 fail; the failures are F1 create, F1 reverse, F2, F3 `%`, F3 `_`, F4).
2. The same command after the fix: exit 0 (8 pass, 0 fail, 3 files).
3. `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/reject/` after the fix: exit 0 (130 pass, 0 fail, 20 files).
4. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0 (`tsc --noEmit`, no error).
5. `git diff --stat fab9ca600..HEAD -- apps/api/src/modules/application/inventory apps/api/src/lib/stock-ledger.ts`: empty (BR30 holds).
6. `bun run check:security -- --base fab9ca600 --head HEAD`: exit 0, `security-quality: PASS (32 changed files, 1 security scope(s))`, on commit 544e7fdf1. Before the evidence file: exit 1 (`0 finding(s), 1 evidence error(s)`).

Commits: `640bbe5e8` (fix, with the three test files), then `544e7fdf1` (`docs(reviews): item stock fg reject be security (S7b T14)`, this file).
