# CODE review r6 — production recipe, whole branch (AC4 API test)

- Reviewed commit: 3d35f7992 (`git show 3d35f7992`: test only, `apps/api/src/test/production/recipe/recipe.save.test.ts`, +30 lines)
- Reviewer: codex:gpt-6-luna, effort medium, Orca worker, detached review worktree item-recipe-review2 (with QA final review r2 slice E)
- Verdict: APPROVED

Summary: the test uses seeded rows in the real test database. It checks the accepted value 0.000001 and the four refused values (422 `VALIDATION_ERROR` with the `quantity` path). It also checks that the lines and the item version stay unchanged. Findings: none.
