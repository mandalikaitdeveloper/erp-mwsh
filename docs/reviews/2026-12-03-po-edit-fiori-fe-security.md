# Frontend security evidence — PO number edit form

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/components/ui/radio-group.tsx
Findings: none in the changed scope
Remediation: not needed
Re-review: `security-quality: PASS (9 changed files, 1 security scope(s))` on `362d927e8`. The contrast follow-up changes only styling and documentation.
Status: PASS

Entry point: `AmendPoNumber` → `AmendDrawer` → `useActionPurchaseOrderCommand` → `amendPurchaseOrder` → `PATCH /:slug/amend`.

### Coverage (owasp.md)

- Idempotency: The command layer sends the existing key. A retry after a lost answer keeps the payload and key.
- Race conditions: The request still carries `expected_version`. The form locks all numbering controls while saving or confirming an uncertain outcome.
- N+1: The number controls use loaded detail data. Switching options makes no API requests.
- A01 Access control / API1 / API5 / API7: The edit entry still checks the category amend permission. The API route enforces the amend permission and validates the slug.
- A02 Misconfiguration / API8: The change adds no environment configuration or headers.
- A03 Supply chain: The Radix radio group is pinned to `1.5.1`. The dependency audit reports the same findings as `origin/main`.
- A04 Cryptography: The change adds no token handling or cryptographic code.
- A05 Injection: React renders the prefix, preview, and errors as text. The shared schema validates the sequence.
- A06 Insecure design / API6: The preview displays the candidate number. The server assigns the saved number.
- A07 Authentication / API2: The existing command layer validates the session before sending an amendment or replay.
- A08 Data integrity: The request sends the existing mode and sequence fields. The server validates the payload and applies the numbering rules.
- A09 Logging and alerting: The change adds no logging. Field errors attach to the affected controls.
- A10 Exceptional conditions: Blocked edits show their existing note. The form still handles number conflicts and uncertain saves.
- API3 Object properties: The controls add no request or response fields.
- API4 Resource consumption: The sequence input caps entry at three digits. The numbering controls add no polling or requests.
- API9 Inventory: The change adds no endpoints or routes.
- API10 Third-party APIs: The radio group has no third-party service calls.
