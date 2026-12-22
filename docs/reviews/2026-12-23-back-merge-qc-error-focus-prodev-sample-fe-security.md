# Frontend Security Review — Back-merge QC error focus and Prodev sample removal

Scope: apps/web/src/features/qc/use.focus-first-error.ts, apps/web/src/features/qc/attachment/components/attachment-preview-dialog.tsx, apps/web/src/features/qc/components/qc-ui.tsx, apps/web/src/features/qc/incoming/incoming-final-form.schema.ts, apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx, apps/web/src/features/qc/incoming/components/final-samples.tsx, apps/web/src/features/qc/incoming/components/arrival-files.tsx, apps/web/src/features/qc/issue/components/issue-dialog.tsx, apps/web/src/features/qc/issue/components/issue-return-dialog.tsx, apps/web/src/features/qc/penyerahan/components/receive-dialog.tsx, apps/web/src/features/qc/penyerahan/components/reverse-dialog.tsx
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD
Status: PASS

## Frontend Security Review — Back-merge of main #1069 and #1075 into staging

Entry points reviewed: 6
- `IncomingReceiveDialog` → `useIncomingReceive` → `incoming.service.ts` → `POST /api/app/qc/incoming/:slug/receipts`.
- `IncomingFinalDialog` → `FinalSamples` + `toFinalContent` → `decideFinal` → `POST /api/app/qc/incoming/:slug/final-decisions`.
- `IssueDialog`, `IssueReturnDialog`, penyerahan `ReceiveDialog` and `ReverseDialog` → their existing hooks and services.

The two merged changes were reviewed and signed on `main` (docs/reviews/2026-12-22-qc-error-focus-*, 2026-12-22-qc-remove-prodev-sample-fe-security.md). This review reads the diff as merged on `staging`.

No findings. `useFocusFirstError` only reads the DOM of the open form and calls `focus()`. It sends no request, stores nothing, and renders no HTML. The Prodev change removes one default form line and converts older stored entries to a subset of the allowed purposes.

### Coverage (owasp.md)
- Idempotency: not found — no key lifecycle or resend path changed (FS10, FS12).
- Race conditions: not found — `expected_version` and `expected_lot_version` are untouched.
- N+1: not found — no API call added (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard, `<Can>`, or permission key changed.
- A02 Misconfiguration / API8: n/a — no config or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token or storage access added.
- A05 Injection: not found — no HTML rendering, no `dangerouslySetInnerHTML`, no URL from user input added.
- A06 Insecure design / API6: not found — the server still computes every total.
- A07 Authentication / API2: not found — no auth flow touched.
- A08 Data integrity: not found — stored entries still pass the Zod parse before the conversion.
- A09 Logging and alerting: not found — no logging added.
- A10 Exceptional conditions: not found — error mapping keeps its field paths; tests pass.
- API3 Object properties: not found — no request field added.
- API4 Resource consumption: not found — `QC_DECISION_MAX_SAMPLES` still limits the lines.
- API9 Inventory: n/a — no route changed.
- API10 Third-party APIs: n/a — no third-party call.

### ✅ Checked, no issue
- Integrity: a manual Prodev sample is sent as `OTHER` with the typed recipient; the backend accepts it as before.
- Rendering: the focus hook handles elements only; it prints no user text.
