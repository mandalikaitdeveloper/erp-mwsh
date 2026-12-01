# CODE review r1 — production recipe, track be

- Reviewed commit: d3f5f2b99 (branch feature/item-recipe-be; diff 564528206..d3f5f2b99, 86 files)
- Reviewer: codex:gpt-6-luna, effort medium, Orca workers, detached review worktree, `git status` clean before and after; 15 slices + slice 04b (re-read of two truncated test files)
- Builder: claude:haiku (be, BE = Mikael) and claude:sonnet (ARC marker table 6b152f947); security gate PASS (docs/reviews/2026-11-30-production-recipe-be-security.md)
- Round verdict: REVISE — 2 findings accepted (slice 09: medium F1, low F2), 2 rejected with evidence (04b, 14); 13 slices APPROVED

## Results and dispositions

- slice 01 APPROVED (none)
- slice 02 APPROVED (none)
- slice 03 APPROVED (none)
- slice 04 APPROVED (none) — limitation: test files truncated in the reviewer output → extra slice 04b for recipe.save.test.ts and recipe.loop.test.ts
- slice 05 APPROVED (none)
- slice 06 APPROVED (none)
- slice 04b REVISE F1 medium (recipe.save.test.ts has no deterministic race for two concurrent saves) — REJECTED: the held-lock race lives in apps/api/src/test/production/recipe/recipe.race.test.ts:34 ("AB4: the second save waits, then answers 409 STALE_VERSION and the recipe holds only the first list"), plus :80 (AB16 loop race); the slice listed only the save and loop test files, so the reviewer did not see it. Slice 05 reviewed recipe.race.test.ts and approved it.
- slice 07 APPROVED (none)
- slice 08 APPROVED (none)
- slice 09 REVISE F1 medium (execute: the Redis request marker is set NX before the enqueue; an enqueue failure leaves the marker, so a retry answers 409 although no job exists, until the TTL) — ACCEPTED: import.service.ts:184-191 sets the marker, then builds and enqueues the job with no cleanup on failure. Fix: on an enqueue failure, delete the marker only when it still holds this request's value (compare-and-delete, Lua or WATCH), rethrow; test with the queue add mocked to throw, then a retry that enqueues.
- slice 09 REVISE F2 low (the CSV parser builds every record before the 50,000-row cap) — ACCEPTED: import-parse.shared.ts:30 parses the whole buffer; the cap runs at :53. Fix: pass csv-parse `to_line: MAX_ROWS + 2` (header + one over the cap) so parsing stops early, keep the 413 answer; test with a file over the cap.
- slice 10 APPROVED (none)
- slice 11 APPROVED (none)
- slice 12 APPROVED (none)
- slice 15 APPROVED (none)
- slice 13 APPROVED (none)
- slice 14 REVISE F1 medium (Clean Trash: a recipe save can reference an unprotected trashed item between the reason read and the DELETE) — REJECTED: the trashed rows are locked `FOR UPDATE` in the same transaction as the DELETE (item-trash.shared.ts: the lock statement at ~:164-166 and the DELETE at ~:188 run inside prisma.$transaction(cleanItemTrashIn), :195); Postgres row locks last until the commit, not the statement. A recipe save locks every component `FOR UPDATE` (recipe-write.shared.ts:33) and then refuses a trashed component (AB5, recipe.race.test.ts:58), and the import worker locks items the same way; so no new reference to a locked trashed item can commit before the DELETE.

## Next

Fix dispatch to the be owner (claude:haiku). Round 2: delta review of the fix commit plus confirmation of the two rejections.
