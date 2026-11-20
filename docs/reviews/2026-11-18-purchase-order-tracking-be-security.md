# Security review: purchase order tracking (track be)

Date: 2026-11-18 · Branch: `feature/purchase-order-tracking-be` · Reviewed: `git diff 317b3a7e0..b00d8cad7`
Plan: [2026-11-18-purchase-order-tracking](../plans/2026-11-18-purchase-order-tracking.md), task T10
Module docs: [tracking README](../modules/purchase/tracking/README.md) (BR1–BR30, AC1–AC42, AB1–AB7)

Scope: apps/api (modules/application/purchase/tracking, purchase.route.ts mount, tests under src/test/purchase/tracking and src/test/migration/purchase-tracking.test.ts, src/test/setup.ts)
Skill: backend-security-review
Findings: no 🔴 finding. One scanner finding, fixed: F0 (BSEC001 on all eight routes: the guards used shared constants, not a literal `requirePerm` call). One coordinator finding, fixed: C1 (a first production record on a completed PO was accepted; BR20 allows correction of existing tracking only). Six 🟡 findings with dispositions: F1 kept, F2 fixed, F3 kept (verified), F4 pending QA, F5 confirmed by ARC, F6 kept (verified). Details below.
CODE round 1 (BE): all accepted findings are fixed in `7343af0ef`, `34eff5ba6`, `9f7d0ec53`, `245239069`, `ed2ac4b3d`, `1a2803d38` and `183e24129`; see "CODE round 1 (BE) dispositions" below. No new 🔴 finding.
Remediation: F0 fixed in `cce01a194` (each route names `requirePerm(PERMISSIONS.purchase.trackingRead)` and, on writes, `trackingWrite` inline). C1 fixed in `3ebc10b75` (RED: a RECEIVED PO with no production record answered `ValidationError REASON_REQUIRED` instead of 409; now `setProduction` answers 409 `PO_NOT_EDITABLE` before the reason and revision checks; correction with a reason, active creation and committed replay keep their tests). F2 fixed in `b00d8cad7` (RED: the service still called `purchaseTrackingShipment.findMany` for open shipments; now one `groupBy` per page returns the earliest open ETA and the count of open shipments without an ETA).
Re-review: R6-F1 on base `14baf1c00`: `bun test --serial src/test/purchase/tracking`: exit 0, 139 pass, 0 fail; `NODE_OPTIONS=--max-old-space-size=8192 bun run typecheck` in `apps/api`: exit 0. Earlier: r6 spec on base `d78f7bb2d` (migration renamed to `20261120090000_purchase_order_tracking`, then the Q8 test). `git grep -n 20261119160000 -- apps packages`: no output. `_prisma_migrations` renamed in `flamboyan_pot_contract` and `flamboyan_pot_contract_test`, `prisma migrate deploy` applied `20261119170045_forecast_group_name_trgm`, `prisma migrate status`: up to date on both. `bun test --serial src/test/migration/purchase-tracking.test.ts`: exit 0, 12 pass, 0 fail. `bun test --serial src/test/purchase/tracking`: exit 0, 138 pass, 0 fail (includes the Q8 test). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0. Earlier: CODE round 1 on source HEAD `183e24129`. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0, conventions 0 error and 1 warn (R007 in `forecast/settings/settings.service.ts:171`, outside this diff), arch 31 pass and 0 fail in 91.33 s, `tsc` no output. An earlier gate attempt at the same source failed only on two arch timeouts (N1 at 120 s, AC28 at 60 s) while the machine load average was about 66 beside the FE gate; the rerun on a quiet machine passed, and the first rerun's five `tsc` errors were test-only indexed-access types fixed in `183e24129`. `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/middleware/request.logger.test.ts` (serial): exit 0, 138 pass, 0 fail (tracking 130, logger 8) in 14.76 s; one earlier combined run under load reported 137 pass and 1 fail, and every suite passed alone (write 52, read, snapshot and logger 51, routes, limits and RPC types 35). `NODE_ENV=test bun test --serial src/test/migration/purchase-tracking.test.ts`: exit 0, 12 pass, 0 fail. `bun run check:parity` (non-strict): exit 0, 0 error, 0 warn. Strict parity is not run before integration. The full `test:migration` suite was not rerun: no migration, schema or `setup.ts` change. `bun run check:security -- --base 732cf3aaf3b8db8b1825cd242435b81e2aa7edf0 --head HEAD` after the evidence commit: exit 0, `security-quality: PASS (40 changed files, 1 security scope(s))` (its first run failed only because this line had lost the `Re-review:` prefix; fixed and rerun). Earlier track checks on `b00d8cad7` follow. `bun run --cwd apps/api test src/test/purchase/tracking/` (serial, no pipe): exit 0, 98 pass, 0 fail (read 34, write 44, routes 20). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0, conventions 0 error and 1 warn (R007 in `forecast/settings/settings.service.ts:171`, outside this diff), arch 31 pass, 0 fail, `tsc` no output. `bun run check:parity`: exit 0, 0 error, 0 warn. Migration tests not rerun: the continuation changes no migration, schema or `setup.ts` (last run on `d0effffd2`: 267 pass, 3 skip, 0 fail). `bun run check:security -- --base 732cf3aaf3b8db8b1825cd242435b81e2aa7edf0 --head HEAD` on `b00d8cad7`: exit 0, `security-quality: PASS (33 changed files, 1 security scope(s))`; the earlier run on `cce01a194` printed the same line after the BSEC001 fix (its first run exit 1, 8 BSEC001 findings).
Status: PASS

