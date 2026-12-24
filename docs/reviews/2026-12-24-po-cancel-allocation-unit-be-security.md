# Security review: be track of the PO cancel allocation unit (T8–T14)

Date: 2026-12-25
Branch: bugfix/po-cancel-allocation-unit-be
Plan: docs/plans/2026-12-24-po-cancel-allocation-unit.md (T15)
Position: BE (Orca worker, task `task_e287421c4c14`; this run is the `self-review BE`)
Reviewer: claude:sonnet-5-5, the model that also built T10–T14. The CODE review by another model family (T16) reads the same commits.
Diff: `git diff fb904f107c..a00589aa5d` (T8 `6d49745a6f`, T9 `daab0d5af9` and `3645d721aa`, T10 `8189b3fecb`, T11 `26cbe3d3dc`, T12 `3a2dee30a6`, T13 `de5f2f2294`, T14 `a00589aa5d`). The contract commit `fb904f107c` (schema, migration, shared contract) is the base and belongs to the ARC track.

Scope: apps/api/src/modules/application/purchase/po (cancel, detail, amend, deleted-draft), apps/api/src/modules/application/purchase/internal
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0. One observation (not a finding) is in "Observations".
Remediation: none needed.
Re-review: the source is the source of `a00589aa5d`; this record adds no code.
`bun run check:security -- --base fb904f107c --head HEAD` on `8587640049`: exit 0, `security-quality: PASS (22 changed files, 1 security scope(s))`.
`bun run check:golden --head a00589aa5d`: exit 0, `golden: ok (72f15a9da..a00589aa5d)`.
Re-review: after the CODE review r1 fixes (T16, `06cc4cfada`): one production change in `apps/api/src`: the manual bound guard moved into `assertManualCancelWithinCapacity` (same condition, same 422 message, called before any write). The migration SQL changed (closed-line replay, whole-cent rounding, UTC `repaired_at`): it holds no dynamic SQL, no `EXECUTE`, and no input from a request; it runs once, offline, inside its own `BEGIN;` and `COMMIT;`, and a broken invariant raises and rolls back. No new route, permission key, request field, or response field. No new finding.
`bun run check:security -- --base fb904f107c --head HEAD` on `06cc4cfada`: exit 0, `security-quality: PASS (25 changed files, 1 security scope(s))`.
`bun run check:golden --head HEAD` on `06cc4cfada`: exit 0, `golden: ok (72f15a9da..HEAD)`.
Re-review: after the CODE review r2 fixes (T16, `b1448fd3a6`): no file under `apps/api/src` outside tests changed. The migration SQL and `schema.prisma` changed: the audit table `po_allocation_cancel_repairs` gets `old_cancelled_line_qty` and `new_cancelled_line_qty` and one audit row per updated allocation. The table is written only by the migration, has no route, no permission key, and no field in any response; the SQL still holds no dynamic SQL and no `EXECUTE`. No new finding.
`bun run check:security -- --base fb904f107c --head HEAD` on `b1448fd3a6`: exit 0, `security-quality: PASS (26 changed files, 1 security scope(s))`.
`bun run check:golden --head HEAD` on `b1448fd3a6`: exit 0, `golden: ok (72f15a9da..HEAD)`.
Re-review: after the CODE review r3 low fix (T16, `46447fd1f2`): one comment in the migration SQL changed (the unit of `old_cancelled_qty` and `new_cancelled_qty`); no statement, no schema, and no code changed. No new finding.
`bun run check:security -- --base fb904f107c --head HEAD` on `46447fd1f2`: exit 0, `security-quality: PASS (26 changed files, 1 security scope(s))`.
`bun run check:golden --head HEAD` on `46447fd1f2`: exit 0, `golden: ok (72f15a9da..HEAD)`.
Status: PASS

Status rule: PASS means no high or medium finding is open. The change adds no route, no permission key, no request field except the
optional marker `cancel_unit` of the contract lock, and no job. It changes the storage unit of one column and the check order of one route.

## Routes reviewed

12 routes of the touched modules (no route, method, middleware, or permission key changed):

- `po.route.ts` (8): `GET /`, `GET /approvals`, `GET /lines`, `POST /`, `PATCH /:slug/cancel`, `GET /:slug`, `PUT /:slug`, `PATCH /:slug/financials`.
- `amend/amend.route.ts` (1): `PATCH /:slug/amend`.
- `deleted-draft/deleted-draft.route.ts` (3): `GET /deleted-drafts`, `GET /deleted-drafts/:id`, `DELETE /:slug`.

Each has `requireAnyPerm` first (BSEC001). Changed in behavior: `PATCH /:slug/cancel` (storage unit, close, marker, check order),
`GET /:slug` and every writer that answers with `resolveDetail` (the new PO-level map `cancel_capacity`), `PATCH /:slug/amend` (the cut
respects the exact cancel), and `GET /deleted-drafts/:id` (the leak filter). No `me/` route and no global lookup list is in scope.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

### Coverage (owasp.md)

