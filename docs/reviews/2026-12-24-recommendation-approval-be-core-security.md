# Security review: be-core track of the recommendation approval (T24–T32)

Date: 2026-12-25
Branch: feature/recommendation-approval-v3-be-core
Plan: docs/plans/2026-12-24-recommendation-approval.md (T33)
Position: BE (Orca worker, task `task_8e8bb52109e3`; this run is the `self-review BE` of be-core)
Reviewer: claude:claude-sonnet-5-5, the model that also built T24–T32. The Codex CODE review of T34 reads the same range.
Range: `635ad3cbfe..eb099856a6` (the Fork SHA to the head of T32), plus the F1 fix `baac78fc66` (one controller line and one test)
Commits: T24–T32 (68 files, 9 production services and helpers, 18 test files). The last two commits are
`a5cb76bf26` (T32 revise and the supplier-first PO lock order) and `eb099856a6` (T32 body limit).

Scope: apps/api (forecast/recommendation: route, controller, service, read, history, bulk, submit, revise, blockers, limits; forecast/internal/sign-off/recommendation-group-move.shared.ts; forecast/rm: the WO writers, the Priority filter and fields, the below-allocated rule; forecast/discontinue/material; prodev/work-order, prodev/recommendation; item: item save, bulk plan_purchase, trash and restore, import upsert; suppliers: save, delete, restore, import upsert, Fragrance; purchase: the supplier-first PO lock; qc/incoming: the arrival PO lock)
Skill: backend-security-review
Findings: 1 found, severity Low (0 High, 0 Medium, 1 Low); disposition accepted and fixed (flow §7), none open.
1. `apps/api/src/modules/application/forecast/recommendation/recommendation.controller.ts:94` — the reject controller puts the raw `body.reason` (user text, 1–500 characters, only trimmed) into the activity log description. The log keeps line breaks, tabs, and other control characters of the user text (S26, L139). The sibling controller `forecast/discontinue/discontinue.controller.ts:31-41` strips them with `withoutControlChars` (`lib/log-text.ts`). The test at `recommendation.reject.routes.test.ts:185` checks only that the reason is in the log.
Remediation: accepted and fixed in `baac78fc66` (orchestrator disposition of F1). `rejectHandler` now logs `withoutControlChars(body.reason)` from `lib/log-text.ts`; `end_note` keeps the full reason. The other logs of the controller carry no free text: revise logs ids and a count, confirm-empty has no note field, priority and submit log enums, numbers, and validated unit keys. New route test `recommendation.reject.routes.test.ts` "S26, L139": a reason with `\n`, `\r\n`, `\t`, and DEL. RED before the fix: `Expected to contain: "reason: Qty RM-003INFO forgedterlalubesar"`, `Received: "... reason: Qty RM-003\nINFO forged\r\n\tterlalu<DEL>besar"` (1 fail). GREEN after: the reject file, 24 pass, 0 fail. API typecheck exit 0. The Unicode-wide helper of be-approve joins at the merge phase; this fix uses `withoutControlChars`, as `discontinue.controller.ts` does.
Re-review: the first scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` on `a8afefa4f0`, failed with `Evidence must contain exact Status: PASS` and 0 code findings (the status was OPEN). After the fix `baac78fc66` the source is that of `baac78fc66` (the controller line and the test only; the rest of the reviewed range is unchanged). Second scan, `bun run check:security -- --base 635ad3cbfe --head HEAD` on `a0df8c4133` (source of `baac78fc66`; this record adds no code): exit 0, `security-quality: PASS (69 changed files, 1 security scope(s))`.
Re-review: T34, the fixes of CODE review r1 (`62296d4fbf`, on top of `1c4b1e897c`). They add lock steps, refusals, and read changes to existing writers and reads; they add no route, no permission key, no migration, and no job. Checked again: every new refusal is a typed 409 or 404 (`RECOMMENDATION_LOCK_SET_CHANGED`, `RECOMMENDATION_LOCKED`, `NOT_FOUND`) before a write and rolls back the transaction; the Prodev Projection edit and delete now follow the item Trash guard of the unit (BR3); the new Projection `FOR SHARE` lock comes after the unit lock and before the item rows, with held-lock tests; a cursor must name a real unit and answers 400 before any database read; the draft PO tab and the panel PO blockers read the allocations of every approval cycle behind the same scope key as before (S05, AB10); no response, log line, or error adds data that the caller could not read before. No new finding. Scan: `bun run check:security -- --base 635ad3cbfe --head HEAD` on `62296d4fbf`: exit 0, `security-quality: PASS (73 changed files, 1 security scope(s))`. Two review findings wait for the contract owner (files outside the be-core Ownership row): C2-R1-F7 (the RM report CSV does not accept the Priority filter and column) and C3-R1-F5 (a NUL character in the reject reason passes the schema and ends in a 500 instead of a 400; an input check gap, no data exposure).
Re-review: T34 r2, the fixes of CODE review r2 (`157e2a7149`, on top of `d0d59b802a`). They add one refusal and read changes to existing code; they add no route, no permission key, no migration, and no job. Checked again: the item import now answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` before any write for an item that another writer created after the plan (it closes a path that moved WOs into a WAITING_APPROVAL unit); the panel and Sheet PO lists show one entry per PO line behind the same scope key as before (S05, AB10), and add no field; the cursor bound is the parsed unit, so a crafted key cannot widen the page of the caller's own read. No new finding. Scan: `bun run check:security -- --base 635ad3cbfe --head HEAD` on `157e2a7149`: exit 0, `security-quality: PASS (73 changed files, 1 security scope(s))`. C2-R1-F7 and C3-R1-F5 stay open for T68 (contract files).
Re-review: T34 read timeout fix (`cfecc1a9ca`, on top of `a52080d309`). The read snapshot of the four Recommendation reads has an explicit transaction timeout of 50 s and a statement timeout of 50 s, below the 60 s request timeout of the app (A10, API4: a large read no longer ends in an unhandled expired-transaction 500, and a slow read cannot run longer than the request). No route, permission key, migration, job, or response field changes. No new finding. Scan: `bun run check:security -- --base 635ad3cbfe --head HEAD` on `cfecc1a9ca`: exit 0, `security-quality: PASS (74 changed files, 1 security scope(s))`.
Re-review: T34 r3, the fixes of CODE review r3 (`670f80ef0c`, on top of `a41d5c90dd`). The statement timeout of the four Recommendation reads is now 10 s (request timeout 60 s minus transaction timeout 50 s), so no statement can hold a connection after the app answers 504 (S22, API4). The PO causes of the panel and Sheet keep one entry per PO line, with the same fields as before. The race test compares the exact `ended_at`. No route, permission key, migration, job, or response field changes. No new finding. Scan: `bun run check:security -- --base 635ad3cbfe --head HEAD` on `670f80ef0c`: exit 0, `security-quality: PASS (74 changed files, 1 security scope(s))`. C2-R1-F7 and C3-R1-F5 stay open for T68.
Re-review: T34 r4 low fixes (`0063c75b83`, on top of `f4ad77f04d`). The Recommendation read transaction has a time budget of connection wait 5 s + transaction 45 s + statement 10 s = 60 s, the request timeout of the app, so a read ends before the 504 (S22, API4). Test names claim only what they prove. No route, permission key, migration, job, or response field changes. No new finding. Scan: `bun run check:security -- --base 635ad3cbfe --head HEAD` on `0063c75b83`: exit 0, `security-quality: PASS (74 changed files, 1 security scope(s))`. C2-R1-F7 and C3-R1-F5 stay open for T68.
Re-review: ARC item, the report Priority filter and column (contract `849c148a55`, API `8b0721b200`, on top of `7c30c82c66`). The query of `POST /forecast/rm/report/csv` and `/report/print` and the query of `POST /forecast/discontinue/materials/report/csv` take the optional `priority` (enum `PRIORITY` or `NON_PRIORITY`; any other value is refused by the strict schema). The RM scope filter and the Discontinue material filter that the screen list uses apply it, so a report holds the rows of the screen filter (DS-B02) and a row with no WO matches neither value. The new report column `work_order_priority` reads the Priority of the WO of the read month and holds no data beyond the list row. A request field is added; no key is added to a strict response schema (L034). No route, permission key (the existing `forecast:rm:read` guards stay), migration, job, or response field changes. The 401 and 403 tests of the report routes still pass. No new finding. Scan: `bun run check:security -- --base 635ad3cbfe --head HEAD` on `8b0721b200`: exit 0, `security-quality: PASS (83 changed files, 1 security scope(s))`. C2-R1-F7 closes with this item; C3-R1-F5 stays open for T68.
Status: PASS

