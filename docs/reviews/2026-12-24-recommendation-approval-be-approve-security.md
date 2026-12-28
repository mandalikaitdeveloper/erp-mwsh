# Security review: be-approve track of the recommendation approval (T35–T40)

Date: 2026-12-25
Branch: feature/recommendation-approval-v3-be-approve
Plan: docs/plans/2026-12-24-recommendation-approval.md (T41)
Position: BE (Orca worker, task `task_9df0d63bc35c`; this run is the `self-review BE` of be-approve)
Reviewer: claude:claude-sonnet-5-5, the model that also built the track. The Codex CODE review of T42 reads the same range.
Range: `635ad3cbfe..e8b4d9b8c8` (Fork SHA to the T40 commit)
Commits: T35 `f0e99d2178`, T36 `a9a4c0ec38`, T37 `9f390a9306`, T38 `bfc2ff5c7b`, T39 `9c2ddf6ea9`, T40 `e8b4d9b8c8`.

Scope: apps/api (purchase/po/recommendation-approval: preview and approve route, controller, service, classify, plan, write, guard, and limits files; purchase/po: createDraft and replaceDraft split into the draft core, the BR28 keep rule, the BR26 skip of the one-active-PO rule, the PO detail `recommendation_lines`; purchase/po/deleted-draft; purchase/po/approval publish; purchase/po/amend; purchase/po/suppliers merge targets; purchase/internal batched line insert and mapper), packages/shared (no change in this range)
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: the source is the source of `e8b4d9b8c8` (T40); this record adds no code.
`bun run check:security -- --base 635ad3cbfe --head HEAD` on `6909cc90ab`: exit 0, `security-quality: PASS (37 changed files, 1 security scope(s))`.
Re-review (T42, CODE review r1 fixes): the source is the source of `d6f44a6bb9`. The commit adds no route, no permission key, no migration, and no request field that the server trusts. It narrows four security points. The delete and the replace check the category permission before any allocation read or unit lock (S05, A3-R1-F4); the delete stores and logs the reason without control characters and logs the unit label without them (S26, L139, A3-R1-F5, A3-R1-F6); an unknown Projection answers 404 instead of a foreign-key 500 (A2-R1-F5); the approve, the amend, and the replace take their locks in the global order (D14, A1-R1-F1, A3-R1-F1). Findings: none. Severity count: High 0, Medium 0, Low 0.
`bun run check:security -- --base 635ad3cbfe --head HEAD` on `d6f44a6bb9`: exit 0, `security-quality: PASS (42 changed files, 1 security scope(s))`. Log: `/tmp/recommendation-revision/be-approve/T42r1-security.log`.
Re-review (T42, CODE review r2 fixes): the source is the source of `352ca6406d`. The commit adds no route, no permission key, no migration, and no request field. It changes the shared delete request schema only in the `reason` rule: it removes the Unicode control characters (`\p{Cc}`, also U+0085) and U+2028 and U+2029 before the length check, so a reason of such characters answers 400; the service and the activity log labels use the same rule (S26, L139, BR17). The approve compares the preferred supplier before the rate, so a changed supplier answers 409 `RECOMMENDATION_SUPPLIER_CHANGED` and writes nothing. Findings: none. Severity count: High 0, Medium 0, Low 0.
`bun run check:security -- --base 635ad3cbfe --head HEAD` on `352ca6406d`: exit 0, `security-quality: PASS (45 changed files, 1 security scope(s))`. Log: `/tmp/recommendation-revision/be-approve/T42r2-security.log`.
Re-review (T42, CODE review r3 low fixes): the source is the source of `fa075612fb`. The commit adds no route, permission key, migration, or request field. It moves the Unicode control character rule (`\p{Cc}`, U+2028, U+2029) into one function of `@erp/shared` (`lib/control-text.ts`), used by the delete request schema, the delete service, and the Purchase log labels, so validation and log sanitizing cannot differ (S26, L139). The other changes are tests. Findings: none. Severity count: High 0, Medium 0, Low 0.
`bun run check:security -- --base 635ad3cbfe --head HEAD` on `fa075612fb`: exit 0, `security-quality: PASS (47 changed files, 1 security scope(s))`. Log: `/tmp/recommendation-revision/be-approve/T42r3-security.log`.
Status: PASS

