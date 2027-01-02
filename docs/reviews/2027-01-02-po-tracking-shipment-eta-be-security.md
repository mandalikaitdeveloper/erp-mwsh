# Backend security review: PO Tracking ETA per shipment and PO ETA days (T11)

Plan: `docs/plans/2027-01-02-po-tracking-shipment-eta.md`. Self-review by the builder (BE). It never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/tracking, range 34dd3e04c..c2431c1fa
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: AC18 fix 142e7d44c removed the 400 guard, no new security surface; integration scan on f09a5fae0: security-quality: PASS (49 changed files, 2 security scope(s))
Status: PASS

## Routes reviewed: 17 in `purchase/tracking`

Each registration keeps `requirePerm`. The writes keep `trackingRead` and `trackingWrite`;
`/destination-warehouses` keeps `trackingWrite` and `qc:incoming:create`. This change adds no route and no permission key.

Changed behavior: `GET /`, `GET /deliveries`, and `GET /:poSlug` add response fields. `PUT /:poSlug/eta` takes
`lead_time_days` instead of `eta_date`.

## Business rules

- BR1, BR2: `tracking.shipment-etas.test.ts` (AC1, AC2, AC7, detail row).
- BR3: the same file (AC3, AC4, AC5, no PO ETA, cancelled PO) and `tracking-monitor.shared.test.ts`.
- BR4: "eight shipments give the first three and the count of all". The link is FE.
- BR5: `tracking.deliveries.test.ts` (AC10 on both tabs, with a search, and on a later page).
- BR6: AC11 in `tracking.shipment-etas.test.ts` and the unchanged monitor tests.
- BR7, BR8, BR9: `tracking.po-eta.test.ts` (AC13 to AC18, the key stored before the release).

Section result: every backend rule names a test.

## Authorization and scope

- The shipment order statement takes only PO ids of the category-scoped page or of `findScopedPo` (AB1).
- AC12 covers the list; the AB4 and AC12 cases cover `GET /deliveries`.
- `PUT /:poSlug/eta` keeps the command order: write key, category scope, PO lock, replay, state, version, value.
  The actor comes from `c.get("user")`.

Section result: pass.

## SQL, input, and integrity

- `loadShipmentOrder` is one `Prisma.sql` tagged template. The PO ids are a bound array and `firstN` is a bound value.
- The monitor statement adds two columns of its own CTEs. It adds no request value to the text.
- The request schema is strict. `lead_time_days` is an integer from 0 to 365. The server computes the date (S10).
- The strict schema answers 422 for the replaced `eta_date` key (AC18), after `requirePerm` and `limitBody`.
- The request hash covers `lead_time_days`. A key with the old hash answers 409 before the stored result is parsed.
- The PO lock and the version guard stay (D12, D14). The journal stores the computed date.
- The check "ETA before the PO date" is gone: a value of 0 or more cannot break it.

Section result: pass.

## Data exposure (H04)

The new fields are shipment numbers, ETA dates, arrival dates, counts, and a day count. A reader of the PO category
already reads these dates on the detail and on PO Delivery. A stored PO ETA before the PO date gives
`po_eta_lead_days` null, so no negative value leaves the contract.

Section result: pass.

### Coverage (owasp.md)
- Idempotency: not found: `PUT /:poSlug/eta` keeps its key; replay, conflict, old hash, and parallel tests pass
- Race conditions: not found: the date comes from `po_date` of the locked PO row; the version guard stays
- N+1: not found: one shipment statement per list page, per deliveries page, and per detail; no query in a loop
- A01 Access control / API1 / API5 / API7: not found: permissions unchanged; reads use scoped PO ids; no outbound URL
- A02 Misconfiguration / API8: n/a: no configuration change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no secret or token
- A05 Injection: not found: tagged templates with bound values
- A06 Insecure design / API6: not found: the server computes the ETA date and the lead days
- A07 Authentication / API2: n/a: unchanged; the 401 cases are tested
- A08 Data integrity: not found: journal and ETA row come from the same computed date in one transaction
- A09 Logging and alerting: not found: the activity line is unchanged and holds no user text
- A10 Exceptional conditions: not found: no PO ETA, no shipment, and no ship date give null or empty values
- API3 Object properties: not found: additive optional fields; the strict body refuses other keys
- API4 Resource consumption: not found: the 256 KiB body limit stays; the page `take` is bounded. The shipment
  statement reads the shipments of the page POs only, on the `(po_id, created_at, id)` index
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /:poSlug/eta | ok: strict body, no date or first-ETA key | ok: one effect per key | ok: 403 | ok: 404 | ok: -1, 366, 12.5 give 422 | ok: journal rows only added | n/a: no file |
