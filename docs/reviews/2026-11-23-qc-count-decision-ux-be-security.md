# Security review: qc count decision UX, track be

Date: 2026-11-23 · Branch: `feature/qc-count-decision-ux-be` · Range: `git diff 5fe11f502..HEAD` (last code commit `ba993b517`)
Plan: `docs/plans/2026-11-23-qc-count-decision-ux.md` (task T9) · Module docs: `docs/modules/qc/count-decision-ux/`

Scope: apps/api (modules/application/qc/incoming/incoming.service.ts, qc/internal/qc.shared.ts, qc/attachment/{route,controller,service}.ts, migration 20261123100000_qc_counts_reason_check_relax, test/qc, test/migration/qc-counts-reason-check.migration.test.ts)
Skill: backend-security-review
Findings: 0 high, 0 medium, 3 low (F1 T11/AB1 no route-level test of the 409, F2 S22/D13 constraint swap locks `qc_counts` while it validates, F3 S26 `encodeURIComponent` leaves `'()*` in the file name) and 1 info (F4 strict query refuses unknown fields)
Remediation: F1 applied: route test `AB1` in `incoming.routes.test.ts` (commit `821ec0c44`; RED proven by breaking the recount guard, 1 fail, then restored, 11 pass). F3 applied test-first: file name test RED 1 fail, then `encodeURIComponent` plus percent-encoding of `' ( ) *` in `attachment.service.ts` (commit `4afcb554e`; attachment suite 40 pass). F2 accepted as a rollout note only (the orchestrator writes it in the plan; no code change). F4 info: no change.
Re-review: after the fixes and the CODE review r1 fixes (`ba993b517`), all pass: `bun run --cwd apps/api test src/test/qc/` 231 pass 0 fail (exit 0); `bun run --cwd apps/api test:migration` 342 pass 0 fail (exit 0); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (arch 33 pass, tsc clean); `bun run check:parity` exit 0 (0 error, 0 warn). The orchestrator ran the integrated scan on `feature/qc-count-decision-ux` at `60c793eb5` (after the QA final review): `bun run check:security -- --base 5aa776b0cb7814d6fce187f8b221e71d398e6f4d --head HEAD` → `security-quality: PASS (76 changed files, 2 security scope(s))`. Not run: `bun audit` (no dependency changed).
Change 2 scope (range `d891e10bb..HEAD`, commit `2d87d93bb`): apps/api (modules/application/qc/incoming/incoming.service.ts, incoming.route.ts, test/qc/incoming/incoming.count-correction*.test.ts, incoming.count.test.ts, incoming.routes.test.ts); `packages/shared` contract commit `d891e10bb` read only
Change 2 findings: 0 high, 1 medium (F5 S01/S14: a Koreksi Hitung with a replacement records a count under `qc:incoming:correct` + PO category reverse; it needs no `qc:incoming:count` and no category receive), 0 low
Change 2 remediation: none yet. F5 is open: the fix changes the permission matrix that `api.md` and `ui.md` state as "unchanged". The coordinator or ARC decides (see "Change 2" below). All other change 2 checks pass.
Change 2 re-review: after commit `2d87d93bb` (exit codes): `bun run --cwd apps/api test src/test/qc/` 247 pass 0 fail (0); `bun run --cwd apps/api typecheck` (0); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (0, arch 33 pass, tsc clean); `bun run --cwd apps/api test:migration` 345 pass 0 fail (0); `bun run check:parity` 0 error 0 warn (0). Not run: `bun run check:security` (the brief excludes it), `bun audit` (no dependency changed).
Change 2 F5 disposition: fixed per BR15 (user decision 2026-11-23), commit `1f61b8728`. The route gate is `requireAnyPerm(qc:incoming:correct, qc:incoming:count)`. The service checks the key of the kind before any read or write: COUNT → `qc:incoming:count` + category receive; RECEIVE → `qc:incoming:correct` + category reverse; DECISION → `qc:incoming:correct`. Test first: the AC31 route test failed (a correct-only token got 201 instead of 403), then passed. Re-review after the fix (exit codes): `bun run --cwd apps/api test src/test/qc/` 248 pass 0 fail (0); `bun run --cwd apps/api typecheck` (0); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (0); `bun run check:parity` 0 error 0 warn (0). Known side effect outside this track: `src/test/purchase/po/po.reject-followup.test.ts` fails 4 tests, because the shared `DECIDER` fixture in `src/test/purchase/po/reject-followup.fixture.ts` holds no `qc:incoming:correct` key; the QC copy of those tests passes an actor with the key.
Change 2 re-review after CODE review r1 (F1, T07/T08): two held-lock race tests for Koreksi Hitung in `incoming.count-correction.coverage.test.ts`: (1) two identical requests with one key → one effect (one correction, one replacement count, 2 coverage rows, 2 stock movements, one PO version step), the other `replayed: true`; (2) two different requests for the same source count → one success, the other 409 `STALE_VERSION`, state equals the single success. No service bug found. Teeth proven: with the concurrent-replay guard in `correct` disabled, test (1) failed (1 fail), then the guard was restored. Exit 0: `bun run --cwd apps/api test src/test/qc/incoming/` (124 pass); `bun run --cwd apps/api test src/test/qc/` (250 pass); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`.
Change 2 re-review after BR16 (T33, QA Q5): the over-receipt reason guard in the shared count function (`postCounts`) now requires the reason only on the excess rows of a PO item (new quantity above the lot quantity before the count; `previous_qty` after the reversal of a Koreksi Hitung), else on the last row of the item. The 422 `details` name only those rows. The remainder and tolerance checks do not change, so the integrity guard against over-receipt stays. Test first: AC32 and the last-row case failed (422 named every positive row), then passed (`incoming.count-over-receipt-rows.test.ts`). Re-review (exit codes): `bun run --cwd apps/api test src/test/qc/` 254 pass 0 fail (0); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (0); `bun run check:parity` 0 error 0 warn (0).
Change 3 scope (range `aef35ea2d..HEAD`, contract commit `00955cb90`, service commit `9ffc3d197`): apps/api purchase tracking (modules/application/purchase/tracking/tracking.service.ts, tracking.shared.ts, test/purchase/tracking/); `packages/shared/src/purchase/tracking/` contract commit `00955cb90` (one additive field)
Change 3 findings: 0 high, 0 medium, 0 low, 1 info (F6 `shippable_qty` in the detail is a read-time value; the write path rechecks under the PO lock)
Change 3 remediation: none needed. F6 info: no change.
Change 3 re-review (exit codes): `bun run --cwd apps/api test src/test/purchase/tracking/` 227 pass 0 fail (0); `bun run --cwd apps/api test src/test/purchase/` 1131 pass 0 fail (0); `bun run --cwd apps/api test src/test/qc/` 255 pass 0 fail (0); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (0, arch 33 pass, tsc clean); `bun run check:parity` (0); `git diff --check` (0). Not run: `bun run check:security` (the brief excludes it), `bun audit` (no dependency changed).
Status: PASS

Routes reviewed: 3 attachment registrations (`attachment.route.ts`: POST upload, GET download changed, DELETE) and
`POST /:slug/counts` plus the other `incoming.route.ts` registrations (the count handler changed in the service only).
Method: read the diff, the route lists, the migration, and the tests.

## Business rules without a test (L007)

None. BR5: `incoming.count.test.ts` (AC10, AC11, AC4, the above-SJ case) and the migration test (constraint). BR7:
`incoming.count.test.ts` (AC14, stale-before-recount, mixed request, AC15) and `incoming.coverage.test.ts`. BR11:
`attachment.routes.test.ts` and `attachment.service.test.ts` (AC20, AC21, AC22, AB5). AB6 and AC23: the new ISSUE and
HANDOVER 403 cases in `attachment.service.test.ts` and `attachment.routes.test.ts`. Held-lock race: the existing
`incoming.coverage.test.ts` race keeps one success and one 409 `STALE_VERSION`.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`incoming.count.test.ts` — AB1 is proven at service level only (T11)**
   Risk: a change in the route or the error handler could turn 409 `QC_LOT_ALREADY_COUNTED` into another status without a failing test.
   Fix: add one route test in `incoming.routes.test.ts`: a second `POST …/counts` on a counted lot with fresh versions returns 409 and `code: "QC_LOT_ALREADY_COUNTED"`.
2. **`migrations/20261123100000_qc_counts_reason_check_relax/migration.sql` — `DROP` then `ADD CONSTRAINT` validates every row under an exclusive lock (S22, D13)**
   Risk: low. `qc_counts` is a small append-only table and the new rule is a superset of the old one, so every row passes. A very large table would block writes during validation.
   Fix: none needed now. If the table grows large before deploy, add the constraint `NOT VALID` and run `VALIDATE CONSTRAINT` in a second statement. Record the deploy order note in the rollout (old and new code both run on either constraint).
3. **`attachment.service.ts` download — `encodeURIComponent` does not escape `'`, `(`, `)`, `*` in the file name (S26)**
   Risk: low and pre-existing. These characters cannot end the header value or add a header. Some strict RFC 5987 parsers treat `'` as a field separator, so a name with `'` could show a wrong name in a client.
   Fix: optional hardening: after `encodeURIComponent`, replace `'`, `(`, `)`, `*` with their percent forms. Add one case to `attachment.service.test.ts`.

