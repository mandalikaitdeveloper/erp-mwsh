# Frontend Security Review — QC Remove Prodev Sample

Scope: apps/web/src/features/qc/incoming/incoming-final-form.schema.ts, apps/web/src/features/qc/incoming/components/final-samples.tsx
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD
Status: PASS

## Frontend Security Review — QC Remove Prodev Sample (Fast security check, flow §2.1)

Entry points reviewed: 1
- `IncomingFinalDialog` (`incoming-final-dialog.tsx`) → `FinalSamples` + `toFinalContent` → `decideFinal` (`incoming-decision.service.ts`) → `POST /api/app/qc/incoming/:slug/final-decisions` (permissions unchanged).

No findings. The change removes one default form line and one radio choice, and converts older local entries.

### Coverage (owasp.md)
- Idempotency: not found — the key lifecycle and the resend path in `incoming-final-dialog.tsx` are untouched (FS10, FS12).
- Race conditions: not found — `expected_version` and `expected_lot_version` are untouched.
- N+1: not found — no API call added (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard, `<Can>`, or URL fetch changed; `canSample` still gates the card.
- A02 Misconfiguration / API8: n/a — no config or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token or storage access added.
- A05 Injection: not found — no HTML rendering or URL from user input added.
- A06 Insecure design / API6: not found — the server still computes every total (BR18).
- A07 Authentication / API2: not found — no auth flow touched.
- A08 Data integrity: not found — stored entries still pass the Zod parse before the conversion.
- A09 Logging and alerting: not found — no logging added.
- A10 Exceptional conditions: not found — error mapping keeps the line of each sample; its test passes.
- API3 Object properties: not found — no request field added; the form now sends a subset of the allowed purposes.
- API4 Resource consumption: not found — `QC_DECISION_MAX_SAMPLES` still limits the lines.
- API9 Inventory: n/a — no route changed.
- API10 Third-party APIs: n/a — no third-party call.

### ✅ Checked, no issue
- Integrity: a manual Prodev sample is sent as `OTHER` with the typed recipient; the backend accepts it as before.
