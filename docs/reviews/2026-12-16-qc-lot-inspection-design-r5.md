# DESIGN review round 5: QC lot inspection, round 4: lot release (Codex gpt-6.1-sol high)

Reviewed commit: `fa4caa54e`. Author: Claude Code (`claude:opus-5-5`). Reviewer: `codex exec -s read-only`, a new session. Target: the
change of both folders since `a55e9216d`. This is the round at the review cap.

Verdict: REVISE (1 finding, medium). F25 of [round 4](2026-12-16-qc-lot-inspection-design-r4.md) is fixed for one lot, not for a shared posting
group. The finding is accepted and fixed on 2026-12-16. No review has read this fix yet. The flow allows one fix-only round after the
cap (`orchestrator/references/review-loop.md` step 7). The user decides about it.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F26 (F1 in the reply) | medium | One posting group can hold several lots (`incoming.service.ts:1363`). The FG of the receipt in that group can belong to another lot, so a correction gives the stock back to the wrong FG | Accepted. A new posting stores its FG per lot. An older source with two or more FGs and a changed pair is refused. New AC29 |