Status rule: PASS means no open finding. F1 is fixed. be-core adds eight routes under
`/api/app/forecast/recommendation`, no permission key, no migration, and no job. It adds lock steps to nine existing writers.

## Routes reviewed

8 new routes (the folder router `recommendation.route.ts`, mounted at `/recommendation` in `forecast.route.ts` before `/:item_id`),
plus every writer that the unit locks now cover.

| Route | Keys, in order (BSEC001, S01) |
| --- | --- |
| `GET unit`, `GET unit/draft-pos`, `GET unit/history` | `requireAnyPerm(forecast:rm:read, prodev:read, forecast:rm:submit, forecast:rm:approve)`, 503 guard, `validate(query)`; the service checks the key of the scope from `kind` before it looks up any unit id (S05, AB10) |
| `GET units` | `requirePerm(forecast:rm:approve)`, 503 guard, `validate(query)` |
| `PATCH work-orders/priority` | `requirePerm(forecast:rm:submit)`, 503 guard, `bodyLimit` 64 KiB, `validate(json)` strict |
| `POST submit` | `requirePerm(forecast:rm:submit)`, `forbidActAs`, 503 guard, `bodyLimit`, `validate(json)` strict |
| `POST revise` | `requirePerm(forecast:rm:submit)`, 503 guard, `bodyLimit`, `validate(json)` strict; allowed under act-as by BR19 (not a signature) |
| `POST reject`, `POST confirm-empty` | `requirePerm(forecast:rm:approve)`, `forbidActAs`, 503 guard, `bodyLimit`, `validate(json)` strict |

