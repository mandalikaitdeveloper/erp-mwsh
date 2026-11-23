# DESIGN+PLAN review r1 — qc-count-decision-ux, change 2

- Stage: DESIGN + PLAN (delta) · Reviewed commit: `2d19a459c` · Round 1
- Reviewer: Codex 0.171.0 `gpt-6-luna` high, `codex exec -s read-only` (author Claude Opus; AGY out of quota)
- Verdict: REVISE (1 high, 2 medium)

| ID | Severity | Disposition |
|---|---|---|
| F1 | high | accepted: the correction request hash includes the replacement row; AB9 and a 409 test for the same key with another replacement (api.md, plan T25, N7) |
| F2 | medium | accepted: AC30 scenario narrowed to a positive remainder and an excess inside the tolerance |
| F3 | medium | accepted: T31 self-review QA and T32 QA hand-off; Execution Context QA scope AC1–AC30, BR1–BR14 |

Candidate lessons: when a request gains a field, check that the idempotency hash covers it (S11).

## Round 2

- Reviewed commit: `441f804fa` (delta `2d19a459c..441f804fa`) · Reviewer: same · Verdict: APPROVED, no findings. F1–F3 verified.
