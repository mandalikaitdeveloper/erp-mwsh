# DESIGN review r3 — Purchase transaction control (PU3)

- Reviewed commit: baa2cd842c
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only -c approval_policy=never`, `CODEX_HOME=~/.codex`), parallel slices
- Author: Claude Code (claude-opus-5-5), orchestrator session (design draft by an Opus subagent, reviewed by the orchestrator)
- Target: `docs/modules/purchase/transaction-control/` (README, ui, api, data, flow) and the module index row
- Slices: d3-s2a2
- Result: REVISE: 1 medium accepted (d3-s2a2-F1 hash input expected_policy_revision is not passed by the approve), fixed in 90c495cff3

## Slice d3-s2a2

Verdict: REVISE  
Summary: [Certain] Scope, stored result, replay order, and conflict behavior are stated. The hash description incorrectly includes an optional `expected_policy_revision` for approve.

Findings:
- id: d3-s2a2-F1
  severity: medium
  rule: S11, L232
  path: docs/modules/purchase/transaction-control/flow.md:96
  evidence: The paragraph says the approve hash uses `decisionRequestKey` inputs including optional `expected_policy_revision`. In `approval.service.ts:424`, approve calls `decisionRequestKey` with only `expected_version` and `idempotency_key`; the helper hashes `expected_policy_revision` only when supplied (`purchase-request-replay.shared.ts:28-35`). This describes a hash input the approve path does not currently provide.
  fix: Describe the approve hash as `{ expected_version, document_sha256 }`, or update the approved approve request contract and implementation to accept and pass `expected_policy_revision`.

Coverage: Checked the approve sequence, replay paragraph, approve idempotency row, existing approve key construction, replay helper, and Recommendation lock-order reference.  
Limitations: Did not review other slice content or run tests and gates, as requested.