No `me/` route and no global lookup list is in scope. The old routes of the changed writers keep their keys: no `requirePerm`
or middleware changed in `git diff` of any `*.route.ts` except the new mount line.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`recommendation.controller.ts:94` — raw reject reason in the activity log (S26, L139).** Low. The log row is written
   with the actor email of the token, so the effect is a forged or multi-line text in the activity list, not a privilege
   gain. The full reason also stays in `recommendation_sign_offs.end_note` by design. Fixed in `baac78fc66` (see Remediation).

## Items checked in depth

- **Key order and the check order of the signed actions** (`recommendation.route.ts`, `recommendation-action-request.shared.ts`) [Certain, read and run].
  Every write route runs the key first, then the act-as refusal for the signed actions, the 503 guard, the body limit, and the
  strict validation. A holder of `forecast:rm:submit` only answers 403 on reject and confirm-empty (PJ4). The actor id comes
  from the token (`actor.id`), never from the body (S10): it is part of the idempotency scope `recommendation:<action>:<actor id>`.
- **Idempotency of the four signed writes** (S11, T08) [Certain, read and run]. Submit, revise, reject, and confirm-empty
  require a UUID `idempotency_key`. `runRecommendationAction` looks the key up before the locks and again under them, stores the
  first result in the transaction of the action, and answers 409 `IDEMPOTENCY_CONFLICT` for another hash. The request hash
  uses the canonical body: the units sorted by key, the fingerprints, the ids, and the reason. A replay writes no activity row.
- **Priority write has no `idempotency_key`** [Certain, read]. It sets a value (not a stock, money, or document post) under
  the row version check: a repeat answers 409 `STALE_RM_WORK_ORDER`, and the change row is written once per version. No finding.
- **Cross-unit Priority** (AB7, S05) [Certain, read and run]. The unit of each WO is read again after the unit locks, the item
  `FOR SHARE` locks, and the WO row locks (`assertLockedWorkOrderUnits`). A WO of another unit answers 409 and the transaction
  rolls back, so no WO changes. A WO of an item in Trash answers 404 (PZ3).
