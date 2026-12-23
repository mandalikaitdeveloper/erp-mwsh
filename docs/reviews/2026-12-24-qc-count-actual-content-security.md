# Security review: actual box contents in Cek Kuantitas

Date: 2026-12-24
Branch: feature/qc-count-actual-content
Plan: docs/plans/2026-12-24-qc-count-actual-content.md
Position: FE (self-review of the building session)

Scope: apps/web (qc/incoming: the count form, its columns, the read-only view of an earlier check, and the draft parser)
Skill: frontend-security-review
Findings: none.
Remediation: not needed.
Re-review: not needed, because no finding was raised.
Status: PASS

## Checked

- Authorization (FS01): no route, guard, `<Can>`, or permission key changed.
- Tokens, session, and env (FS02, FS05): not touched.
- Transport (FS07, FS08): the request keeps its shape. `findings[].content_qty` now is the typed value, not a computed one.
- Client trust (FS09): the server computes the quantity, the Selisih, and the note. The form shows them only.
- Rendering (FS03): React text nodes only.
- Drafts: `parseCountDraft` accepts only values that fit a Zod schema. A draft of the old form is converted, and an unreadable value stays empty.

## Coverage (owasp.md)

- Idempotency: not found, the key per attempt is unchanged.
- Race conditions: n/a, no write logic changed.
- N+1: n/a, no call added.
- A01 Access control / API1 / API5 / API7: n/a, no guard changed.
- A02 Misconfiguration / API8: n/a. A03 Supply chain: n/a, no dependency change. A04 Cryptography: n/a.
- A05 Injection: not found, text nodes only.
- A06 Insecure design / API6: not found. A value on the wrong side of Isi per Box is refused, so a surplus is never stored as an issue.
- A07 Authentication / API2: n/a. A08 Data integrity: not found, the server schema and calculation are unchanged.
- A09 Logging and alerting: n/a. A10 Exceptional conditions: not found, a draft that fits no form gives null.
- API3, API4, API9, API10: n/a, no API change.