- Idempotency: not found. The cancel carries no `idempotency_key` (plan non-goal A30, unchanged by this diff). A resend after a lost answer
  hits `expected_version`: the first cancel raises the version, so the second answers 409 `STALE_PURCHASE_ORDER_VERSION` and one cancel is
  stored (AC22, AB5 in `po.cancel-allocation-unit.test.ts`). See Observations.
- Race conditions: not found. `cancelPurchaseOrder` locks the PO, then the lines, then the allocated Work Orders, and reads allocations and the
  cancel room only after the locks (`po.service.ts` `lockPurchaseOrder`, `lockPurchaseOrderItems`, `lockAllocatedWorkOrders`, `loadSupplierCoverage`).
  The version check runs under the lock, and the PO write is `updateMany` with `version: po.version`, so a lost update gives 409. Held-lock tests
  R1–R4 and AB7, AB9 in `po.cancel-locks.test.ts`; the amend-versus-cancel order is AB7. The column keeps its `CHECK >= 0` (the contract lock).
- N+1: not found. The allocation write is one `UPDATE … FROM (VALUES …)`; `planCloseAllocationSplit`, `applyPartialAllocationCancel`, and
  `deriveActiveLineQty` are pure functions; `resolveDetail` builds `cancel_capacity` from rows it already loaded. No `await` in a loop over rows (D09).
  Test: the query counter of `po.active-line-qty.test.ts` (1 line and 3 lines run the same number of queries) and the write-shape test of
  `po.cancel-allocation-unit.test.ts` (one allocation UPDATE for 1 and for 3 allocations). Hand review per T09.
- A01 Access control / API1 / API5 / API7: not found. `PATCH /:slug/cancel` keeps `requireAnyPerm(...orderPermissions)` and the category check
  `assertPurchaseOrderPermission(actor, supplier, "order")` runs right after the lock. The new BR15 old-PO check and the BR16 marker check run
  after it, so a token of another category gets 403 and never learns the PO shape (AB4 (3), the M9-15 and M9-17 order controls). An old PO with an
  `rm_id` line answers 404 before any write (AC30). `cancel_capacity` is on the detail that `readPermissions` already gates. No URL from a user (S21).
- A02 Misconfiguration / API8: not found. No CORS, header, body-limit, or env change. Body limits come from the shared schema caps (below).
- A03 Supply chain: n/a. The diff adds no dependency.
- A04 Cryptography: n/a. No secret, token, or key code changed.
- A05 Injection: not found. The only raw SQL is the tagged template `Prisma.sql` with `Prisma.join` and bound parameters for the `VALUES` list
  (`po.service.ts` allocation UPDATE); no `$queryRawUnsafe`, no `Prisma.raw` of user text (BSEC003). The sort is the constant `ALLOCATION_STABLE_ORDER`.
  The new column list in `PURCHASE_ORDER_ITEM_COLUMNS` is a code constant. Activity log text carries only the validated slug (S26).
- A06 Insecure design / API6: not found. The server computes the split of a close (RA1 + RB1), the stored `cancelled_qty`, the running
  `cancelled_line_qty`, and `active_line_qty`; the client sends only line-unit quantities and the marker (S10). A client split on a close is
  validated to add up and then ignored (BR9, AC17). The abuse-case walk is below.
- A07 Authentication / API2: n/a. No login, token, or session code changed.
- A08 Data integrity: not found. The cancel keeps the activity log (`cancelHandler` `logActivity`) and writes the `PurchaseOrderChange` row
  with before and after. A closed allocation takes no later cancel or cut (BR14); the stored value never exceeds `allocated_qty` (BR3, the exact
  bound; the DB CHECK of the contract lock). The leak filter keeps `cancelled_line_qty` out of the deleted-draft read while the stored snapshot
  keeps it (`publicAuditSnapshot`, `po.deleted-draft-cancel-unit.test.ts`).
- A09 Logging and alerting: not found. No new log line. The activity description is `Purchase Order dibatalkan <slug>` with the validated slug.
  The reason text goes only to the change row, as before. No alerting rule exists (reported as a gap in owasp.md).
- A10 Exceptional conditions: not found. Every refusal is a `ValidationError`, `NotFoundError`, or `ConflictError` rendered by `errorHandler`;
  `planAmendLineQuantity` now throws `ValidationError` (was a plain `Error`, which would have given a 500). Messages carry the item slug or the
  Work Order id that the caller sent, no Prisma text, path, or stack. The BR16 422 has the one detail on the path `["root"]`.
- API3 Object properties: not found. Bodies go through `validate("json", cancelSchema)`; the strict item object and the allocation entries carry
  no `cancelled_line_qty`, `active_line_qty`, or `cancel_room_qty` key (the raw-JSON check of T8; T21 repeats it later); the new data is the PO-level map
  of numbers keyed by item slug and Work Order id, which the detail already exposes. The marker is the literal `"LINE"`; `"ITEM"` is refused.
- API4 Resource consumption: not found. `cancel_qty` is `0.01 … 1_000_000_000` with 2 decimals, `allocation_cancellations` has `.max(100)`,
  `cancellations` has `.max(100)`, and `manual_cancel_qty` has a max. The BigInt ratio math runs on values that the bound check refuses above
  `allocated_qty` (numeric(18,2)). The cancel does one allocation read, one coverage read, and one batch write. The 60 s timeout is unchanged.
