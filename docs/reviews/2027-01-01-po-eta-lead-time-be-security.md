# Backend security review: PO arrival estimate by lead time segments (T9)

Plan: `docs/plans/2027-01-01-po-eta-lead-time.md`. Self-review by the builder (BE). It never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po, apps/api/src/modules/application/purchase/internal, range b360c0392..60c467a61
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed
Status: PASS

## Routes reviewed: 51 in `purchase/po` (no route file changed)

Each registration keeps `requirePerm` or `requireAnyPerm`. One endpoint changes its response: `GET /api/app/purchase/po/:slug`
(`requireAnyPerm` of the category read keys, `validate("param", …)`, then `assertPurchaseOrderPermission` on the PO supplier).

## Business rules and abuse cases

- BR1: `AC1` (detail test). BR3–BR8 and BR10: one or more cases in `po.arrival-segments.chain.test.ts` (AC2–AC7, AC10, AC11,
  AC13–AC15, AC17, BR7 exception, BR10). BR5 and BR6 also: AC8, AC9, AC12, AC16 (detail test). BR2: the detail test reads
  the segments, and the screen part is FE. BR9 is the print (FE).
- AB1 (cross-category read): "answers the segment fields to a reader of the category, and 401/403 without it (AB1)".
- AB2 (history of another supplier): "AB2: the history of another supplier is not read". A mutation that removes the
  supplier filter of the production history made it fail.
- AB3 (N+1): "AB3: a PO with 5 items sends the same number of statements as a PO with 1 item". A mutation that adds one
  query per item made it fail.

## Data exposure (H04)

A reader of the PO now sees segment days, their sources, and `Estimasi Tiba Rinci`. These come from PO Tracking data, also
for a reader without a tracking key. README → Actors and permissions and BR2 grant this. The response holds no shipment
reference, no blocker note, no stage, and no history rows. The schema of the segments is strict.
`tracking.routes.test.ts` (M6) now skips the `arrival_segments` subtree of the detail response only. Its text checks still
read the whole response, and the list and the lines feed have no exemption.

### Coverage (owasp.md)
- Idempotency: n/a: a read, no write. The draft create replay keeps its answer without the new fields
- Race conditions: not found: no write; `startProductionOnFirstPayment` calls the moved history query inside the same transaction as before
- N+1: not found: four grouped reads for all lines of one PO (AB3)
- A01 Access control / API1 / API5 / API7: not found: the new reads run after the category permission check and filter on `po_id` or the PO supplier; no outbound URL
- A02 Misconfiguration / API8: n/a: no configuration change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no secret or token
- A05 Injection: not found: both history queries are `Prisma.sql` tagged templates with bound values
- A06 Insecure design / API6: not found: the values are computed on read and change no stored data
- A07 Authentication / API2: n/a: unchanged; the 401 case is tested
- A08 Data integrity: n/a: no stored data changes
- A09 Logging and alerting: n/a: a read writes no log
- A10 Exceptional conditions: not found: an item without history or a shipment without a date gives `null` segments; an empty item list skips the history query
- API3 Object properties: not found: two additive optional fields; see Data exposure
- API4 Resource consumption: not found: the reads are bounded by the rows of one PO; each history read is one aggregate over the rows of one supplier, on an endpoint that reads one PO
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Abuse-case walk

No mutating endpoint is in scope.