## ℹ️ Info

4. The download query schema is strict. A client that sends any field other than `disposition` (for example a cache-busting parameter) gets 422. The web service (T14) must send only `disposition`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/incoming/:slug/counts | ok: reference qty is read from the database, never from the body (S10) | ok: replay returns the stored result; a second count with fresh versions gets 409 `QC_LOT_ALREADY_COUNTED`; parallel counts: the second gets `STALE_VERSION` (T07 race kept) | ok: `qc:incoming:count` + PO category receive, tests unchanged | ok: lot must belong to the Incoming (404) | ok: shared schema range; difference without reason is 422 and nothing changes (AB3) | ok: downstream guard stays; recount guard runs first | n/a |
| GET /qc/attachment/…/download | ok: only the enum value reaches the header (AB5) | n/a (read) | ok: 401, 403 for a wrong owner key and for a missing PO category key, INCOMING, ISSUE, HANDOVER (AB6); the key check runs before the query validation | ok: owner and attachment must match (404) | n/a | n/a | ok: file name encoded, CR/LF and quote never raw |

## Coverage (owasp.md)

- Idempotency: not found: checked that the count keeps `idempotency_key` with scope, hash, and replay before the transaction; replay tests unchanged and green. The download is a read.
- Race conditions: not found: checked the recount guard. It reads `counted_at` after `SELECT … FOR UPDATE` on the lot rows, after the PO and Incoming locks and the version checks, so two counts cannot both pass. The existing held-lock race test still ends with one success and one 409.
- N+1: not found: checked the new guard (a loop over the request rows reading values already loaded by `lockLots`, no query) and the reason check (no query).
- A01 Access control / API1 / API5 / API7: not found: route order is `requireAnyPerm` → `validate("param")` → `requireOwnerPerm` → `validate("query")`; the service checks the owner key and the PO category read key. 401 and 403 tests for all three owner types.
- A02 Misconfiguration / API8: not found: no config, CORS, or header middleware changed.
- A03 Supply chain: n/a: no dependency changed.
- A04 Cryptography: n/a: no token, hash, or key code changed. The presigned URL TTL is unchanged.
- A05 Injection: not found: no raw SQL added; the migration is two static statements; the header uses an enum value and an encoded name (F3 remediated in `4afcb554e`: `' ( ) *` are percent-encoded).
- A06 Insecure design / API6: not found: the recount refusal removes a way to rewrite a count without the Koreksi audit trail (BR7).
- A07 Authentication / API2: n/a: no authentication code changed.
- A08 Data integrity: not found: the constraint `qc_counts_reason_check` still refuses `matches_sj = true` with `actual_qty <> expected_qty` and `matches_sj = false` with a difference and no reason; the migration test proves all three cases (D13). Every old row stays valid.
- A09 Logging and alerting: not found: no log line changed. The count handler already logs the activity; the new errors are `AppError` subclasses that carry no secret.
- A10 Exceptional conditions: not found: before this change a count without a reason on an equal quantity ended in a Postgres 23514 and a 500; the migration and the service check remove it. The new errors are 409 and 422, not 500.
- API3 Object properties: not found: the response shape of count and download did not change; no `file_key` exposed.
- API4 Resource consumption: not found: the new query has one enum field; no list, array, or body changed.
- API9 Inventory: n/a: no route added or removed. The download route gained an optional query only.
- API10 Third-party APIs: n/a: S3 presign is local signing; no outbound call changed.