`Status: PASS` follows the skill rule "PASS only when no 🔴 finding remains".

## Routes reviewed

Eight routes in `tracking.route.ts`, mounted at `/tracking` in `purchase.route.ts`.

| Route | Middleware order | Validation |
|---|---|---|
| `GET /` | `requirePerm(purchase:tracking:read)` | query 400 |
| `GET /:poSlug` | tracking read | param 400 |
| `GET /:poSlug/shipments` | tracking read | param and query 400 |
| `GET /:poSlug/shipments/:shipmentSlug` | tracking read | param 400 |
| `GET /:poSlug/changes` | tracking read | param and query 400 |
| `PUT /:poSlug/items/:poItemSlug/production` | tracking read, then tracking write | param 400, body 422 |
| `POST /:poSlug/shipments` | tracking read, then tracking write | param 400, body 422 |
| `PATCH /:poSlug/shipments/:shipmentSlug` | tracking read, then tracking write | param 400, body 422 |

The diff adds no permission key (T4 registered them) and no change to `@erp/shared`. The sibling `/po` routes are untouched. The service repeats the grant check (`assertWriteAccess`, category scope) so a controller reuse cannot skip it.

## Business rule coverage (checklist 0)

| Rule | Test (file → name part) |
|---|---|
| BR1, BR18, BR19, BR25 | read → status tabs, AC1, AC27 and AC36, AC39 |
| BR2, BR3, BR28 | read → AC3, AC4 and AC40; write → AC3 and AC11 |
| BR4, BR7, BR8 | read → AC5, AC14, QC count corrections, AC9, AC10 |
| BR5 | read → AC31, Jakarta calendar days, AC6, arrived shipment |
| BR6, BR12 | read → AC7 and AC20; routes → AC15, AC7 and AB4, AC17 and AB5 |
| BR9, BR10 | write → AC11, AC12, AC13 |
| BR11 | write → AC8; routes → AC8 |
| BR13–BR15 | write → AC18 and AC21, AC22 |
| BR16, BR17 | write → AC23 and AC24, confirmed total, AB3; read → AC25 |
| BR20, BR21 | write → AC28 and AC30 |
| BR22, BR30 | write → AC32, AC33, AC42 |
| BR23, BR27 | write → AC34 and AB7, AC38; routes → AC34 |
| BR24 | routes → AC35 (no export route) |
| BR26 | read → AC37, AC27 and AC36 |
| BR29 | write → AC41 |
| AB1 | write → repeated confirmation, racing identical creates, production replay |
| AB2 | write → stale revision, two writers with one revision |
| AB3 | write → reduced ordered quantity after shipment |
| AB4, AB5 | routes → AC7 and AB4, AC17 and AB5 |
| AB6 | read → AC39 (see F4) |
| AB7 | write → held PO lock, cancellation commits first |

No rule lacks a test. AC16 is a frontend screen case and stays with the FE track.

## Dispositions

| ID | Disposition | Evidence |
|---|---|---|
| F1 | Kept. Bounded, category-scoped Purchase search; no semantics change. | Same behavior as the existing PO list. |
| F2 | Fixed in `b00d8cad7`. | Read test "F2: open shipments reduce to one grouped result per PO" covers open, arrived, missing ETA, no-ETA-only, all-arrived and history POs; a structure assertion on `loadFacts` requires the `groupBy` and forbids `purchaseTrackingShipment.findMany`. Jakarta-day overdue math, earliest ETA and history behavior are unchanged (the older AC31, boundary and next-ETA tests still pass). |
| F3 | Kept; verified. | `Account.email` is `VARCHAR(100)` (`schema.prisma:204`), the auth schema caps the email at 100 characters (`packages/shared/src/auth/auth.schema.ts:4`), and `actor_id` holds the account UUID (36 characters). The tracking columns match these widths. |
| F4 | Service-level evidence added in R1 (test M1); black box stays with QA. | The read test "AB6 and AC39" posts a receipt, runs the real receipt reversal service, and observes coverage reopen and the PO move from History to Active with no manual status write. The QC count correction test is kept and labeled as separate BR4 evidence; it is never counted as a reversal. QA still runs AB6 and AC39 black box against the running application (T20). |
| F5 | Confirmed by ARC; documented here for O7 T18 (API docs). | Totals use net ordered quantity. `missing_eta` is active-only. A production or shipment record makes tracking available in history. PUT production replaces the record. An unknown or foreign child answers 404. A write to an untracked lifecycle state (draft, pending approval, cancelled) answers 409 `PO_NOT_EDITABLE`. |
| F6 | Kept; verified. | The activity event holds the PO slug, the item or shipment slug and the production stage only. It is written after a successful write, so the slugs exist in the database; the shipment slug is `trk-` plus a server UUID. No notes, references, dates or reasons reach the event (route tests assert this). |
| C1 | Fixed in `3ebc10b75`. | Write test "C1 (BR20)" and the route assertion on a RECEIVED PO. |