Status rule: PASS means no high or medium finding is open. be-approve adds two routes (preview and approve) on one existing
permission key. It adds no migration, no permission key, no job, and no request field that the server trusts.

## Routes reviewed

4 route groups, 5 routes. Each registration has `requirePerm` or `requireAnyPerm` first (BSEC001).

- `POST /api/app/purchase/po/recommendation-approval/preview`: `requirePerm("forecast:rm:approve")`, then `requireApprovalReleased` (503
  until `approval_released_at`), then `bodyLimit` (64 KiB, 413), then the shared limiter (10 per actor and minute), then
  `validate("json")` with a strict schema. A dry run: no write, no activity row.
- `POST /api/app/purchase/po/recommendation-approval/approve`: the same chain with `forbidActAs` after the permission (BR19, AC25).
  The controller writes one activity row per changed unit after the transaction, and none for a replay.
- `DELETE /api/app/purchase/po/:slug` (`deleted-draft.route.ts`): route, permission, and body schema unchanged. The service adds
  the reason rule (BR17) and the unit events; the controller adds one log row per unit.
- `GET /api/app/purchase/po/:slug`: unchanged permission. The detail adds the optional map `recommendation_lines`.
- `POST` of the PO draft create and replace, publish (approval), amend, and the merge-target search of Add To PO: no route,
  method, middleware, or permission key changed. Only the service bodies changed.

No `me/` route and no global lookup list is in scope.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Items checked in depth

- **Approve body and the server-computed fields** (`recommendation-approval.classify.shared.ts`, `.write.shared.ts`) [Certain, read and run].
  The schema is `z.strictObject`; a quantity, price, or supplier field answers 400 (AB1). The server reads the WO quantity,
  the Priority, the preferred supplier, the price row of that supplier, the currency, and the rate snapshot from the locked
  database rows. The WO approval columns, the PO number-less draft, and the `created_by` (`system@system.local`) are set by the
  server. The Manager SC stays on the APPROVER row and in the activity log (S10, Q34).
- **Idempotency and replay** (`approveRecommendationRequest`) [Certain, read and run]. The scope is the action plus the actor id
  from the token, the key is lower-cased once, and the request hash is taken from a canonical body (units sorted, ids in lower
  case). A replay returns the first stored result with no second activity row. Another payload under one key answers 409
  `IDEMPOTENCY_CONFLICT`. A 4xx stores no key row, so the retry runs again. Two parallel requests with one key, and with two
  keys, give one set of Draft POs (S11, AB2, AB13; race tests in `approve.route.test.ts`).
- **Lock order and the second classification** (`approveInTransaction`) [Certain, read and run]. The unit locks (EXCLUSIVE) and the
  supplier category lock come first, then suppliers, items, `item_suppliers`, the finalized period rows `FOR SHARE`, and the WO
  rows `FOR UPDATE` in ascending id. The first classification only finds the lock set. The second one runs after every lock and
  decides; a unit whose supplier changed between the two reads writes nothing (`SUPPLIER_CHANGED`). The stage is read under the
  lock with `computeRecommendationStates(tx)`. The unlocked preview reads through the snapshot wrapper (D12, D14, AB3, AB8).
- **Bounds** (`recommendation-approval.limits.shared.ts`, `assertBatchWorkOrderBound`) [Certain, read and run]. The body is at most
  64 KiB (413), a request holds at most 200 units (400), and a request of several units holds at most 2000 WOs, counted on the
  data read under the unit locks (422). One unit has no WO bound (A15, AC54). Every `IN` list runs in chunks of 1000 ids; the
  statement count depends on the row count only (D09, S22, AB11). The preview and the approve share one limiter namespace and
  the 429 is always `RATE_LIMIT_EXCEEDED`.
- **Separation of duties** [Certain, design decision]. One account may hold both new keys and sign both levels. RBAC is the only
  control (BR19, Q11, SOP row S14). The approve refuses act-as sessions (403 `ACT_AS_BLOCKED`).
