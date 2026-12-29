# CODE review: purchase draft flexibility, live QA fix LQ1

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (T72 live QA finding LQ1)
- Branch: `feature/purchase-draft-flexibility`, delta `9668c8a4e0..4a3a5bed1f` (without `docs/qa` and `docs/reviews`)
- Builder: claude:sonnet (Orca worker). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session
- Result: **APPROVED** at `4a3a5bed1f` (round 1)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `4a3a5bed1f` | lq1-r1 (delta) | APPROVED | – |

LQ1 (medium, BR21, AC31), found by the live browser QA: after a supplier change that moved part of the lines to a new draft, the
target draft showed "0 baris dipindah dari <origin>" and no price lines, and the origin showed "Belum ada harga" for a moved-out
line. Fix `4a3a5bed1f`: the target history row stores the origin price, moved lines are never dropped, the currency walk stops at a
moved-in row, and the FE shows a moved-out line without an arrow. Live re-check after the fix: target "2 baris dipindah dari
po-de22dcb4-2f8", "MFK GLITTER PINK Rp22.000 → $1,35"; origin "MFK GLITTER PINK Rp22.000"
(`.design-board/qa/purchase-draft-flexibility/12b-lq1-*.png`, outside git).

## Reviewer output (verbatim)

### lq1-r1

```text
Verdict: APPROVED  
Summary: [Likely] LQ1 fixes the reported cause for both new and existing targets. The added tests cover moved-line history, currency handling, and moved-out display; source review found no defect in the delta.

Findings:
- None.

Coverage: [Certain] Reviewed `../lq1.diff`; the changed history writer, supplier-change service, detail reader, UI component, related tests, and the purchase draft flexibility API/UI/data docs. Checked writer call sites, approval flag references, merge selection behavior, and backend/frontend rule references.
Limitations: [Certain] Did not run tests or commands, per the read-only review request. The test assertions and runtime behavior were not independently executed.
```