Coverage still pending QA: black-box AB6 and AC39 against the running application with a posted receipt reversal; the black-box cases AC1–AC42; the PO amendment workflow for AB3 (the backend test only recalculates after a direct `cancelled_qty` change); AC16 and AC35 menu and export-action behavior on the FE track; exports and the integration PO API were not exercised by a tracking test.

## CODE round 1 (BE) dispositions

Source: `docs/reviews/2026-11-18-purchase-order-tracking-code-be-r1.md` in the coordinator worktree. Head before the fixes: `f402d9dc1`. All accepted findings are implemented in focused commits; the shared contract, Prisma schema, migration SQL, other features and remote state are unchanged.

| Finding | Result | Commit | RED → GREEN |
|---|---|---|---|
| Service 1 (HIGH): one snapshot per read | Fixed: `readSnapshot` runs each read in one read-only RepeatableRead transaction; every helper takes its client. Reads inside run sequentially (concurrent queries on one pg client are deprecated). | `9f7d0ec53`, `ed2ac4b3d` | 7 tests RED (seam never fired, reads outside a transaction) → GREEN; mutation replacing the snapshot with plain reads failed all five S1 tests; restored |
| Service 2: removed allocation skips the reason | Fixed: reason check over the union of previous and next confirmed items | `245239069` | RED (2 of 4 new tests) → 48 pass |
| Service 3: allocation bound caps the total | Fixed: per-allocation bound kept, computed-total cap removed | `245239069` | RED (cumulative 1.1e9 rejected) → GREEN |
| Service 4: journal lacks entity slug | Fixed: `po_item_slug` and `shipment_slug` added to snapshots; older rows stay readable | `245239069` | RED → GREEN |
| Service 5: reason before shipment ownership | Fixed: lifecycle, then shipment lookup (404), then reason, then revision | `245239069` | RED → GREEN |
| Service 6: audit mapper relabels events | Fixed: target and operation pair validated; invalid values throw a plain Error (logged generic 500, never a hand-thrown 500) | `9f7d0ec53` | RED → GREEN |
| Routing 1: request logs copy tracking bodies | Fixed: `createRequestLogger({ omitBody })` decided before the route runs; configured in `app.ts` for the tracking path; default logger unchanged | `7343af0ef` | RED (export missing) → 8 logger tests |
| Routing 2: no byte limit before JSON parsing | Fixed: `bodyLimit` 256 KiB after both permission checks; the worst valid body (about 153 KB of escaped slugs) passes; with and without Content-Length gives 413 | `34eff5ba6` | Mutation RED (limit disabled: 413 became 422) → GREEN |
| Routing 3: RPC types dropped | Fixed: chained registrations through the tracking router, the Purchase router and `app.routes.ts`; BSEC001 guards stay inline per route (structure test); compile-only assertion of all eight methods through `AppType` | `34eff5ba6` | `tsc` RED (property `api` missing on the client type) → GREEN |
| Routing 4: replay status in API docs | Not changed here: ARC task T18 documents 201 for creation and 200 for replay with the same DTO | n/a | n/a |
| Tests M1: AB6 uses a proxy | Fixed: real receipt reversal service; QC correction kept as separate BR4 evidence | `ed2ac4b3d` | GREEN (35 read tests) |
| Tests M2: AB7 waiter | Fixed: exact holder pid in `pg_blocking_pids`, fail on timeout, release in `finally`, both awaited, zero rows asserted | `ed2ac4b3d` | GREEN |
| Tests M3: AB2 any conflict | Fixed: two actors, `STALE_VERSION` code, stored winner, single journal row | `ed2ac4b3d` | GREEN |
| Tests M4: rollback | Added: actor id longer than the journal column (VARCHAR(36)) with a normal audit email fails only the journal insert; shipment, allocations and production do not survive, an update keeps its revision and allocation set; no trigger or schema change | `ed2ac4b3d` | Mutation RED (header written outside the transaction) → GREEN |
| Tests M5: AB4 scope before paging | Fixed: newer inaccessible PO, `take=1`, accessible row, own totals and count | `1a2803d38` | GREEN |
| Tests M6: AB5 partial | Fixed: raw list, detail and `/po/lines` responses, seeded rows present, key-level check at any depth; exports and integration not exercised | `1a2803d38` | GREEN |
| Tests M7: F6 activity | Fixed: exact minimal text and actor per action, distinct secrets, counts unchanged after replay and rejection | `1a2803d38` | GREEN |
| Tests M8: cleanup ownership | Fixed: cleanup removes only rows of the POs the fixture seeded, children first, plus their activity events and an owned receipt sequence row | `ed2ac4b3d` | 122 → 138 pass with no leftover rows |
| Tests L1–L4 | Fixed: guard order before validation; explicit 200 and raw change keys; replay DTO equality, conflict code, same key on another PO; equal-timestamp journal ties and revision-based event identification | `34eff5ba6`, `ed2ac4b3d`, `1a2803d38` | GREEN |
| Tests L5–L8 | Fixed: exact foreign-key and index catalog; the F2 test is labeled structural; AB3 is labeled downstream recalculation; mounted route inventory across methods; OWASP IDs and mapping aligned with the canonical block above | `1a2803d38`, this file | GREEN |

## CODE round 2 (BE) dispositions

