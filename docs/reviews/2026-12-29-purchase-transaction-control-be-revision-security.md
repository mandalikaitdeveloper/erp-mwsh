# Security review — purchase transaction control, be-revision track (T31–T36)

Plan: `docs/plans/2026-12-29-purchase-transaction-control.md`, task T37.
Diff: `git diff 8bed03f2a6..HEAD -- apps/api` (T31–T36, R008; 8bed03f2a6 is the Fork SHA, so the diff holds only track work).
Reviewer: claude:claude-sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api/src/modules/application/purchase/po/revision (request classification, approve, return, withdraw, split request and apply, read shared helpers, routes), apps/api/src/modules/application/purchase/po/amend (request and core), apps/api/src/modules/application/purchase/internal/purchase-order-revision.shared.ts, tests under apps/api/src/test/purchase/po and apps/api/src/test/fixtures
Skill: backend-security-review
Findings: no high or medium finding in the production code. F1 and F2 (low, test only, T07): two old tests still ran the amend through the endpoint, which now stores a waiting request, so the T31 sweep of plan N10 was not finished. F3 (low, test only, T02): the guarded route list of `forbid-act-as.routes.test.ts` did not list the two new decision routes. F4 info (S05): the revision decisions answer 404 before the category 403. F5 info (S22): the approve controller buffers up to two files before the service check. F6 info (S19): an S3 object can stay orphaned after a crash between put and commit.
Remediation: F1 and F2 fixed in `025478a381`. F3 fixed in `151db677d6`. F4, F5, and F6 rejected, dispositions below.
Re-review: The full suite (`bun run --cwd apps/api test`, parallel workers, log `/tmp/purchase-revision/PU3/t37-suite.log`) gave 15656 pass, 19 fail, 3 errors before the fixes. 13 of the 19 are the golden cases of `po.cancel-dialog.integration.test.ts` (new optional key `splittable_qty`; plan N11, re-recorded in T73). The other 6 are F1 (2 in `po.cancel-close.test.ts`), F2 (3 in `po.cancel-locks.test.ts`), and F3 (1 in `forbid-act-as.routes.test.ts`); the 3 errors are the timeouts of F2. After the fixes, the files run alone: `po.cancel-close.test.ts` and `po.cancel-locks.test.ts` 26 pass, 0 fail (cancel-locks 4 pass, 0 fail); `forbid-act-as.routes.test.ts` 222 pass, 0 fail. The full suite was not run again after the fixes. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (arch 131 pass, 0 fail; tsc clean), and `typecheck:heap` exit 0 after the fixes; `check:conventions` 0 error, 1 warn (old R007 in `item-forecast.service.ts`). `bun scripts/check-parity.ts`: exit 0, 0 error, 0 warn. Refreshed after CODE review r1 (no security finding; data fix r1-s8-F1, `f7760ca230`): the PO snapshot now stores `category_id`, `treatment`, and `billed_by` of each charge, `viewOfSnapshot` fails closed without them, and the default category is removed, so the read of an applied split counts a DISCOUNT or INPUT_VAT charge as the writer did (`bun run --cwd apps/api test ./src/test/purchase/po/revision`: 169 pass, 0 fail; `typecheck:heap` exit 0; `check:conventions` 0 error). The last line of `bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (51 changed files, 1 security scope(s))`.
Status: PASS

Routes reviewed: 6 revision routes in `revision.route.ts` (2 reads, approve, return, withdraw; mounted from `amend.route.ts`, N8) and `PATCH /:slug/amend` (request path, with `split_lines`, `split_charges`, `terms_b`). Each registration has `requireAnyPerm(...)` as its first middleware, then `validate(...)`. Approve and return also have `forbidActAs`. Approve has a `bodyLimit` of 2 × 50 MB + 1 MB. The service checks the category key again after the 404 (`readHead`, then again under the lock).

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`apps/api/src/test/purchase/po/po.cancel-close.test.ts` — the amend of the BR14 cases ran through the endpoint (T07, N10; test only).**
   Risk: the amend of a quantity now stores a waiting request and changes nothing, so the second close of AC27 and AC28 asked for more than the open quantity (422) and the BR14 behavior had no proof.
   Status: fixed in `025478a381`. The helper `amendTo` uses `amendNowForTest` (the applied core under the N6 locks). Both cases are GREEN.
