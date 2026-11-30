# Frontend security evidence — production recipe (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/production/recipe, apps/web/src/features/item, apps/web/src/app/(application)/production/recipe, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/lib/import-status-poll.ts
Findings:
1. F1 [FS12, Medium] Lost answer shown as failure: the import start, the recipe delete, and the FG Trash with the recipe. Fixed in 6fb7f48c4.
2. F2 [FS01, High while open] Backend guard for `delete_recipe` (`production:recipe:write`) not yet on the backend branch. Front-end side fixed; backend guard verified at the O7 baseline after the be merge (see Re-review).
3. F3 [FS01, Low] Recipe sheet `onSubmit` had no `canWrite` check. Fixed in 03cbca647.
4. F4 [FS10, Low] Import start had no in-flight guard. Fixed in 6fb7f48c4.
5. F5 [Documentation, Low] "recipe version" wording where the contract sends the item version. Fixed in 6fb7f48c4 (wording only; no behavior change).

Remediation:
1. F1: `throwOnUnknownOutcome: true` on the import execute, recipe delete, and FG Trash with the recipe service calls (`import.service.ts`, `recipe.service.ts`, `fg.service.ts`). The hooks suppress the failure toast for a lost answer (`use.import.ts`, `use.recipe.ts`, `use.fg.ts`). The UI shows the uncertain notice: `recipe-import-page.tsx`, `delete-recipe-dialog.tsx`, `item-trash-confirm.tsx`. Commit 6fb7f48c4.
2. F2: The front end hides the recipe choice without `production:recipe:write` (`item-trash-confirm.tsx`, `item-list-screen.tsx`). The guard test already exists: "tells a reader that the recipe stays and offers no choice (AC79)" in `apps/web/src/test/item/ui/item-list.fg.test.tsx`. The backend route must answer 403 without the key (`api.md`, item trash row). That guard belongs to the be track (T15).
3. F3: `onSubmit` returns at once without `canWrite` (`recipe-sheet.tsx`). Test: "refuses a submit from a user without write, so no save request leaves the sheet (FS01)". Commit 03cbca647.
4. F4: `onExecute` returns while a start is in flight (`recipe-import-page.tsx`, ref `starting`). Test: "sends one execute request when Mulai Import is clicked twice before the first answer (FS10)". Commit 6fb7f48c4.
5. F5: Comments and the item-trash wording now say item version (`fg.service.ts`, `use.fg.ts`, `item-trash-confirm.tsx`). The parameter name `recipe` stays. Commit 6fb7f48c4.

Red and green evidence:
- Logic RED before the fix: 8 failed of 226 in the production recipe, FG, and item message suites. Reasons: the service calls lacked `throwOnUnknownOutcome`, and the hooks showed the failure toast.
- UI RED before the fix: 5 failed of 117 in the import wizard, delete dialog, recipe sheet, and FG item list suites. Reasons: two calls per double click, no uncertain notice, and a save sent from a read-only sheet.
- GREEN after the fix: logic suite 226 of 226, UI suite 117 of 117.

Re-review:
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. Conventions 0 error, 2 warnings outside this track (`forecast/columns.tsx` F003, `integration-client-form.schema.ts` F005). Arch 10 of 10. `tsc --noEmit` passes. Logic 508 files, 4645 tests pass.
- `bun run --cwd apps/web test:ui src/test/production src/test/item`: exit 0. 30 files, 432 tests pass.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0. No hit on 6223 added lines.
- `bun run check:parity` (without `--strict`): exit 0. 0 error, 4 warn. The warnings name the production module as orphan. The production BE module is on `feature/item-recipe-be` and not merged yet.
- F2 re-review: the fe side is fixed and covered by the existing AC79 test. The backend guard is not verified in this track. Verify it at the O7 baseline after the be merge, with a 403 test for a token without `production:recipe:write`.
- Lost-answer path re-check: `classifyMutationOutcome` decides the uncertain state in all three flows. The lost answers use `ApiOutcomeUnknownError` from the service layer.
- Scan of the fe diff since fork `564528206`: no `dangerouslySetInnerHTML`, no `window.location`, no Web Storage, no new `import.meta.env`, no `console.`, no new package.

Section result:
- 1 Authorization (FS01): PASS on the fe side. F2 is tracked as an integration check. F3 fixed.
- 2 Tokens and session: PASS.
- 3 Transport and auth errors: PASS. Poll stops on 401, 403, and 429.
- 4 Env and bundle: PASS.
- 5 Rendering untrusted content: PASS. Print output escapes all values.
- 6 Redirects: PASS.
- 7 Errors: PASS.
- 8 Client trust and integrity: PASS. F1 fixed, F4 fixed. Idempotency key: not applicable, because no `idempotency_key` exists in the recipe, import, or item Trash schemas.
- 9 Uploads and downloads: PASS.
- 10 Dependencies: PASS. No change to `apps/web/package.json` or `bun.lock`.

Coverage (double submit, lost answer, HTTP N+1):
- Double submit: the recipe save is guarded by the outcome state and by `version`. The import start is guarded by the in-flight ref (F4).
- Lost answer: the import start, the recipe delete, and the FG Trash with the recipe show the uncertain state (F1).
- HTTP N+1: none. Each screen sends one list, detail, or lookup call. No call runs inside a row loop.

Status: PASS