Source: `docs/reviews/2026-11-18-purchase-order-tracking-code-be-r2.md` at coordinator commit `902719ab2`. Reviewed head `100e7aec0`. The BE-owned findings are fixed; the database and the shared contract are unchanged. Summary scope: these are backend fixes only. **ARC task T18 (the 256 KiB limit with 413 on all three mutations, and 201 for creation with 200 for replay, in the API records) stays pending with the coordinator.**

| Finding | Result | Commit |
|---|---|---|
| RPC responses lose the DTO and status | Superseded by the coordinator decision at `6e9d01f4f`: the approved design only needs typed registration of the eight routes through the existing `AppType`; FE uses `apiFetch` with `@erp/shared`, and H04/H05 are met by mapped DTOs through `sendSuccess` with the right HTTP status. The first fix (`cf09e7238`, a `reply` wrapper with DTO and status assertions) was reversed by a new commit `f82da5c14`. The R1 route assertions return (all eight methods through `AppType`); response shapes and the 201 create and 200 replay statuses stay covered at runtime by the route tests. The DTO checks are representative, not exhaustive: the AC20 test parses the list, detail, shipment list, shipment and change list bodies with their shared schemas, and the write tests parse the saved production and shipment; there is no per-route compile-time DTO assertion. Create answers 201 once and 200 on an identical retry, and the production and update replays answer 200. | `cf09e7238` (reversed), `f82da5c14` |
| Body limit missing from API records | ARC T18; not changed here. | n/a |
| Database accepts an invalid journal target and operation pair | Deferred as dispositioned: it needs its own migration and an existing-data check, outside the locked contract. The read guard reports invalid stored data as a generic integrity error (unchanged, tested). | n/a |
| Snapshot waiter accepts unrelated lock waiters | Fixed: the seam matches a backend blocked by the holder's pid (`pg_blocking_pids`) whose current statement reads the expected child table (`purchase_tracking_shipment_items` for detail and list, `purchase_tracking_shipments` for the shipment reads, `purchase_tracking_changes` for the journal) before it commits. | `d96670b04` |
| Declared and streamed body paths not distinguished | Fixed: the oversized-body test builds both `Request` objects, asserts the declared header equals the byte count (above 256 KiB) on one and the absence of the header on the streamed one, then asserts 413 for each on all three mutations. | `d96670b04` |
| AB7 uses create; readiness can hang | Fixed: AB7 now runs for create and for shipment PATCH (revision, allocation set and journal unchanged after the denial); readiness races the holder and rejects when the holder fails before it holds the lock (tested, no write starts, well under the 5 s loop); the holder and the write are awaited in `finally`. | `d96670b04` |
| Raw PO-only checks omit lines and use a tracking writer | Fixed: list, detail and `/po/lines` raw responses use the PO-only token with the seeded rows present. | `d96670b04` |
| Activity assertions can miss unexpected records | Fixed in two steps: the test first inspected every later record of the actor after the actor's own baseline (`d96670b04`); round 3 widened it to the global baseline (see the R3 table). | `d96670b04` |
| Cleanup removes shared sequences and loses retry state | Fixed in two steps: the receipt-sequence cleanup was removed (the global reset owns it) and registry ids were forgotten only after the deletes succeeded (`d96670b04`); round 3 made the whole cleanup one transaction (see the R3 table). | `d96670b04` |
| Rejection logger cases can miss the body path | Fixed: the refused and unauthenticated requests declare `Content-Length`, the condition under which the shared logger would re-read a small body, and the metadata stays without the body. | `d96670b04` |
| Inventory ignores all `ALL` registrations | Fixed: `ALL` entries under the tracking path must equal the explicit expected list (empty: the guards sit on the parent mount), and only those are excluded. | `d96670b04` |
| Evidence lacks the scanned commit and worktree status | Fixed: see "Verification record (R2)" below. | this file |
| Evidence marks ARC work as complete | Fixed: the sentence above states the backend fixes and leaves T18 pending. | this file |

## Verification record (R2)

Every run names its source commit. The test-store lease is `flamboyan_pot_be_test` with Redis DB 13, held by this worker alone and run serially. Host load averaged 95–119 for part of this round (other agents), so heavy checks were queued by the coordinator.

| Check | Source | Result |
|---|---|---|
| `bun run --cwd apps/api typecheck` (superseded) | the typed `reply` code and assertions of `cf09e7238` (reversed later); the test edits of `d96670b04` came after it started | exit 0, no output, over 21 minutes under host load; not evidence for the corrected source |
| Focused suites before the RPC correction | `d96670b04` | snapshot 7, write 54, limits 9, routes 25, read plus rpc-types plus logger 45: all exit 0, 0 fail (superseded by the runs below) |
| `tracking.routes.test.ts` | `f82da5c14` (corrected source) | exit 0, 25 pass, 0 fail |
| `tracking.write.test.ts` | `f82da5c14` | exit 0, 54 pass, 0 fail |
| `tracking.read.snapshot.test.ts`, `tracking.routes.limits.test.ts`, `tracking.read.test.ts`, `tracking.rpc.types.test.ts`, `request.logger.test.ts` | `f82da5c14` | exit 0, 61 pass, 0 fail |
| Full API gate (conventions, arch, typecheck), worker attempts on `cde5b8707` | three attempts by this worker, none passed: killed by Claude Code under memory pressure during `check:conventions` (load about 160); exit 1 with arch timeout in AC28 (138.8 s against 60 s) while another full API suite ran; exit 1 with arch timeouts in N1 (136.2 s against 120 s) and AC28 (77.6 s against 60 s) while a full FE vitest ran. `tsc` never ran in those attempts. | not a pass; recorded as failed host-contention attempts |
| Full API gate, coordinator observation (recorded in the R3 disposition record) | `cde5b8707` | exit 0, 31 architecture passes, clean `tsc`; the worker did not observe this run |

