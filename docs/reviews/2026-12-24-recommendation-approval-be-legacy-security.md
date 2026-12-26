# Security review: be-legacy track of the recommendation approval (T47–T49, with T50)

Date: 2026-12-25
Branch: feature/recommendation-approval-v3-be-legacy
Plan: docs/plans/2026-12-24-recommendation-approval.md (T50)
Position: BE (Orca worker, task `task_133f8b2ec0e8`; this run is the `self-review BE` of be-legacy)
Reviewer: claude:claude-sonnet-5-5, the model that also built the track. The Codex CODE review of T51 reads the same range.
Range: `635ad3cbfe..36225c0b08` (the Fork SHA of T23 to the last test commit).
Commits: T47 `3f419295b2`, T48 `ee0e59aa0d`, T49 `7671f3020d`, T49 test fix `36225c0b08`.

Scope: apps/api/src/modules/application/purchase/po/candidates/, apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts, apps/api/scripts/recommendation-legacy-backfill.ts, apps/api/package.json
Skill: backend-security-review
Findings: 1 (Low, 🟡 should fix): `apps/api/src/modules/application/purchase/po/candidates/candidates.totals.shared.ts:22` and `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:392` read the totals of the new flow with no hard `take` (S22, D10, L203). Severity count: High 0, Medium 0, Low 1.
Disposition: rejected, A19/AC49, constant statements, one period (orchestrator, 2026-12-25). The design asks for no row cap on this read (A19, AC49: totals over 501 WOs, no 500 cap). The read is scoped to one category and one period. Its statement count is constant (D09), proven by `candidates.totals.test.ts:256` (501 APPROVED WOs return 501 rows with the same number of statements as one WO). Its rows are the WOs of that one period, which the planning data bounds. Only a holder of `forecast:rm:submit` or `forecast:rm:approve` reaches it.
Remediation: none needed (finding rejected with evidence). No production code changed in T50.
Re-review: the source is the source of `36225c0b08` (no production change in T50; the evidence file is the only change after it).
Re-review: CODE review r5 fixes (T51), code at `c0aa149a64` (range `635ad3cbfe..c0aa149a64`). `bun run check:security -- --base 635ad3cbfe --head HEAD` PASS (45 changed files, 1 security scope). Changed since `c0d92c121b`: the unit query names the units of a bucket by every WO of the bucket in them, open or not (`bucketWorkOrdersSql` with `quantityLeft: false`), so a unit that spans categories stays in the read of a category whose own WOs are fully allocated; the sign-off content (`resolveUnitFlows`) still decides whether it is finished (R5-F1). The list rows keep the quantity-left filter. Two tests count statements through the pg client spy instead of `spyOn` on internal functions (R5-F2). No new route, no new permission key, no raw query without a tagged template, no dependency change. The SQL binds the bucket, the month, and the year as parameters.
Re-review: CODE review r4 fixes (T51), code at `c0d92c121b` (range `635ad3cbfe..c0d92c121b`). `bun run check:security -- --base 635ad3cbfe --head HEAD` PASS (45 changed files, 1 security scope). Changed since `59e73d6d5f`: (1) the main RM group of the category, when it has a legacy row, is a candidate unit, so its content (the sign-off rule) decides the unit box and the 403, not the candidate row filter (R4-F1); (2) the stage reader, the closing reader, and the Projection labels read the units in batches of 1000 (`UNIT_BATCH_SIZE`), so no statement binds one parameter set per unit of the category (R4-F2); (3) `classifyOpenWorkOrders` takes one options object (R4-F3). No new route, no new permission key, no raw query without a tagged template, no dependency change. The added `UNION` branch binds the bucket group, the month, and the year as parameters.
Re-review: CODE review r3 fixes (T51), code at `59e73d6d5f` (range `635ad3cbfe..59e73d6d5f`). `bun run check:security -- --base 635ad3cbfe --head HEAD` PASS (45 changed files, 1 security scope). Changed since `719bba51c2`: (1) the unit entries of the approvers read come from one unit query (`findLegacyUnitsWithOpenWorkOrders`) for the whole category and month, so the 500-row cap never hides a unit box (R3-F1); (2) the 403 of a token with only candidate keys follows that unit list, and a unit is finished by its content (`resolveUnitFlows`), so an excluded SKU never reopens it (R3-F2); (3) the stage and the closing of each unit are read once per read (R3-F3). No new route, no new permission key, no raw query without a tagged template, no dependency change. The new SQL (`SELECT DISTINCT` of the unit identity) binds the bucket, the month, and the year as parameters and takes no user text.
Re-review: CODE review r2 fixes (T51), code at `719bba51c2` (range `635ad3cbfe..719bba51c2`, contract commit `a02e874df5`). `bun run check:security -- --base 635ad3cbfe --head HEAD` PASS (43 changed files, 1 security scope). Changed since `b5cc977016`: (1) a new add-to-draft request answers 503 `RECOMMENDATION_NOT_RELEASED` after the permission check and the replay (L1-R2-F1; the sign and revoke paths wait for the be-basis owner, checkpoint); (2) the four supplier price fields are `null` (hidden), never 0 or IDR, and the shared row schema is nullable for them (L1-R2-F2, L2-R2-F2); (3) the price access is decided per row: the read key of the category opens both flows, a candidate key opens the legacy rows only (L1-R2-F3); (4) the unit rule runs in SQL before the page limit, the 403 is one `EXISTS`, and the two unit-wide id lookups use one array parameter (L1-R2-F4); (5) the backfill reads the legacy unit identities once (L2-R2-F1). No new route, no new permission key, no raw query without a tagged template, no dependency change. The SQL fragment `inLegacyUnitSql` takes no user text: the bucket group, the month, and the year are bound parameters; the SKU prefixes come from the shared constant. The Coverage lines below are updated.
Re-review: CODE review r1 fixes (T51), code at `b5cc977016` (range `635ad3cbfe..b5cc977016`). `bun run check:security -- --base 635ad3cbfe --head HEAD` PASS (32 changed files, 1 security scope). Changed since `36225c0b08`: (1) the old approve refuses 409 `STALE_RM_WORK_ORDER` for a WO that was not visible at the first read of the lock set (L1-R1-F1, no write without a unit lock); (2) the three candidate writes, the bulk approve, and the three Forecast RM writes answer 503 `RECOMMENDATION_NOT_RELEASED` after the permission check (L1-R1-F2); (3) a token without a key of the category gets `unit_price` 0, `currency` "IDR", `min_buy` and `locked_rate` null (L1-R1-F3, S05); (4) the totals read and the approvers read each run in one read-only `RepeatableRead` transaction (L1-R1-F4, F5); (5) the legacy scan has no page loop: one query for the open WOs, one batch for their units, one for the legacy keys (L1-R1-F6); (6) the backfill checks the legacy set inside its transaction and rolls back on a gap (L2-R1-F1). No new route, no new permission key, no raw query without a tagged template, no dependency change. The Coverage lines below are updated for these changes.
`bun run check:security -- --base 635ad3cbfe --head HEAD` on `c19f8a14f0`: exit 0, `security-quality: PASS (27 changed files, 1 security scope(s))`.
Status: PASS

