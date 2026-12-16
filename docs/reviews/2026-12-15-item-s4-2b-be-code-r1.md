# Review — item S4-2b be track (QC Warehouse flow, Penyerahan, ship date), CODE rounds 1–2

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `9b78b7a49..dae1a0df2` (branch `feature/item-s4-2-qc-b-be`).
- Round 1 (`39eb5dcfb`, 5 slices): b3 Penyerahan APPROVED; b4 tracking, ship date (BR39), PO, item Trash APPROVED; b5 migration,
  fixtures, test moves APPROVED; b1 incoming REVISE (first reply without a verdict; finished after a nudge); b2 goods issue REVISE.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| BB1-b1 | low | Stale HOLD/LEGACY comments in `incoming.service.ts`; no item-unit factor regression test on the count path | Accepted. Fixed in `dae1a0df2` (11 comments; ROLL count test −0.6 ROLL → GOOD −300 PCS at Q, passed at once) |
| BB1-b2-F1 | medium | Goods issue routes have no `forbidActAs` (S14) | Rejected: `issue.route.ts` is unchanged by S4-2b and had no act-as guard before; the evidence claimed the guard only for the Penyerahan writes. Evidence wording made explicit in `76aae8b2a`; the reviewer withdrew it |
| BB1-b2-F2 | medium | Return reversal compares `lot.reject_qty` (item unit) with `source.qty` (line unit) | Rejected: lot buckets are in the PO line unit (data.md → Lot buckets; `issue.service.ts:681`, `:692` move buckets by `source.qty`; only ledger entries use `itemQtyOfLine`). The reviewer withdrew it |

- The reviewer judged the author decision "a HOLD source line posts the same GOOD→REJECT pair at Q" acceptable (BR33).
- Round 2 (`76aae8b2a`, `dae1a0df2`): b2 APPROVED, b1 APPROVED.
- Lesson: no lesson.

Closed: APPROVED (all slices) at `dae1a0df2`.
