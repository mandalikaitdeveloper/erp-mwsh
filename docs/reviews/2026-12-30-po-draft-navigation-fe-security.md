# Frontend security review — PO draft navigation

Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po, apps/web/src/test/purchase/po
Skill: frontend-security-review
Findings: 1. po-form-page.tsx:59 retained cached draft fields after a refused read (FS01). 2. po-wizard-search.ts:34 could retain unvalidated parent search values (FS04).
Remediation: Hide the form after 401, 403 or 404. Replace raw edit, focus and line keys with validated values, including undefined.
Re-review: Refused reads and invalid query tests passed after both fixes. Chromium confirmed that an invalid edit section opens detail. security-quality: PASS (88 changed files, 1 security scope(s))
Status: PASS

## Entry points

- The detail route checks read access. The PO category controls the draft capability and the supplier and charge lookups.
- The editor uses the existing create and replace hooks. The service sends their validated bodies to the write routes in `po.route.ts:87,95`.
- Submission uses the existing command hook. The server checks order access and denies act-as in `approval.route.ts:30–32`.
- History, approval progress and signed document records use the existing read components. No new mutation or sidebar destination exists.

### Coverage (owasp.md)

- Idempotency — Create and submit retain their original keys. The uncertain submission path locks the form and retains the command payload.
- Race conditions — The detail cache keeps a newer version when a late save arrives. Draft replacement uses the expected version.
- N+1 — Section links perform no row requests. The collapsed records mount on demand.
- A01 Access control / API1 / API5 / API7 — Category grants and draft status gate editing. Refused reads hide cached inputs.
- A02 Misconfiguration / API8 — No environment, CORS or deployment changes.
- A03 Supply chain — No dependency changes.
- A04 Cryptography — No token or credential changes.
- A05 Injection — React renders text. The existing print host handles previews.
- A06 Insecure design / API6 — Cancel shares the discard guard. Saving alone never requests approval.
- A07 Authentication / API2 — The route keeps the authorization readiness guard and existing session handling.
- A08 Data integrity — Server responses own totals and version. The footer shows a local preview only.
- A09 Logging and alerting — No new logs, persistent browser storage or personal data in URLs.
- A10 Exceptional conditions — A temporary refresh failure retains typed values. The form keeps conflict and retry controls.
- API3 Object properties — The same DTO supplies the detail view. The editor uses the existing payload builder.
- API4 Resource consumption — Resize and focus observers have cleanup handlers. Navigation never posts a form.
- API9 Inventory — No new endpoint.
- API10 Third-party APIs — No new integration.
