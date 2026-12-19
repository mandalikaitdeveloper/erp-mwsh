# Security review: be track of the QC supplier batch (T8–T11)

Date: 2026-12-19
Branch: feature/qc-receiving-final-decision-be
Plan: docs/plans/2026-12-19-qc-supplier-batch.md (T12)
Position: BE (security launch of the worker; the BE holder's session writes the `self-review BE` row)
Diff: `d40eb5d7b..79add1508` (T8 `2b080d843`, T9 `dcaacd620`, T10 `6f4e892d3`, T11 `79add1508`) and the contract `2650f7811` with its phase A `a96cd723f`

Scope: apps/api (qc/incoming: supplier batch command and route, the batch gate of the final decision and of `REJECT_LOT`, the batch history read; `src/lib/prisma-errors.ts`), apps/api/prisma/migrations/20261219090000_qc_lot_batch_changes, packages/shared/src/qc/incoming
Skill: backend-security-review
Findings: 2 found, 0 open. Severity count: High 0, Medium 1, Low 1. BE-SEC-01 (medium, S22, D10, L203): fixed in `9450a9e4e`. BE-SEC-02 (low, S05, BR46): closed, no defect; the replay already checks both keys.
Remediation: the orchestrator accepted both findings. The continuation fixed BE-SEC-01 test first. For BE-SEC-02, it proved the existing guard with a break run (details under each finding).
Re-review: checks of the security launch on `79add1508`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0; the T9, T10, and T11 test files (7 files) exit 0, 132 pass, 0 fail; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 74 pass); `bun run check:parity` exit 0. The continuation's checks are listed under "Continuation checks". `bun run check:security` is the orchestrator's step (O7).
Status: PASS

`Status: PASS` follows the worker spec of a security launch (L240): no 🔴 finding is open. After the continuation, no finding is open (gate protocol rule 1).

## Continuation checks

These checks ran on `9450a9e4e` (the evidence edit changes no code):

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (conventions 0 error 0 warn, arch 74 pass, tsc).
- `bun run check:parity` exit 0 (0 error, 0 warn).
- The T9, T10, and T11 test files (7 files) exit 0: 133 pass, 0 fail.
- `bun run --cwd apps/api test src/test/qc src/test/purchase/po src/test/golden src/test/forecast/rm/anchor-group` exit 0: 2782 pass, 0 fail, 155 files.

## Routes reviewed

14 routes of `qc/incoming` (`incoming.route.ts`, `incoming.decision.route.ts`). New: `PATCH /:slug/supplier-batches`. Changed in behavior: `POST /:slug/decisions` (`REJECT_LOT` gate), `POST /:slug/final-decisions` (gate), `GET /:slug` (`lots[].batch_changes`, timeline filter). Unchanged and re-checked for their first middleware: `GET /`, `POST /`, `GET /destination-warehouses`, `PATCH /:slug`, `POST /:slug/cancel`, `POST /:slug/receive`, `POST /:slug/counts`, `POST /:slug/corrections`, `GET /:slug/sampling-plans`, `GET /:slug/defect-photos/:photoSlug`. Each has `requirePerm` or `requireAnyPerm` first (BSEC001).

## 🟡 Should fix