- API9 Inventory: n/a. No new route; the Postman "Cancel PO" entry is a T24 (ARC) task.
- API10 Third-party APIs: n/a. The diff adds no outbound call.

## Abuse-case walk

`PATCH /:slug/cancel` is the only mutating endpoint whose behavior changed. `PATCH /:slug/amend` changed only in its cut capacity (BR10).

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH /:slug/cancel | ok: the server computes the stored unit, the split of a close, and the version; a tampered split is ignored or 422 (AB6, AC17); a missing marker is 422 (AB10) | ok: 409 on the stale version, one cancel stored (AB5, AC22); parallel cancel versus amend and versus a new Incoming serialize under the PO lock (AB7, AB9) | ok: 401 without a token, 403 without the order key, 403 for another category (AB4) | ok: an old PO answers 404 and a PO outside the category answers 403, both before any write (AC30) | ok: `0.01 … 1e9`, 2 decimals; above `allocated_qty` 422 (BR3, AB2); above the room 422; a manual part above the manual capacity 422 (AB3) | ok: a closed allocation refuses a later cancel or cut (BR14, AC29); a CANCELLED PO answers 409 by the version first (BR11) | n/a |
| PATCH /:slug/amend | ok: the cut respects the exact cancel; a cut above capacity answers 422 with no write (BR10, AC18–AC21) | ok: the same PO lock and version as before | ok: `amendPermissions` unchanged | ok: unchanged | ok: unchanged bound plus BR10 | ok: a closed allocation gives capacity 0 (AC21) | n/a |
| GET /deleted-drafts/:id | n/a | n/a | ok: `readPermissions` unchanged | ok: unchanged scope | n/a | ok: the raw JSON has no `cancelled_line_qty` (T12 leak test) | n/a |

## Business rules and abuse cases with tests

Every BR of the module README names a test in T8–T14 (the Coverage matrix of the plan): BR1–BR4 and BR6 in `po.cancel-allocation-unit.test.ts`,
BR5, BR8, BR13 in `po.active-line-qty.test.ts`, BR7, BR9, BR13 in `po.cancel-close.test.ts`, BR10 in `amend/amend.cancel-unit.test.ts` and
`amend.utils-cancel-unit.test.ts`, BR11, BR14 in the cancel and lock tests, BR12 in `po-allocation-cancel-unit.migration.test.ts` and
`po.cancel-repair-audit.test.ts`, BR15, BR16 in `po.cancel-allocation-unit.test.ts`; the G1–G20 golden cases hold the arithmetic.
AB1–AB10 each map to a test (the table above; AB1 and AB2 to the AC1, AC3, AC4 cases, AB3 to AC10, AB6 to AC17).

## Items checked in depth

- **Check order of the cancel** [Certain, read and run]. `po.service.ts` `cancelPurchaseOrder`: reason; `lockPurchaseOrder`; category
  permission (403); old PO check (404); BR16 marker (422); version (409); status (422). All run before any write. The BR15 check is one
  `findFirst`; the BR16 check reads only the body. The marker never opens the category: a body of a token of another category is 403 first.
- **Close arithmetic and the manual part** [Certain, read and run]. `planCloseAllocationSplit` returns only the allocations that change and
  `manualQty = closeQty − P`. A close skips the manual bound by design; the line `cancelled_qty` rises by `cancel_qty`, so the line total stays
  equal to the allocation shares plus the manual share. The guard `extraCents` between 0 and the number of closed allocations raises a
  `ValidationError` instead of writing a wrong share, so a broken invariant cannot reach the database.
- **Duplicate ids in the batch UPDATE** [Certain, read]. Two entries for one allocation in one `VALUES` list would make Postgres apply one row
  arbitrarily. The shared schema refuses a repeated `work_order_id` and a repeated `item_slug` (AB8); the close path adds each allocation once.
- **Migration** [Certain, out of this diff]. The migration SQL and the column CHECK are in the contract commit of the ARC track. T13 proves them
  on a disposable database (13 tests). This review does not re-review the SQL.

## Observations (not findings)

- O1: the cancel has no `idempotency_key` (S11). This is the plan's non-goal A30 and the diff does not change it. A resend is stopped by the
  version check under the PO lock (409, one cancel stored). A request with a new version after another writer changed the PO is a new decision
  of the user, not a replay. No action in this track.
- O2: `check:conventions` prints one pre-existing warning in `item-forecast.service.ts:227` (R007, outside this diff).

## Verification of this review

- `NODE_ENV=test bun test --serial --isolate --timeout 60000 src/test/purchase/po/ src/test/purchase/tracking/tracking.quantity-flag.test.ts`
  on `a00589aa5d`: 1410 pass, 0 fail (93 files).
- `bun run --cwd apps/api typecheck`: exit 0. `bun run --cwd apps/api check:conventions`: 0 error, 1 warn (O2).
