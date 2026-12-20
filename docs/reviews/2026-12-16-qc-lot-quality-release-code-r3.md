# CODE review round 3: quality decision and Penyerahan, delta after round 2

Reviewer: Codex CLI, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `0ea83d8a9`. Base of the delta: `2ece4d213`.
Plan: `docs/plans/2026-12-16-qc-lot-quality-release.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| f3a | The frontend fixes of round 2 with their tests | APPROVED | none |
| f3c | One posting for all sample lines (N17), and the limit of 40 lots per read | REVISE | f3c-1 |

Each finding of round 2 is closed. The reviewer found no defect in the source of the delta.

- **f3c-1 (medium, T04):** the D09 test watched the internal function `postStockEntries`. Accepted and fixed: the test counts the SQL
  statements of the `pg` driver (`apps/api/src/test/fixtures/statements.ts`). Two samples and ten samples take the same number.
  It also checks that the lot changes once by the decision and once by all its samples.
