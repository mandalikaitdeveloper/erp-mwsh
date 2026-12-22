# DESIGN review of QC full inspection, round 4

- Reviewed commit: `9096ea041` (delta `db94f6e9d..9096ea041`)
- Reviewer: codex (Codex CLI 0.179.0, Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high (user, 2026-12-22: Codex)
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

Verdict: APPROVED
Summary: [Certain] All four round 3 findings are resolved at 9096ea041. The delta introduces no identified defect or contradiction across the five design documents.

Findings:
None.

Coverage: DESIGN round 4, db94f6e9d..9096ea041. Checked all dispositions in docs/reviews/2026-12-22-qc-full-inspection-design-r3.md and the README, API, data and flow changes against the relevant unchanged UI rules.
- F5 resolved. data.md:83,87-92 makes new timestamps strictly increasing within the lot and check kind. I5 rejects a result timestamp equal to or earlier than its HOLD. The ordering matches incoming-decision-rules.shared.ts:56-60 and incoming-count-posting.shared.ts:299-304.
- F20 resolved. README.md:140-142,201-203, flow.md:24-34 and api.md:71 agree on denying a correction that would restore a quality HOLD with zero balance. AC34 preserves history and allows the correction after restoring the count to 998. Checked qc.shared.ts:392-395, incoming-count-posting.shared.ts:306-313,345-373, incoming-decision-correction.shared.ts:32-41,60 and 20261221152205_qc_special_test/migration.sql:147-151.
- F21 resolved. data.md:81 specifies a shared deferred check with separate insert triggers for qc_counts and qc_count_box_lines.
- F16 resolved. README.md:31-40,49 scopes SORTING and the release override to a reused sample. Verified the references at 63743280d in incoming.decision.service.ts:264-271,311, decision-calculation.ts:168-172 and count-calculation.ts:79-90.

### Coverage (owasp.md)
- Idempotency: not found. Checked refusal without saved changes and the subsequent correction with current state.
- Race conditions: not found. Checked equal timestamps, earlier timestamps and the newest surviving predecessor.
- N+1: not found. No per-row lookup or client request loop was added to the design.
- A01 Access control / API1 / API5 / API7: not found. Checked sample reuse, release authority and correction scope. No URL fetch.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no cryptographic change.
- A05 Injection: n/a, no new query construction or untrusted text sink.
- A06 Insecure design / API6: not found. Checked AC32–AC34 and the zero-balance recovery path.
- A07 Authentication / API2: n/a, no authentication change.
- A08 Data integrity: not found. Checked I3, I5, correction rollback and the positive HOLD constraint.
- A09 Logging and alerting: not found. AC34 preserves history on refusal.
- A10 Exceptional conditions: not found. Checked the 400 QC_STATE_INVALID response and correction after restoring quantity.
- API3 Object properties: not found. The service owns the timestamp, and the delta adds no client-controlled field.
- API4 Resource consumption: n/a, no new bulk operation or changed limit.
- API9 Inventory: not found. The correction refusal is present in the API contract.
- API10 Third-party APIs: n/a, no integration change.

Limitations: Read-only static review of the design delta only. No plan review, file changes, tests, builds or gates. A5–A7 remain defaults. The approval does not verify future implementation or runtime behavior.
