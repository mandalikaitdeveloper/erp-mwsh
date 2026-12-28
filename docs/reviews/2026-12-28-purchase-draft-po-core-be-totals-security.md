# Security Review — Draft PO core, be-totals track (T32–T33)

Scope: apps/api/src/modules/application/forecast/recommendation/recommendation.purchase-totals.shared.ts (T32), the `listUnitPurchaseTotals` function of recommendation.service.ts (T32), and the `GET /unit/purchase-totals` lines of recommendation.route.ts, recommendation.controller.ts, and recommendation.schema.ts (T33). Tests: recommendation.purchase-totals.test.ts, recommendation.purchase-totals.routes.test.ts.
Skill: backend-security-review
Findings: 0 (none must fix, none should fix)
Remediation: none needed.
Re-review: bun run check:security -- --base 1cec274f52 --head HEAD → see the result line at the end of this file.
Status: PASS

## Backend Security Review — be-totals (apps/api)

Routes reviewed: 1 added (`GET /api/app/forecast/recommendation/unit/purchase-totals`); the 6 sibling routes of `recommendation.route.ts` read for a missing gate: none found. The track adds no permission key, no migration, no queue, no dependency, and no write path.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- A01 Access control / API1 / API5: not found — the route starts with `requireAnyPerm(forecast:rm:submit, forecast:rm:approve)` (S01). A token with only `forecast:rm:read` gets 403 (tested). The service runs the same scope check as `GET unit` (`readableUnitOf`, S05) and answers 404 for an unknown Projection inside the read snapshot (tested). The actor comes from `c.get("user")`.
- A02 Misconfiguration / API8: n/a — no config, header, or CORS change.
- A03 Supply chain: n/a — no dependency change; `check:audit` not needed.
- A04 Cryptography: n/a.
- A05 Injection: not found — one tagged `Prisma.sql` template; the ids travel as one bound array parameter (`ANY(${[...ids]}::int[])`); `take` and offset are bound; no `Prisma.raw`, no dynamic column.
- A06 Insecure design / API6: not found — the WO set rule equals the Kandidat WO read (plan N9) and a test compares the two sets for one unit.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — read only. `allocated_qty` sums every allocation row, any PO status; `remaining_qty` is clamped at 0 in SQL (S12: `Prisma.Decimal`, no float arithmetic).
- A09 Logging: n/a — a GET writes no activity log; no secret is logged.
- A10 Exceptional conditions: not found — an empty WO set returns an empty page and a zero summary without a query.
- API3 Object properties: not found — the response is a mapped DTO (WO id, item id, SKU, name, status, three quantities, unit name). It has no price, supplier, or PO field. The response schema parses in the tests.
- API4 Resource consumption: not found — `take` has a hard maximum of 100 (D10, tested 400 at 101); the order is fixed (`sku asc, work_order_id asc`). Two statements run for a page whatever the number of rows (D09); no `await` in a loop. A legacy unit with many WOs stays inside one array parameter (no 65,535-parameter limit) and the read-only transaction statement timeout of `readOnly`.
- API7 / API9 Inventory: the route is listed in the module api.md (Purchase totals).
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: the key set is narrower than `GET unit` on purpose (BR18): `forecast:rm:read` alone is refused.
- Organization scope (S09): no tenant boundary added and no isolation claimed.
- Snapshot: the unit state, the WO ids, and the totals come from one `readOnly` transaction, so no reader sees two moments.

### Abuse-case walk
| Case | Result |
|---|---|
| 1 tamper: bad `kind`/`key`, `page` 0, `take` 101 | 400 by the Query schema (tested) |
| 2 repeat | n/a: GET |
| 3 low-priv: `forecast:rm:read` only | 403 (tested); 401 without a token (tested) |
| 4 other scope: unknown Projection id | 404 after the key check (tested) |
| 5 amount, 6 posted record, 7 file | n/a: read only |

### Check output
`bun run check:security -- --base 1cec274f52 --head HEAD` first ran with no evidence file: `EVIDENCE Security evidence file is required for changed backend/frontend scope`, FAIL (0 finding, 1 evidence error). This file is that evidence. The re-run on commit 2e107a71f5 gave: `security-quality: PASS (8 changed files, 1 security scope(s))`, exit 0.
