# Backend security review: purchase draft flexibility, track be-mark (T40)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T40 (self-review BE). Branch `feature/purchase-draft-flexibility-be-mark`.
Scan range: merge base of the PR base to `HEAD` (T39 and the T40 fix).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/forecast/rm/internal
Skill: backend-security-review

## Routes reviewed: 0 (the track adds no route)

T39 adds a derived field `work_order_unbought` to the existing RM Recommendation read. The read keeps its route, its
`requirePerm`, and its Query schema. The field is part of the locked contract (`@erp/shared` `rm-forecast.schema.ts`).
Files reviewed: `rm-open-po.shared.ts` (`fetchItemWorkOrderUnboughtMap`), `rm-forecast.read.shared.ts` (one call),
`rm-forecast.mapper.utils.ts` (one field).

## Findings

One finding, low. No high or medium.

1. **F-1 (low, style, conv): a missing space in the mapper signature** (`):ResponseForecastRmDTO`). No behavior change, so no
   test applies. Fixed in the same commit as this record.

Notes weighed and closed:

- **N-1 (no change):** the new statement is one `Prisma.sql` tagged template. `itemIds` is bound as `${itemIds}::text[]`, and
  `floorKey` and `currentKey` are bound numbers. `generalWorkOrderSql("wo")` is a code constant fragment. No `Unsafe` call.
- **N-2 (no change):** one statement per page (D09). No `await` in a loop. The item ids come from the page of the caller, so
  the row count is bounded by the page size and by the window months (floor to current month). The 24-entry cap per item is
  applied in memory, newest 24 kept, oldest first.
- **N-3 (no change):** the read writes nothing (BR27). It takes the clock as a parameter (`now`), so the business month comes
  from `currentPeriodMonth` (Asia/Jakarta) and not from the database or a request field (S10).
- **N-4 (no change):** the field carries the same data class as `work_order_po_gaps` (year, month, WO quantity, PO quantity).
  It carries no price, supplier, or PO identity, so it adds no exposure beyond the existing read (H04).

## Checklist

1. Authorization (S01, S05): no route change. The RM Recommendation read keeps its existing key and its tests (401, 403).
2. SQL (D04, D05, D09): tagged template only, bound arrays, no dynamic `ORDER BY`.
3. Resource bounds (S22, D10): the page `take` of the caller bounds the item ids. The window floor and the current month bound
   the months. In-memory cap of 24 per item.
4. Input (H02, H03): no new input. The helper takes ids, year, and month from the server-side context.
5. Data exposure (H04, E04): the DTO field holds four numbers per entry. The CSV and print columns do not include it (T39 test).
6. Fraud and integrity (S10–S19): the read is derived and posts no stock, money, or status. Status filter: `APPROVED` WO only,
   and PO statuses `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED` count; `DRAFT`, `PENDING_APPROVAL`, `CANCELLED` count 0 (BR25).
7. Organization scope (S09): no tenant boundary is added.

## Abuse-case walk

No mutating endpoint is in scope. The read is derived and idempotent.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET RM Recommendation (existing) | n/a (no input) | ok (read only) | ok (existing gate) | n/a | n/a | n/a | ok (field not in CSV) |

### Coverage (owasp.md)
- Idempotency: n/a: the change is a read and writes nothing.
- Race conditions: not found: the read has no check-then-act; a stale page is a valid snapshot.
- N+1: not found: one statement per page, checked every `await` of the reviewed files.
- A01 Access control / API1 / API5: not found: no route change; the existing gate stays.
- A02 Misconfiguration / API8: n/a: no config change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: checked the one raw statement (tagged template, bound values).
- A06 Insecure design / API6: not found: the rule is derived from stored rows (BR25, BR27).
- A07 Authentication / API2: n/a: no token or login change.
- A08 Data integrity: n/a: no write.
- A09 Logging and alerting: n/a: a read writes no activity log.
- A10 Exceptional conditions: not found: an empty id list returns an empty map; the helper has no throw path of its own.
- API3 Object properties: not found: the DTO field is explicit and mapped.
- API4 Resource consumption: not found: bounded by the page and the window.
- API9 Inventory: n/a: no new route.
- API10 Third-party APIs: n/a.

## Checks run before this record

- `bun run --cwd apps/api check:arch`: exit 0 (131 pass, 0 fail). No new cross-feature edge; `s1-edges.pu2-be-mark.ts` stays at 0.
- `bun run --cwd apps/api test ./src/test/forecast/rm`: exit 0 (702 pass, 0 fail, 51 files).
- `bun run --cwd apps/api typecheck:heap`: exit 0.

Findings: F-1 fixed (low).
Remediation: F-1 formatting fix in `rm-forecast.mapper.utils.ts`.
Re-review: `bun run check:security -- --base a26f39deb5 --head HEAD` on commit `cd5cf5b9e2`: `security-quality: PASS (122 changed files, 2 security scope(s))`.
Status: PASS
