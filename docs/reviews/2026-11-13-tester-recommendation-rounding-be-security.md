# Security review — tester-recommendation-rounding, track be (with the contract)

Scope: apps/api (forecast/rm: `anchor-group.calc.utils.ts`, `rm-planning.read.shared.ts`, `rm-planning.report.shared.ts`, `rm-forecast.service.ts`) and packages/shared (`forecast/rm/rm-planning.schema.ts`)
Skill: backend-security-review
Reviewed diff: `ddaba807..d28d2bbc` (T1 `805bd73a`, T2 `b10353ba`, T3 `d28d2bbc`)
Reviewer: claude:claude-opus-5-5 (the building session, flow §7)
Findings: none
Remediation: none needed
Re-review: the diff of T1–T3 against the checklist below; route gates re-read in `rm-forecast.route.ts` at `d28d2bbc`
Status: PASS

## Routes reviewed

22 routes in `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`, each with
`requirePerm` before the handler. The change adds no route and changes no gate. The paths that
carry the new values are read routes behind `forecast:rm:read`: `GET /`, `GET /:rm_slug`,
`GET /planning/report`, `GET /export`, `POST /report/print`, `POST /report/csv`.

## Findings

No 🔴 or 🟡 finding.

## Business rules → tests (L007)

| Rule | Test |
|---|---|
| BR19 rounding, AC16 | `anchor-group.calc.utils.test.ts` "BR19, AC16"; `rm-planning.anchor.test.ts` "AC16, AC17" and "AC16: a member Base of 0" (both modes) |
| AC17 anchor unchanged | `rm-planning.anchor.test.ts` "AC16, AC17" (anchor recommendation 746.25 = 86,565 ÷ 232 × 2) |
| AC18 report part | `rm-planning.anchor.test.ts` "AC18" (planning report, table CSV, table report rows and CSV, labels); `rm-forecast.routes.test.ts` "anchor-group BR19" (route validation of the new column) |
| AB8 overflow | `anchor-group.calc.utils.test.ts` "AB8"; `rm-planning.anchor.test.ts` "AB8" (400 with the group name, list and detail) |

## Coverage (owasp.md)

- Idempotency: n/a — the change adds no POST effect; the new values are read-only.
- Race conditions: n/a — no write, no state transition.
- N+1: not found — `roundUpToWholeAnchorUnits` is pure Decimal math per row already in memory; no query or call was added in a loop (hand review of `applyRmPlanning`).
- A01 Access control / API1 / API5 / API7: not found — no route added; the six read paths keep `requirePerm("forecast:rm:read")`; no scope change (S09 n/a); no outbound URL.
- A02 Misconfiguration / API8: not found — no config, CORS, header, or body-limit change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no secret or token handling.
- A05 Injection: not found — no SQL change; the new CSV and report cells are numbers or empty (`csvCell` and the `reportCsv` escape still apply).
- A06 Insecure design / API6: not found — Base, Final, and sheets are computed on the server from stored data (S10); the client sends no quantity for them; AB8 caps the magnitude.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: n/a — no mutation, so no activity log is due; posted records are untouched.
- A09 Logging and alerting: n/a — no new log line.
- A10 Exceptional conditions: not found — the overflow throws `BadRequestError` (400) with the group name, the same message pattern as `withAnchorCoverage` (accepted risk M2 in the module README).
- API3 Object properties: not found — two additive response fields with numbers only; no credential or internal field (BSEC004).
- API4 Resource consumption: not found — no new query; the report row cap (`REPORT_MAX_ROWS`, 50,000) is unchanged.
- API9 Inventory: not found — no new route; Postman needs no change (no request change).
- API10 Third-party APIs: n/a — no third-party call.

## Checked, no issue

- Authorization: 22 routes gated; no new route; the existing 401/403 route tests cover the read and report routes.
- SQL and N+1: no SQL change; no per-row query.
- Input: no request schema change except one more allowed value of the report column enum (`recommendation_base`), validated by `RmPlanningColumnSchema`.
- Data exposure: the new fields are planning numbers of the same row the caller can already read.
- Fraud and integrity: S10 holds (server-computed); S12 holds (Decimal `div`, `ceil`, `mul`; the wire guard rejects values above `Number.MAX_SAFE_INTEGER`); L108: the Final is a whole multiple of the yield, and the spacing of doubles below 2^53 is ≤ 1, so the magnitude guard keeps the value exact for an integer yield. A decimal yield (≤ 6 decimals, anchor-group BR3) gives a Final with ≤ 6 decimals; its double rounding error is far below the 2-decimal display.
- Exports (S18): the new column carries numbers only; formula escaping and the row cap are unchanged.

## Abuse-case walk

No mutating endpoint is in scope. The read and report endpoints:

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /forecast/rm, GET /:rm_slug | n/a (read) | n/a | ok (`forecast:rm:read`) | n/a (S09) | ok (AB8 → 400) | n/a | n/a |
| GET /planning/report, GET /export | n/a (read) | n/a | ok | n/a | ok (AB8) | n/a | ok (numbers only, `csvCell`) |
| POST /report/print, POST /report/csv | ok (columns from the enum only) | n/a (no effect) | ok | n/a | ok (AB8) | n/a | ok (numbers only, escape unchanged) |
