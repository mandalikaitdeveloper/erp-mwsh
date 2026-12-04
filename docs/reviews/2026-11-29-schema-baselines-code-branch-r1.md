# CODE branch review r1 — schema baselines (#550)

Reviewed commit: `0664d7dc4` (base `f77ac85ba`) · Reviewer: Codex CLI via Orca worker, model
`gpt-6-luna`, effort `medium` (user choice 2026-11-29) · Review worktree
`../ERP-FLAMBOYAN-review-550` at `0664d7dc4` · Slices of at most 5 files

| Slice | Files | Dispatch | Verdict |
|---|---|---|---|
| A | `enums.ts`, `scripts/parity/allowlist.ts`, `candidates.schema.ts`, `stock-condition.schema.ts`, `me.schema.ts` | `ctx_fb34f857392f` | APPROVED |
| B | `prodev/recommendation.schema.ts`, `forecast/rm/{rm-planning,work-order,rm-forecast}.schema.ts`, `forecast/discontinue/discontinue.schema.ts` | `ctx_48fb17696b15` | APPROVED |
| C | `inventory/fg/import/import.schema.ts`, `suppliers/import/import.schema.ts`, `forecast/sign-off/sign-off.schema.ts`, `sign-off.schema.test.ts` | `ctx_cff9bad54fc7` | APPROVED |
| D | `outlet/outlet.schema.ts`, `warehouse/warehouse.schema.ts`, `r005-baseline.ts`, `r005-schema-dto.test.ts` | `ctx_7106cd35f82a` | APPROVED |
| E | `rules.md`, `rules/api.md`, `docs/conventions/check-conventions.md`, L348 | `ctx_e8dc46496184`, follow-up `ctx_1c9a5819c829` | APPROVED (the first reply copied the template verdict line; the author asked for one verdict word; the restated reply is APPROVED) |

Findings: none in any slice.

Summaries:
- A: the inline schema values are kept and the matching debt rows are removed. Its limitations say
  it did not compare every enum value or scan export collisions. The author covers both: the parity
  gate compares each `enums.ts` array with its Prisma enum (`check-parity --strict` exit 0, ledger
  T2), and the API and web typecheck fails on a duplicate export (ledger T3).
- B: the five schemas swap literals for equal shared arrays. Options, values, messages, defaults,
  optional/nullable, and export shapes are kept (reply in Indonesian, translated here).
- C: import enum options and defaults are kept (GENDER `UNISEX`, SupplierSource `LOCAL`). The
  sign-off projection is inline. The new test pins the omitted keys and the required maker fields.
- D: the explicit DTOs keep the old field sets. The schemas are unchanged.
- E: the docs match the empty R005 baseline and the single frozen enum exception. Sentence length OK.

Integrity and OWASP: n/a in every slice. No route, query, auth, or data path changed.

## Candidate lessons

- A reviewer can copy the template line `Verdict: APPROVED | REVISE | BLOCKED` literally. The author
  treated it as no verdict and asked again. The #537 specs now say "one verdict word". Existing
  guard: `.agents/prompt-review.md` → Author response contract (a reply without a verdict is not an
  approval). No new lesson.
