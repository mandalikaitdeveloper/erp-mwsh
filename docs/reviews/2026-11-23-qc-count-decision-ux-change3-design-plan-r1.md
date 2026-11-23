# DESIGN+PLAN review r1 — qc-count-decision-ux change 3 (purchase tracking)

- Stage: DESIGN + PLAN (delta) · Reviewed commit: `58ed24387` · Round 1
- Reviewer: Codex 0.171.0 `gpt-6-luna` high, `codex exec -s read-only` (author Claude Opus)
- Verdict: REVISE (2 medium, 1 low). The reviewer confirmed the BR31 formula, the edited-shipment exclusion, the PO lock on create and update, and the additive field.

| ID | Severity | Disposition |
|---|---|---|
| F1 | medium | accepted: ownership rows list the change 3 paths; T35 moves to BE (solo: the be track owns contract changes after the lock) |
| F2 | medium | accepted: BR17 note names the QC-shortage follow-up as a source of excess |
| F3 | low | accepted: hand-off rows T37b and T39b |

## Round 2

- Reviewed commit: `2dfd6a0`-range delta · Verdict: REVISE (1 medium): the be ownership row allowed `packages/shared/src/purchase/tracking/` but forbade `packages/`. Accepted: the forbid cell names the exception (`eb1d6d4ba`).

## Round 3

- Reviewed commit: `07961de64` · Verdict: APPROVED, no findings.