Remaining scope after the R2 round: strict parity after integration, ARC T18, and the QA items already listed above (black-box AB6 and AC39 with a posted reversal, the AB3 amendment workflow, exports and the integration PO API).

## CODE round 3 (BE) dispositions

Source: `docs/reviews/2026-11-18-purchase-order-tracking-code-be-r3.md` at coordinator commit `091bcf954`. Reviewed head `cde5b8707`. Findings are test and evidence only: production code, the shared contract, the database and the architecture gate are unchanged.

| Finding | Result |
|---|---|
| Snapshot waiter can match another reader of the child table | Fixed: the waiter must be blocked by the holder's pid, run the expected child query, and have begun its transaction and its statement after the holder's transaction started (`now()` read inside the holder). Exactly one match is required: no match fails as an engaged-seam failure, more than one fails as ambiguous. The real database snapshot check is unchanged. |
| Partial fixture cleanup can lose ids needed for retry | Fixed: `cleanupTracking` runs as one transaction, so the ids it derives from the database (incomings, QC warehouses, receipts, stock movements) are never lost by a half-finished attempt; registry ids stay until the transaction committed; shared sequences are untouched. The atomicity rests on the transaction itself and is not covered by a dedicated failure-injection test. |
| Activity filtering misses extra events under the wrong actor | Fixed: the baseline is the latest activity id of any actor, and every later record counts when it belongs to the actor or names a fixture PO slug; the expected list is the actor's three events. |
| Scan evidence omits the full base, head and worktree state | Fixed: see "Scan record" below. |
| Logger test does not require metadata for each rejection | Fixed: the three expected method, path and status combinations (POST 422, PUT 409, PATCH 401) must each match exactly one logged entry, and each entry omits the body. |
| Readiness fault assertion accepts any error | Fixed: the error must name the injected relation (`purchase_tracking_holder_fault_table`) and no write starts. |
| Evidence overstates DTO assertions and closure of ARC work | Fixed: the DTO wording above says representative checks; ARC T18 stays pending. |

## CODE round 6 (BE) dispositions

Source: `docs/reviews/2026-11-18-purchase-order-tracking-code-be-r6.md` at coordinator commit `c5eb3efb5`. Reviewed head `1df4627bcecb8d85f1feb56d3fd4ff24c91a18cf` against base `68723060fdf88ddb7b1d551b3e5c34b0a7cae50c` (the R5 reviewed head). No production defect was reported; production, the shared contract, the database and the architecture tests are unchanged. The R5 verification and scan records stay valid for their inputs (`b51d168ef` suites and typecheck, `1df4627bc` scan); R6 adds records for the new inputs below.

| Finding | Result |
|---|---|
| A failed read can leave another read pending during fixture cleanup | Fixed in test code only. Both two-reader controls start their reads with `Promise.allSettled`, so the helper's `finally` waits for both reads after the holder rollback even when one rejects. The tests then assert both reads settled as fulfilled. The real database seam is unchanged. |
| The R5 record names the diff base as the reviewed head | Fixed above: reviewed head `68723060fdf88ddb7b1d551b3e5c34b0a7cae50c`, base `e0b57325ae8dd7cf23914c255fb7feb62f911600`, as stated in the R5 review record. |
| Restore test can pass without the intended rejection | Fixed. The restore test captures the failure of the two-transaction read and asserts the exact message `expected exactly one reader transaction, the read started 2` and that both reads settled, before it checks the restored `$transaction`. The stricter assertion exposed a real test defect: the second late commit reused the fixed id `late-shipment` that the first read had committed, so the helper failed with `purchase_tracking_shipments_pkey` before any reader started and the old test swallowed it. Late-commit ids now carry the first eight characters of the PO id (the columns are varchar(36)). |

The R6 verification record (committed source, suites, typecheck, scan) is in the closing report and in `/tmp/purchase-tracking/be-code-r6/`.

## CODE round 5 (BE) dispositions

Source: `docs/reviews/2026-11-18-purchase-order-tracking-code-be-r5.md` at coordinator commit `1852e9274`. Reviewed head `68723060fdf88ddb7b1d551b3e5c34b0a7cae50c` against base `e0b57325ae8dd7cf23914c255fb7feb62f911600` (the R3 head; corrected in R6, the first draft named the base as the reviewed head). No production defect was reported; production, the shared contract, the database and the architecture tests are unchanged.