Status rule: PASS means no high or medium finding is open. The one finding is Low and is rejected with evidence (see Disposition).

## Routes reviewed

7 routes changed or reached by the changed code. No route was added. No permission key was added.

- `GET /candidates/fragrance`, `GET /candidates/general/local`, `GET /candidates/general/import` (T47, E-route change):
  the first middleware changed from `requirePerm(<category>:read)` to `requireAnyPerm(forecast:rm:submit, forecast:rm:approve,
  <category>:candidate-approve, <category>:candidate-correction)` (BR21, R36). Still a permission middleware first (BSEC001).
  `listCandidates` refines it: a token with no forecast key and no candidate key of its own category gets 403, a token with only
  candidate keys and no unfinished legacy unit gets 403 (AC28b, AC28d). `purchase:po:<category>:read` alone is 403.
  The candidate key is read per category through `PURCHASE_ORDER_PERMISSIONS[category]`, so a `local` key never opens `import`.
- `GET /candidates/{fragrance,general/local,general/import}/approvers` (T48): key unchanged (`<category>:read`). The service adds
  `assertApprovalReleased` (503 before the cutover) and reads only unfinished legacy units (BR27, AC27e). It always answers 200.
- `POST /candidates/*/work-order/approve`, `POST /candidates/*/work-order/approve-bulk`, `PUT` and `DELETE /candidates/*/correction`
  (T47): keys, `forbidActAs`, and `validate(...)` unchanged. The service adds `assertLegacyUnitsOpenAfterLock` after the unit lock
  and the item lock: 409 `RECOMMENDATION_FLOW_UNIT` for a new-flow unit, 409 `RECOMMENDATION_LEGACY_CLOSED` for a finished unit.
