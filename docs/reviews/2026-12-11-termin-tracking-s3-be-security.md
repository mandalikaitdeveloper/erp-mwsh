# Security review: be-s3 track of termin-tracking S3

Date: 2026-12-12
Branch: feature/purchase-termin-tracking-s3-be
Diff: `git diff a511567f5..HEAD -- apps/api/src/` (T16 c4b015fa5, T17 6f0742494, T18 462b72b14)
Position: BE
Checkpoint: T19 of docs/plans/2026-12-11-termin-tracking-s2-s3.md (findings first, with a proposed fix each; no fix in this launch)

Scope: apps/api (purchase/tracking: `tracking.route.ts`, `tracking.controller.ts`, `tracking.service.ts`, `tracking.shared.ts`, `internal/production-items.shared.ts`)
Skill: backend-security-review
Findings: 4 found, 0 open, all Low (High 0, Medium 0). Fixed: BE-SEC-04. Risk accepted: BE-SEC-01, BE-SEC-02, BE-SEC-03.
- BE-SEC-01 Low (S22, D02): `GET /deliveries` has no supporting index for its two hot paths. Tab `in_transit` filters `shipped_on IS NOT NULL AND arrived_on IS NULL` and orders by `eta_date`; the only shipment indexes lead with `po_id` (`@@index([po_id, created_at desc, id desc])`). The search term runs `contains ... insensitive` on `reference`, which has no trigram index. The read has no `po_id` filter, so it scans all shipments before it applies the 10 000-row window. `tracking.service.ts` (`listDeliveries`). Proposed fix: ARC migration with a partial index `(eta_date, id) WHERE shipped_on IS NOT NULL AND arrived_on IS NULL` and a GIN trigram index on `reference`; or accept the scan until the table is large (row counts per table come from the rollout check on a production clone, L322).
- BE-SEC-02 Low (S22, API4): `GET /production-items` runs the outstanding-items CTE twice per request (page statement and totals statement). Each run sums shipped quantity per active PO item with a LATERAL subquery. The cost grows with the number of active PO items, not with `take`. `internal/production-items.shared.ts`. Proposed fix: measure on a production clone before release (L322); if slow, narrow the shipped sum to the active PO ids or compute the totals from the same statement with window functions. No code change needed for correctness.
- BE-SEC-03 Low (S10, API3): the shipment create and update requests still accept `eta_date` (plan N1: it stays until T40). The service ignores it, so a client that sends only `eta_date` gets 200 and no stored ETA (PATCH: no revision, no journal row). No integrity risk: the server computes the ETA. `tracking.service.ts` (`resolveTransit`, `runCreateShipment`, `runUpdateShipment`). Proposed fix: T40 removes the field so a body with `eta_date` gets 422 (already planned). No BE change.
- BE-SEC-04 Low (D13, drift): the production-items SQL repeats the active PO status list as literals (`'ORDERED', 'PARTIALLY_RECEIVED'`), next to `PURCHASE_TRACKING_ACTIVE_STATUS` in `@erp/shared`. A new active status would change one place and not the other. `internal/production-items.shared.ts`. Proposed fix: bind the list as a parameter (`po.status::text = ANY(${[...PURCHASE_TRACKING_ACTIVE_STATUS]})`), or add a test that compares the SQL list with the constant.
Remediation: dispositions (orchestrator, 2026-12-12).
- BE-SEC-01 risk accepted, not fixed: shipment volume is small (the workbook holds about 150 shipments per year; development has 0) and the 10 000-row window bounds the read. No migration in this slice.
- BE-SEC-02 risk accepted, not fixed: the totals must cover every filtered row (BR24). Both statements share one read snapshot and are bounded by the active PO items. The rollout check measures it on a production clone (L322).
- BE-SEC-03 risk accepted, not fixed: plan T40 removes `eta_date` from both requests after the tracks merge; then a body with `eta_date` gets 422.
- BE-SEC-04 fixed: commit 157808795. `internal/production-items.shared.ts` binds the status list as `po.status::text = ANY(${[...PURCHASE_TRACKING_ACTIVE_STATUS]})` and imports the constant from `tracking.schema.ts`. No new test: the AC28 test (cancelled, received, draft, pending approval out; partly received in) and the AC26 to AC29 tests already prove the status scope, and they stay green.
Re-review: HEAD 157808795 (plus this record). Checks run after the BE-SEC-04 fix: `bun run --cwd apps/api test src/test/purchase/tracking/` exit 0 (334 pass, 0 fail); `bun run --cwd apps/api typecheck:heap` exit 0; `bun run --cwd apps/api check:conventions` exit 0; `bun run --cwd apps/api check:arch` exit 0. `bun run check:security -- --base 550d67f09 --head HEAD` exit 0: `security-quality: PASS (51 changed files, 1 security scope(s))`. Earlier gates at HEAD 462b72b14: `bun run --cwd apps/api typecheck:heap` exit 0; `bun run --cwd apps/api check:conventions` exit 0 (0 error, 0 warn); `bun run --cwd apps/api check:arch` exit 0 (74 pass); `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/qc/incoming/` exit 0 (685 pass, 0 fail).
Status: PASS