2. **`apps/api/src/test/purchase/po/po.cancel-locks.test.ts` — the AB7 race proof (T07, N10; test only).**
   Risk: R1, R2, and R3 sent the amend through the endpoint, which no longer writes, and the proof of "the second writer waits on the Supplier row" ignored the unit lock that N6 step 2 takes before the Supplier row. The three races proved nothing.
   Status: fixed in `025478a381`. The amend side runs the applied core (`amendNowForTest`) and answers with the shape of `error.handler.ts`. The waiter query also counts the advisory unit lock. A probe showed the second writer waiting on that lock, blocked by the first. R1, R2, and R3 are GREEN with their state assertions unchanged.
3. **`apps/api/src/test/middleware/forbid-act-as.routes.test.ts` — the guarded route list (T02, S14, AB5; test only).**
   Risk: the exact-list test fails for the new routes, and the act-as 403, the 401, and the normal-token cases did not cover them.
   Status: fixed in `151db677d6`. `POST …/revisions/:revision_slug/approve` and `…/return` are in `BR7_ROUTES`. The withdraw stays off the list on purpose (BR29: act-as follows the request routes).

## Info

4. **Revision decisions — 404 before the category 403 (S05).**
   Disposition: no fix. `requireAnyPerm` gates the route first. `readHead` reads the PO and the revision, then checks the category key of the action. A holder of the key of one category can tell that a slug of another category exists. Slugs are random and the same order exists in the other PO routes.
5. **Approve — two files buffered (S22).**
   Disposition: no fix. `bodyLimit` caps the body at 2 × 50 MB + 1 MB. Only holders of an approve key and not the requester or the PO creator reach the service. Magic bytes are checked before storage.
6. **Signed documents — orphan object after a crash (S19).**
   Disposition: no fix, as in the be-approval-doc review. `withSignedDocumentObject` deletes the object on a refusal or a replay. A crash between put and commit leaves one object under a random key.

## Carried from T34: does the shipment-item writer take the PO row lock (D19)?

