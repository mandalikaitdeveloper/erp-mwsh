# Frontend Security Review — QC Error Focus

Scope: apps/web/src/features/qc
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD → security-quality: PASS (23 changed files, 1 security scope(s))
Status: PASS

## Frontend Security Review — QC error focus (Fast security check, flow §2.1)

Entry points reviewed: 9. No service, route, permission key, or request body changed.
- `IncomingReceiveDialog` → `ArrivalFileAreaField`
- `IssueDialog`, `IssueReturnDialog`, `IssueSettlementDialog`
- `QCReasonDialog`
- `ReceiveDialog`, `ReverseDialog` (Penyerahan)
- `AttachmentUploadDialog` → `AttachmentDropzone`, `AttachmentDeleteDialog`

No findings. The change moves the focus after a refused save, through the new hook `use.focus-first-error.ts`.

### Coverage (owasp.md)
- Idempotency: not found — checked the submit handlers of the 9 dialogs; `focusFirstError()` runs only after an error is set, and no key, payload, or resend path changed (FS10, FS12).
- Race conditions: not found — an uncertain save keeps the fieldset locked; the hook waits on `locked` and sends nothing. The settlement and reason dialogs still drop the answer of an old request (`isCurrent`).
- N+1: not found — no API call added (FD06).
- A01 Access control / API1 / API5: not found — no guard, `<Can>`, or permission key changed; the backend `requirePerm` stays the authority (FS01).
- A02 Misconfiguration / API8: n/a — no config, header, CORS, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token, cookie, or Web Storage access added (FS02).
- A05 Injection: not found — the selectors of the hook are constants; no user value enters a selector, HTML, or URL (FS03).
- A06 Insecure design / API6: not found — each refusal still returns before the request; no check was removed (FF05).
- A07 Authentication / API2: not found — no auth flow touched.
- A08 Data integrity: not found — request builders and error mappers unchanged (FS09).
- A09 Logging and alerting: not found — no `console.*` added (FS06).
- A10 Exceptional conditions: not found — every error path shows the same message as before; the focus call follows it.
- API3 Object properties: not found — no DTO field changed.
- API4 Resource consumption: not found — one DOM query per refused save; file and lot limits unchanged.
- API7 SSRF: n/a — no URL fetch changed.
- API9 Inventory: n/a — no endpoint added or removed.
- API10 Third-party APIs: n/a — no third-party call.

### ✅ Checked, no issue
- Rendering: `data-field-error` holds an empty string, never the message; the form message stays React text.
- Uploads: the hidden file input, its type list, and its size check are unchanged.
- URLs: no search param, path, or query key changed (FS11).
