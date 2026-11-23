# CODE review — merge of origin/main into feature/qc-count-decision-ux

- Merge commit `4a94f9493` (parents `9a6131a0a` and origin/main). Conflicts: six purchase tracking code files (resolved by Claude Sonnet) and three docs (orchestrator).
- Rule: keep this branch's behavior (tracking BR31, BR32) and main's "Catatan" wording (`docs/modules/purchase/catatan-term/README.md` BR1–BR8).
- Reviewer: Codex `gpt-6-luna` high, `codex exec -s read-only`.
- Verdict: APPROVED, 1 low.
  - F1 (low, D09): `tracking.service.ts:554` `ResolvedItem` and the selects at `:561` and `:716` still load `ordered_qty` and `cancelled_qty`, unused since BR16 was replaced. Accepted: remove them (sent to the be executor after FU2).
- Raw reply: `/tmp/qc-count-decision-ux/merge-review-out.txt`.
