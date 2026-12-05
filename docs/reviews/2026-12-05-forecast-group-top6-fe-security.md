# Frontend security evidence — forecast group top 6

Skill: frontend-security-review
Scope: apps/web/src/features/forecast, apps/web/src/app/(application)/forecast, apps/web/src/styles.css
Findings: one medium accessibility finding and one low UI finding; no security finding found.
Remediation: open; proposed fixes appear below.
Re-review: not yet performed; this checkpoint does not change code. Security scan is delegated to the orchestrator after integration.
Status: FINDINGS OPEN

## Frontend security review

Entry points reviewed: 2. `/forecast` → forecast query/service → GET `/forecast` (`forecast:read`); print action → report hook → `forecast.service.ts` → POST `/forecast/report/print` (`forecast:read`). The existing backend routes use `requirePerm("forecast:read")`; verify the merged backend contract again after integration. The route guard and sidebar use `PERMISSIONS.forecast.read`. The change adds no write control.

### Medium

1. `apps/web/src/features/forecast/components/forecast-product-label.tsx:25` — The metadata retains `text-muted-foreground` on the strong top-six tint (DS-C08, UI contrast requirement). The design records 4.48:1, below 4.5:1, so small text may be difficult to read. Fix: use `text-foreground` or `text-highlight-foreground` for top-ranked rows, and check other cell text on both tints.

### Low

1. `apps/web/src/features/forecast/components/forecast-group-colors.ts:24` — The boundary also appears before an ungrouped row after a top-six row (AC6). This can imply a group boundary where no group exists. Fix: require `row.groupId` when calculating the boundary, and cover the ungrouped transition in list and print tests.

## Elements and permission matrix

| Row | Result | Evidence |
|---|---|---|
| List: rank 1–6 background | Partial | Server rank chooses odd/even tint and left edge; metadata contrast finding above. |
| List: other groups | Pass | `forecastGroupTones` assigns the six-color cycle in appearance order. |
| List: no group | Partial | No background; boundary can appear after a top row, as noted above. |
| List: boundary line | Partial | Transition is detected on the current page; ungrouped rows also receive it. |
| List: group pill | Pass | `ForecastProductLabel` shows rank and group for ranks 1–6 on this list; React escapes text. |
| Print: name cell group pill | Pass | Report group name and rank pass through `escape` in `renderCell`. |
| Print: background and boundary | Partial | Print shares the tone function, including the ungrouped boundary finding. |
| Holder of `forecast:read` | Pass | Route guard, sidebar, list and print backend routes use the read key. |
| Without `forecast:read` | Pass | Route guard and backend routes deny access; UI guard is not the authorization boundary. |

## Checklist

No token, session, auth transport, redirect, environment variable, dependency, upload, personal URL data, or mutation changes occur in this diff. The service uses `apiFetch`; the print request adds response columns, not authority fields. Rank and group ID from the response determine visual tones; no client rank is sent as authority. The print builder escapes group name and rank, and React escapes group labels. No new dynamic URLs, HTML injection, logging, or error rendering appear. Existing auth error and session handling are unchanged. Print response parsing uses the shared schema. Verify report permissions and response fields after the backend track merges.

### Coverage (owasp.md)

- Idempotency: n/a — no mutation or lost-answer path.
- Race conditions: n/a — no write or double-submit path.
- N+1: not found — one report request; service test asserts exact calls.
- A01 Access control / API1 / API5 / API7: not found — read guard and backend read permissions checked; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration or transport change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text and print values are escaped.
- A06 Insecure design / API6: not found — display colors use response rank; no authority fields sent.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change.
- A10 Exceptional conditions: not found — no error handling changed.
- API3 Object properties: not found — print response uses shared schema; no authority fields sent.
- API4 Resource consumption: not found — no per-row requests; existing report limits remain backend-owned.
- API9 Inventory: n/a — no route added.
- API10 Third-party APIs: n/a — no external integration added.

## Verification

- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0; no hit (6a–6i, 167 added lines).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0; 469 logic files and 4,287 tests passed; conventions emitted one existing F005 warning, architecture passed, and typecheck passed.
