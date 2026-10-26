# Backend security evidence — open issues batch 2, Part B (#110)

Skill: backend-security-review (gate for track be and contract of §B, plan `docs/plans/2026-10-26-open-issues-batch-2.md`)
Scope: apps/api (purchase/po approve, request correction, approval inbox, detail flag; src/lib/rbac/approval-hierarchy.ts and locks.ts; test reset accounts), packages/shared (PO response `viewer_can_decide`, permission level and dependency maps)
Findings:
1. (low, D14/S22, accepted and fixed in 2378ec40) The PO detail flag `viewer_can_decide` called `lockDecisionParties` with `FOR SHARE` inside a GET transaction, against plan N9 (display only, unlocked reads). A detail read then held row locks that a Role change or a rank reorder had to wait for.
Remediation: `lockDecisionParties(..., { lock: false })` reads the same rows without locks for the flag; the decision path keeps the locks. Test `lockDecisionParties without locks (N9)` checks that no RowShareLock is held.
Re-review: `NODE_ENV=test bun test --serial src/test/purchase src/test/rbac` 646 pass; mutation checks on TB4 (shared DIVISION_TREE and account FOR SHARE each removed → its race test fails); API typecheck exit 0; `check:conventions` 0 error 0 warn; `check:arch` 22 pass.
Status: PASS

## Security Review — §B (#110 approval hierarchy, #111 permission maps)

Routes reviewed: 4 PO routes whose service changed (`POST /:slug/approve`, `POST /:slug/request-correction`, `GET /approvals`, `GET /:slug`). No route file changed; each keeps `requireAnyPerm(...approve keys)` or the category read key first, and the service keeps `assertPurchaseOrderPermission`.

### Checked, no issue
- Authorization (S01, S05, S14): the hierarchy is enforced in the service for approve and request correction (403 `PURCHASE_APPROVAL_HIERARCHY`), mirrored in the inbox filter and the detail flag. SoD stays for system accounts (test BR2, AB2). The approver and submitter Positions are read from the database, never from token claims (BR5, AB4). Route test: a non-eligible approver token gets 403 on both endpoints.
- Race conditions (D14, T07): decision lock order is shared `DIVISION_TREE` → PO `FOR UPDATE` → accounts `FOR SHARE` (id order) → Positions `FOR SHARE` (id order) → Division read. Held-lock race tests cover a Role change (AB3) and a Division move (BR7); each fails when its lock is removed.
- SQL (D04): tagged templates with `Prisma.join` and `Prisma.sql` / `Prisma.empty` constants only. No dynamic sort added.
- N+1 (D09): the inbox resolves eligible submitters in three queries and filters with `IN`; the detail flag runs four reads once per request; no query per row.
- Data exposure (H04): one additive boolean on the PO detail; no Role, rank, or email of other accounts in a response. The 403 message names no other account.
- Contract (H01, H06): `viewer_can_decide` optional on the shared schema; list responses omit it. Level and dependency maps are data in `@erp/shared`, tested against the registry.
- Delegation (S14): the permission editor maps are UX only; `PUT /rbac/roles/:id/permissions` still refuses keys the actor does not hold (existing test).
- Test-only change: `test/setup.ts` seeds legacy approver emails with the system Role in the `_test` database only (lesson L041).

### Coverage (owasp.md)
- Idempotency: n/a — approve and correction keep the existing `expected_version` guard; no new posting.
- Race conditions: found and verified — row and advisory locks with two held-lock race tests (mutation-checked).
- N+1: not found — inbox three queries; detail flag one read set.
- A01 Access control / API1 / API5 / API7: verified — hierarchy enforced server-side; inbox and flag mirror it; no outbound URL. Tenant n/a (S09).
- A02 Misconfiguration / API8: not found — no route, CORS, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — tagged SQL only.
- A06 Insecure design / API6: found and fixed — finding 1 (locks on a display read).
- A07 Authentication / API2: n/a — tokens unchanged; identity read from the database.
- A08 Data integrity: verified — decisions refuse without side effects (tests assert status, version, po_number unchanged).
- A09 Logging and alerting: not found — existing activity log on approve and correction unchanged.
- A10 Exceptional conditions: verified — unknown approver or submitter, unranked Position, and system submitter all resolve to a 403 or a system-only decision.
- API3 Object properties: not found — one boolean added.
- API4 Resource consumption: not found — inbox paging unchanged; eligible email set bounded by the account table.
- API9 Inventory: n/a — no new route.
- API10 Third-party APIs: n/a.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /purchase/po/:slug/approve | ok, identity from DB (S10) | ok, version guard | ok, 403 hierarchy (S05) | ok, other Division line 403 | n/a | ok, only PENDING_APPROVAL | n/a |
| POST /purchase/po/:slug/request-correction | ok | ok | ok, 403 hierarchy | ok | n/a | ok | n/a |
| GET /purchase/po/approvals | n/a | n/a | ok, filtered | ok, filtered | n/a | n/a | n/a |
