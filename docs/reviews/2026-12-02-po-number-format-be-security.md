# Security review: po-number-format, BE track

Skill: backend-security-review
Scope: apps/api and packages/shared (diff 950ab91f8..HEAD: contract lock e42831ab0, T7 209f820c6, T8 dd78a5fbb, T9 fixes; T16 48ce518c8 in the Post-merge section)
Date: 2026-12-02
Plan: docs/plans/2026-12-02-po-number-format.md, task T9 (track be)
Launch: continuation. The accepted fixes are applied and committed (02ab048e7, 7f19d3013).

Summary: 0 High, 0 Medium, 2 Low, 3 Info. No High or Medium finding exists. Every finding has a disposition.

Routes reviewed (module `purchase/po`, the routes whose code or response this diff changes):
`PATCH /api/app/purchase/po/:slug/amend` (amend.route.ts:15), `POST /:slug/submit`, `POST /:slug/approve`,
`POST /:slug/request-correction`, `GET /:slug/approval-preview` (approval.route.ts:19-22), `GET /:slug` and
`GET /` (po.route.ts, detail and list), and the read-only integration lookups `GET /api/integration/v1/purchase-orders`
and `/{po_number}` (code unchanged; AC18 and AC37 read the new and old numbers). No route registration changed in
this diff; BSEC001 of `check:security` scans every route of the module.

Business rules: README BR1-BR8 and BR16 map to the T7 tests (po.number-format.test.ts, po.approval.test.ts,
env.test.ts), BR9-BR15 and BR17 to the T8 tests (amend.number.test.ts, amend.number.routes.test.ts,
amend.replay.routes.test.ts, po.number-locks.test.ts, po.detail-number.test.ts, integration purchase-order.routes.test.ts).
Abuse cases AB1-AB13: AB1 (amend.number.test.ts:517, po.number-format AC49, AC70), AB2 (po.number-format.test.ts:382),
AB3 (po.number-locks.test.ts:197, :209), AB4 (amend.number.routes.test.ts:456), AB5 (:154), AB6 (:198), AB7 (:167),
AB8 (AC32, AC42 route tests), AB9 (amend.replay.routes.test.ts AC44, AC45, AC64, AC67), AB10 (po.number-locks.test.ts:228),
AB11 and the SQL side of AB4 (T4 migration test po-number-format.migration.test.ts), AB12 (:297), AB13 (:307). No rule lacks a test.

Findings:

- **SEC-01 (Info, S11, H06).** `packages/shared/src/purchase/po/amend/amend.schema.ts` (`idempotency_key` optional);
  `apps/api/src/modules/application/purchase/internal/purchase-request-replay.shared.ts:70-72` (no key, no replay).
  - Scenario: until T16 the amend request accepts no `idempotency_key`. Such a request has no replay. A resend after a
    lost answer still cannot apply twice: the version check (`amend.service.ts:120`) and the conditional update with
    the count check (`:430-443`) answer 409 `STALE_PURCHASE_ORDER_VERSION`.
  - Disposition: accepted, planned. T16 makes the key required (plan L212, L246, N6). Every in-repo amend caller sends a
    key since T8 (N6). Tests: AC27 parallel stale (amend.number.routes.test.ts:472), the keyed replay tests AC44-AC67.

- **SEC-02 (Low, A06/API6, S15, T11).** `amend.service.ts:57-89` (number step), `purchase-order-number.shared.ts:65-90` (allocation).
  - Scenario: a holder of the category amend key can consume the values of a series: every date move or manual value
    keeps the old number as a retired number, and a retired number holds its value forever (BR5, BR14). About 999
    changes can fill one `POI`/`POL` day or one fragrance year. Other POs of that series then get 409
    `PURCHASE_ORDER_NUMBER_EXHAUSTED`.
  - Disposition: accepted by design. README AB1 ("Number squatting") names this outcome: the change is saved, the
    automatic sequence does not move, and the history names the actor and the reason. The outcome is a bounded 409
    with a fixed message and no data change. The amend needs the category amend key (`amend.route.ts:15`,
    `amend.service.ts:104`). Every change writes an `AMENDED` row with the actor and the reason (`amend.service.ts:486`)
    and an activity log (`:534`). The amend is not on the S15 rate-limit list (login, refresh, integration, export,
    message). A POI/POL user can still pick another PO date. Tests: amend.number.test.ts:517 (AB1), po.number-format
    AC49, AC70, AC74, amend.number.routes AC56.