## Change 2: Koreksi Hitung with a replacement count, over-receipt reason at the field

Date: 2026-11-23 · Range: `git diff d891e10bb..HEAD` (code commit `2d87d93bb`) · Plan task T26 · Rules: D12, D14, S10, S11, T07
Routes reviewed: `POST /api/app/qc/incoming/:slug/corrections` (the schema picks `count_items`), `POST /:slug/counts` (service refactor only). The other `incoming.route.ts` registrations did not change.
Method: read the diff, `postCounts`, `correctCount`, `correct`, and the route chain; ran the new tests RED then GREEN.

### Business rules without a test (L007)

None. BR12/AC24/AC25: `incoming.count-correction.test.ts`, `incoming.count-correction.coverage.test.ts`, `incoming.routes.test.ts`. AC26/AB8: rollback tests in both files. AC27/AB7: another-lot test and the route 422 tests. AC28: downstream test. AC30/BR14: `incoming.count.test.ts`, `incoming.count-correction.coverage.test.ts`. AB9: replay and conflict tests in the service, coverage, and route files.

### 🔴 Must fix

None.

### 🟡 Should fix (medium, open)

5. **`incoming.service.ts` `correct` / `correctCount` — the replacement count runs under the correction keys only (S01, S14)**
   Risk: [Pasti] an actor with `qc:incoming:correct` and the PO category `reverse` key, but without `qc:incoming:count` and the category `receive` key, can record a count of any quantity through the replacement. The count moves HOLD and supplier coverage. The `/counts` route refuses this actor with 403.
   Fix: when `data.count_items` is present, call `assertPermission(actor, PERMISSIONS.qc.incomingCount)` and `assertPurchaseCategory(actor, po, "receive")` in `correct` before the transaction work, and add a 403 test (`is_system: false`). Update `api.md` and `ui.md`, which now state "unchanged". The web dialog must gate the replacement on the same keys. The alternative is to accept the wider authority and write that decision in `api.md`.
   Status: fixed per BR15 (user decision), commit `1f61b8728`; a COUNT correction now uses the count keys, as the fix above says without the correct key.