- Forecast RM item routes `approveItemWorkOrder`, `saveItemCorrection`, `deleteItemCorrection` (T47): keys unchanged, same guard.
- No new mutating handler. No new `logActivity` call is needed. The existing handlers keep theirs.

The script `recommendation-legacy-backfill.ts` is an operator CLI (`bun run --cwd apps/api recommendation:legacy-backfill`). It
serves no HTTP route and takes no argument.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`candidates.totals.shared.ts:22` and `candidates.service.ts:392`, `:403` — the totals read of the new flow has no hard take (S22, D10, L203, API4)**
   [Certain for the code, Likely for the impact].
   `findTotalsScopeIds` ends with `ORDER BY ... wo.id ASC` and no `LIMIT`. `listCandidatesForSupplierWhere` then reads
   `rMWorkOrder.findMany({ where: { id: { in: allIds } } })` with the `take: MAX_CANDIDATES` removed, and calls
   `findWorkOrderFlows` and `loadAllocatedTotals` with the same unbounded id list. The code comment and the plan (A19, AC49)
   state that nothing caps these rows, so that no total drops during a revision. L203 says that an argued bound is no cap.
   Risk: the row count is bounded only by the APPROVED or allocated WOs of one month and one bucket. Only a holder of
   `forecast:rm:submit` or `forecast:rm:approve` (or a system actor) reaches the read, so the impact is low. It is a latent
   memory and payload cost, and a growth risk, if one period ever holds thousands of WOs. The 60 s Hono timeout does not cancel
   the query.
   Disposition: rejected, A19/AC49, constant statements, one period (see `Disposition:` at the top).
   Fix that was proposed (needs a design decision; A19 and AC49 say "no cap"): add a hard safety ceiling (for example 5 000 rows) to
   `findTotalsScopeIds` (`LIMIT`) that answers a clear 422 or 409 when it is exceeded, instead of a silent truncation. A
   truncation would break the totals (AC49). Or record a rejection with evidence (the maximum real WO count of a period from
   the production dump of T81). The legacy rows shown keep `MAX_CANDIDATES` (the page scan was removed in the CODE review r1 fix, L1-R1-F6).

## Coverage (owasp.md)

- Idempotency: n/a — the range adds no endpoint that posts stock, money, or a document. The mutating routes that it touches only
  gain a closing guard that refuses (409) before the write. The backfill script is idempotent by design: it takes
  `FOR UPDATE` on the release setting, returns `ALREADY_RELEASED` with no change when `approval_released_at` exists, and guards
  every write with `approval_released_at IS NULL` (T49 migration test: second run, held-lock race with `afterInsert`).
- Race conditions: not found — the closing guard runs after the unit lock and the item lock, in the writer's transaction (D14).
  A WO that became visible after the first read of the lock set answers 409 `STALE_RM_WORK_ORDER` (L1-R1-F1; held-lock tests in
  `candidates.legacy-closing.test.ts` and `rm-forecast.work-order.routes.test.ts`). The reads of the totals and of the approvers use
  one snapshot (L1-R1-F4, F5; interleaving tests in `candidates.totals.test.ts` and `candidates.approvers-closing.test.ts`).
  `assertLockedWorkOrderUnits` re-reads the unit of each WO and answers 409 `STALE_RM_WORK_ORDER` when it moved. The bulk approve
  classifies each row under the locks. The backfill holds one row lock for the whole transaction.
  Tests: `candidates.legacy-closing.test.ts`, `recommendation-approval.migration.test.ts`.