- **SEC-03 (Low, D14).** `purchase-order.shared.ts:695-710` and `purchase-order-number.shared.ts:65-73` (T8 follow-up (a)).
  - Scenario: the automatic allocation and the number step of the amend each had their own copy of the two statements
    that create and lock the sequence row. A later change to one copy could break the documented lock (data.md → Locks).
  - Disposition: fixed in 02ab048e7. `lockPurchaseOrderNumberSequence` returns `last_value`, and
    `allocatePurchaseOrderNumber` calls it. The number file keeps its existing import direction, so check:arch shows
    no new cycle. Test-first was not required by the disposition; the lock tests stayed green (see Re-review).

- **SEC-04 (Info, A10, E04).** No route test asserted the whole error body of the new codes.
  - Scenario: a later change could put a trigger message (`Nomor PO sudah dipakai: <number>`), a constraint name, or a
    stack into a 4xx body without a failing test.
  - Disposition: fixed in 7f19d3013 with amend.number.routes.test.ts:422. It checks the exact envelope keys of 409
    `PURCHASE_ORDER_NUMBER_TAKEN`, 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED`, 409 `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, and the
    N4 400, and that no SQL text, table, constraint, trigger, Prisma code, or stack appears. The test passed on the
    existing code, so it was break-proved: a temporary leak in the 409 TAKEN message made it fail; the code was restored.
    Unmapped errors (for example the series guard `check_violation` on an identity change, reachable only by direct
    SQL) render the generic 500 body (`apps/api/src/middleware/error.handler.ts`), and the stack goes only to the server
    log outside production.

- **SEC-05 (Info, A01, S20).** `amend.route.ts:15` has no `forbidActAs`; approve and submit have it (`approval.route.ts:19-21`).
  - Scenario: an act-as session can amend, so its replay scope (`purchase-request-replay.shared.ts:72`) uses the account
    it acts as. Two sessions that act as one account share that scope.
  - Disposition: no change; outside this diff. The amend route had no `forbidActAs` before this branch, and act-as
    blocks only decision and sign-off routes. A replay needs the same 122-bit random key and returns only a PO detail
    that the acted-as account may amend. The activity log names the real actor (`auditIdentityOf`, `amend.service.ts:534`).

Remediation: SEC-03 fixed in 02ab048e7 (one sequence-lock function). SEC-04 fixed in 7f19d3013 (error-body route test,
break-proved). SEC-01, SEC-02, and SEC-05 are accepted with the evidence above; none needs a code change in T9.

Re-review: after the fixes, one run of the T7 and T8 Verification files plus the N6 files (28 files, bun run --cwd
apps/api test ...): 789 pass, 0 fail, exit 0. NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck:
exit 0. bun run --cwd apps/api check:conventions: 0 error, 0 warn, exit 0. bun run --cwd apps/api check:arch: 74 pass,
exit 0. bun run check:security -- --base 950ab91f8 --head HEAD on 487b93dc2 (this file committed): exit 0,
`security-quality: PASS (48 changed files, 1 security scope(s))`.
CODE be r1 BC-1 (integrity, D12, BR9-BR12, BR15): the amend now reads `po_date` and `expected_delivery_date` as their
UTC day (`amend.service.ts:27-31`, `:128`, `:342`), so a timestamp on the stored day no longer renumbers the PO, rejects
AUTOMATIC, or triggers the change block; tests amend.number.test.ts `BC-1` (5 cases, red before the fix). Approve and
submit read no request date; they use the locked `po_date`.

