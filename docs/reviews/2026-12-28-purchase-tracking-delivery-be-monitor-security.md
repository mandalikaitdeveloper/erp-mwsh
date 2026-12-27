# Security Review — PU4 PO Tracking per-PO list (track be-monitor, T14)

Scope: apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts, apps/api/src/modules/application/purchase/tracking/tracking.service.ts
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD
Status: PASS

## Backend Security Review — list read (apps/api)

The task changes one read: `GET /api/app/purchase/tracking` (`list`). It adds no route, no permission key, no migration, no
`@erp/shared` field, no queue, and no write. T15 (the detail read) is not part of this review.

- Access control (A01, API1, API5, S01, S05): the route gates stay (`purchase:tracking:read` and the category read keys). `list`
  still calls `readableCategories(actor)` first and passes the scoped categories to the statement. The scope is the first
  CTE (`scoped`), so every later CTE, the cards, the search, and the page read only scoped POs. A Local-only reader gets no
  Import PO in a row, a card count, or a search hit (AC9, AB4; test `tracking.open-list.test.ts`).
- Injection (A05, S10, D12): one tagged-template `Prisma.sql` statement. The category fragments come from a closed enum, the
  order fragments from two constant aliases (`Prisma.raw("m" | "p")`), and every value is a bound parameter (search pattern
  through `escapeLike`, the day, the status filters, the window). No `$queryRawUnsafe`, no string interpolation of request
  input. A `%` in the search is a literal character (test).
- Client trust (AB3): the request has no key that sets a tracking status, a count, an indicator, or a QC quantity. The strict
  query schema (`@erp/shared`) refuses unknown keys; the server derives every value. A `tracking_status` or an `indicator`
  outside its tab is 400 (schema test and route test).
- Fraud and integrity (BR16): the statement and the mapper only read. No QC lot, decision, follow-up, or coverage row is
  written. The statement runs inside the existing RepeatableRead read snapshot, so a card and its list agree (BR4).
- Resource consumption (API4, S22): the window is `take` 1 to 100 (the schema limit) with `LIMIT` and `OFFSET`; the cards are
  one aggregate over the scoped POs, not a loop. No `await` in a loop over rows (D09): the page loads its quantities with a
  fixed number of batched queries (`loadFacts`, one `groupBy` for in-transit quantity).
- Search index (S22): the reference search uses `ILIKE` on `purchase_tracking_shipments.reference`. The trigram index of the
  contract lock (T4) serves it.
- Sensitive data and errors (S12): the row adds only PO fields that the list already shows (status, ETA, indicators, next
  action, references, the PO source). The `references` array holds at most 10 distinct values. No stack, SQL, or internal id
  leaves the API; a missing PO record answers the fixed 404 message.
- The day is a parameter of the statement (`today`, Asia/Jakarta). The service computes it from `now`, so a test fixes the
  clock and the SQL never reads it.

### Coverage (owasp.md)
- Idempotency: n/a — the change is a read.
- Race conditions: not found — one read snapshot (RepeatableRead) holds the statement and the hydration reads.
- N+1: not found — one statement for rows and cards; the hydration uses grouped and batched queries per page.
- A01 Access control / API1 / API5: not found — the category scope comes first; tests for 401, 403, and the Local-only reader pass.
- A03 Supply chain: n/a — no dependency change.
- A05 Injection: not found — tagged template with bound parameters only.
- API3 Object properties: not found — the new response fields are optional and read only; no request field added.
- API4 Resource consumption: not found — bounded window, no unbounded loop.
- Other lines: n/a — no config, auth flow, upload, or third-party call changed.