- N+1: not found — `resolveUnitFlows` reads all units in one set-based pass (D09). `classifyOpenWorkOrders` never loops per row.
  The totals read uses one query for the scope, one for the units, one for the sums. `insertGeneralUnits` is one set-based `unnest`
  insert. See finding 1 for the missing hard take. After the CODE review r2 fix (L1-R2-F4) the unit rule of the legacy read runs in
  SQL (`findEligibleOpenWorkOrderIds`, `inLegacyUnitSql`), so a WO of a unit of the new flow takes no page and no query. The ids are
  classified in pages of `MAX_CANDIDATES`, so no statement binds one id per WO of the bucket (`candidates.legacy-params.test.ts`). The SQL
  rule agrees with `unitsOfWorkOrders` for every shape (`candidates.legacy-scope.test.ts`). `candidates.totals.test.ts` counts the
  statements for 1 and for 1200 new-flow WOs.
- A01 Access control / API1 / API5 / API7: not found — every changed route keeps a permission middleware first (BSEC001). The
  `listCandidates` refinement reads the key of its own category (`PURCHASE_ORDER_PERMISSIONS[category]`). S05: the WO-id match
  of `approveItemWorkOrder` and `approveWorkOrder` now includes item, month, and year, so a WO of another period answers 404 before
  any unit answer (no unit-flow oracle). The actor comes from the token. No outbound request (S21 n/a).
  By design (BR21, R36): a holder of a forecast key reads the supplier name and slug of every category without a purchase read
  key. The row carries no price and no PO data (`active_po` is null for a new-flow row). After the CODE review r1 fix (L1-R1-F3) the
  four price fields are `null` (hidden; the shared schema is nullable for them, L1-R2-F2) for a token that has no access to the row.
  The access is per row (L1-R2-F3): the read key of the category (and the system role) opens both flows, a candidate key of the category
  (approve or correction) opens the legacy rows only. The tests read the raw response (`candidates.totals.test.ts`, "S05").
- A02 Misconfiguration / API8: not found — no config, CORS, header, or body-limit change. No debug route.
- A03 Supply chain: not found — no dependency change (`apps/api/package.json` adds one script line only).
- A04 Cryptography: n/a — no secret, token, or password code in the range.
- A05 Injection: not found — every raw query is a tagged template or `Prisma.sql`: `findTotalsScopeIds`, `loadAllocatedTotals`,
  `findEligibleOpenWorkOrderIds` and `existsLegacyOpenWorkOrder` (`excludeIds` is bound as `::int[]`), `resolveUnitFlows`, and the backfill (`unnest` arrays and typed
  casts, no interpolation). No `$queryRawUnsafe`. `Prisma.raw` is not used. No user text in a log message.
- A06 Insecure design / API6: not found — the abuse-case walk below. The server decides the flow, the stage, and the totals. The
  request carries ids, month, year, and quantities only.
- A07 Authentication / API2: n/a — no auth code changed. `forbidActAs` stays on the approve routes.
- A08 Data integrity: not found — the totals read is read-only. The closing guard refuses a write on a new-flow unit and a
  finished unit. The backfill commits the membership rows and the release time together. `recommendation_legacy_units` has
  no update or delete path in code.
- A09 Logging and alerting: not found — no new secret in a log. The script prints one summary line with a count and a time.
  Alerting: no rule exists (reported, not a finding of this range).
- A10 Exceptional conditions: not found — `AppError` subclasses only (`ConflictError`, `ForbiddenError`, `NotFoundError`,
  `ServiceUnavailableError`). The script throws a plain `Error` for a missing setting row and for a lost lock; the CLI prints it
  and exits non-zero (not a request path, so no `errorHandler`).
- API3 Object properties: not found — responses go through `ResponsePurchaseRmCandidateBucketSchema.array().parse(...)`. The new
  fields (`allocated_qty`, `work_order_flow`) are server-computed. A new-flow row has `correction: null`, `active_po: null`.