- **Draft delete** (`deleteDraftWithUnits`) [Certain, read and run]. The shared supplier category lock comes first, then the unit
  locks from a first unlocked read of the allocations, then the PO row lock. The permission check (`delete`) and the version check
  come before any new read of units. The second allocation read runs under the unit locks; a WO outside the locked set rolls back
  with the stale error. A draft with a Recommendation line needs a reason (400, BR17); the reason is at most 500 characters in
  the shared schema and the event column is `VarChar(500)`. One `DRAFT_PO_DELETED` row per unit is written in the transaction
  (BR22). The controller strips control characters from the reason and puts the label and the slug before it (S26, L139, L652).
- **Draft replace and the BR28 keep rule** (`assertRecommendationAllocationsKept`, `withRecommendationColumns`) [Certain, read and run].
  The stored allocations are read after the PO row lock. A kept Recommendation allocation cannot be dropped or lowered, and no
  line gets a new or a raised allocation of another WO, also a legacy WO (409 `RECOMMENDATION_ALLOCATION_LOCKED`, AB9, AB14). The
  two Recommendation columns are copied from the stored row, never from the request: `validateDraftItems` maps only
  `work_order_id` and `allocated_qty`, so a client cannot set `recommendation_sign_off_id` or the Priority snapshot (S10).
- **BR26 skip of the one-active-PO rule** [Certain, read and run]. The skip applies to lines that hold a Recommendation allocation,
  decided from the stored rows and the server-built allocations, not from a request value. Other lines keep the rule in create,
  replace, and amend.
- **Add To PO merge target** (`findMergeDrafts`) [Certain, read and run]. The `NOT EXISTS` clause is a static SQL fragment in the
  tagged template; no value is interpolated. A Recommendation draft is never a merge target (BR28).
- **Publish and the PO detail** (`approval.service.ts`, `po.service.ts`) [Certain, read and run]. `PO_ALLOCATED` events and the unit
  identity of the change rows are written in the publish transaction, one batched read for all rows (D09). The detail adds one
  read of the APPROVER rows and one of the Prodev names for the whole PO. The Prodev name was already shown to purchase users by
  `prodev-source` and the candidates; the detail keeps the PO category permission of its route.
- **Raw SQL** [Certain, read]. Every new raw query is a tagged template or `Prisma.sql` with bound values (`Prisma.join` for ids,
  `unnest` for the finalized period read). No `$queryRawUnsafe`, no `Prisma.raw` with user text.
- **Transaction time** [Certain, read]. The approve runs inside `runRecommendationAction` of be-basis; its `timeout` is 60 s, the same
  as the Hono `timeout(60000)`, not longer. No outbound call runs inside a transaction (C04, D03).

## Business rules and tests (L007)

| Rule | Test |
| --- | --- |
| BR7, BR9, BR10, BR11, BR14 (classification, plan, preview) | `recommendation-approval.plan.test.ts`, `recommendation-approval.preview.test.ts`, `recommendation-approval.approve.order.test.ts` |
| BR12, S11 (key, replay, conflict) | `recommendation-approval.approve.route.test.ts` (AB2, AB13, AC16, AC16d, AC16e, race cases) |
| BR19 (act-as refused) | `recommendation-approval.approve.route.test.ts` (AC25) |
| BR20, N9 (503 guard) | `recommendation-guard.routes.test.ts`, `approve.route.test.ts` |
| BR21b (no Prodev self-approval guard) | `recommendation-approval.approve.test.ts` |
| S15, S22, AB11 (bounds, 413, 429) | `recommendation-guard.routes.test.ts`, `recommendation-approval.approve.bound.test.ts`, `approve.route.test.ts` |
| BR17, AB6 (delete reason) | `po.draft-delete-recommendation.test.ts` |
| BR22, BR25 (unit events, activity rows) | `po.draft-delete-recommendation.test.ts`, `po.publish-recommendation.test.ts`, `approve.route.test.ts` |
| BR18, BR22 (PO detail map) | `po.detail-recommendation.test.ts` |
| BR26, AC34, AC34b (BR11 skip) | `po.replace-recommendation.test.ts`, `amend.recommendation.test.ts` |
| BR28, AB9, AB14 (keep rule, merge target) | `po.replace-recommendation.test.ts`, `suppliers.recommendation.test.ts` |
| D14 (lock order of delete and replace) | `recommendation-approval.delete.lock.test.ts`, `recommendation-approval.replace.lock.test.ts` |
| AB1, AB4 (strict body, missing key) | `recommendation-approval.approve.route.test.ts` |
| AB3, AB8 (race with revise, stale approve) | `recommendation-approval.approve.order.test.ts` |

