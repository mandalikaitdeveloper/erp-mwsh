# CODE review r1 — production recipe, whole branch

- Reviewed commit: e62d5481d (git diff 3c77fabf7..e62d5481d)
- Reviewer: codex:gpt-6-luna, effort medium, Orca workers, detached review worktree; 6 slices (contract lock, shared contract, cross-track recipe, cross-track item, convention docs, module docs vs code)
- Round verdict: REVISE — 1 low accepted (slice F, docs), 2 rejected with evidence (B, D), 3 APPROVED (A, C, E)

## Results and dispositions

- slice A APPROVED (none) — limitation: diff output truncated in the reviewer tool; the orchestrator checked the migration SQL (no DROP, 3 CHECKs, idempotent grant) and checksums at the lock
- slice B REVISE F1 medium (import status result required for queued/active) — REJECTED: the API builds a result for every state: apps/api/src/modules/application/production/recipe/import/import.service.ts:247-249 (completed → the job return value; any other state → getImportResult with the stored partial counts), then parses the response with the same schema (:250); a queued job answers a result with zero counts.
- slice C APPROVED (none)
- slice D REVISE F1 high (delete_recipe=true without version falls through to a plain Trash) — REJECTED: the route validates the query before the controller (apps/api/src/modules/application/item/fg/fg.route.ts:120 validate("query", QueryTrashFgItemSchema)); the shared schema refuses that combination (packages/shared/src/item/item.schema.ts:178-184 superRefine: version required with delete_recipe, refused without it); the route test answers 422 and changes nothing (apps/api/src/test/item/item-recipe-trash.test.ts:170, AC82).
- slice E APPROVED (none)
- slice F REVISE F1 medium (api.md: the Trash response "recipe_line_count is 0 afterwards" does not say what a Trash without delete_recipe answers) — ACCEPTED as low (docs only): the code answers recipe_line_count 0 with delete_recipe and leaves the field out without it (T15 report); state both cases in docs/modules/production/recipe/api.md:33 and docs/modules/item/api.md.

Fix: b617fb626 (docs). Round 2: delta plus the two rejections.
