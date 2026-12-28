# Security Review — Draft PO core, be-read track (T24–T25)

Scope: apps/api/src/modules/application/purchase/po/po.service.ts (list `tab`, `loadRevisionDraftIds`, `loadDraftBlockerCounts`, detail Priority, blockers, and line details, T24), apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts (`mapPurchaseOrderDetail`, `mapPurchaseOrderListRow`, T24), apps/api/src/modules/application/purchase/po/history/ (schema, service, controller, route, T25), apps/api/src/modules/application/purchase/po/po.route.ts (one import and one mount line, T25)
Skill: backend-security-review
Findings: 3 low, 0 must fix (F1, F2, F3 below); all rejected with evidence, none open
Remediation: none needed; no code change after T25 (3e17d0eb5c). Diff reviewed: 1cec274f52..HEAD.
Re-review: bun run check:security -- --base 1cec274f52 --head HEAD → security-quality: PASS (12 changed files, 1 security scope(s)), run on 9ef9b46eb4
Status: PASS

## Backend Security Review — be-read (apps/api)

Routes reviewed: 1 new (`GET /api/app/purchase/po/:slug/history`) and 2 changed reads (`GET /api/app/purchase/po` with the new `tab`, `GET /api/app/purchase/po/:slug` with new response fields). No write route, permission key, migration, queue, or dependency is added.

### 🔴 Must fix
None.

### 🟡 Should fix
1. **REJECTED with evidence (low)** — **po.service.ts `loadRevisionDraftIds` — the `tab=draft` read passes the ids of the revision drafts in a `notIn` list (D10, S22)**
   Risk: the list grows with the number of drafts whose latest decision is `CORRECTION_REQUESTED`. A very large list could pass the bind-parameter limit of PostgreSQL.
   Evidence for rejection: the set is a subset of the `DRAFT` rows that wait for a correction; a buyer clears each one by resubmit or delete (BR2), so it stays small. The id list comes from the database, never from the request, so a caller cannot grow it. The search path uses a correlated SQL subquery and has no list. Tested in `po.list-tab.test.ts` (tab with and without search).
2. **REJECTED with evidence (low)** — **po.service.ts `loadDraftBlockerCounts` — cost grows with `take` × lines of the DRAFT rows (S22, D09)**
   Risk: one list request at `take = 500` reads the lines and allocations of up to 500 drafts.
   Evidence for rejection: the cost is five set queries and one raw reserved read, never a query per row; the test "a page of 25 drafts runs the same statements as 1 draft" proves it (D09). `take` keeps its existing maximum of 500 (D10) and a draft has at most 100 lines (data.md → Bounds). The work is only for `DRAFT` rows of the page.
3. **REJECTED with evidence (low)** — **history.service.ts — 404 for an unknown slug and 403 for another category tell a reader that a slug exists (S05)**
   Risk: a reader of one category can learn that a PO slug of another category exists.
   Evidence for rejection: the detail read (`resolveDetail`) answers the same way, so no new exposure. A slug is a server-made identifier, not a secret. AB4 of the README asks for 403 on the other category and the route test proves it.

### Coverage (owasp.md)
- Idempotency: n/a — the three changes are reads. The history endpoint is a GET.
- Race conditions: not found — reads only. `loadDraftBlockerCounts` reads the reserved quantity without locks; the same gate runs again under the lock at submit (be-basis), so the count is display only.
- N+1: not found — `loadDraftBlockerCounts` uses `in` lists (one PO query, one `item_suppliers` query, one reserved query); `listHistory` reads the actor names of the page in one query. D09 query-count test exists.
- A01 Access control / API1 / API5: not found — `requireAnyPerm` of the three read keys is the first middleware; the service calls `assertPurchaseOrderPermission(actor, supplier, "read")` on the PO category; 401, 403, AB4 (local-only token on an IMPORT PO), and 404 are tested in `history.routes.test.ts` and `history.service.test.ts`. The list keeps its category scope (`purchaseOrderCategoriesForAction`).
- A02 Misconfiguration / API8: n/a — no config, header, or CORS change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — raw SQL is tagged templates (`Prisma.sql`) with bound values and fixed fragments (`LATEST_DECISION_SQL`, the tab status list built from a closed enum). No `$queryRawUnsafe`.
- A06 Insecure design / API6: not found — `blockers` and `blocker_count` are derived from the stored rows by the same gate function as submit (`findMissingFields`); the server never takes them from a request.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: not found — nothing is written. The history rows are read as stored; a row that does not parse gives `changes: []`.
- A09 Logging: n/a — a GET writes no activity log (S02 covers mutations). No value is logged.
- A10 Exceptional conditions: not found — `parseHistoryChanges` never throws; a broken row and an old type give `changes: []` (tested).
- API3 Object properties: not found — the history row is a mapped DTO of fixed keys; `changes[]` reads only the closed key lists; `unit_label` and `approver_name` read two named keys of `after`; `actor_name` is the account name only (no password, token, or role).
- API4 Resource consumption: not found — `take` of the history is 1–100 with a default of 20 and a strict query (unknown key gives 400); order is fixed (`created_at desc, id desc`) on the index `(po_id, created_at)`. See F1 and F2 for the list.
- API7 SSRF: n/a — no outbound call.
- API9 Inventory: not found — the new route is listed in api.md; no integration route is added.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: 1 new route gated with the T02 set (401, 403, 200 with a minimal key, 404, 400); the literal path `/:slug/history` mounts before the `/:slug` handlers and never answers a PO detail (tested).
- SQL and N+1: no `await` in a loop in the changed production code.
- Data exposure: the history shows actor emails and account names to a reader of the PO category. The emails are already in `created_by` of the detail; the names are the account names of staff. Prices and line values come from the PO the reader may already read.
- Fraud and integrity: the new response fields are server-computed from stored rows (S10); no request value feeds Priority, blockers, or counts. Decimals use `Prisma.Decimal` (S12).
- Tests: `po.list-tab.test.ts` (7), `po.read-blockers.test.ts` (13), `history.service.test.ts` (10), `history.routes.test.ts` (7).

### Abuse-case walk
Only reads are in scope. No mutating endpoint changed in this track.

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /po?tab | ok: `tab` with `scope` or a foreign `status` gives 400 | n/a | ok: category scope of the read keys | ok: other categories never listed | n/a | n/a | n/a |
| GET /po/:slug | ok: all new fields derived on the server | n/a | ok: unchanged | ok: unchanged | n/a | n/a | n/a |
| GET /po/:slug/history | ok: strict query, `take` ≤ 100 | n/a | ok: 403 without a read key | ok: 403 on another category (AB4) | n/a | n/a | n/a |

## check:security output

Run on 9ef9b46eb4 (the evidence commit; the scan reads committed refs only):

```
$ bun run check:security -- --base 1cec274f52 --head HEAD
security-quality: PASS (12 changed files, 1 security scope(s))
```