### ✅ Checked, no issue

- Idempotency (S11, T08): the correction hash adds `count_items` (all fields, sorted, trimmed) only when present, so stored hashes of older corrections still match. Same key and other replacement → 409 `IDEMPOTENCY_CONFLICT`; identical replay → stored result; no second effect. The replacement count audit event carries no idempotency record, so the unique idempotency columns hold only the correction event.
- Atomicity (D14): reversal and replacement run in one `prisma.$transaction`. Any refusal after the reversal rolls it back; tests prove HOLD, coverage rows, counts, corrections, audits, movements, and PO version stay unchanged (LEGACY and COUNT rule).
- Lock order (D14): PO → Incoming → lot (unchanged). The second `lockLots` on the same lot runs inside the same transaction and takes no new lock. The PO version moves once, after both steps, with the `expected_po_version` check.
- Tampering (S10): the actor, reference quantity, and lot come from the token and database. The replacement lot must equal the lot of the source count (422 `count_items.0.lot_slug`, AB7); a stale `expected_lot_version` is 409 `STALE_VERSION`; the shared schema limits `count_items` to one row on a COUNT correction (route test: two rows and RECEIVE → 422).
- Input (S06): the route picks `count_items` from the shared schema and keeps `validateQCIncomingRequest`; strings keep their max lengths from the shared schema.
- Data exposure: the 422 details carry only paths and fixed Indonesian messages.
- N+1 (D09): `postCounts` has no `await` inside a loop over rows; the PO item coverage loads once per request.
- Posted records (S13): no update or delete path; the reversal and the replacement add rows.
- Raw SQL: unchanged tagged template for the lot update.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /qc/incoming/:slug/corrections (with `count_items`) | ok: lot and reference are server side; another lot → 422 (S10, AB7) | ok: replay stable, other replacement → 409 (S11, AB9) | 🟡 F5: needs only the correction keys, not the count keys (S01, S14) | ok: source count must belong to the Incoming (404) | ok: guards NO_REMAINING / OVER_TOLERANCE stay 400; missing reason 422 (D13) | ok: reversal and replacement are new rows (S13) | n/a |
| POST /qc/incoming/:slug/counts | ok | ok: unchanged | ok: unchanged | ok: unchanged | ok: BR14 reason → 422 at the field | ok | n/a |

