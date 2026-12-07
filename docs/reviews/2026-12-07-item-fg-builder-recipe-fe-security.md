# Frontend security evidence — item FG Builder recipe step (F2, track fe, T10–T12)

Skill: frontend-security-review
Scope: apps/web, diff `git diff 607a61d4e..HEAD -- apps/web/src` (track fe, T10–T11): `apps/web/src/features/item/fg/builder` (`builder.schema.ts`, `builder.utils.ts`, `builder-recipe.ts`, `components/fg-builder-form.tsx`, `components/fg-builder-step-resep.tsx`, `components/fg-builder-recipe-new-row.tsx`, `components/fg-builder-step-review.tsx`), `apps/web/src/features/item/fg/use.fg.ts`, `apps/web/src/features/production/recipe` (`recipe-form.ts`, `components/recipe-sheet-lines.tsx`). The route `apps/web/src/app/(application)/item/fg/index.tsx` is unchanged and was read for the guard.
Findings:
1. Low — `apps/web/src/features/item/fg/builder/components/fg-builder-step-review.tsx:93-100` (FS09, FF05): section "Resep" of Tinjau reads its lines from the form values. In an edit, the editor can change a line, go back to Detail, and choose the status New Launching. The step is then locked and the save sends no recipe (BR55), but Tinjau shows "Resep tidak diubah" above the changed lines, not the stored ones. The same section shows "Tanpa resep" when the stored recipe did not load. The save is correct in both cases: no recipe is sent, the stored recipe stays. The risk is a misleading summary. Proposed fix: when the section does not send the recipe in an edit, build its lines from the loaded recipe (`loadedRecipe`), not from the form values, and show "Resep tidak diubah" without lines when the recipe did not load. Add a UI test: change a line, choose New Launching, open Tinjau.
   **Fixed in `a3e628b4d`:** `FgBuilderRecipeReview` has a `stored` field (the loaded recipe). An edit that sends no recipe shows the stored lines and keeps "Resep tidak diubah"; with no loaded recipe it shows only "Resep tidak diubah". Two UI tests in `fg-builder-form.test.tsx` (RED first, then GREEN).
2. Low — `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:231` (FS06, FF07, ui.md F2 Errors): a 403 of the save (no `production:recipe:write` for the `recipe`, no `item:rm:write` for a new RM item, AB17, AB24) falls to `FAILED_SAVE_MESSAGE` "Item belum tersimpan. Periksa isian lalu coba lagi." ui.md F2 says a 403 shows the standard "Akses Ditolak" message. The text tells the user to check the fields, but no field is wrong. Nothing is saved, and no data leaks. Proposed fix: in `showSubmitError`, before the generic fallback, map `ApiClientError` with status 403 to one fixed Indonesian text for the denied save (for example "Anda tidak punya izin menyimpan resep atau bahan baru."), and keep the panel on the current step. Add a UI test with a rejected 403.
   **Fixed in `a3e628b4d`:** `showSubmitError` maps `ApiClientError` 403 to `SAVE_DENIED_MESSAGE` ("Anda tidak punya izin menyimpan resep atau bahan baru.") before the generic fallback, and keeps the step. The server message is not shown. One UI test with a rejected 403 (RED first, then GREEN).
3. Info — `apps/web/src/features/item/fg/use.fg.ts:68` (FS01): the edit load reads `GET /api/app/production/recipe/:item_id`, which needs `production:recipe:read`. The step shows with `production:recipe:write` only. A holder of write without read gets the Alert "Resep tidak dapat dimuat" in an edit, and the save sends no recipe. A create is not affected. The matrix in ui.md says read is "held with write" (BR12). The degrade is safe. No frontend change is needed. Verify after the be merge that the registry and the seeds keep BR12.
4. Info — `apps/web/src/features/production/recipe/components/recipe-sheet-lines.tsx:55` and `apps/web/src/features/item/fg/builder/builder-recipe.ts` (FA04, DRY, not a security rule): (a) a create has no FG id, so the row passes `NO_RECIPE_ITEM_ID` (the nil GUID) to the picker, because `recipe-component-picker.tsx` types `recipeItemId` as a required string and that file is outside this launch. The lookup does `i.id <> <id>`, so the nil GUID excludes no item (`recipe-lookup.shared.ts:34`; `z.guid()` accepts it). (b) `toRecipeLineLabels` repeats the 12 lines of `labelsFromRecipe` in `recipe-sheet.tsx`, which is also outside this launch. Proposed fix: make `recipeItemId` optional in the picker and the row, and let `recipe-sheet.tsx` import `toRecipeLineLabels`.
   **Fixed in `3087f0ee8`:** `recipeItemId` is optional in `recipe-component-picker.tsx` and the row; the lookup then sends no `recipe_item_id`, and `NO_RECIPE_ITEM_ID` is removed. `recipe-sheet.tsx` imports `toRecipeLineLabels` and its own `labelsFromRecipe` is removed. A UI test asserts both lookup calls (create: no id; edit: the FG id). The recipe sheet tests stay green.