Note for the gate: every finding has a disposition (fixed, or risk accepted with evidence), so no finding is open.

## Scope of the walk

Routes reviewed: 2 new routes and the 2 touched shipment writes of `tracking.route.ts` (12 registrations in all; the other 8 are unchanged).
- GET `/production-items`: `requirePerm(trackingRead)` first, then `validate("query", QueryPurchaseTrackingProductionItemSchema, 400)`. The service calls `readableCategories` (403 without any PO category read key) and applies the category scope inside the SQL, before the page and the totals.
- GET `/deliveries`: same gate and scope; `QueryPurchaseTrackingDeliverySchema`.
- POST `/:poSlug/shipments` and PATCH `/:poSlug/shipments/:shipmentSlug`: unchanged guards; the service now writes `transit_days` and computes `eta_date`.
- Both new routes are registered before `/:poSlug` (N5); the route tests prove a 200 with the shared response schema.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR21, AC25 | `tracking.production-items.test.ts` (five dates, FINISHED, no ETA) |
| BR22, AC26, AC27, AC28 | `tracking.production-items.test.ts` (900 / 600 / -300, shipped in full, cancelled, received, draft, net 0) |
| BR23 | `tracking.production-items.test.ts` (order by PO date, page 2 of 120 with take 50, search) |
| BR24, AC29 | `tracking.production-items.test.ts` (2 PO, 3 items, 350 pcs, 2 L, 2 suppliers; totals cover every filtered row) |
| BR25, AC33, AC44 | `tracking.deliveries.test.ts` (two rows, tab filter, LATE, NOT_SHIPPED, order per tab, search, paging) |
| BR26, AC30, AC31, AC43 | `tracking.shipment-days.test.ts` (route tests: 2027-03-01 + 35 days = 2027-04-05; -1 and 366; days without ship date; no row added) |
| BR27 | `tracking.shipment-days.test.ts` (legacy row keeps its ETA) |
| AB4 | `tracking.production-items.test.ts`, `tracking.deliveries.test.ts` (local-only reader; category filter outside the scope) |
| AC32, AC34 | migration track (T4) and FE track (T23), not this track |

