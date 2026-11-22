# DESIGN review r4 — arrival-sj-document

Reviewed commit: a41d4047fe0124b140526ddcc800f54fbba5e8df
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: claude:fable
Target: delta `c0438e062..a41d4047f` of `docs/modules/qc/arrival-sj-document/`; previous round `2026-11-20-arrival-sj-document-design-r3.md`

## Reply

Verdict: APPROVED  
Summary: [Certain] F1 round 3 fixed. Random selection ID enters mutation variables, so changed or reselected files get a new fingerprint; API request excludes ID.

Findings:
- None.

Coverage: Delta `ui.md:65-72`; F1 disposition; `qc-mutation.ts:12-18, 26-35, 40-67`; relevant module docs and SOP decisions; frontend rules FS10; required instructions and product context. BR1–BR9 and assumptions treated as fixed.

### Coverage (owasp.md)
- Idempotency: not found — selection ID distinguishes files with matching metadata; retry keeps same ID.
- Race conditions: not found — delta changes no concurrent writes.
- N+1: not found — delta adds no query or API call.
- A01 Access control / API1 / API5 / API7: not found — delta changes no permissions, scope, or URLs.
- A02 Misconfiguration / API8: not found — delta changes no request limits or configuration.
- A03 Supply chain: n/a — no dependency changes.
- A04 Cryptography: not found — delta changes no authentication or secret handling.
- A05 Injection: not found — delta adds no input rendering or execution.
- A06 Insecure design / API6: not found — delta changes no business rule.
- A07 Authentication / API2: n/a — authentication unchanged.
- A08 Data integrity: not found — selection ID stays client-side and outside API request.
- A09 Logging and alerting: not found — delta changes no logging.
- A10 Exceptional conditions: not found — delta addresses the prior file-fingerprint conflict.
- API3 Object properties: not found — request contract unchanged.
- API4 Resource consumption: not found — limits unchanged.
- API9 Inventory: n/a — no endpoint change.
- API10 Third-party APIs: n/a — no third-party call.

Limitations: `RTK.md` unavailable at repo root. Round 4 reviewed delta only; no tests or gates run, per instruction.

## Dispositions

No findings. The DESIGN loop is closed at round 4 of 5.