5. Info — verify after the be merge (FS01, FF05): `POST /api/app/item/fg` and `PUT /api/app/item/fg/:id` check `production:recipe:write` for `recipe` (403, AC72) and `item:rm:write` for a `new_item` line (403, AC111) before any write, and refuse a `unit_id` on a new line and a `recipe` with the status NEW_LAUNCHING (422). The UI layers added here are UX only.
Remediation: findings 1, 2, and 4 are fixed (`a3e628b4d` for 1 and 2, `3087f0ee8` for 4). Finding 3 needs no frontend change: BR12 makes the write key depend on the read key (orchestrator disposition). Finding 5 is checked after the be merge.
Re-review: done on `858f3c439` (T10 `9ff399f65`, T11 `858f3c439`). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (606 logic test files, 6122 tests; conventions, arch, typecheck included). `bun run --cwd apps/web test:ui`: exit 0 (433 files, 4962 tests). `bun run --cwd apps/web test:ui src/test/item/fg src/test/production/recipe src/test/item/ui`: exit 0 (23 files, 350 tests). `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, no hit (1981 added lines). `bun run check:parity`: exit 0, 0 error, 0 warn. The `check:security` scan runs at the orchestrator step O7 after the commit (it needs `git fetch origin main staging`, not run in this launch).
Re-review: done on `3087f0ee8` (fixes of findings 1 and 2 `a3e628b4d`, finding 4 `3087f0ee8`). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (606 logic test files, 6122 tests; conventions, arch, typecheck included). `bun run --cwd apps/web test:ui`: exit 0 (433 files, 4967 tests). `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, no hit (2079 added lines). `bun run check:parity`: exit 0, 0 error, 0 warn. No new finding in the changed lines: the 403 text is fixed and shows no server text (FS06); Tinjau reads the stored recipe, not a form value, when no recipe is sent (FS09); the body of the save did not change. The `check:security` scan runs at the orchestrator step O7 after the commit.

### Checklist

- Authorization (three layers, FS01): the diff adds no screen, no route, and no sidebar entry. The panel keeps the route guard `requirePermission(…, item.fgWrite)` for `panel` (`app/(application)/item/fg/index.tsx:11`). The ui.md F2 Elements rows were checked against the components (L230):
  - Stepper with "Resep" → `builderStepsFor(canWriteRecipe)` in `builder.utils.ts`, `canWriteRecipe = has(production.recipeWrite)` in `fg-builder-form.tsx`; test `the stepper per key` (AC108).
  - Recipe load (edit) → `useFgBuilderRecipe` through `productionRecipeQueries.detail` (no `recipe.service.ts` import, FS1); enabled only with the write key and an item id (`use.fg.test.tsx`); finding 3 for the read key.
  - Component combobox → `RecipeComponentPicker` (lookup route needs `production:recipe:write`, `recipe.route.ts:49`); it renders only inside the step, which needs the same key.
  - "Tambah Bahan Baru" row fields → button and row render only with `has(item.rmWrite)` (`canCreateRm`, test AC111); category and unit options come from `useItemCategories` and `useUnitSelector` (global lookups, S01 exception).
  - Kuantitas, Satuan, preview, Size-Calc → form values only; sent on save inside `recipe`.
  - Tinjau section "Resep" → rendered only when `canWriteRecipe` (`recipe` prop undefined otherwise; test "has no section without the key").
  - Tambah and Simpan → `toFgBuilderRecipeBody` sends `recipe` only with the write key, a status other than NEW_LAUNCHING, and (edit) a changed step; `fgBuilderResolver` ignores the rows of a hidden or locked step so they never block the save.
  - Permission matrix rows "(F2) See and use the step" and "(F2) Tambah Bahan Baru": the step needs `item:fg:write` (panel guard) and `production:recipe:write` (step gate); the new-row button needs `item:rm:write` too. A recipe viewer, an item editor without the recipe key, and a user without the recipe key see no step (stepper test, "has no section" test). The API stays the boundary (finding 5).
  No raw permission string was added; keys come from `PERMISSIONS`. No inline super-admin logic.