| Finding | Result |
|---|---|
| Reader identity still depends on the timing of other sessions | Fixed in test code only. The test installs a test-local wrapper around the real `prisma.$transaction` (`Object.defineProperty`, not a module mock). The wrapper counts reader transactions at call time and runs `SELECT pg_backend_pid()` inside the exact reader callback, so the pid comes from the reader itself. The holder lock, the RepeatableRead isolation, the real queries and the assertions are unchanged: the reader must be blocked by the holder's pid, wait on a `Lock` event and run the expected child query. The wrapper is restored in `finally`. **Constraint found:** the Prisma client is a composite proxy and its own-property descriptor has no value, so restore puts the captured original function back. Restoring from the descriptor left `$transaction` undefined (two failed attempts, `01570cc0e` and `901fb84db`, fixed in `f0f1328a2`). |
| Multi-reader negative case can pass without both readers reaching the lock | Fixed. The negative control is deterministic: a read that opens two transactions fails before any waiting with the exact message `expected exactly one reader transaction, the read started 2`. The count is taken synchronously at call time. The test awaits every started read before the fixture cleanup runs. A second test proves the wrapper is restored (identity and a working transaction) after a successful read and after a failed identification. |
| Final clean-head scan output needs a traceable report | Fixed. The report is saved outside the scanned commit: `/tmp/purchase-tracking/be-r5/scan.txt` (full base, full head, command, `git status --short`, output, exit). The closing report names it. |
| Several changed suites have only pre-commit evidence | Fixed. All affected suites ran in one serial invocation on the committed clean source `b51d168ef9cf33de14c231673fcb1c898c486973`: exit 0, 142 pass, 0 fail, 791 expect() calls, 7 files (`/tmp/purchase-tracking/be-r5/suites.txt`). Standalone typecheck on the same source: exit 0 (`/tmp/purchase-tracking/be-r5/typecheck.txt`). |

### Verification record (R5)

| Check | Source | Result |
|---|---|---|
| `NODE_ENV=test bun test --serial --timeout 60000 --path-ignore-patterns '**/migration/**'` on `tracking.read.snapshot`, `tracking.write`, `tracking.routes.limits`, `tracking.routes`, `tracking.read`, `tracking.rpc.types` and `middleware/request.logger` tests | `b51d168ef9cf33de14c231673fcb1c898c486973`, committed, worktree clean | exit 0, 142 pass, 0 fail, 791 expect() calls, 13.86 s |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | same | exit 0, no output |
| Full API gate | not repeated by instruction | the R5 change is one test file |

## CODE round 4 (BE) dispositions

Source: `docs/reviews/2026-11-18-purchase-order-tracking-code-be-r4.md` at coordinator commit `575c52cee`. Reviewed head `e0b57325ae8dd7cf23914c255fb7feb62f911600`. No production defect was reported; production, the shared contract, the database and the architecture tests are unchanged.

| Finding | Result |
|---|---|
| Snapshot waiter identity remains unproven | Fixed in test code only (`738336811`). **Constraint:** the service reads through the shared Prisma pool, so a reader cannot be tagged per call from test code; a per-call `application_name` or SQL comment needs a production change, and mocking the Prisma module would leak across suites that share the test process. The reader is therefore identified by exclusion under the exclusive test-store lease (one runner per database and Redis index, serial tests): (1) before the read starts, no backend of the database other than the holder and the monitor connection is working (all others are `idle`), else the test fails as not quiescent; (2) exactly one backend is blocked by the holder's pid, runs the expected child query, and began its transaction and statement after the holder began, else the test fails as ambiguous or as not the expected read; (3) no other backend is working beside it; (4) after the holder commits, the same pid is no longer blocked and the read returns its snapshot result. Two negative tests prove it fails closed: two concurrent readers fail as ambiguous, and a bystander transaction fails as not quiescent. The real database locks, snapshot and assertions are unchanged. |
| Security scan output lacks an accessible record tied to its full base and head | Fixed: see the scan record below; every scan names the full base, the full head, the clean worktree state and the printed output. |
| Tests and typecheck ran before the final commit | Fixed: the snapshot suite and a standalone `tsc` were run on the committed clean source `738336811` (see the R4 verification record). The only change after that commit is this evidence file. |

### Scan record

Base for every scan: `732cf3aaf3b8db8b1825cd242435b81e2aa7edf0`, command `bun run check:security -- --base 732cf3aaf3b8db8b1825cd242435b81e2aa7edf0 --head HEAD`, run in the BE worktree after the evidence commit with `git status --short` empty. Recorded outputs are the printed line `security-quality: PASS (40 changed files, 1 security scope(s))`.

| Head | Worktree | Output |
|---|---|---|
| `1a3cb4ec60d736cc47fc429154f9aeba18f415d9` | clean | PASS (40 changed files, 1 security scope(s)) |
| `cde5b8707f69769682b143aa455e195b926ffbae` | clean | PASS (40 changed files, 1 security scope(s)) |
| `e0b57325ae8dd7cf23914c255fb7feb62f911600` (R3 head) | clean | PASS (40 changed files, 1 security scope(s)) |
| `7383368118e30956625e0f169cbbabd1d85b2bc8` (R4 source head) | clean (`git status --short` empty) | PASS (40 changed files, 1 security scope(s)), exit 0 |
| the R4 evidence head, named in the closing report | clean | PASS, see the closing report |

### Verification record (R4)

