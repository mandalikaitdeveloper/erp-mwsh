# Security review — issuance period closed month (be track)

Plan: `docs/plans/2026-11-12-issuance-period-closed-month.md`, tasks T1–T4.
Diff: `git diff 1be31c58..2749b6ce -- apps/api packages/shared` (contract T1 and the be tasks T2–T4).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The CODE review by another model family follows per track (Full tier).

Scope: apps/api (inventory/issuance fg and rm services, fg and rm import services, new `inventory/issuance/internal/issuance-period.shared.ts`; tests under `src/test/inventory/issuance/`), packages/shared (`src/lib/period-month.ts`)
Skill: backend-security-review
Findings: none. No high, medium, or low finding.
Remediation: none needed.
Re-review: no fix was made. Track checks on 2749b6ce: `bun test --serial src/test/inventory/issuance/` 290 pass, 0 fail; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0 (arch 23 pass, `tsc` clean); `bun run --cwd packages/shared gate` 1289 pass; `bun run check:parity` 0 error, 0 warn.
Status: PASS

Routes reviewed: `inventory/issuance/fg/issuance.route.ts` 10 registrations, `rm/issuance.route.ts` 10, `fg/import/import.route.ts` 4, `rm/import/import.route.ts` 4, `channel/channel.route.ts` 5. No route was added or changed. Each registration has `requirePerm` as its first middleware.
Changed behavior on existing routes: `PUT /inventory/issuance/{fg,rm}` and `POST /inventory/issuance/{fg,rm}/lock` refuse a period after the latest closed month with 400 `PERIOD_NOT_CLOSED`; `POST /inventory/issuance/{fg,rm}/import/execute` refuses it before it takes the Redis lock; `GET /inventory/issuance/{fg,rm}` (and its export and reports) defaults to the seven months that end at the latest closed month.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Idempotency: not found: the change adds no posting path. Bulk save stays an upsert keyed on (item, channel, year, month); import execute keeps its Redis `SET NX` lock per import id.
- Race conditions: not found: the guard reads only the clock. The allowed window only grows with time, so a request that passes the check at enqueue time stays valid when the worker applies it later.
- N+1: not found: the guard is one comparison before any query; no new query.
- A01 Access control / API1 / API5 / API7: not found: route gates and permission keys are unchanged; the existing 401/403 tests in `src/test/inventory/issuance/` pass.
- A02 Misconfiguration / API8: not found: no config, env, CORS, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no crypto.
- A05 Injection: not found: no SQL change; year and month are validated integers from `@erp/shared` schemas.
- A06 Insecure design / API6: not found: the business rule is enforced in the service for every write path (bulk save, lock, unlock, import execute), not only in the UI.
- A07 Authentication / API2: n/a: no auth change.
- A08 Data integrity: not found: old rows in a not-closed period stay unchanged (plan N4, user decision: clean later); no write path can create a new one.
- A09 Logging and alerting: not found: refused requests throw before the controller logs activity, as before.
- A10 Exceptional conditions: not found: `BadRequestError` with a stable code; no new 500 path.
- API3 Object properties: not found: no response shape change.
- API4 Resource consumption: not found: the guard is constant time; the default list window keeps seven months.
- API9 Inventory: not found: no new route.
- API10 Third-party APIs: n/a: no outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /issuance/{fg,rm} | ok: year and month of the current month or later → 400, no row (service tests) | ok: upsert, unchanged | ok: `requirePerm`, unchanged | n/a: no owner scope | ok: schema bounds unchanged | ok: locked rows still 409 | n/a |
| POST /issuance/{fg,rm}/lock | ok: not-closed period → 400 for lock and unlock (service tests) | ok: idempotent `updateMany` | ok: lock key, unchanged | n/a | n/a | n/a | n/a |
| POST /issuance/{fg,rm}/import/execute | ok: not-closed period → 400 before the lock (service tests assert no lock key) | ok: `SET NX` lock, unchanged | ok: unchanged | ok: cache owner check unchanged | n/a | ok | ok: CSV parsing unchanged |