### Checks (task T9 list)

- Idempotency (S11): the scope is `po:<po id>:amend:<actor id>` (`purchase-request-replay.shared.ts:72`); the hash
  covers every other field with sorted keys. The lookup runs after the PO lock and the category key check
  (`amend.service.ts:103-107`), before every state rule (L232). Another body with the key gives 409
  `IDEMPOTENCY_CONFLICT` (`purchase-request-replay.shared.ts:86`). The replay row is written in the amend transaction
  with the unique (`idempotency_scope`, `idempotency_key`) (`:91`, `amend.service.ts:536`). Another actor gets a new
  command, so no response of another actor leaks. Tests: AC44 (amend.replay.routes.test.ts:73), AC45 (:90), AC64
  (:103), AC67 (:115).
- Races (D12-D14, T07): the allocation locks the sequence row (`purchase-order.shared.ts:695-710`), searches as a new
  statement, and moves `last_value` (`purchase-order-number.shared.ts:73-90`). A manual value locks the same row, then
  checks the held value under it (`amend.service.ts:65-67`). The guard triggers lock the owner PO row `FOR KEY SHARE`
  before their advisory locks (migration.sql:103-105, :144-146) and refuse a held value with 23505, which maps to a
  fixed 409 (`amend.service.ts:447`, `approval.service.ts:84`). D14: the amend number step runs after the WO, RM, and
  supplier-material locks (`amend.service.ts:342`); AB10 proves no deadlock. Tests: AB2 (po.number-format.test.ts:382),
  N3 (po.approval.test.ts:234), AB3 both orders (po.number-locks.test.ts:197, :209), AB10 (:228), AB12 (:297), AB13
  (:307), BR5 and BR14 parallel amends (amend.number.test.ts:529, :542), two parallel amends of one PO (AC27,
  amend.number.routes.test.ts:472), AB4 (:456).
- N+1 (D09): the detail builds `number_series` from the supplier it already loaded (`po.service.ts:349`); the list rows
  carry none. Tests: po.detail-number.test.ts:287 (one line and three lines run the same query count; one query on
  `suppliers`, measured before `number_series` existed) and :276 (list rows). The allocation search is one bounded
  query over at most 999 values with the (`series_key`, `series_value`) index; the held check is one query.
- Scope and IDOR: the amend needs the amend key of the PO category (`amend.route.ts:15`, `amend.service.ts:104`); a
  slug that does not exist is 404 (`lockPurchaseOrder`). Tests: 401 (amend.number.routes.test.ts:136), 403 without the
  amend key (:145), 403 for the import key on a fragrance PO (AB5, :154), AC67 per-actor scope. Approve and submit keep
  their 401 and 403 tests (po.decision.routes.test.ts:129, :133, :185, :282, :286, :339, :413); the detail keeps its
  401 and 403 tests (po.routes.test.ts:212-230, :264).
- Mass assignment (S10, API3): a root `po_number` is refused with 400 on `po_number` before any read or write until T16
  (`amend.service.ts:99-101`); `po_number_change` is a strict discriminated union (T4 shared schema). The server builds
  every number from the PO prefix, the PO date, and the 3 digits. Tests: amend.number.test.ts:489 (no partial save),
  amend.number.routes.test.ts:167, :198.
- Env input (S04, S07): `PURCHASE_FRAGRANCE_PO_PREFIX` is empty or 3 uppercase letters other than `POI` and `POL`
  (`apps/api/src/config/env.ts:12-19`, `:115`); another value stops the start (env.test.ts:64-95, AC14). The startup
  error names the variable and the rule, not the value. Empty means 409 `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` with a fixed
  message (`purchase-order-number.shared.ts:36`). No error message or log carries the configured value; the prefix
  appears only inside PO numbers, which are business data. `.env.example` has an empty placeholder. Tests:
  po.number-format.test.ts:371, :474, :508; amend.number.routes AC50.
