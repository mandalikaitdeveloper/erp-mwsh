# Frontend security evidence — forecast others allocation ux

Skill: frontend-security-review (Fast security check, flow §2.1)
Scope: apps/web/src/features/forecast/others, apps/web/src/test/forecast (diff `07b9ab43b..8525024f5`, including the CODE review r1–r3 fixes)
Findings: no security finding found.
Remediation: none needed.
Re-review: not needed; no finding.
Status: PASS

## Frontend security review

Entry points reviewed: 2. `/forecast/others` → `useForecastOthersQuery` → GET `/forecast` (existing,
`forecast:read`); month cell → `BaseForecastDialog` → `useFormForecastOthersManualUpdate` → POST
`/forecast/manual-update` (existing, `forecast:adjust`). The diff changes display only. The request body
of the manual update is unchanged (`fg_slug`, `month`, `year`, `final_forecast`).

## Elements and permission matrix

| Row | Result | Evidence |
|---|---|---|
| Month cell, holder of `forecast:adjust` | Pass | `OthersMonthCell` keeps `<Can perm={PERMISSIONS.forecast.adjust}>`; the button opens the dialog. |
| Month cell, without `forecast:adjust` | Pass | `Can` fallback shows the read-only values; no edit control. UX only; the backend `requirePerm` decides. |
| Month cell, FINALIZED | Pass | No edit button renders; a focusable read-only element (`role="group"`, `tabIndex={0}`) shows the values and "Periode sudah difinalisasi". |
| Read-only (archive) | Pass | `readOnly` renders values only; the actions column stays removed. |
| Info Alert, Total Fc hint, dialog stock line | Pass | Static Indonesian text and numbers from the response; React escapes text. |

## Checklist

No token, session, auth transport, redirect, environment variable, dependency, upload, print builder,
personal URL data, or new mutation occurs in this diff. Values come from the response DTO
(`gross_forecast`, `final_forecast`, `current_stock`); the client sends no derived value as authority.
`othersCellValues` is display-only. The native `title` tooltip is removed (L010). New text contrast:
AlertDescription `muted-foreground` on `info/10` 4.6:1, AlertTitle `info` on `info/10` 4.51:1,
`success` on `card` 5.94:1 (DS-C09, L394).

### Coverage (owasp.md)

- Idempotency: n/a — the existing manual-update mutation is unchanged.
- Race conditions: n/a — no new write or double-submit path; the submit button keeps `disabled` while pending.
- N+1: n/a — no new request.
- A01 Access control / API1 / API5 / API7: not found — `Can` gate kept; backend permissions unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text only; no HTML injection, no print change.
- A06 Insecure design / API6: not found — display-only derivation; no authority field sent.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation change.
- A09 Logging and alerting: n/a — no logging change.
- A10 Exceptional conditions: not found — error handling unchanged.
- API3 Object properties: not found — no new request fields.
- API4 Resource consumption: n/a — no new request.