## Coverage (owasp.md)
- Idempotency: not found. The two new routes only read. The shipment writes keep their idempotency key (S11); the replay hash of both now covers `transit_days` and no longer reads `eta_date`; `tracking.shipment-days.test.ts` proves 201, 200 replay, 409 with other days.
- Race conditions: not found. The shipment writes run under the PO row lock and the shipment lock (D12–D14). The ETA is computed under that lock from the locked row. The CHECK constraints of the migration back the invariant (D13). The two lists read one RepeatableRead snapshot each.
- N+1: not found. `listProductionItems` runs two statements; `listDeliveries` runs `findMany` with `_count` and one `count`. No `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: not found. First middleware `requirePerm(trackingRead)`; the category scope applies before the page and the totals; route tests give 401, 403 (no tracking key, no category key), and AB4. The actor comes from `c.get("user")`.
- A02 Misconfiguration / API8: not found. No config, CORS, or header change.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No secret, token, or hash change (the replay hash uses the existing `hashRequest`).
- A05 Injection: not found. Raw SQL uses `Prisma.sql` tagged templates only; the category fragments are fixed text chosen by a closed enum; search, `LIMIT`, and `OFFSET` are bound; `%`, `_`, and `\` in the search are escaped (`escapeLike`; tests with `%`). Prisma `contains` does not escape wildcards, so `listDeliveries` escapes the term too.
- A06 Insecure design / API6: not found. The server computes the ETA, the timeline status, the days left, the late days, and every total (S10). The client sends days only.
- A07 Authentication / API2: n/a. No auth change; the routes sit under the existing PASETO mount.
- A08 Data integrity: not found. DB CHECK `eta_date = shipped_on + transit_days` backs the service rule. The service refuses days without a ship date with 422 at `transit_days` before any write; a received shipment answers 409 before a date rule.
- A09 Logging and alerting: not found. The two new routes are reads (no activity row). The shipment writes keep their activity and journal rows; the journal snapshot gains `transit_days`.
- A10 Exceptional conditions: not found. A bad query answers 400; a missing category scope answers 403; no hand-thrown 500. The SQL row types are mapped; a null production row maps to `production: null`.
- API3 Object properties: not found. Responses are mapped DTOs (no raw SQL row leaves the service). The production object carries the same fields as the tracking detail (`updated_by` is an email, as there).
- API4 Resource consumption: found, Low (BE-SEC-01, BE-SEC-02). `take` has a maximum of 500 and the window is 10 000 rows (D10, ADR 0026). Search terms are at most 100 characters.
- API9 Inventory: not found. Two routes added; `GET /production-items` and `GET /deliveries` are in `api.md`. The Postman items are plan task T41 (ARC).
- API10 Third-party APIs: n/a. No outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /production-items | n/a (read; no client value reaches a total) | n/a | ok: 403 without tracking read or any category read (S01) | ok: out-of-scope category filter gives an empty list and zero totals (AB4, S05) | n/a | n/a | n/a (search escaped, no export) |
| GET /deliveries | n/a | n/a | ok: 403 | ok: AB4 | n/a | n/a | n/a |
| POST /:poSlug/shipments | ok: a sent `eta_date` is ignored; `transit_days` 0–365 and needs a ship date (S10) | ok: replay returns the first result; other days give 409 (S11) | ok: existing 403 tests | ok: existing 404 tests | ok: -1 and 366 give 422, no row added | n/a | n/a (documents unchanged) |
| PATCH /:poSlug/shipments/:shipmentSlug | ok: same; ETA recomputed under the lock | ok: `transit_days_set` is in the hash | ok | ok | ok: 422 at `transit_days` | ok: a received shipment answers 409 `SHIPMENT_ALREADY_RECEIVED` for any days or date change | n/a |

## Not found, checked

- Authorization: both new routes have the first-middleware gate (BSEC001) and the `tracking.routes.limits.test.ts` inventory (12 routes; 8 GET) proves it.
- SQL: no `$queryRawUnsafe`; the nested `Prisma.sql` fragments hold no interpolated identifier.
- Data exposure: no secret or internal flag in the new DTOs; the SQL row type never reaches the response.
- Files outside the BE ownership list that this track changed: none. The track changed `tracking.routes.limits.test.ts` (route count 10 to 12), `tracking.write.test.ts`, `tracking.routes.test.ts`, `tracking.shippable.test.ts`, and `tracking.shipment-documents.test.ts` (ETA cases moved from `eta_date` to `transit_days`), all under `apps/api/src/test/purchase/tracking/`.