- **Lock order** (D14, T07) [Certain, read and run]. Priority: unit SHARED, items `FOR SHARE`, WO rows `FOR UPDATE`. Submit:
  `SUPPLIER_CATEGORY` shared, unit EXCLUSIVE, supplier rows, item rows, WO rows (all ascending id, chunks of 1000). Revise: unit
  EXCLUSIVE, supplier rows `FOR SHARE`, PO rows `FOR SHARE`, WO rows. Reject and confirm-empty: unit EXCLUSIVE, then the WO
  rows for confirm-empty. The group-move writers take the unit locks before any supplier or item row, then read the group and
  the months again after the item locks (409 `RECOMMENDATION_LOCK_SET_CHANGED`). Held-lock and race tests exist for each.
- **Supplier-first PO lock** (`lockPurchaseOrderSupplierFirst`, receipt reversal, QC arrival `lockPurchaseOrder`) [Certain, read and run].
  Each PO writer now locks the supplier row, then the PO row, in two statements, and checks the PO row against the locked
  supplier (three attempts, then 409). The `where` and `select` fragments are `Prisma.sql` with bound values; `Prisma.raw` holds
  the code constant `PURCHASE_ORDER_COLUMNS` only. The guards after the lock keep their order. Note (not a finding): when a draft
  PO changes supplier in the window, the retry keeps the first supplier lock and asks for the second, so two crossing retries could
  deadlock; Postgres aborts one. It needs a supplier change of a draft PO at the same instant, and the abort rolls back with no
  partial write [Likely].
- **Oversized bulk** (AB11, S22, S06) [Certain, read and run]. `bodyLimit` 64 KiB on every write route (413 `PAYLOAD_TOO_LARGE`),
  at most 200 units and 500 Priority rows by schema (400), and the 2000-WO bound of a request of several units counted under the
  unit locks (422 `RECOMMENDATION_BATCH_TOO_LARGE`). A replay returns the stored first result before the bound.
- **Raw SQL** (BSEC003, D04) [Certain, read]. No `$queryRawUnsafe` or `$executeRawUnsafe`. `Prisma.raw` appears twice: the
  table alias and column names of `unitMatch` in `recommendation.history.shared.ts` (`"s" | "e" | "c"` plus fixed column names) and
  the PO column constant. Every user value is bound; `ANY(${ids}::int[])` and `Prisma.join` are used for lists.
- **N+1** (D09) [Certain, read]. Every read runs a fixed set of statements per chunk of 1000 ids (`chunked`); the awaits in loops
  are over chunks, not rows. The reject and confirm-empty writes are one set-based statement. The history page is one count and
  one page read over a `UNION ALL` relation, plus one read each for items and account names. `withListWindow` caps `page * take`
  at 10 000 and `take` at 100 on `draft-pos` and `history`.
- **`GET units` cost** (S22) [Likely]. It reads the state of every unit of the months (at most 12 months, five units per month,
  plus the Prodev units) before it cuts the page, because the tab counts cover all pages (AC43c). The cost depends on the months
  and the number of open Projections, not on a request value beyond the 12-month bound. The route needs `forecast:rm:approve`.
- **Read exposure** (API3, S03) [Certain, read]. Responses are mapped DTOs. The unit reads show signer name, email, and a
  presigned signature URL, the PO slug, number, status, and supplier name of the unit's Draft POs. api.md → Keys documents this
  (A13): the key set of the screens, and `po_category` lets the client check the PO key before it links. No password, hash,
  token, or internal flag is in a schema. `reject_note` and `end_note` return the stored reason to a reader of the unit.
- **Below-allocated rule and the WO writers** (BR16, S12) [Certain, read and run]. The sum is `allocated_qty - cancelled_qty` in
  `Decimal`, no float. A new-flow unit refuses a quantity below it with 422 `WORK_ORDER_BELOW_ALLOCATED`; the detail names the
  field. The reset and discard of a WO with any allocation row answer 409 (AC52).