| Check | Source | Result |
|---|---|---|
| `bun run --cwd apps/api test src/test/purchase/tracking/tracking.read.snapshot.test.ts` | `7383368118e30956625e0f169cbbabd1d85b2bc8`, committed, worktree clean, load 3.2 | exit 0, 9 pass, 0 fail (7 snapshot and journal tests plus 2 fail-closed identification tests) |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | same | exit 0, no output |
| Full API gate | not repeated by instruction | the coordinator observed exit 0 on `cde5b8707`; the R4 change is one test file |

### Verification record (R3)

| Check | Source | Result |
|---|---|---|
| `tracking.read.snapshot.test.ts` | R3 test edits before the R3 commit (the closing report names the head) | exit 0, 7 pass, 0 fail |
| `tracking.write.test.ts` | same | exit 0, 54 pass, 0 fail |
| `tracking.routes.limits.test.ts` | same | exit 0, 9 pass, 0 fail |
| `tracking.routes.test.ts` | same | exit 0, 25 pass, 0 fail |
| `tracking.read.test.ts`, `tracking.rpc.types.test.ts`, `request.logger.test.ts` | same | exit 0, 45 pass, 0 fail |
| `bun run --cwd apps/api typecheck` (standalone, quiet host, load 4.4) | same | exit 0, no output |
| Full API gate | not rerun in R3 by instruction | the coordinator observed exit 0 on `cde5b8707` |

Reference for the logger and body-limit tests: the 413 body path is refused before the request logger can read it (existing rule: a 413 is never re-read), and tracking paths omit the body in every case.

## 🟡 Findings

1. **F1 — `search` treats `%` and `_` as wildcards (S06, S22).** Prisma `contains` binds the value but builds `ILIKE '%' || $1 || '%'`, so a user can widen the match. The effect stays inside the actor's PO category scope and the 100-character bound, and the existing PO list behaves the same. Proposed fix: none needed for security; if the product wants literal search, escape the two characters in the service. [Likely]
2. **F2 — the open-shipment read has no row bound (D10, S22).** `loadFacts` loads every shipment with no arrival date for the POs of one page. A page holds at most 100 POs, so the cost is bounded by the shipments of those POs. Proposed fix: replace it with a grouped query (`min(eta_date)`, count of open shipments without an ETA, `max(overdue)`), which keeps the result at one row per PO.
3. **F3 — identity columns have fixed widths (D13).** `created_by`, `updated_by` and `act_as_target_email` are `VarChar(100)` and `actor_id` is `VarChar(36)`. A longer account email would end as a 500 from the database. Account emails are bounded below that by the Account schema today. Proposed fix: none now; add a length assertion with the next identity change.
4. **F4 — AB6 is proven with a QC count correction, not a receipt reversal row (T11).** The read test reopens coverage through `seedCountCorrection` and recalculates the status. The reversal fixture does not exist outside the receipt suites. Proposed fix: QA covers a real receipt reversal in black box (AC39, T20).
5. **F5 — three read contracts need the ARC reading confirmed (H06), and two write readings (S10).** Writes: PUT production replaces the whole record (omitted optional fields become empty); a write to a draft or pending PO answers 409 `PO_NOT_EDITABLE`, while reads answer 404; a body item outside the PO answers 404. Totals `ordered_qty` is the net ordered quantity (so shipped plus remaining equals it). `missing_eta` is false on a history PO. `tracking_available` is true for an active PO or any PO with a tracking row. The shared schema is silent on all three. Proposed fix: ARC confirms or corrects the readings before FE builds on them; the code and tests follow the readings above.
6. **F6 — the activity event carries the URL slugs (S26, L139).** The event stores the PO, item and shipment slugs. The service answers 404 for an unknown slug before the event is written, so only stored slugs reach the log; PO and shipment slugs are server generated. Proposed fix: none needed; strip control characters if a controller ever logs a free-text value.
7. **F7 (review r5, medium, S11/T08) — a no-op save reserves no idempotency key.** A save that changes nothing returns the current record without a journal row, so its key is not stored. A retry of that key runs every check again; it returns the current record while nothing changed, or `STALE_VERSION` after another change. A reused key with a different body after a no-op is a new request. Disposition: accepted as documented semantics: a no-op reserves no key; no double write or check bypass, because the PO lock and all checks run before the no-op return; locked by the test `Q8: a no-op save reserves no idempotency key` in `tracking.write.test.ts` and, for the stale retry, by `Q8: retrying a no-op key after another change answers STALE_VERSION and writes nothing` (409, journal count unchanged).

## Coverage (owasp.md)

The block follows `.agents/skills/backend-dev-flow/references/rules/owasp.md` (OWASP Top 10:2025 IDs). Each line names its source or its assertion.

