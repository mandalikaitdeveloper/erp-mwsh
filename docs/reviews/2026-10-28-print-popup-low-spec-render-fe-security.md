# Frontend security evidence — print popup on low-spec PCs

Skill: frontend-security-review
Scope: apps/web/src/features/forecast, apps/web/src/hooks/use-table-report-actions.ts, apps/web/public/print-host.html
Plan: `docs/plans/2026-10-28-print-popup-low-spec-render.md` (N2 protocol, N5 security notes)
Reviewed range: `191ffc3f..11fc60e2` (T1–T5); re-checked for CODE r1 F1 (`0de4f7ef`), T6 (plan N7: error texts, 15 s deadlines), and the CODE r3 F2 and r4 F5 fixes (hidden-or-blurred history)
Findings: none
Remediation: not needed
Re-review: no finding to fix; `bun run check:security` after the evidence commit → `security-quality: PASS (23 changed files, 1 security scope(s))`
Status: PASS

## Frontend Security Review — Forecast RM print host

Entry points reviewed: 2

- `features/forecast/rm/components/index.tsx:220` "Print PDF" (ALL) and `:310`
  `GenericReportActions` "Cetak" (SELECTED) → `useActionRmPlanningReport().printPdf` →
  `useActionTableReport({ print: printTableReportInHost })` → `rmService.report` (`apiFetch`) →
  `POST /forecast/rm/report/print` with `requirePerm("forecast:rm:read")`
  (`apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts:54`, unchanged).
- `apps/web/public/print-host.html`: static page, no data, no auth. It writes only the HTML that
  arrives on its job channel.

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)

- Idempotency: n/a. A print is a read; no mutation and no `idempotency_key` schema. A second click
  while a print runs is dropped by the busy ref (test "drops a second click…").
- Race conditions: not found. Checked the host state machine: `waiting-ack` → `waiting-report` →
  one terminal state that closes the channel. A late `ready`, a late report, and an expired host
  have tests (`print-host-page.test.ts`, `print-host.test.ts`).
- N+1: not found. One `POST /report/print` per click (`use.planning-report.test.tsx` asserts the
  single call body). No call per row.
- A01 Access control / API1 / API5 / API7: not found. No new screen, guard, or permission key. The
  backend `requirePerm("forecast:rm:read")` stays the boundary. The host page holds no data and
  calls no API. The URL is a fixed same-origin path; no SSRF surface.
- A02 Misconfiguration / API8: checked. No new header or CSP change. Production header policy for
  `/print-host.html` is an ASSUMPTION; UIT RM-PH-04 checks it after the deploy.
- A03 Supply chain: not found. No new dependency; `jsdom` is not imported (removed in `edc434f1`).
- A04 Cryptography: n/a. The job id is `crypto.randomUUID()`, used as an unguessable channel name,
  not as a credential.
- A05 Injection: not found. The host writes the renderer output, and every renderer value passes
  `escape` in `forecast-print.ts` (FS03, unchanged). The host never builds HTML and only accepts a
  string `html` from its own job channel. No `eval` or `new Function` in production code; two tests
  use `new Function` only to run the static host script and the trigger script.
- A06 Insecure design / API6: checked. `BroadcastChannel` is same-origin and partitioned by top-level
  site, so a cross-origin page that opens or frames the host cannot post to it. A script on an ERP
  page could, but it can already read ERP data. The per-job channel stops other ERP tabs from
  reading or replacing a report by accident.
- A07 Authentication / API2: not found. No token crosses the channel. The host opens with
  `noopener`, so it has no `window.opener` and no access to the ERP tab or its in-memory token.
- A08 Data integrity: not found. The client sends no authority field. The printed values come from
  the server report.
- A09 Logging and alerting: n/a. No new log line; the report endpoint logs metadata only
  (unchanged).
- A10 Exceptional conditions: checked. Blocked popup → "Pop-up diblokir browser…" after a 1.5 s
  check of the tab history; no host `ready` in 15 s → "Tab cetak tidak merespons…" (T6, N7). The
  check reads only `visibilityState`, `hasFocus()`, and the `visibilitychange` and `blur` events,
  and removes both listeners; no new sink, storage, or request; empty report and request errors → `fail` to the host and the error toast; host timeout
  → `expired` and a fixed Indonesian text. No stack trace is rendered (FS06).
- API3 Object properties: n/a. Response shape unchanged.
- API4 Resource consumption: checked. One channel per click, closed on every path; timers cleared in
  every terminal state. Row cap of the report endpoint unchanged (50,000).
- API9 Inventory: checked. New public asset `/print-host.html`, listed in `print-report`
  `references/frontend.md` (Host flow) and in `docs/modules/table-reports.md`.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue

- Authorization: no new screen; the Print PDF button and the backend `requirePerm` are unchanged.
- Tokens: no Web Storage, no server-side store writes; the host has no opener and receives no token.
- Integrity: no authority fields; no personal data in the URL (the hash holds only the job id and
  the host removes it with `history.replaceState`) (FS11).
- Rendering: no `dangerouslySetInnerHTML`; print builders escape values; `window.open` uses
  `noopener` (FS03).
- Redirects: the host replaces its own URL with its own path only (FS04).
- Dependencies: none added; `bun audit` not needed.
