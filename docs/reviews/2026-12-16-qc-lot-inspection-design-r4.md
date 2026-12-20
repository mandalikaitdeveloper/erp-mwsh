# DESIGN review round 4: QC lot inspection, round 3: lot release (Codex gpt-6.1-sol high)

Reviewed commit: `a55e9216d`. Author: Claude Code (`claude:opus-5-5`). Reviewer: `codex exec -s read-only`, a new session. Target: the
change of both folders since `6950a1dbb`.

Verdict: REVISE (1 finding, medium). F24 of [round 3](2026-12-16-qc-lot-inspection-design-r3.md) is fixed, and F23 is fixed for its own example.
The finding is accepted and fixed on 2026-12-16. Round 5 checks it.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F25 | medium | The rule of F23 also covers reversals. A count that took FG B before the release is then given back to FG A | Accepted. A new posting uses the FG of the receipt. A posting back uses the FG of its source posting. New AC28 |

The author also added the way out for a deleted FG: the user restores it first.