- Tokens and session (FS02): no `localStorage`, `sessionStorage`, cookie, or jotai-store write in the diff (grep of the added lines for `localStorage|sessionStorage|navigate(|window.location|import.meta.env|console.` returned no hit). No token handling changed.
- Transport (FA02): no new service function and no `fetch`. The recipe read goes through `productionRecipeQueries.detail` (query factory, `recipe.service.ts` unchanged). The save keeps `fgService.create` and `fgService.update`; their exact call lists are unchanged (`fg.service.test.ts` green).
- Env and bundle (FS05): no `import.meta.env` value added; `package.json` and the lockfile are unchanged.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change, no `href` from user data. SKU, name, category, unit, and server messages render as React text; `aria-label` values are strings.
- Redirects (FS04): no `next` value, no `navigate`, no user-built URL in the diff. The Builder changes its own step state only.
- Errors (FS06): no `error.stack`. Recipe refusals show `error.message` (backend text) at the row or in an Alert; a loop shows its chain text as React text. Finding 2 for the 403 text. No console output was added.
- Client trust and integrity (FF05, FS09–FS12):
  - The body adds `recipe` built from picked ids, typed text, and numbers. It carries no owner, status, role, total, or `quantity_in_item_unit`. A new line has no `unit_id` and no `component_item_id`; the strict shared schema refuses both (AC113). The converter trims the four `new_item` fields.
  - The value in the item unit on screen is a display value; the server computes the stored value (BR39). The unit select takes its options from the server `unit_options`.
  - Hidden or disabled values: a locked or hidden step sends no recipe (BR49, BR55, test `toFgBuilderRecipeBody`), and the `fieldset disabled` stops edits while a save is pending, so the submitted rows are the rows on screen (FS09). Refused rows are written to their index while the form is read-only.
  - Idempotency (FS10, FS12): the item save has no `idempotency_key`. It uses the item `version` (BR53) and the outcome layer already in the form. A resend rebuilds the body from the same form values and the same loaded recipe, so it sends the same payload. `useSingleFlight` stays on the save.
  - URLs (FS11): no search param or path segment added.
  - Destructive actions: none added. The Builder never deletes a recipe (BR50); an emptied stored recipe is refused by the form (AC110) and by the shared schema.
- Uploads and downloads: none.
- HTTP N+1 (FD06): the edit load is one request per Builder open (`staleTime: 0`); the rows send no request. A new RM row reads the category and unit lookups with the same query keys, so react-query shares one request per key.
- Dependencies: no package added or changed. `bun run check:audit` is not required.

### Coverage (owasp.md)

- Idempotency: not found. The item save is guarded by the item version (BR53) and the outcome layer; the change adds `recipe` to the body without a new key path.
- Race conditions: not found for the web. The pending-save lock (`fieldset disabled`, `useSingleFlight`) keeps the submitted rows; the version check and the held locks are backend duties (AB26, AB27, verify after the be merge).
- N+1: not found. No API call per row or in a loop (checked: step, new row, Tinjau, hook).
- A01 Broken Access Control: found, Info (findings 3, 5). No new route or screen; the step and the new-row button are gated; the backend keys are marked "verify after merge".
- A02 Security Misconfiguration: n/a. No header, CORS, or env change. The known gap (no CSP in `apps/web`) is unchanged.
- A03 Software Supply Chain Failures: n/a. No dependency change.
- A04 Cryptographic Failures: n/a. No token, key, or secret handling in the diff.
- A05 Injection: not found. No `dangerouslySetInnerHTML`, no print builder change; all values render as React text.
- A06 Insecure Design: not found. The client sends picked ids and typed text; the checks of components, units, loops, duplicates, and SKUs are server-side (BR6, BR38, BR34, BR51).
- A07 Authentication Failures: n/a. No auth code in the diff.
- A08 Software or Data Integrity Failures: not found. The body carries no computed field; a stale version answers 409 and the Builder reloads item and recipe together before the next save.
- A09 Security Logging and Alerting Failures: n/a. The change adds no log call. Activity logging is a backend duty (S02).
- A10 Mishandling of Exceptional Conditions: found, Low (finding 2), fixed. No stack trace; unknown errors show a fixed Indonesian text; the 403 shows its own fixed text.
- API1 Broken Object Level Authorization: n/a. No new object access path in the web app.
- API2 Broken Authentication: n/a.
- API3 Broken Object Property Level Authorization: not found for the web. The body has no owner, role, status, or total.
- API4 Unrestricted Resource Consumption: not found. The form caps lines at `PRODUCTION_RECIPE_MAX_LINES`, the description at 500, and the quantity text through the shared rule; no polling or loop.
- API5 Broken Function Level Authorization: n/a for the web. The backend keys are marked "verify after merge" (finding 5).
- API6 Unrestricted Access to Sensitive Business Flows: n/a. No new flow.
- API7 Server Side Request Forgery: n/a. No user-supplied URL.
- API8 Security Misconfiguration: n/a. As A02.
- API9 Improper Inventory Management: n/a. No new route.
- API10 Unsafe Consumption of APIs: not found. The recipe detail passes the shared Zod schema in `recipe.service.ts`.

Section result: no high or medium finding. Findings 1 and 2 (Low) and finding 4 (Info) are fixed and re-reviewed. Findings 3 and 5 (Info) need no frontend change.

Status: PASS
