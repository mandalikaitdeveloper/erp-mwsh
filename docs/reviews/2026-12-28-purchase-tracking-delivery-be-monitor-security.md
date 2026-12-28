# Security Review — PU4 PO Tracking per-PO list and detail (track be-monitor, T14 and T15)

Scope: be-monitor track: apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts, apps/api/src/modules/application/purchase/tracking/tracking.service.ts (list and detail reads, T14-T15)
Skill: backend-security-review
Findings: none (one accepted observation below, no fix needed)
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD
Status: PASS

## Backend Security Review — list read (apps/api)

The tasks change two reads: `GET /api/app/purchase/tracking` (`list`, T14) and `GET /api/app/purchase/tracking/:poSlug`
(`detail`, T15). They add no route, no permission key, no migration, no `@erp/shared` field, no queue, and no write.

### Detail read (T15)

- Access control (S01, S05, AB4): `detail` still starts with `findScopedPo`, which applies the actor category scope and the
  item-lines-only rule, so a PO outside the scope answers the fixed 404 before any other read (AC9; test
  `tracking.detail-qc.test.ts`). The monitor statement of the detail then runs with the same readable categories and one PO id,
  inside the same RepeatableRead snapshot; a PO that left the scope between the two reads would answer 404, not leak.
- Injection (S10): the new `po_id` filter is a bound parameter; the `any` tab is a constant fragment. The QC quantities come
  from Prisma `groupBy` (no raw SQL), the ETA row from `findUnique`, the follow-up count from `count`.
- Client trust (AB3): the detail has no request input beyond the slug. `eta.can_revise` is computed by the server from the PO
  status, the Belum dikirim quantity (`isPoEtaRevisable`), and the write key (`canWriteTracking`). It is a UX hint; the
  `PUT /:poSlug/eta` route (T13) keeps `requirePerm` and decides.
- Integrity (BR16, AC21): all new reads are `groupBy`, `findUnique`, `count`, and one SELECT statement. A test compares the
  lots (with `version` and `updated_at`), decisions, follow-ups, receipt items, quantity corrections, the PO row, and the change
  journal before and after a list read and a detail read: equal.
- Resource consumption (D09): a fixed number of queries per detail (no loop over items); QC quantities for all items come from
  one grouped query.
- Data exposure: only quantities and dates of the scoped PO; no actor email or internal id is added.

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

### Self-review BE (T25, be-monitor)

Section result: PASS. The review re-read the committed source of T14 and T15 (HEAD b9dfe4f302).

- Routes reviewed: 2 (`GET /` and `GET /:poSlug` of purchase tracking). Both keep `requirePerm` and the category read keys; no
  route, key, or sibling route changed in this track.
- Empty scope: `list` returns the empty page before the statement when no category is readable, so `Prisma.join([])` never runs.
  `detail` runs `findScopedPo` first, which answers the fixed 404.
- Accepted observation (S22, API4): the cards count every scoped PO, so each list read walks the scoped set once. This is a
  design choice of BR4 and D1 (a card must agree with its list), it is one statement, and the page itself is capped by `take` 1
  to 100. No fix in this track; a future index or cache is a separate decision.
- Abuse-case walk (reads only):

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /api/app/purchase/tracking | ok (strict query, no status key) | ok (no write) | ok (401, 403 tests) | ok (Local-only reader, AC9) | n/a | n/a | n/a |
| GET /api/app/purchase/tracking/:poSlug | ok (slug only) | ok (no write, AC21) | ok (401, 403 tests) | ok (404, AC9) | n/a | n/a | n/a |

- Code review r1 finding pu4-bemon-c1-s1-F1 (BR3, BR15, data integrity): fixed. `qc_facts` and `loadQcByItem` now count only lots
  of incomings that are not cancelled, so a cancelled incoming cannot keep a PO off Selesai or inflate the detail quantities.
  Both reads stay one statement or one grouped query. Two tests in `tracking.detail-qc.test.ts` cover it (RED before the fix).
- Business rules with tests: BR2, BR4, BR6, BR13, BR15, BR16, BR17, BR23 map to `tracking-monitor.shared.test.ts`,
  `tracking.open-list.test.ts`, and `tracking.detail-qc.test.ts`.