- API4 Resource consumption: found — finding 1 (no hard take on the new-flow totals). The other reads are bounded:
  the legacy rows shown are capped at `MAX_CANDIDATES` 500, and the ids are read and classified in pages of 500 eligible WOs after the
  CODE review r2 fix (L1-R2-F4). A hidden eligible WO (the DRAFT unit of a legacy WO) still takes a page; a WO of the new flow never does. The backfill transaction has `timeout: 120_000`; it is a CLI, not a request path.
- API9 Inventory: n/a — no route added; the integration OpenAPI is untouched.
- API10 Third-party APIs: n/a — no third-party call.

## ✅ Checked, no issue

- Authorization: 7 routes checked, each with a permission middleware first; T02 tests exist: `buckets.routes.test.ts`,
  `candidates.routes.test.ts`, `candidates.totals.test.ts` (AC28b, AC28d: 403 for `purchase:po:local:read` alone, 403 when no
  unfinished legacy unit is left, 200 for a forecast key).
- SQL and N+1: see Coverage.
- Fraud and integrity: no new money or stock write. The guard closes old paths for new-flow and finished units (BR21, BR27).
  The guard code is used by every old per-unit writer: sign-off maker and approver (`sign-off.shared.ts`,
  `sign-off.approver.shared.ts`), Add To PO (`po.service.ts`), the candidates approve and correction, and the Forecast RM item
  routes (the first three are T13 and T14 of be-basis).
- Business-rule test map (L007): BR21 and BR27 → `candidates.legacy-closing.test.ts`, `candidates.totals.test.ts`,
  `candidates.approvers-closing.test.ts`, `rm-forecast.work-order.routes.test.ts`; AC27c → `candidates.legacy-closing.test.ts`,
  `rm-forecast.work-order.routes.test.ts`; AC27e → `candidates.approvers-closing.test.ts`; AC28b and AC28d →
  `candidates.totals.test.ts`, `buckets.routes.test.ts`; AC49 → `candidates.totals.test.ts`; A29 →
  `candidates.legacy-closing.test.ts`; BR20 cutover and the migrations A and B → `recommendation-approval.migration.test.ts`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET candidates/{category} | ok (flow and totals computed by the server) | ok (read only) | ok (S01 per category; 403 AC28b, AC28d) | ok (WO ids come from the database scope) | n/a | n/a | n/a |
| GET candidates/{category}/approvers | ok | ok (read only) | ok (`<category>:read` first) | ok | n/a | ok (finished and new-flow units give no box) | n/a |
| POST work-order/approve (3 categories, Forecast RM item) | ok (month and year join the match, S05) | ok (409 on the second call: version or unit state) | ok (key + bucket permission, `forbidActAs`) | ok (404 for a WO of another item or period) | n/a | ok (409 `RECOMMENDATION_LEGACY_CLOSED`) | n/a |
| POST work-order/approve-bulk | ok (a row of a moved unit fails `STALE_RM_WORK_ORDER`) | ok (per-row classification under the locks) | ok | ok (`NOT_FOUND` per row) | n/a | ok (per-row closed and flow answers) | n/a |
| PUT, DELETE correction (3 categories, Forecast RM item) | ok | ok | ok | ok | n/a | ok | n/a |
| `recommendation:legacy-backfill` (CLI) | n/a (no input) | ok (a second run changes nothing) | n/a (operator, host access) | n/a | n/a | ok (writes nothing after release) | n/a |

## Notes outside the checklist

- The backfill CLI has no authorization of its own. It runs with the `DATABASE_URL` of the operator's host. That is the same
  model as `qc:hold-backfill` and `release:qc-lots`. [Certain]
- The 503 `RECOMMENDATION_NOT_RELEASED` answer of `assertApprovalReleased` on the totals and approvers reads reveals only that the
  cutover has not run. It carries no data. [Certain]

Re-review (integration, 2026-12-26, orchestrator ARC): branch head `4774048336`, after the merge phase fixes (combined CODE review r1–r3), the T85 fixes (CODE branch review r1–r7, APPROVED), fix4, fix5, and fix6. `bun run check:security -- --base 09618ab147 --head HEAD`: exit 0, `security-quality: PASS (611 changed files, 2 security scope(s))`. From the T73 merge `5df6da3e8d` to `4774048336` no route file, permission key, or migration changed; each CODE round rated security findings, and none stays open.
