# Review: arrival SJ document — rework DESIGN and PLAN, round 3

- Stage: DESIGN and PLAN (combined, rework delta)
- Reviewed commit: `9e953ae5aa96fe4079ba7e7f8b26169652f3ea52`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Author: `claude:fable`
- Verdict: APPROVED (0 open)

## Reviewer output

Verdict: APPROVED  
Summary: [Certain] F1 fixed: identical replay checked before shipment stale/already-arrived check. F2 clarified: failed cleanup logs orphan key and preserves refusal; T26 adds verification. No open medium or high findings.

Findings:
- none

Coverage: Reviewed supplied r3 delta and target docs; checked `AGENTS.md`, `CLAUDE.md`, product context, receipt-flow BR1/BR2/BR9/BR12, D1/D2/A02, AC-to-task Verification mapping, T25–T37 ordering and ownership, N9–N13, SOP decisions, UI permission matrix, deferred `sj_document_required` trigger, and named API/frontend sources. No tests or gates run. OWASP coverage:
- Idempotency: not found; checked replay order, request hash, repeated transaction lookup, and T26 replay cases.
- Race conditions: not found; checked preflight stale read, transaction locks/rechecks, and parallel/replay cleanup verification.
- N+1: not found; plan requires manual review of attachment insert; not executed.
- A01 Access control / API1 / API5 / API7: not found; checked route permissions, service category scope, and T27 401/403 cases; SSRF n/a.
- A02 Misconfiguration / API8: not found; checked planned body limit and route parsing; CORS/security headers unchanged.
- A03 Supply chain: n/a; delta adds no dependency.
- A04 Cryptography: not found; checked file SHA-256 in idempotency hash; secrets/TLS unchanged.
- A05 Injection: not found; checked user-derived title and object-key handling; no SQL or redirect changes.
- A06 Insecure design / API6: not found; checked abuse cases, file limits, replay, and stale handling.
- A07 Authentication / API2: not found; endpoint remains authenticated; T27 covers 401.
- A08 Data integrity: not found; checked single transaction and deferred SJ-file constraint.
- A09 Logging and alerting: not found; checked orphan-key warning and mutation activity-log verification.
- A10 Exceptional conditions: not found; checked failed storage, transaction, and best-effort cleanup outcomes.
- API3 Object properties: not found; checked strict shared arrival payload and server-derived file metadata.
- API4 Resource consumption: not found; checked 100 MiB body cap, five-file cap, per-file and total size checks.
- API9 Inventory: n/a; no route added.
- API10 Third-party APIs: n/a; no external API consumption.

Limitations: Tidak memverifikasi bahwa workspace cocok dengan commit `9e953ae5…` karena instruksi melarang git. Review memakai delta r3 yang diberikan dan file workspace; implementasi rencana belum diverifikasi lewat tes atau gate.
