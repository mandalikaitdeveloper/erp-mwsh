# DESIGN review round 3: QC lot inspection, round 2: lot release (Codex gpt-6.1-sol high)

Reviewed commit: `6950a1dbb`. Author: Claude Code (`claude:opus-5-5`). Reviewer: `codex exec -s read-only`, a new session. Target: the
change of both folders since `4b42345f7`.

Verdict: REVISE (2 findings: 1 medium, 1 low). F8, F13–F18, and F20–F22 of [round 2](2026-12-16-qc-lot-inspection-design-r2.md) are
fixed. The reviewer accepts the reason for the unchanged part of F19. Both findings are accepted and fixed on 2026-12-16. Round 4 checks them.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F23 | medium | A lot with a changed paired FG stays in the direct flow, but its later postings read the present pair. A count of 99 then lowers FG B, and the goods are in FG A | Accepted. The shared helper of the direct postings reads the FG of the receipt. AC26 has the later count |
| F24 | low | The SOP row "Locks" of lot-inspection still says "No new lock" | Accepted. The row names the number locks |

Candidate lesson: when a rule keeps old rows in an old flow, read each later write of that flow for the same defect (F23).