- Error leakage (E04, A10): the new codes are `ConflictError` with fixed messages (`purchase-order-number.shared.ts:36-53`,
  `purchase-order.shared.ts:733`). Test: amend.number.routes.test.ts:422 (SEC-04).
- Audit (S02): the amend writes its activity log with `logActivityForTransaction` inside the transaction
  (`amend.service.ts:534`); the description carries the old and the new number (`:522`); the controller logs only as a
  fallback and never on a replay (`amend.controller.ts:18`). Tests: amend.number.test.ts:504, amend.number.routes.test.ts:248,
  AC44 (one log after a replay).

### Coverage (owasp.md)
- Idempotency: not found. Checked the amend key scope, hash, lookup order, conflict, parallel replay, and per-actor
  scope (tests above). Approve and submit keep the required key of the route (`approval.route.ts:16-17`). SEC-01 records
  the planned interim (optional key until T16).
- Race conditions: not found. Sequence row lock, held check under the lock, guard triggers with owner-row-first locks,
  D14 order, held-lock tests AB2, AB3, AB10, AB12, AB13, N3, and parallel tests.
- N+1: not found. Hand review of the number step, the allocation, the held check, and the detail; query-count test
  po.detail-number.test.ts:287 (T09 helper missing; a test-local Prisma client with query events counts the statements).
- A01 Access control / API1 / API5 / API7: not found. No route registration changed; amend, approve, submit, and detail
  keep their keys and 401/403 tests; per-actor replay scope; no outbound URL. SEC-05 (act-as on amend) is pre-existing.
  Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. One new env value, validated at start, placeholder in `.env.example`; CORS,
  `secureHeaders`, and body limits unchanged.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No secret, token, or credential is added or read.
- A05 Injection: not found. Every new raw query is a `Prisma.sql` tagged template (BSEC003); no user text reaches a log
  message string or a header; the activity description carries server-built values only.
- A06 Insecure design / API6: found SEC-02 (Low, accepted by design, AB1). Abuse-case walk below.
- A07 Authentication / API2: n/a. No authentication path changed.
- A08 Data integrity: not found. Activity log in the transaction; `AMENDED` change rows; retired numbers kept by the
  registry; the delete guard refuses a direct delete of a registry row while its PO exists.
- A09 Logging and alerting: not found. The amend log names the real actor (`auditIdentityOf`); no secret in a log.
  Alerting has no rule (report only).
- A10 Exceptional conditions: found SEC-04 (Info, fixed with a test). `AppError` subclasses only; unmapped errors give
  the generic 500 body.
- API3 Object properties: not found. Root `po_number` refused; strict `po_number_change`; `number_series` is
  response-only and derived on the server.
- API4 Resource consumption: not found. The allocation search is bounded to 999 values; the amend transaction keeps the
  default interactive timeout under the 60 s request timeout; request strings and arrays keep their caps.
- API9 Inventory: not found. No new route; the integration v1 shape is unchanged.
- API10 Third-party APIs: n/a. No outbound call.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH /:slug/amend (number change) | ok: root `po_number` 400, prefix or full number in `po_number_change` 400, server builds the number (S10) | ok: key replay, 409 conflict, parallel one effect, stale 409 without a key (S11, D12) | ok: 403 without the amend key, 403 other category (S01, S05) | ok: per-actor scope, 404 unknown slug | ok: sequence 001-999 only (400), `last_value` CHECK 0-999 | ok: change block 422 for receipt, QC incoming, and status (BR15, S13) | n/a |
| POST /:slug/approve | ok: no number in the body | ok: required key, replay tests (T7 AC57) | ok: 403 without key, SoD 403 (AC48) | ok | n/a | ok: status 409 | n/a |
| POST /:slug/submit (approval off) | ok | ok: required key, replay tests (AC58) | ok: 403 without publish (AC47) | ok | n/a | ok: status 409 | n/a |
| GET /:slug (number_series) | n/a | n/a | ok: read key, 401/403 | ok | n/a | n/a | n/a |