- Idempotency: found, handled. Every write carries `idempotency_key`; the change row stores `po_id`, effective actor and key under a unique index and a SHA-256 of the action, target and normalized body (`tracking.service.ts` `executeCommand`; migration test "replay index" checks the exact columns). Tests: replay returns the first DTO with 200 and writes no second row or event (write and route suites); another body answers 409 `IDEMPOTENCY_CONFLICT`; two racing identical creates give one row; the same actor and key on another PO is a separate command.
- Race conditions: found, handled. Every write takes the Purchase PO lock first, then checks scope, replay, lifecycle, ownership, revision and quantities in the same transaction. Tests: AB7 observes the cancelling holder's backend pid blocking the write in `pg_blocking_pids`, fails on timeout, and asserts no shipment, allocation or journal row; AB2 uses two actors and asserts one success, one `STALE_VERSION`, the stored winner and a single journal row; reads use one RepeatableRead snapshot (see A01 and the snapshot suite).
- N+1: not found by hand review (ERP has no statement-count helper, T09). Reads use a fixed number of sequential queries per page (parent, count, coverage, shipped sum, shipment count, open ETA group, production). The F2 test is STRUCTURAL evidence on the service source (one `groupBy` by `po_id` with `_min` ETA and the ETA count; no shipment `findMany`). Query count and database cost are unmeasured. Writes run no `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: found, handled. Tracking read on every route, tracking write on the three writes, PO category scope per PO, 404 outside the scope, 403 without grants (`tracking.routes.test.ts`, 401 on eight routes, 403 for PO-only, empty and no-category tokens, reader on writes). Guard order is asserted before validation (`tracking.routes.limits.test.ts`). Scope applies before paging and counts (M5). One snapshot covers the scoped parent, children, counts and coverage of each read (`tracking.read.snapshot.test.ts`; a second connection commits a status, category and shipment change while the reader is observed blocked; mutation check confirmed the tests fail without the snapshot). SSRF: n/a, no outbound call. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: found, handled. Write bodies are bounded at 256 KiB after both permission checks and before JSON parsing, with and without a declared length (`limitBody`, `tracking.route.ts`; limits test, mutation check confirmed). No CORS, header or env change.
- A03 Supply chain: n/a. No dependency change; `bun audit` not run.
- A04 Cryptography: n/a. No secret, key or token code changed.
- A05 Injection: not found. No raw SQL written; the coverage helper is the existing tagged template; search binds its value (F1 notes wildcard characters).
- A06 Insecure design / API6: found, handled. Abuse-case walk below; AB1–AB7 each map to a test (AB3 is downstream-recalculation evidence only, AB6 is covered by the real receipt reversal test, see F4 and the pending list).
- A07 Authentication / API2: n/a. No token or session code changed; 401 tests pass on all eight routes.
- A08 Data integrity: found, handled. Activity log on every mutation (route tests assert the exact minimal event text, actor and count after replay and rejection); the journal is append-only in the service; a stored event with an unknown target or operation fails as a logged internal error instead of being relabeled (`tracking.read.snapshot.test.ts`); the journal write and the resource write roll back together (rollback tests with a real column-width failure). Gap: no outbox (J02), no background work here.
- A09 Logging and alerting: found, handled. The request logger now omits tracking mutation bodies for accepted, refused and unauthenticated requests (`createRequestLogger` option, configured in `app.ts`; logger and route tests). Request metadata stays. Alerting: no rule exists; nothing added.
- A10 Exceptional conditions: not found. Errors are `AppError` subclasses with fixed Indonesian messages; an invalid stored event is a plain error handled by the generic 500 path. Observation outside this diff: the existing receipt reversal path issues concurrent queries on one transaction client and prints a pg deprecation warning in the AB6 test run (`receipt.service.ts`, not changed here).
- API3 Object properties: found, handled. Responses are mapped DTOs; the raw change entry has exactly ten keys and no `response` or `request_hash` (L2 test on raw HTTP). The existing PO list, detail and `/po/lines` responses contain no tracking key at any depth with the seeded PO present in each (M6 test; `supplier_open_qty` is excluded because the existing QC coverage summary already carries it). Exports and the integration PO API were not exercised by a test; the mounted route inventory shows no tracking export route on any method.
- API4 Resource consumption: found, handled. `take` max 100, shipment items max 100, strings bounded, body 256 KiB, read snapshot timeout 30 s and write transaction timeout 15 s, both under the 60 s request timeout. F2 is fixed.
- API9 Inventory: found, handled. The mounted route inventory equals the eight documented routes (route test); no debug or export route. The Postman collection and API docs belong to ARC task T18.
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT production | ok: server owns revision, actor, timestamps (S10) | ok: replay once (S11) | ok: 403 reader, 403 PO-only | ok: 404 other category and foreign item (S05) | n/a | ok: cancelled 409, completed needs reason (S13) | n/a |
| POST shipment | ok: strict body, slug and status computed by the server | ok: one row, one journal row | ok | ok: 404 | ok: 422 outside 0.01–1,000,000,000, reason above net, CHECK in the table | ok: draft, cancelled and completed 409 | n/a |
| PATCH shipment | ok: strict body, revision from the stored row | ok: replay after a revision increment | ok | ok: foreign shipment and item 404 | ok: same checks on confirmed totals | ok: cancelled 409, completed needs a reason, previous values kept in the journal | n/a |

## Checked, no issue

- Authorization: 8 routes gated with 401 and 403 tests; the 403 tokens have `is_system: false`.
- SQL: no `Unsafe` raw query; coverage SQL is the shared tagged template; the only dynamic order is fixed in code.
- Fraud and integrity: server-computed overdue, status, revision, actor and slugs; Decimal arithmetic; CHECK constraints (migration test, 12 cases); the journal has no update or delete path in the service; composite foreign keys keep shipments and items inside one PO.
- Locks: PO row first, then tracking rows; matches the Purchase and QC order.
- Organization scope: no tenant boundary added.
