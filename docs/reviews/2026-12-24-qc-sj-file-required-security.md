# Security review: the Surat Jalan file is required without an SJ number

Date: 2026-12-24
Branch: bugfix/qc-sj-file-required
Plan: docs/plans/2026-12-24-qc-sj-file-required.md
Position: BE and FE (self-review of the building session)

Scope: apps/api (qc/incoming receive service), apps/web (Terima Fisik form checks and its file hint)
Skill: backend-security-review, frontend-security-review
Findings: none.
Remediation: not needed.
Re-review: not needed, because no finding was raised.
Status: PASS

## Checked

- The change makes one server check stricter. No route, permission key, contract, query, migration, or dependency changed.
- The server is the authority: a direct request with the mark and no Surat Jalan file answers 400 `QC_SJ_REQUIRED`, and nothing is saved.
- The form check is UX only (FA01). The hint is a constant text.

## Coverage (owasp.md)

- Idempotency: not found. The replay look-up runs before the check, so a resend of a saved receive still replays. The hash is unchanged.
- Race conditions: not found. The count runs in the transaction, below the Incoming lock, as before.
- N+1: not found. One count per request, no loop.
- A01 Access control / API1 / API5 / API7: n/a, no route or scope change.
- A02 Misconfiguration / API8: n/a, no config change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no secret or token.
- A05 Injection: n/a, no raw SQL and no HTML output.
- A06 Insecure design / API6: not found. The rule closes a receive without delivery evidence.
- A07 Authentication / API2: n/a, no session change.
- A08 Data integrity: not found. A refusal rolls the transaction back, and the stored files are discarded as before.
- A09 Logging and alerting: n/a, the activity log is unchanged.
- A10 Exceptional conditions: not found. The refusal is a `ValidationError` with a fixed message and code.
- API3 Object properties: n/a. API4 Resource consumption: the file limits are unchanged. API9 Inventory: `api.md` is current. API10: n/a.
