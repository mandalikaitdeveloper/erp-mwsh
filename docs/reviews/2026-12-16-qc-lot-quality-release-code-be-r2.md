# CODE review round 2: quality decision and Penyerahan, backend and contract

Reviewer: Codex CLI, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `781ff5cab`. Base: `302c8f203` (the commit of round 1).
Plan: `docs/plans/2026-12-16-qc-lot-quality-release.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| r2a | The fixes in the source, with their tests | REVISE | r2a-1 |
| r2b | The fixes in the tests | REVISE | r2b-1 |

Every accepted finding of round 1 is closed. The delta has no new defect.

## The last finding

- **r2a-1, r2b-1 (medium, D09), both the old be3-1:** `incoming-decision-posting.shared.ts:80` awaited `postGoodsIssue` once per sample.
  BR55 gives each sample its own document and posting group, so each one can be reversed alone. A decision has at most 10 samples.
  Accepted and fixed: one batch writes all samples, and each one keeps its document and posting group (plan note N17).
  The new test failed before the fix: ten samples made ten postings, and now they make one.