- **Item and supplier writers** (T25, T26) [Certain, read and run]. The group prediction reads without a lock and is only used to
  choose the lock set; every decision is read again under the item lock. A write whose group does not change takes no unit lock (PV1).
  The Trash and restore guards run after the item row lock; the restore ends an empty confirmation that a returning WO makes stale (BR14b).
- **Empty-confirmation recovery** (BR14b) [Certain, read and run]. `endStaleEmptyConfirmations` is a guarded update on
  `ended_at IS NULL` under the unit lock, called by the WO writers when a quantity rises above 0.

## Business rules and tests (L007)

| Rule | Test |
| --- | --- |
| BR1, BR8 (units list, tabs) | `forecast/recommendation/recommendation.units.routes.test.ts` |
| BR2, BR3 (Priority filter, Priority write), AB7 | `recommendation.priority.routes.test.ts`, `test/forecast/rm/rm-forecast.priority.test.ts`, `test/prodev/recommendation/recommendation.priority.test.ts`, `test/forecast/discontinue/material-priority.service.test.ts` |
| BR5, BR6, BR12, BR14b, BR19, BR25 (submit) | `recommendation.submit.routes.test.ts`, `recommendation.blockers.test.ts` |
| BR12, BR13, BR19, BR25, AB12, AB13 (reject) | `recommendation.reject.routes.test.ts` |
| BR12, BR14, BR14b, BR19, BR25, AB12, AB13 (confirm-empty) | `recommendation.confirm-empty.routes.test.ts` |
| BR15, BR16, BR22, AB5 (revise) | `recommendation.revise.routes.test.ts`, `recommendation.revise.races.test.ts`, `purchase/po/po.lock-order.test.ts`, `purchase/tracking/tracking.po-lock.test.ts`, `qc/incoming/incoming.po-lock-order.test.ts` |
| BR20, BR22, BR24, BR27, AB10 (unit reads, scope key) | `recommendation-guard.routes.test.ts`, `recommendation.unit.routes.test.ts`, `recommendation.draft-pos.routes.test.ts`, `recommendation.history.routes.test.ts` |
| AB11 (oversized bulk) | `recommendation.body-limit.routes.test.ts`, the 200-unit and 2000-WO cases in the reject and confirm-empty route tests |
| BR3, A14, AB15 (group move, Trash, restore, supplier writers) | `test/item/item-group-move.test.ts`, `item-import-group-move.test.ts`, `item-trash-recommendation.test.ts`, `test/suppliers/supplier-group-move.test.ts`, `supplier-group-move.routes.test.ts` |
| BR16, AC23b (below-allocated) | `test/forecast/rm/rm-forecast.work-order-guards.test.ts`, `test/prodev/work-order/work-order.guards.test.ts`, `test/forecast/discontinue/material-work-order.guards.test.ts` |
| AB1, AB2, AB3, AB4, AB6, AB8, AB9, AB14 | not in be-core: the approve, the Draft PO delete, and the PO replace belong to be-approve and be-legacy (T35–T50) |
| S26, L139 (reject reason in the log) | `recommendation.reject.routes.test.ts` ("S26, L139", added with the fix `baac78fc66`) |

## Coverage (owasp.md)

- Idempotency: not found. Four signed writes use scope + key + request hash with a unique index and a stored first result; the
  Priority write is version-guarded and sets a value (see above).
- Race conditions: not found. The documented lock order holds; held-lock and race tests cover submit, reject, confirm-empty,
  revise, the group move, and the PO lock order.
