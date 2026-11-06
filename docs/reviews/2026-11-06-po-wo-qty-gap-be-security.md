# Security Review — po-wo-qty-gap, backend (T1 contract, T2 read path)

Scope: apps/api (modules/application/forecast/rm/internal/rm-forecast.read.shared.ts, rm-forecast.mapper.utils.ts) and packages/shared (forecast/rm/rm-forecast.schema.ts, T1 commit 029170dd)
Skill: backend-security-review
Findings: none at high or medium level. One low note (L1) below, disposition recorded.
Remediation: none needed. L1 is accepted: no change in this launch.
Re-review: not needed (no fix applied). Reviewed diff: `git diff 029170dd..HEAD` (T2) plus the T1 commit 029170dd.
Status: PASS

Reviewed commit range: 029170dd..49ab1bef (T2) and 029170dd (T1).

## Routes reviewed: 2 (no route added or changed)

The change adds a response field to the existing Forecast RM read endpoints, `GET /api/app/forecast/rm` (list) and the single-RM detail read. Both sit behind `requirePerm("forecast:rm:read")` in `rm-forecast.route.ts`. No route, body, query, or param schema changed. The new field has the same exposure as `open_po_monthly` and `work_order_quantity` on the same row.

### Findings

- **L1 (low, API4, S22): extra query per read.** The read path now runs one more raw query. It filters `rm_work_orders` by `rm_id = ANY(...)` and a 36-month window, and joins allocations by `work_order_id` and `po_item_id`. The list `take` has a maximum of 500, and the query is one batch per page (D09), not per row. Disposition: accepted. The existing test `feeds page-wide Open PO aggregates...` now asserts 7 raw queries per page, so growth per RM would fail.

### Checked, no issue

- Authorization (S01, S05): the two read routes keep `requirePerm("forecast:rm:read")`. Existing 401 and 403 route tests are unchanged. The field adds no owner-scoped data.
- SQL (D04, D09, BSEC003): one `Prisma.sql` tagged template. `rm_id` is bound as `text[]`; the window keys are bound integers. No `$queryRawUnsafe`, no `Prisma.raw`. No `await` in a loop; the result rows are grouped in memory.
- Input (H02, H03): no new input. The response schema bounds the array (`.max(36)`), month (1-12), year (2000-2100), and quantities (finite, nonnegative).
- Data exposure (H04, S03): the DTO carries `month`, `year`, `work_order_quantity`, `po_quantity` only. No PO number, supplier, price, or actor. Quantities only; no secret.
- Fraud and integrity (S10-S19): read-only. No write path, no stock, money, or status change, no idempotency need.
- Decimal handling (S12, D13): the comparison `SUM(allocated - cancelled) <> quantity` runs in SQL on `Decimal(18,2)`. The conversion to `Number` happens only in the mapped DTO.
- Organization scope (S09): no tenant boundary added; no isolation claim.
- Dependencies (S04): none added; `bun audit` not required.

### Coverage (owasp.md)

- Idempotency: n/a: read-only change, no POST, PUT, PATCH, or DELETE.
- Race conditions: n/a: no write and no check-then-act. The read is one statement, so it sees one snapshot.
- N+1: not found: one batched query for all RM ids per page and one for the single-RM read. The test asserts the raw query count (7 per list page).
- A01 Access control / API1 / API5 / API7: not found: existing `forecast:rm:read` gate on both routes; no new route; no id taken from the caller beyond the existing `rm_slug` path.
- A02 Misconfiguration / API8: n/a: no config, CORS, header, or env change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token, hash, or secret touched.
- A05 Injection: not found: tagged template with bound params only.
- A06 Insecure design / API6: not found: no business flow or sensitive action added. It is a display-only read field.
- A07 Authentication / API2: n/a: no auth code touched.
- A08 Data integrity: not found: read-only; the Work Order and PO rows are not changed.
- A09 Logging and alerting: n/a: no mutation, no new log line, no secret in logs.
- A10 Exceptional conditions: not found: empty RM id list returns an empty map before any query; a missing row maps to `[]`; no new thrown error.
- API3 Object properties: not found: the response schema lists each property; the mapper emits only the four fields.
- API4 Resource consumption: found: L1 (low, accepted). The array is capped at 36 and the query is batched.
- API9 Inventory: n/a: no endpoint added.
- API10 Third-party APIs: n/a: no outbound call.

### Abuse-case walk

No mutating endpoint is in scope. All seven questions are n/a.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET forecast RM list and detail | n/a (no input) | n/a (read) | ok (`forecast:rm:read`) | n/a | n/a | n/a | n/a (CSV and print columns unchanged) |

## Re-review (fix: General Work Orders only)

Re-review: diff of the fix commit on `fetchWorkOrderPoGapMap` and its test. The query gains one predicate, `wo.prodev_projection_id IS NULL`, a constant in the tagged template. No new input, route, parameter, or response field. The gap field now excludes Prodev Work Orders, so it exposes less data than before. Authorization (`forecast:rm:read`), SQL (D04, D09: still one batched `Prisma.sql` query, no `await` in a loop), and the OWASP coverage lines above are unchanged. The new test proves a Prodev Work Order with a differing PO quantity gives no entry in the list read and the single-RM read. The test cleanup calls `cleanupProdev()` before the RM delete. New findings: none. Status: PASS.

## T6 (PO draft without a destination warehouse at the route)

Skill: backend-security-review, on the T6 diff (`po.route.ts`, `po.routes.test.ts`).
Findings: none.
Remediation: none needed.
Re-review: not needed.

Change: `destination_warehouse_slug` leaves the `.required(...)` list of `createDraftSchema` and `replaceDraftSchema`. The shared schema (`packages/shared/src/purchase/po/po.schema.ts`) already marks it optional since hotfix 9cec12c0 (user decision 2026-11-04, confirmed 2026-11-06).

Checked, no issue:
- Authorization (S01): `requirePerm` and `requireAnyPerm` on the POST and PUT routes are unchanged. The existing 401 and 403 route cases still pass.
- Input (H02, H03): when the field is present, it keeps the shared schema bounds (trimmed string with a max length). Only the presence rule changed. The route still rejects unknown shapes, a missing `supplier_slug`, `po_date`, `items`, and `expected_version`.
- Warehouse refusals: the service still refuses a warehouse in trash and a warehouse without a destination kind (`po.destination-warehouse.test.ts`, `po.completeness-gate.test.ts` pass).
- Integrity: the hotfix of 2026-11-04 already made an unset warehouse optional through submit and approve (user decision, "temporarily optional" in `po.completeness-gate.test.ts`). T6 adds no new path; it only aligns the route with the service and the shared schema.
- Test change: the old test "create draft rejects a missing destination warehouse at the request boundary" asserted the bug (400). It is removed. The new tests POST create (201) and PUT replace (200) without the field.
- SQL, data exposure, secrets, jobs, tenant scope: no change.

Coverage (owasp.md): A01, API1, API5, API7: not found (permissions unchanged). A05 Injection: n/a (no query change). A06 Insecure design and API6: not found (route now equals the hotfix rule; business decision, not a new path). A08 Data integrity: not found. All other lines: n/a (no change). Idempotency, race conditions, N+1: n/a (validation only).

Status: PASS
