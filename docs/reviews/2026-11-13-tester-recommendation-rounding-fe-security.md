# Frontend security evidence — tester-recommendation-rounding

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm (`components/recommendation-columns.tsx`, `planning-report.ts`, `master-columns.ts`) and their tests
Reviewed diff: `ddaba807..92c31a2e` (web part of T1 `805bd73a`, T4 `92c31a2e`)
Reviewer: claude:claude-opus-5-5 (the building session, flow §7)
Findings: none
Remediation: not needed
Re-review: the added lines scanned for `apiFetch`, Web Storage, `navigate(`, `window.location`, `dangerouslySetInnerHTML`, `import.meta.env`, and `title=` (only the `FormulaHeader` prop `title`, not an HTML attribute); `verify-greps.ts --include-ui` exit 0; `bun run check:security` → see the last line below
Status: PASS

## Entry points reviewed: 3

| Entry | Hook / service | Backend route + key |
|---|---|---|
| Recommendation tab `TESTER` columns (`getRmRecommendationColumns`) | existing list hook and `rm.service.ts` (unchanged) | `GET /api/app/forecast/rm` → `forecast:rm:read` (unchanged) |
| Table report print and CSV (`renderRmPlanningTableReport`, `useActionTableReport`) | existing `rmService.report` / `exportReportCsv` (unchanged) | `POST /report/print`, `POST /report/csv` → `forecast:rm:read` (unchanged) |
| Work Order dialog (proposal only) | existing `useForm…` Work Order hook (unchanged) | existing Work Order route and key (unchanged) |

## Findings

No 🔴 or 🟡 finding.

## Coverage (owasp.md)

- Idempotency: n/a — the change adds no mutation and no request body; the Work Order dialog request is unchanged.
- Race conditions: n/a — no client write.
- N+1: not found — no API call was added; the hover reads the row already in the list response (FD06).
- A01 Access control / API1 / API5 / API7: not found — no new route, guard, `<Can>`, or sidebar entry; the screens keep their guards; the backend `requirePerm("forecast:rm:read")` covers every read path (be security record).
- A02 Misconfiguration / API8: not found — no config, env, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling.
- A05 Injection: not found — no `dangerouslySetInnerHTML`; the tooltip renders numbers through React text nodes; the print builders get numbers or "—" and keep their `escapeHtml` path (test "escapes text and prints server planning values").
- A06 Insecure design / API6: not found — the web app computes nothing: Base, Final, sheets, and yield come from the server (FS09).
- A07 Authentication / API2: n/a — no session or token change.
- A08 Data integrity: n/a — no mutation.
- A09 Logging and alerting: n/a — no `console.*` added.
- A10 Exceptional conditions: not found — a missing value renders "—"; no error object is rendered.
- API3 Object properties: not found — no request field added; the response fields are display only.
- API4 Resource consumption: n/a — no new request.
- API9 Inventory: n/a — no route.
- API10 Third-party APIs: n/a — none.

## Checked, no issue

- Authorization: no new screen or control; the TESTER tab keeps its route guard and `<Can>` gates.
- Tokens: no Web Storage, no server-side store write.
- Integrity: no authority field in a request; no idempotency lifecycle touched; no personal data in a URL; the Master RM export drops the Base column (`master-columns.ts`).
- Rendering: no `dangerouslySetInnerHTML`; the tooltip trigger is a shadcn `Button` with `aria-label`, not a `title` tooltip (FU01, L010).
- Uploads and downloads: n/a.
- Dependencies: none added.