## Post-merge (T16)

Plan task T17 (track be, self-review BE post-merge). Diff `ba6d0428b..48ce518c8` (T16 commit `48ce518c8`), on the plan
branch after the be merge (T10) and the fe merge (T15). Reviewer: the T16 builder, claude:claude-opus-5-5 (Orca
dispatch `ctx_6a00ed8fb5dd`).

Changed files: `packages/shared/src/purchase/po/amend/amend.schema.ts` (root `po_number` removed with its `touched`
check; `idempotency_key` is a required UUID), `packages/shared/src/purchase/po/po-date-rule.ts`
(`ManualPurchaseOrderNumberSchema`, `ManualPurchaseOrderNumberDTO`, `purchaseOrderNumberYyyymm` removed; `git grep`
over `apps` and `packages` found no other user), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
(the N4 interim refusal removed, nothing else), and tests: `amend.schema.test.ts`, `po-date-rule.test.ts`,
`amend.number.routes.test.ts`, `amend.number.test.ts` (the N4 service test moved to the route),
`amend.service.test.ts` and `po.service.test.ts` (the amend helpers add the key, so their body type omits it).

Routes reviewed: `PATCH /api/app/purchase/po/:slug/amend` (`amend.route.ts:15`), the only route that validates
`RequestPurchaseOrderAmendSchema`. Order unchanged: `requireAnyPerm` (amend keys of the three categories), then
`validate("param")`, then `validate("json", …, 400)`. No route registration changed. The other `purchase/po` routes do
not read the changed schema or the removed names.

Findings (T16):

- **SEC-01 closed (was Info, S11, H06).** The amend request now requires `idempotency_key` (`amend.schema.ts:55`). A
  request without it is 400 `VALIDATION_ERROR` on `idempotency_key` from the route, with no PO write, no activity log,
  and no replay row. Test: amend.number.routes.test.ts `BR17: an amend without idempotency_key is 400` (red before
  T16: 200). Shared test: amend.schema.test.ts `T16: refuses a request without idempotency_key`.
- **PM-01 (Info, S10, API3).** The root `po_number` refusal moved from the service (N4) to the route schema.
  - Scenario: a client sends a root `po_number`, alone or with another field. `.strict()` answers 400
    `VALIDATION_ERROR` with an `unrecognized_keys` issue (`keys: ["po_number"]`, `path: []`) before the controller. The
    body carries the key name only, not its value.
  - Disposition: accepted; it is the planned end state of N4 (L216, L246). The service never spreads the body into a
    write; it reads named fields only (no `...body` in `amend.service.ts`), and `amendPurchaseOrder` has one caller,
    `amend.controller.ts:16`, which passes the validated body. The 400 still comes before the replay lookup with the
    same code, so the N9 order and the web uncertain-state list do not change. Tests: amend.number.routes.test.ts
    `AC29, AB7` (alone and with `expected_delivery_date`; no PO change, no activity log; red before T16 with the N4
    service body) and the E04 envelope test (the root `po_number` 400 keeps the fixed envelope and no leak pattern).
- **PM-02 (Info, S11).** `purchase-request-replay.shared.ts:70-72`: `amendRequestKey` still returns `null` when the key
  is `undefined`.
  - Scenario: none through the API. The route and the DTO type require the key, so the branch is unreachable. A
    caller without a key would lose only the replay; the version check and the conditional update still give 409
    `STALE_PURCHASE_ORDER_VERSION`.
  - Disposition: no change in T16. The file is outside the T16 ownership row, and the branch is harmless. Mentioned as
    dead code for a later clean-up (coding guideline 6).
- **PM-03 (Info, API9).** Docs still name the removed fields: `docs/modules/purchase/po-number-edit/api.md`,
  `docs/modules/purchase/po-number-format/README.md` and `api.md`, `docs/modules/purchase/po-number-six-digits/README.md`,
  and the Postman amend description (no `idempotency_key`).
  - Disposition: hand-off to T19 (ARC records). T19 already owns the Postman body and these module docs, except
    `po-number-edit/api.md`, which is not on its file list. No code impact.

