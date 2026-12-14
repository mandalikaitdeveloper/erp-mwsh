# Review — item S4-1 fe track, CODE round 1

- Stage: CODE (fe track), round 1, 13 parallel slices (at most 5 related files each)
- Reviewed range: `429d3d0ad..8da1660af` (branch `feature/item-s4-po-qc-fe`)
- Reviewer: codex gpt-6-luna (Orca, detached review worktree). Medium effort could not finish 8 slices (they stopped
  without reading the rules); those 8 ran again at high effort.
- Verdicts: APPROVED s1, s2, s3, s6, s7, s12, s13; REVISE s4, s5, s8, s9, s10, s11

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| FE1-s4-F1, FE1-s10-F1, FE1-s11-F1 | medium | Item-unit quantity display uses `maximumFractionDigits: 2` (`po-item-display.ts:27`, `tracking-item-display.ts:29-31`) | Rejected. BR15: every item-unit quantity of a line is whole (FG) or has at most 2 decimals (RM); the server refuses any other value, so the display never rounds a valid value. A value such as 1.125 cannot exist |
| FE1-s5-F1 | medium | Amend: switching the unit back to the stored unit restores the server quantity and price and drops the user's edits (`amend-price-lines.tsx:18-20`) | Accepted. Fix dispatched to FE |
| FE1-s5-F2 | low | `po-amend-payload.ts:65` detects a unit change only when the snapshot has `unitId` | Accepted. Fix dispatched to FE |
| FE1-s8-F1 | medium | Kandidat WO print shows quantities in the item unit | Rejected. `ui.md:18`: Kandidat WO quantity is in the item unit (BR10: a Work Order is in the item unit) |
| FE1-s9-F1 | low | Delete-correction dialog says "rekomendasi RM" (`candidate-work-order-panel.tsx:237`) | Accepted. The screen is named "Rekomendasi" (`sidebar.config.ts:835`); fix dispatched to FE |
| FE1-s11-L1, s7 limitation | low | No rendered test for `tracking-shipment-card.tsx` and `tracking-shipment-summary.tsx` | Accepted. Tests dispatched to FE |

## Round 2 (delta `fec1a6dce..f5e217562`, slices s5, s9, s11, high effort)

- s5: APPROVED (FE1-s5-F1 and F2 fixed with tests).
- s9: APPROVED (FE1-s9-F1 fixed; card and summary tests added).
- s11: REVISE. FE2-s11-F1 (medium, L217): the SKU span joins the item name in the text ("RM-ABahan A"). Accepted;
  fixed in `c477bfd33` (text separator in the card and the summary, assertions updated).

## Round 3 (delta `f5e217562..c477bfd33`, slice s11)

- s11: APPROVED. No finding.

Closed: APPROVED (all 13 slices) at `c477bfd33`.