Yes. Every write of `purchase_tracking_shipment_items` runs inside `executeCommand` (`apps/api/src/modules/application/purchase/tracking/tracking.service.ts:785`), which calls `lockPurchaseOrder(tx, command.poSlug)` before the command runs. That helper (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:959`) takes the Supplier row first and then the PO row `FOR UPDATE` (`lockPurchaseOrderSupplierFirst`, line 963). The two writers are in the `run` callbacks of `executeShipmentSave`: the create at `tracking.service.ts:1566` (`purchaseTrackingShipmentItem.createMany`) and the update at `tracking.service.ts:1805` and `:1806` (`deleteMany`, `createMany`). No other production file writes the table. The split approve locks every PO of the family in N6 step 4, so a shipment save and a split approve of one PO run one after the other, and the movable quantity of D19 that the approve reads under the locks cannot grow by a shipment that commits later.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| Revision request, classification, one waiting row (BR19–BR21, AC29) | `revision.request.test.ts`, `revision.request.races.test.ts`, `revision.routes.test.ts` (second waiting amend: 409) |
| Approve of an AMEND or CANCEL_REMAINDER with document, re-run on the current data (BR4, BR22, BR23) | `revision.decide.test.ts`, `revision.decide.races.test.ts` |
| Return and withdraw, 400 on a bad reason, AC42 403 and 409 (BR21, BR29) | `revision.decide.test.ts`, `revision.routes.test.ts` |
| Split request: movable quantity, series guard, charges, terms (BR24, BR28, D19, AC39) | `split-ab.request.test.ts`, `split-ab.series-guard.test.ts` |
| Split approve: family locks, next letter, PO B, two documents, WO sums (BR25–BR27, N16) | `split-ab.apply.test.ts`, `split-ab.races.test.ts` |
| Reads: list, one row, compare rows, proposed state, split read (BR19) | `revision.read.test.ts`, `revision.routes.test.ts` |
| Routes: 401, 403, AB1, AB5, body limits, strict bodies, one log per write (AC37) | `revision.routes.test.ts` (27 tests), `forbid-act-as.routes.test.ts` |

## Coverage (owasp.md)

- Idempotency: not found — approve, return, and withdraw store scope `po:<po id>:revision_<action>:<actor id>`, the lowercased key, and the hash of `{ revision_slug, document sha256 (A and B) }` or `{ revision_slug, reason }` in `purchase_order_decision_requests`. A replay (also a parallel one, through P2002) returns the first result and writes no log, no object, and no second row. The split request uses the amend key.
- Race conditions: not found — approve locks by N6 (Supplier rows, PO rows of the whole split family in ascending id, items, WOs). A family that grew between the read and the locks rolls back and retries at most 3 times. The revision row closes with a guarded `updateMany` on `status = PENDING`; a one-pending unique index guards the request. Return and withdraw lock the PO row only. Held-lock tests exist (`revision.decide.races`, `split-ab.races`, `po.cancel-locks`).
- N+1: not found — the list is one query with `take` 100 plus one name query; the one-row read sends a fixed set of queries. The apply writes lines, allocations, and terms with one `VALUES` statement each.
- A01 Access control / API1 / API5: not found — `requireAnyPerm` first on every route; the service checks `:approve`, `:amend`, or `:order` of the PO category; the actor comes from the token; the requester and the PO creator cannot decide (AB1); act-as cannot approve or return (AB5).
- A02 Misconfiguration / API8: not found — no CORS or header change; `bodyLimit` on the approve.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — sha256 of the document and of the request for equality only.
- A05 Injection: not found — tagged templates only (`$queryRaw`, `$executeRaw` with `Prisma.sql` and `Prisma.join`). No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found — abuse-case walk below.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — each approve is one transaction with the revision row, the history rows, the documents, and the stored result; WO sums are checked before and after the split (N16); the totals and terms of both POs are recomputed on the server; the manual terms of PO B must equal its payable.
- A09 Logging and alerting: not found — one activity row per write with the slug and the type; the reason, the file name, and the storage key are not logged; a replay logs nothing.
- A10 Exceptional conditions: not found — guard failures of the core become 409 `PO_REVISION_GUARD_FAILED` with the code and the fixed text of the guard. No Prisma text leaks.
- API3 Object properties: not found — strict schemas for every body; the approve form schema is strict; arrays have `.max()`.
- API4 Resource consumption: not found — see F5; `take` 100 on the list; `split_lines` max 100; terms max 20.
- API7 SSRF / API10 Third-party APIs: n/a — no outbound call except the S3 put and delete of the own bucket.
- API9 Inventory: not found — the new paths are in `api.md`; the routes mount before `/:slug`.

## ✅ Checked, no issue

- Authorization: 6 revision routes and the amend route gated, with 401 and 403 tests; the category key is checked again under the lock.
- SQL: no raw SQL outside tagged templates; no `await` in a loop over rows in the revision code.
- Input: `validate("param"|"json", …, 400)`; the multipart text parts parse with the strict shared schema (400 before 422); files pass `readSignedDocumentPart` (magic bytes, 50 MB, PDF, JPEG, PNG only).
- Storage: keys are random and name the PO id (`withSignedDocumentObject`); the object is deleted when the transaction does not keep it.
- Fraud and integrity: the client sends slugs, quantities, choices, a reason, and the key; the server computes the totals, the numbers, the letters, the status, and the actor.
- Series guard: a PO of a split family keeps its number (422 `PO_SPLIT_NUMBER_LOCKED`); the letter limit is checked at the request and again under the locks.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH /:slug/amend (request, split) | ok — strict body; the server classifies and computes | ok — replay by key, one waiting row | ok — 403 without `:amend` of the category | ok — 404 unknown slug; 422 for a foreign item or charge | ok — quantity above the movable quantity is 422; manual terms must equal the payable | ok — wrong status 422, stale version 409 | n/a |
| GET /:slug/revisions, /:revision_slug | n/a | n/a | ok — 403 without a read key of the category | ok — 404 | n/a | n/a | n/a |
| POST …/approve (multipart) | ok — unknown part or key 400; status and actor from the server | ok — replay returns the first result | ok — 403; requester, PO creator, and act-as refused | ok — 404; a revision of another PO is 404 | ok — guards run again on the current data (BR22) | ok — not pending 409 | ok — magic bytes, 50 MB per file, body limit |
| POST …/return | ok — strict body | ok — replay | ok — 403 | ok — 404 | n/a | ok — not pending 409 | n/a |
| POST …/withdraw | ok — strict body; reason 1–500 | ok — replay | ok — 403 without the request key of the type (AC42) | ok — 404 | n/a | ok — approved row 409 | n/a |

## Scan output

`bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (51 changed files, 1 security scope(s))`. BSEC findings: 0.