1. **BE-SEC-01 — `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:80-85` — the history read has no SQL bound (S22, D10, L203)**
   Evidence: the schema has no `relationJoins` preview (`apps/api/prisma/schema.prisma:4`). A probe (`/tmp/qc-supplier-batch/be/nested-take-probe.test.ts`) printed the SQL of the same nested select:
   `SELECT ... FROM "qc_lot_batch_changes" WHERE "lot_id" IN (...) ORDER BY "changed_at" DESC, "id" DESC OFFSET $1`.
   The statement has no `LIMIT`. Prisma applies `take: 20` per lot in memory, after it reads every history row of every lot.
   Risk: an account with `qc:incoming:receive` and the category keys can add history rows without limit. Each change needs a new key, but A → B → A loops are valid. Then each detail read loads all rows. `storeResult` → `loadIncoming` runs the same read inside every QC write transaction of that Incoming. Those transactions hold the PO, Incoming, and lot locks longer. The answer stays at 20 rows per lot, so the tests do not see it.
   Fix: read the history in one tagged-template query bounded per lot. Use `unnest(${lotIds}::uuid[]) AS l(id) CROSS JOIN LATERAL (SELECT ... FROM qc_lot_batch_changes WHERE lot_id = l.id ORDER BY changed_at DESC, id DESC LIMIT 20)`. The index (`lot_id`, `changed_at`) serves it. Join the rows to `mapLot` by `lot_id`. A `ROW_NUMBER() OVER (PARTITION BY lot_id ...)` filter also bounds the result, but it still reads every row. Keep the N10 test "one statement reads the history of every lot". Add a RED case: the statement that reads `qc_lot_batch_changes` contains `LIMIT`, or a lot with 25 rows returns 20 rows from SQL.
   **Fixed** in `9450a9e4e` (`fix(qc): bound the batch history of each lot in SQL`). `loadBatchHistory` in `internal/incoming-read.shared.ts` reads the 20 newest rows per lot with `unnest` and `CROSS JOIN LATERAL ... LIMIT`, in one tagged template. It orders the rows by `changed_at` and then `id`, oldest first. `projectIncoming` calls it once per detail read and skips it when the Incoming has no lot. The nested `batch_changes` include is removed.
   Test: `incoming.supplier-batch-read.test.ts` → "S22, BE-SEC-01: the one history statement is bounded per lot in SQL; two lots with 25 changes each show the newest 20". RED before the fix: `expect(received).toMatch(/\bLIMIT\b/)` failed on `... ORDER BY "changed_at" DESC, "id" DESC OFFSET $3` (6 pass, 1 fail). GREEN after the fix: 7 pass, 0 fail. The N10 test ("one statement reads the history of every lot") and the tie-order test pass unchanged.

## 🟢 Low

2. **BE-SEC-02 — `apps/api/src/modules/application/qc/incoming/incoming.supplier-batch.service.ts:69` — the replay checks one category key (S05, BR46)**
   The first write checks the PO category `read` and `receive` keys (`:85-86`). `ReplayAccess` carries one action, `receive`, so `loadReplay` (`internal/incoming-lock.shared.ts:112`) checks only that key. The replay needs the same account and the same key (scope per actor).
   Risk: an account that loses only the category `read` key after its first request still gets the stored detail of that request on a replay. The detail has the PO number and item names, no price. It is the answer that the account already had.
   Fix (proposed): accept the risk, because the data is the first answer to the same account. Or let `ReplayAccess.action` take a list and pass `["read", "receive"]`, with one route case: a replay after the loss of the `read` key answers 403.
   **Closed, no defect** (no commit). The finding misread `assertPurchaseCategory` (`apps/api/src/modules/application/qc/internal/qc.shared.ts:75-80`). For any action other than `read`, it checks the category `read` key and the key of the action. So `loadReplay` with the action `receive` already checks both keys (BR46). A code change would add nothing.
   Test: `incoming.supplier-batch.routes.test.ts` → "AB21, AB19: a replay by the same account after it lost a key answers 403, not the stored answer". Its `lostCategoryRead` token has the same account and only the category `receive` key. It answers 403 through the replay path. Break run: `loadReplay` was changed to skip the `read` check when the actor holds the `receive` key. The test then failed with `[403, 200, 403]` (18 pass, 1 fail). The code was restored with `git apply -R` (19 pass, 0 fail).

## Coverage (owasp.md)

