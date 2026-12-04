# QA final review r2 — production recipe

- Reviewed commit: 59ae12f6e (QA report after the final verify on e936b2a54), slice E on 3d35f7992
- Reviewer: codex:gpt-6-luna, effort medium, Orca workers, detached review worktree item-recipe-review2 (`git status` clean)
- Verdict: APPROVED (after the slice A finding was fixed and slice E approved the fix)

The full-scope run stopped without a verdict (BLOCKED: the 15-AC sample was not finished). The round then ran in five small slices.

| Slice | ACs and checks | Verdict | Result |
| --- | --- | --- | --- |
| A | AC23 (with the two AB7 stale-statistics tests), AC21, AC3, AC4, AC6 | REVISE | AC4 had no API test for its exact values (only the shared contract and the migration CHECK). Accepted: test `3d35f7992`. AC23, AC3, AC6 confirmed |
| B | AC41, AC56, AC64, AC77, AC82 | APPROVED | the first run could not open `recipe.loop.test.ts`; after the full path it approved all five |
| C | F1 rejection, review table paths, AC84, AC12, AC31, AC43, AC52 | REVISE (coverage incomplete, no finding) | F1 rejection confirmed (`docs/qa/README.md:61-64`); review records match; AC12, AC31, AC84 confirmed |
| D | AC21, AC43, AC52 | APPROVED | `import.roundtrip.test.ts:28,57`, `recipe.report.test.ts:119`, `recipe.list.test.ts:131,217`, `recipe.read.test.ts:96`, `recipe.save.test.ts:141`, `import.preview.test.ts:176`, `recipe-list.test.tsx:289` |
| E | AC4 and CODE r6 of `3d35f7992` | APPROVED | `recipe.save.test.ts:131-153`, `recipe.schema.test.ts:39-50`, `production-recipe.migration.test.ts:132-144` |

Sampled and confirmed: 15 ACs (AC3, AC4, AC6, AC12, AC21, AC23, AC31, AC41, AC43, AC52, AC56, AC64, AC77, AC82, AC84).

Round 1 findings: F1 rejection confirmed (slice C). F2 closed: the QA report quotes the final verify on e936b2a54 and the later commits.

Evidence after the fix: `bun run --cwd apps/api test` on 3d35f7992: 9396 pass, 0 fail, 619 files.
