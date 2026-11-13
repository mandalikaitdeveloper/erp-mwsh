# Bug report — SO Forecast RM

Bug: Recommendation showed the missing SO warning despite positive paired FG stock.
Repro: November 2026; Box UK L; RM 0; paired FG 746; previous RM balance 500.
Expected: Hide the warning and previous balance. Keep the material row, per user clarification.
Root cause: StockCountNote checked only stock_last_balance and ignored paired_fg_stock.fg_stock.
Fix: Hide the note when paired FG stock is positive. Commit recorded in the review record.
Test: The regression failed before the fix. The final targeted run passed all 23 tests.
Sibling cases: RM-only missing count and zero paired FG retain the note. No balance hides the note.
Verification: UI suite passed: 215 files, 1789 tests. Final targeted test passed after the zero-FG case was added.
Verification: Bun pin passed. Conventions passed with one warning in an untouched file. Architecture passed: four files, ten tests.
Verification: Web gate passed after generating Prisma Client and building API declarations: 324 logic files, 2631 tests.
Evidence: /tmp/so-forecast-rm-gate-final.log; /tmp/so-forecast-rm-ui.log; /tmp/so-forecast-rm-target-final.log.
Example: apps/api/src/lib/validator.ts:3 imports ZodSchema without import type (TS1484).
Security: No findings in the display-only diff. security-quality: PASS (4 changed files, 1 security scope(s)).
Review: Pending. User selected AGY gemini-3.8-flash-high, effort high. AGY 1.5.8 rejected write and command probes.
Related risks: Independent review remains pending. Browser verification was not requested.
Lessons: L024 reused — build API declarations before web typecheck in a new worktree.