- Idempotency: not found. Scope `QC_INCOMING_SUPPLIER_BATCH` per actor, key, and hash of the path slug and each line (`lot_slug`, `expected_supplier_batch`, `supplier_batch`) go into the audit event in the transaction. The unique audit key decides a race. Replay gives the first answer with no second activity log. Each other part of the request gives 409 `IDEMPOTENCY_CONFLICT` (4 cases). Another account runs its own command (AB21).
- Race conditions: not found. Lock order Incoming → every lot of the requested items (`lockLots`, id order), a subset of PO → Incoming → lot (D14). The stale check reads under the lock (409 `STALE_VERSION`). The sibling duplicate check also runs under the locks. The unique index I12 backs it. Its raw violation (P2010) and its ORM shape (P2002) both map to 400 `QC_SUPPLIER_BATCH_DUPLICATE`. Race tests with `holdLock` in both orders against the final decision and `REJECT_LOT` check stock, version, history, and audit counts.
- N+1: not found in the command: two reads and one lock for the lots, one `updateMany`, one `UPDATE ... FROM unnest`, one `createMany`, one audit write. `statementsOf` is equal for 1 and 200 lines. The detail reads the history in one statement for every lot (equal for 1 and 30 lots). Since `9450a9e4e`, that statement has a `LIMIT` per lot (BE-SEC-01 fixed).
- A01 Access control / API1 / API5 / API7: BE-SEC-02 was reported (low) and closed as no defect. `requirePerm(qc:incoming:receive)` comes first on the new route. The service checks the category `read` and `receive` keys from the PO under the Incoming lock. A lot of another Incoming answers 404 (L045). The actor comes from `c.get("user")`. Route tests: 401 (no token, malformed Bearer), 403 for each missing key, a non-system account with exactly the keys passes. No outbound request.
- A02 Misconfiguration / API8: not found. `incomingBodyLimit` (2 MiB) runs before `validate("json")`; 413 test also for a body that is not JSON (AB22). No CORS, header, or env change.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a, no secret, token, or hash of a credential.
- A05 Injection: not found. Two raw statements, each a tagged template with bound values: the batch `UPDATE` (`::uuid[]`, `::text[]`) and, since `9450a9e4e`, the history read (`::uuid[]` and the code constant limit as a bound value). No `$queryRawUnsafe`, no `$executeRawUnsafe`, no `Prisma.raw`. The index name match in `isPrismaUniqueViolationOn` reads a driver message; it does not build SQL.
- A06 Insecure design / API6: not found. No reason is asked (BR45, user decision); the history row keeps old value, new value, account, and time. The batch is fixed once the lot has no undecided quantity (I15 trigger and service check). The decision gate I16 is a service check under the lot lock before any posting. `data.md` I16 accepts it without a database constraint. The race tests in both orders cover it.
- A07 Authentication / API2: n/a, no change to tokens or sessions.
- A08 Data integrity: not found. History rows have no update or delete path (I14 trigger). The CHECKs I13 and I17 and the index I12 hold. The migration prechecks name the rule before the DDL and change no row. The server sets `changed_by`, `changed_by_id`, and `changed_at`. No quantity, stock, or version changes.
- A09 Logging and alerting: not found. One activity log after a first save: the Incoming number, slug, and line count, no user text (L139). The audit event stores the batch values as JSON metadata. The NUL character is refused at the field.
- A10 Exceptional conditions: not found. Only the audit-key violation counts as a replay race (N6). A history slug collision and other errors propagate to the error handler. A violation of I12 at the write rolls back the clear-then-set. The tests cover the swap and the refusals with "nothing changed".
- API3 Object properties: not found. Strict objects at the top level and in each line: a quantity, box line, item, or Surat Jalan field answers 422 (AB16, 8 cases). The response adds `batch_changes` with slug, values, account email, and time only.
- API4 Resource consumption: BE-SEC-01 (medium), fixed in `9450a9e4e`. The request has at most 200 lines, a batch has at most 100 characters, and the body has at most 2 MiB.
- API9 Inventory: not found. One new route, documented in `api.md`. The Postman request is T22 (ARC).
- API10 Third-party APIs: n/a.

## ✅ Checked, no issue

- Authorization: 14 routes gated; the new route has T02 tests (401, 403 per key, the S05 category keys, 404 for another scope). No `me/` route and no global lookup list.
- SQL: no unsafe raw query; no dynamic `orderBy`; no `contains` search.
- Input: `QCSupplierBatchSchema` trims, bounds 1–100, and refuses NUL (shared); `expected_supplier_batch` is required and nullable, max 100, NUL refused; lines 1–200; duplicate `lot_slug` refused.
- Data exposure: no credential field; errors carry fixed Indonesian messages and codes, no Prisma text.
- Configuration: no secret, env, or dependency change.
- Jobs: n/a, no queue.
- Organization scope (S09): no organization boundary added.
- Business rules: BR41–BR47 each have a test in this track or are form rules of the web track. BR41: AB16 route cases. BR42: null and empty batch 422. BR43: AC53, AC54, AC59. BR44: AB17 and AC56. BR45: AC55. BR46: AB19. BR47: AC57. AB16–AB22 each have an API test (AB20 in `incoming.final-decision.test.ts` and `incoming.decision-hold.test.ts`).
- Read side: the timeline filter `OR: [{ source_type: null }, { source_type: { not: "QC_SUPPLIER_BATCH" } }]` keeps NULL events. A stored answer from before `batch_changes` still parses.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH `/incoming/:slug/supplier-batches` | ok: strict body, 422 for any other field (AB16); actor and time from the server | ok: replay, 409 on another payload, races (AB18, AB21) | ok: 403 per key (AB19); the replay checks both category keys (BE-SEC-02 closed) | ok: 404 for a lot of another Incoming; 403 for the category | ok: 1–100 characters, NUL 422, 200 lines, 413 above 2 MiB (AB22) | ok: decided or rejected lot 400 `QC_STATE_INVALID` (AB17); I15 trigger | n/a: no file; text is stored, not exported here |
| POST `/incoming/:slug/final-decisions` (gate) | ok: the batch comes from the lot, not the body | ok: unchanged idempotency; the gate runs after the replay check | ok: unchanged keys | ok | n/a | ok: 422 `QC_SUPPLIER_BATCH_REQUIRED`, no stock moves (AB20) | n/a |
| POST `/incoming/:slug/decisions` `REJECT_LOT` (gate) | ok | ok | ok | ok | n/a | ok: 422 before any posting (AB20, AC59) | n/a: photo checks unchanged |
| GET `/incoming/:slug` (history) | n/a | n/a | ok: `qc:incoming:read` and the category read key, unchanged | ok | ok: 20 rows per lot, bounded in SQL (BE-SEC-01 fixed) | n/a | n/a |