The abuse cases AB5, AB7, AB10, AB12, and AB15 belong to be-core and the writer paths; this track adds no endpoint for them.

## Coverage (owasp.md)

- Idempotency: not found. The approve stores scope, key, and hash with the first result in the transaction (S11). Delete and replace use `expected_version`, a conditional write.
- Race conditions: not found. Unit locks, the supplier category lock, and the WO row locks follow the documented order (D14); held-lock tests for delete and replace; race tests for the approve.
- N+1: not found. Every read and write is set-based and chunked at 1000 rows; no `await` in a loop over rows (the loops over chunks run ceil(rows / 1000) times).
- A01 Access control / API1 / API5: not found. Both new routes have `requirePerm` first; the approve adds `forbidActAs`. The delete keeps its category permission before the new reads.
- A02 Misconfiguration / API8: n/a. No config, CORS, header, or env change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. The request hash uses the existing helper; no secret.
- A05 Injection: not found. Tagged templates only; the new SQL fragment in `findMergeDrafts` has no interpolation.
- A06 Insecure design / API6: not found. The BR28 keep rule and the BR17 reason close the silent drop of a Recommendation allocation.
- A07 Authentication / API2: n/a. No token or session change; act-as is refused on the approve.
- A08 Data integrity: not found. The two allocation columns come from the stored row, the approve signs under the lock, and the WO update is a guarded `updateMany` with a count check.
- A09 Logging and alerting: not found. One row per changed unit; the user reason and the Projection name are stripped of control characters and come after the label (L139, L652).
- A10 Exceptional conditions: not found. A single refused unit answers its typed error inside the transaction, so nothing is written; an unexpected error rolls back all steps.
- API3 Object properties: not found. Request schemas are strict; the new response fields (`rows`, `recommendation_lines`) hold data the caller may read.
- API4 Resource consumption: not found. 64 KiB body, 200 units, 2000 WOs for several units, a per-actor limiter, and chunked reads.
- API7 SSRF: n/a. No outbound call.
- API9 Inventory: not found. The two new routes are in `docs/modules/forecast/recommendation-approval/api.md`; no debug or documentation route.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST preview | n/a: no write; strict body | n/a: read only | ok: 401, 403 | n/a: units have no owner | n/a | n/a | n/a |
| POST approve | ok: strict body, server reads every value (AB1) | ok: key, replay, race tests (AB2, AB13) | ok: 403 without `forecast:rm:approve`; act-as 403 | n/a: units have no owner | n/a: no amount in the body | ok: an approved unit reads `ALREADY_APPROVED`; a stale id or fingerprint is 409 | n/a |
| DELETE PO draft | ok: allocations read from the database | ok: `expected_version`, second call is stale | ok: category permission before the reads | ok: slug under the category check | n/a | ok: only DRAFT; a Recommendation draft needs a reason (AB6) | n/a |
| POST draft replace | ok: the two Recommendation columns come from the stored row (AB9, AB14) | ok: version check | ok: permission before the gate | n/a | ok: unchanged WO cap | ok: a kept allocation cannot drop or shrink | n/a |
| POST publish, amend, merge search | ok: no new request field | ok: unchanged | ok: unchanged | n/a | n/a | ok: events written once in the publish transaction | n/a |

## Verification

- `NODE_ENV=test bun test --serial --isolate` on the folder `src/test/purchase/po/recommendation-approval/` and the six
  Recommendation files of `purchase/po/` (amend, detail, draft delete, publish, replace, suppliers), on `e8b4d9b8c8`: exit 0,
  149 pass, 0 fail, 15 test files. Log: `/tmp/recommendation-revision/be-approve/T41-tests.log`.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` on `e8b4d9b8c8`: exit 0.
  Log: `/tmp/recommendation-revision/be-approve/T41-typecheck.log`.
- No full gate runs in T41 (plan row).

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