No High, Medium, or Low finding.

Re-check commands (exit codes; logs in `/tmp/po-number-format/`):

- `bun test packages/shared/src/purchase/po`: RED exit 1 (2 fail: the root `po_number` case and the missing-key case,
  323 pass); GREEN exit 0 (317 pass, 0 fail).
- `bun run --cwd packages/shared gate`: exit 0 (conventions 0 error, 0 warn; tsc; 2166 pass).
- `bun run --cwd apps/api test src/test/purchase/po/amend/amend.number.routes.test.ts`: RED exit 1 (2 fail, 25 pass).
- `bun run --cwd apps/api test src/test/purchase/po/amend/`: exit 0 (136 pass, 0 fail).
- `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`: first exit 2
  (the API type check named `amend.service.test.ts` and `po.service.test.ts`: the amend helper body type), then exit 0
  (3 of 3 tasks).
- `bun run --cwd apps/web test:logic src/test/purchase/po/`: exit 0 (69 files, 709 pass).
- `bun run --cwd apps/api check:conventions`: exit 0 (0 error, 0 warn). `bun run --cwd apps/api check:arch`: exit 0 (74 pass).
- Wider run, `bun run --cwd apps/api test src/test/purchase/po/ src/test/integration/purchase-order.routes.test.ts
  src/test/inventory/rm/supplier-currency.races.test.ts src/test/qc/incoming/incoming.coverage.test.ts` (the N6 route
  callers that the type check cannot see): exit 0 (71 files, 1119 pass, 0 fail).
- `bun run check:security -- --base 950ab91f8 --head HEAD` on `48ce518c8`: exit 0,
  `security-quality: PASS (110 changed files, 2 security scope(s))`.

### Coverage (owasp.md), T16 diff
- Idempotency: not found. The amend key is now required (SEC-01 closed); scope, hash, lookup order, and conflict are
  unchanged (`purchase-request-replay.shared.ts:70-72`); replay tests AC44, AC45, AC64, AC67 pass.
- Race conditions: not found. No lock, transaction, or write order changed; the N4 check ran before the transaction and
  held no lock. AB3, AB4, AB10, AB12, AB13, AC27 pass in the amend and wider runs.
- N+1: not found. The diff adds no query; it removes one in-memory check.
- A01 Access control / API1 / API5 / API7: not found. `requireAnyPerm` stays the first middleware; 401, 403, and AB5
  tests pass. No outbound URL. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No env, CORS, header, or body-limit change.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No secret, token, or credential.
- A05 Injection: not found. No SQL, log message, or header change.
- A06 Insecure design / API6: not found. SEC-02 (accepted, AB1) is unchanged by this diff.
- A07 Authentication / API2: n/a. No authentication path changed.
- A08 Data integrity: not found. Every amend now has one effect per key; a root number never reaches the service.
- A09 Logging and alerting: not found. An invalid body writes no activity log (tests above).
- A10 Exceptional conditions: not found. Both refusals are route `ValidationError` 400 bodies; the E04 envelope test passes.
- API3 Object properties: PM-01 (Info, accepted): the root `po_number` is an unknown key of a strict schema.
- API4 Resource consumption: not found. The schema keeps its string and array caps.
- API9 Inventory: PM-03 (Info, docs hand-off to T19). No route change.
- API10 Third-party APIs: n/a. No outbound call.

### Abuse-case walk, T16 diff
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH /:slug/amend | ok: root `po_number` 400 at the route, no write (S10, AC29) | ok: key required, 400 without it; replay and conflict unchanged (S11) | ok: 403 before validation (S01) | ok: per-actor scope, 404 unknown slug (unchanged) | n/a (no amount change) | ok: change block unchanged (S13) | n/a |

Status: PASS