## Re-review of the CODE fix deltas (290b52900..2b41269c4)

Position: BE holder session (orchestrator), 2026-12-19. Skill: backend-security-review, applied to the deltas of the CODE review loop.

- Deltas: the contract fix `87b9ad79e` (a NUL `lot_slug` answers 422 at the line, BE1-01), the r1 fixes `6279f19e3..2e48bb01f`, and the test-only fixes `7f713ef4c` and `2b41269c4`.
- The CODE reviews r2, r3, and r4 (codex `gpt-6.3-astra`, `docs/reviews/2026-12-19-qc-supplier-batch-code-be-r{2,3,4}.md`) each gave an OWASP coverage of the delta. No round found an access-control, injection, idempotency, or resource finding; r3 marked A05 (untagged constant DDL in a test probe, D04) and A08 (the rollback proof of I12), both fixed in `2b41269c4`. r4 found none.
- Checked again here: the routes keep `requirePerm` and the category read and receive checks; the raw SQL of the service stays a tagged template with bound arrays; the history slug P2002 propagates instead of a replay (N6); I12 maps to 400 at the line; the probe triggers of the tests run only on a `_test` database and are dropped in `finally`. No new route, header, log, or env read.
- Findings of this re-review: none.

Checks on 2b41269c4: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run --cwd apps/api test src/test/qc/incoming` 574 pass, 0 fail.

## Re-review of the CODE branch r1 fix deltas (966bbac73..63d0ca3ec)

Position: BE holder session (orchestrator), 2026-12-19. Skill: backend-security-review, applied to the deltas of the CODE branch review r1.

- Deltas: `a24e5c4af` (`ParamQCIncomingSchema` refuses a NUL slug), `cc6c716d0` (AB17 test setup), `b2a350093` (the migration test binds its values with `sql`), and `63d0ca3ec` (no non-null assertion; a missing lot throws `qcNotFound`).
- A05, A10: the QC Incoming routes that validate `ParamQCIncomingSchema` (`incoming.route.ts`, `incoming.decision.route.ts` except the photo link) now refuse a decoded NUL slug with 422 before the read (BR1-S1-01). A route test covers the PATCH of the supplier batch. The refusal is a tightening; it opens no path.
- Exception, outside this change: `GET /qc/incoming/:slug/defect-photos/:photoSlug` and the PO reject follow-up photo route validate `ParamQCDefectPhotoSchema`, which uses `StockSlugSchema` without the NUL refusal. A NUL slug there can reach `findUnique`. This is recorded as a follow-up (CODE branch review r3 F2), not fixed here.
- A01: no route, `requirePerm`, or category check changed. The new `qcNotFound` branch is unreachable after `lockItemLots`; it answers 404 with the same text as the existing lot refusal and leaks no other data.
- A05: the migration test moves from interpolated values to bound `sql` values. The service SQL is unchanged.
- No new route, header, log field, env read, or queue.
- Findings of this re-review: none.

Checks on 160d5e89e (plan branch after the merges): `bun scripts/check-parity.ts --strict` 0 errors, 0 warnings; the API typecheck exit 0. The full gate runs again at branch-finish.
