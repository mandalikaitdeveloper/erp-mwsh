# CODE review r1 — production recipe, track fe

- Reviewed commit: 0f384c386 (branch feature/item-recipe-fe; diff 564528206..0f384c386, 82 files)
- Reviewer: codex:gpt-6-luna, effort medium, Orca workers, detached review worktree, `git status` clean before and after; 14 slices of at most 8 files (source and tests)
- Builder: claude:haiku (Orca workers), track fe (FE = Mikael); security gate PASS (docs/reviews/2026-11-30-production-recipe-fe-security.md)
- Round verdict: REVISE in 6 slices, APPROVED in 8; every finding REJECTED with evidence (no fix)

## Results and dispositions

- slice 01 APPROVED (none)
- slice 02 APPROVED (none)
- slice 03 APPROVED (none)
- slice 04 REVISE F1 low (recipe-route.test.ts:72 expects tab "missing" kept) — REJECTED: "missing" is a valid tab value (recipe-search.ts:26 z.enum(["recipes","missing"])); the test at :95 asserts a valid value, not an unknown one; the cited line :72 is a permission test.
- slice 05 REVISE F1 medium (Print PDF row action without a Can gate) — REJECTED: the whole route requires production:recipe:read (app/(application)/production/recipe/index.tsx:11 requirePermission(recipeRead)); a user without read never sees the list; ui.md permission matrix gives Print PDF to read, which every viewer holds.
- slice 06 REVISE F1 medium ("ALL" select sentinel) — REJECTED: category_id and size ids are positive integers (packages/shared/src/production/recipe/recipe.schema.ts:62 zQueryNumber.pipe(z.number().int().positive())), so no value can stringify to "ALL"; the sentinel maps to undefined before the URL.
- slice 08 APPROVED (none)
- slice 07 REVISE F1 medium (delete dialog sends a 403 to the global error channel, not inline) — REJECTED: ui.md:65 specifies the ConfirmDialog, its texts, and the success toast only, with no inline error; ui.md:58 hides "Hapus Resep" from a user without production:recipe:write, so a 403 arises only when a key is revoked during the session; the repo's message channel for a refused action is the global error toast (errorAtom, frontend-forms), and the dialog stays open (T21 test "failure keeps the dialog open").
- slice 09 APPROVED (none)
- slice 10 APPROVED (none)
- slice 11 REVISE F1 medium (import execute after a lost answer: no idempotency key, button stays enabled) — REJECTED: the execute is idempotent by its import_id on the server (docs/modules/production/recipe/api.md:23: "a repeat answers 202 with the same job; another mode answers 409", BR20, J03); the page keeps the same import_id and mode for the resend, so "Mulai Import" after the uncertain notice is the documented resend path; a changed mode answers 409. No client key is needed for an id-keyed command.
- slice 12 REVISE F1 medium (item-trash-confirm rethrows; unhandled rejection) — REJECTED: the shared ConfirmDialog awaits onConfirm in a try/catch and keeps the dialog open on a rejection (apps/web/src/components/ui/dialog/dialog.confirm.tsx:53-55); the rethrow is how the dialog learns to stay open; no rejection escapes.
- slice 13 APPROVED (none)
- slice 14 APPROVED (none)

## Next

Round 2 (confirmation, same SHA): one reviewer reads the six rejected dispositions with their evidence and answers APPROVED or gives new evidence (review-loop.md step 4: a rejection needs evidence; an unclear one gets a question in the next round).