### Coverage (owasp.md)

- Idempotency: not found (see above). Race conditions: not found: no new lock path; the existing held-lock race tests stay green. N+1: not found.
- A01 Access control / API1 / API5: found: F5 (replacement needs no count key). Route key and category reverse key unchanged.
- A02 Misconfiguration / API8, A03 Supply chain, A04 Cryptography, A07 Authentication / API2, API9 Inventory, API10 Third-party: n/a: no config, dependency, token, route, or outbound call changed.
- A05 Injection: not found: no new raw SQL.
- A06 Insecure design / API6: found: F5 (one request now performs two business actions under one key).
- A08 Data integrity: not found: single transaction, hash includes the replacement, constraints unchanged.
- A09 Logging and alerting: not found: the correction handler log line is unchanged; the replacement reason is not logged.
- A10 Exceptional conditions: not found: refusals are `AppError` 400, 409, 422.
- API3 Object properties: not found: the response shape did not change.
- API4 Resource consumption: not found: `count_items` holds at most one row.

## Change 3: shippable quantity of a shipment (BR31, BR32)

Date: 2026-11-23 · Range: `git diff aef35ea2d..HEAD` (contract `00955cb90`, service `9ffc3d197`) · Plan tasks T35, T36, T37 · Rules: D12, D14, S10, T07
Routes reviewed: `POST /api/app/purchase/tracking/:poSlug/shipments` and `PATCH /:poSlug/shipments/:shipmentSlug` (service only; route files, permissions, and schemas for the request did not change). `GET /:poSlug` returns the new `shippable_qty` field.
Method: read the diff, `assertShippable`, `loadOpenShippedByItem`, `shippableQty`, and the lock path of `executeCommand`; ran the new tests RED (11 fail, 0 pass) then GREEN (227 pass in the tracking folder).

### Business rules without a test (L007)

None. BR31/AC44: `tracking.shippable.test.ts` (refusal at `items.0.quantity`, exact message, nothing saved). AC45: counted 98 of 100. AC46: planned 60 plus 50 and 40. AC47: old excess of 200 on 100 (ETA change, lower quantity, raise refused). BR32: detail `shippable_qty`. T07: held-lock race of two shipments of 60 on a room of 100 gives one success and one 422. BR16 tests became refusals in `tracking.write.test.ts` and `tracking.routes.test.ts`; no coverage was deleted.

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### ℹ️ Info

6. The detail shows `shippable_qty` as of the read. A client can send a quantity that fitted at read time and no longer fits at write time. The write path rechecks under the PO lock and answers 422, so the stale read cannot overspend the room.

### ✅ Checked, no issue

