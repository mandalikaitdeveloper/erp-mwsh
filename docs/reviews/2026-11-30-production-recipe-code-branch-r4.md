# CODE review r4 — production recipe, whole branch (final-verify fixes and staging merge)

- Reviewed commit: e936b2a54 (delta file of 870 lines: `git diff 2355dbea6..9c8f75197`, the combined diff of the merge `b6717bcfa` for docs/lessons, discovery.md, and the recipe module docs, and `git diff b6717bcfa..e936b2a54`)
- Commits: ac4f06c70 (report lines per batch, REPORT_TX_* bounds), 454c907ae (row count without the redundant lines EXISTS), 9ec1f7529 (search variant test), 9c8f75197 (lesson), b6717bcfa (merge of origin/staging, lesson renumber L363-L365), 459f38ca8 (shared escapeLike, ESCAPE on six ILIKE), e936b2a54 (BE security re-review section 17)
- Reviewer: codex:gpt-6-luna, effort medium, Orca worker, detached review worktree item-recipe-review2
- Verdict: REVISE

Summary: the reviewer confirmed the batching, the count fix, and the LIKE escape. It raised one finding without line evidence.

Findings:

- R4-1, medium, T-rule, "apps/api/src/test/production/recipe/recipe-report.test.ts": check that the stale-statistics test tears down reliably and proves the regression. The reviewer gave no line evidence: the delta excerpt was truncated.

Disposition (orchestrator):

- R4-1 rejected with evidence. The file is `recipe.report.test.ts`. The helper `reportAfterStaleStatistics` (:79-116) sets `autovacuum_enabled = false` at :85 and resets it in `finally` at :113-114. The six `enable_*` settings and `statement_timeout` are `SET LOCAL` in the Prisma transaction (:99-108). `beforeEach` `cleanup()` (:39-40) removes the rows. RED: on 454c907ae^ the test failed with Prisma code 57014 (statement timeout) after 3.59 s. GREEN: 1 pass in 1.61 s. The full parallel API suite passed with these tests: 9252 pass on 9c8f75197 and 9395 pass on e936b2a54.
- Round 5 checks the rejection (`2026-11-30-production-recipe-code-branch-r5.md`).