- N+1: not found. Every read is batched per chunk; no `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: not found. Every route has `requirePerm` or `requireAnyPerm` first; the scope key
  check runs before any id lookup (AB10); the signed actions refuse act-as; the actor comes from the token.
- A02 Misconfiguration / API8: n/a. No config, CORS, header, or env change.
- A03 Supply chain: n/a. No dependency change (`package.json` and `bun.lock` unchanged in the range).
- A04 Cryptography: n/a. The request hash uses the existing SHA-256 helper; no secret.
- A05 Injection: not found. Raw SQL is tagged templates or `Prisma.sql`; the two `Prisma.raw` uses are code constants.
- A06 Insecure design / API6: not found. The sensitive actions are signed, idempotent, stage-checked under an EXCLUSIVE lock,
  and the fingerprint binds a decision to the content the signer saw.
- A07 Authentication / API2: n/a. No token or session change.
- A08 Data integrity: not found. Conditional writes (`ended_at: null`, version), row-count checks, and the migration CHECKs of be-basis back the rules.
- A09 Logging and alerting: found, one low finding (control characters of the reject reason in the activity log, S26/L139), fixed in `baac78fc66`.
- A10 Exceptional conditions: not found. Refusals are typed 4xx errors before a write; a throw rolls back the transaction.
- API3 Object properties: not found. Strict request schemas (400 on an unknown field); responses are mapped DTOs.
- API4 Resource consumption: not found. Body limit, unit and row caps, the 2000-WO bound, the list window, and chunked statements.
- API9 Inventory: not found. Eight routes are listed above and in api.md; no debug or test route.
- API10 Third-party APIs: n/a. No outbound call; the presigned signature URL is built locally.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH work-orders/priority | ok: strict body; unit, item, and stage come from the database | ok: version check, one change row per version | ok: 403 without `forecast:rm:submit` | ok: a WO of another unit 409 (AB7) | ok: 1–500 rows, positive ids and versions | ok: WAITING_APPROVAL and APPROVED 409 `RECOMMENDATION_LOCKED` | n/a |
| POST submit | ok: fingerprint and lifecycle id bound; the server reads the content and the suppliers | ok: idempotency key, EXCLUSIVE lock | ok: 403; act-as 403 | ok: Projection not found 404 after the key check | n/a | ok: only DRAFT and REVISION_REQUIRED | n/a |
| POST revise | ok: APPROVER id bound; the server reads the PO side | ok: idempotency key, EXCLUSIVE lock | ok: 403 | ok: Projection not found 404 | n/a | ok: only APPROVED; open PO quantity 409 with the PO list | n/a |
| POST reject | ok: fingerprint and MAKER id bound | ok: idempotency key, guarded `ended_at IS NULL` update | ok: 403 for `forecast:rm:submit` only; act-as 403 | ok: Projection not found 404 | ok: 1–200 units, reason 1–500 | ok: only WAITING_APPROVAL | ok after `baac78fc66`: the log line strips control characters (F1) |
| POST confirm-empty | ok: lifecycle id and fingerprint bound | ok: idempotency key, EXCLUSIVE lock | ok: 403; act-as 403 | ok: Projection not found 404 | ok: 1–200 units, one month | ok: only DRAFT and REVISION_REQUIRED; NOT_EMPTY 422 | n/a |
| GET unit, draft-pos, history, units | n/a | n/a | ok: scope key before the id lookup (AB10); `units` needs approve | ok: 403 for a Projection that exists or not | ok: window cap, take 100 | n/a | n/a |
| Writers with new locks (item save, bulk plan_purchase, Trash, restore, import, supplier save, delete, restore, PO receipt reversal, QC arrival) | ok: keys unchanged | ok: unit locks, row locks, version checks | ok: keys unchanged | n/a | unchanged | ok: a locked unit answers 409 `RECOMMENDATION_LOCKED` | n/a |

## Verification

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` on `eb099856a6`: exit 0 (`/tmp/recommendation-revision/be-core/T33-typecheck.log`).
- `NODE_ENV=test bun test --serial --isolate src/test/forecast/recommendation/ src/test/purchase/po/po.lock-order.test.ts src/test/purchase/tracking/tracking.po-lock.test.ts src/test/qc/incoming/incoming.po-lock-order.test.ts` on `eb099856a6`: exit 0, 252 pass, 0 fail, 17 files (`/tmp/recommendation-revision/be-core/T33-tests.log`).
- After the F1 fix, `baac78fc66`: `NODE_ENV=test bun test --serial --isolate src/test/forecast/recommendation/recommendation.reject.routes.test.ts`: exit 0, 24 pass; API typecheck: exit 0.
- No full gate here (T33 row). The BSEC scan line is recorded under `Re-review:` after the commit.

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