- Tampering (S10): the room comes from the supplier coverage row and the other open shipments in the database. The body carries only the requested quantity. The over-shipment `reason` no longer changes the outcome; a request with a reason is refused the same way.
- Race conditions (D14, T07): the check runs inside `executeCommand` after `lockPurchaseOrder`, so two writers of one PO run one after the other. The QC count, receive, and arrival paths take the same PO lock first (lock order PO → Incoming → lot), so the arrival room does not change between the check and the insert. The held-lock test proves one success and one 422.
- Integrity: a PATCH refuses only a raised quantity per PO Item, measured against the quantity of the edited shipment. A kept or lowered quantity, a date change, and a removal pass, so a shipment saved before BR31 stays editable (AC47). The edited shipment is excluded from "other shipments", so it never counts against itself.
- Idempotency (S11): the request hash is unchanged and still covers `reason`. A replay returns the stored response before the check runs; a refused request stores nothing.
- N+1 (D09): one `loadSupplierCoverageForItems` and one `groupBy` per command; the detail and list add one `groupBy` per page. No `await` in a loop over rows.
- Raw SQL: none added. The new reads use Prisma `groupBy` and the existing tagged-template coverage query.
- Data exposure: the 422 `details` carry only the field path and a fixed Indonesian message with the shippable number. No other record is named.
- Posted records (S13): no update or delete path changed. A completed PO still needs the correction reason and refuses a raise above the room.
- Contract (H06): `shippable_qty` is one additive required response field. The API fills it from the same rule that the write path uses (`shippableQty`).

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /purchase/tracking/:poSlug/shipments | ok: room is server side; a reason does not allow an excess (S10) | ok: replay returns the stored result; a refused request leaves no row | ok: tracking write grant and category scope unchanged, tests unchanged | ok: a PO Item of another PO is 404 | ok: a quantity above the room is 422 at `items.<n>.quantity`; a quantity of 900,000,000 is refused | ok: a completed PO answers 409 before the check | n/a |
| PATCH /purchase/tracking/:poSlug/shipments/:shipmentSlug | ok: only a raised quantity is checked, against the stored quantity | ok: unchanged revision and replay rules | ok: unchanged | ok: shipment must belong to the PO (404) | ok: a raise above the room is 422; a lower quantity passes | ok: an arrived shipment keeps its items locked (409) | n/a |

### Coverage (owasp.md)

- Idempotency: not found (see above). Race conditions: not found: the check runs under the PO lock and the held-lock test proves one winner. N+1: not found.
- A01 Access control / API1 / API5: not found: no route, permission, or scope change; the 401, 403, and 404 tests stay green.
- A02 Misconfiguration / API8, A03 Supply chain, A04 Cryptography, A07 Authentication / API2, API9 Inventory, API10 Third-party: n/a: no config, dependency, token, route, or outbound call changed.
- A05 Injection: not found: no raw SQL added.
- A06 Insecure design / API6: not found: the refusal closes a way to record a shipment above the receivable quantity (BR31).
- A08 Data integrity: not found: the rule runs in the command transaction; the change journal and the shipment rows are written only after it passes.
- A09 Logging and alerting: not found: no log line changed; the new error is a `ValidationError` without a secret.
- A10 Exceptional conditions: not found: the refusal is 422, not 500.
- API3 Object properties: not found: one additive response field, no internal field exposed.
- API4 Resource consumption: not found: no new list or body; two bounded queries per write.

Final branch check (orchestrator verify on `a2d6a9bd7`, code `9ed43035b`): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → `security-quality: PASS (119 changed files, 2 security scope(s))`; full suite green (API 7,483 pass, migration 342 pass and 3 skip, web logic 3,653 and UI 2,670 pass, build, parity strict); `bun audit` 16 advisories, identical to origin/main (pre-existing).

Final branch check after the follow-ups (merge of origin/main, FU2 dependencies, FU4 test fix; orchestrator verify on `c41f84a73`, code `a9d6a41ad`): `security-quality: PASS (126 changed files, 2 security scope(s))`; API 7,500 pass, migration 342 pass and 3 skip, web logic 3,677 and UI 2,715 pass, build, parity strict; `bun audit` 11 advisories accepted (archunit-only minimatch and brace-expansion; csv-parse 6.2.1, columns path unused in production).
