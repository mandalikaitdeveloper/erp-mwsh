# Review — item S4-2b and S4-2c CODE branch review (integrated)

- Reviewer: codex gpt-6-luna high (Orca, detached review worktree). Range: `25e43738b..ab0b82341` on `feature/item-s4-2-qc` (both plans'
  contract locks, all track merges incl. the be2 worktree, the final contracts T32 and T21, records). Started after the plan c integration verify.
- Slices: c1 contract and data APPROVED; c2 backend QC APPROVED; c3 backend purchase, item, warehouse REVISE → round 2 APPROVED; c4 frontend REVISE → round 2 APPROVED.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| BR2-c3-F1 | medium | BR39 range compares the PO date with a possible time part | Rejected: `purchase_orders.po_date` is `@db.Date` (`schema.prisma:1991`); `shipped_on` is a business day and `today` the Jakarta day, so the comparison is per calendar day. The reviewer withdrew it. Boundary test for the update route added anyway (`2e8e57bd9`) |
| c4 | low | `DisposalNewBody` gets a different hook by prop at one JSX position | Accepted. Fixed in `3dad4a759` (`key={type}`, render test) |

- Round 2 (`2e8e57bd9`, also covering `dbbb5b4ed` QA3): c3 APPROVED, c4 APPROVED.

Closed: APPROVED at `2e8e57bd9`.
