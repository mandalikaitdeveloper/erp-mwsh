# Frontend security evidence — production recipe (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/production/recipe, apps/web/src/features/item, apps/web/src/app/(application)/production/recipe, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/lib/import-status-poll.ts
Findings:
1. F1 [FS12, Medium] Lost answer shown as failure. `apps/web/src/features/production/recipe/import/use.import.ts:30` shows "Import belum dijalankan" on any error. `apps/web/src/features/production/recipe/use.recipe.ts:127` and `apps/web/src/features/production/recipe/recipe.service.ts:39-40` do the same for the recipe delete. `apps/web/src/features/item/fg/use.fg.ts:116-118` and `apps/web/src/features/item/fg/fg.service.ts:42-46` do the same for the FG Trash with `delete_recipe`. None of these calls sets `throwOnUnknownOutcome`.
2. F2 [FS01, High while open] Backend guard not yet verifiable. The FE checks `recipe.canDelete` for the Trash with `delete_recipe`, which is UX only. The contract in `docs/modules/production/recipe/api.md` (item trash row) requires `production:recipe:write`. On `feature/item-recipe-be` at the time of this review, `apps/api/src` has no `delete_recipe` route yet. Verify after the backend merge.
3. F3 [FS01, Low] `apps/web/src/features/production/recipe/components/recipe-sheet.tsx:130-133`: `onSubmit` has no `canWrite` check. Read-only users see no submit button. The backend answers 403 in any case.
4. F4 [FS10, Low] `apps/web/src/features/production/recipe/import/components/recipe-import-page.tsx:40-44`: `onExecute` has no in-flight guard. The backend repeats the job by `import_id` (`api.md`, import execute: a repeat answers 202 with the same job), so no duplicate job starts.
5. F5 [Documentation, Low] The FG trash comments and the `recipe?: { version }` type name say "recipe version" (`use.fg.ts`, `fg.service.ts`, `item-trash-confirm.tsx`). The contract sends the item version (`packages/shared/src/item/item.schema.ts:173-177`).

Remediation:
1. F1: Pass `throwOnUnknownOutcome: true` on the import execute, recipe delete, and FG Trash with recipe calls. Map `ApiOutcomeUnknownError` to an uncertain notice. Keep the dialog open and keep `import_id`. Add a logic test that asserts the flag.
2. F2: The backend route checks `requirePerm(recipeWrite)` when `delete_recipe` is true, before the transaction. Add a 403 test for a token without the key. Verify after the backend merge.
3. F3: Add `if (!canWrite) return;` at the start of `onSubmit`.
4. F4: Add `execute.isPending` to the guard of `onExecute`.
5. F5: Change the comments and the type name to "item version".
Remediation applied in this launch: none. This is a checkpoint launch; the continuation launch applies the accepted fixes.

Re-review:
Checks run on the track HEAD before this evidence commit. No source file changed in this launch.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. Conventions 0 errors and 2 warnings outside this track (`forecast/columns.tsx` F003, `integration-client-form.schema.ts` F005). Arch 10 of 10 tests pass. `tsc --noEmit` passes. Logic suite 508 files and 4640 tests pass.
- `bun run --cwd apps/web test:ui src/test/production src/test/item`: exit 0. 30 files and 427 tests pass.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0. No hit on 6030 added lines.
- Read-only check of `feature/item-recipe-be`: every route in `production/recipe/recipe.route.ts` and `import/import.route.ts` has `requirePerm`. No `delete_recipe` route in `apps/api/src` yet (F2).
- Grep of the fe diff since fork `564528206`: no `dangerouslySetInnerHTML`, no `window.location`, no Web Storage, no `import.meta.env`, no `console.`, no `eval`, no new package. The one `as any` pattern is in the generated `routeTree.gen.ts`, which already had 103 such lines at the fork.
- Print HTML: every interpolation in `apps/web/src/lib/utils/print-report.ts` passes through `escapeHtml`.

Section result:
- 1 Authorization (FS01): OPEN. F2 waits for the backend merge. F3 is Low.
- 2 Tokens and session: PASS. No new storage, no server-side store write.
- 3 Transport and auth errors: PASS. No new `fetch`. `import-status-poll.ts` stops on 401, 403, and 429.
- 4 Env and bundle: PASS. No new `VITE_*` value.
- 5 Rendering untrusted content: PASS. Print output escapes all values.
- 6 Redirects: PASS. The new redirect in `production/recipe/index.tsx` uses the computed period only.
- 7 Errors: PASS. Toasts show backend text or a generic message.
- 8 Client trust and integrity: OPEN. F1 and F4. Idempotency key: not applicable, because no `idempotency_key` exists in the recipe, import, or item Trash schemas. Recipe save uses `version` (BR33). A resend reuses the same body and version.
- 9 Uploads and downloads: PASS. The browser CSV builder is not used. Export is a backend `Blob`. The file name is not used as a path.
- 10 Dependencies: PASS. No change to `apps/web/package.json` or `bun.lock`.

Coverage (double submit, lost answer, HTTP N+1):
- Double submit: recipe save is guarded by the outcome state and by `version`. Import execute relies on backend idempotency (F4).
- Lost answer: F1 (open).
- HTTP N+1: none. Each screen sends one list, detail, or lookup call. No call runs inside a row loop.

Status: OPEN
