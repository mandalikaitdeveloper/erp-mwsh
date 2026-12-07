# Frontend security evidence — item recipe line unit (F1, track fe, T13–T15)

Skill: frontend-security-review
Scope: apps/web, diff `git diff c002fcb49..HEAD -- apps/web/src` (track fe, T13–T15): `apps/web/src/features/production/recipe` (`recipe-form.ts`, `recipe-unit.ts`, `components/recipe-sheet.tsx`, `components/recipe-sheet-lines.tsx`, `components/recipe-item-row.tsx`, `import/components/import-preview-section.tsx`), `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx`, `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx`. The screens and routes under `apps/web/src/app/(application)/production/recipe` are unchanged and were read for the guards.
Findings:
1. Low — `apps/web/src/features/production/recipe/components/recipe-sheet.tsx:123-127` (FS09, FF05): the 400 `INVALID_RECIPE_UNIT` error names a line by its index (`details.lines[].index`). The sheet writes the error to `items.<index>.unit_id`. `editable` (line 106) stays true while the save is pending, so the editor can remove or reorder a line before the answer arrives. The message then shows at the row that now holds that index, which is another line. The save did not commit, so no data changes, and the next change of that unit clears the error. The risk is a misleading message, not a data change. Proposed fix: keep the submitted `items` in `send` and write the row error only when `component_item_id` at that index is still the submitted one; otherwise show the message in the `serverAlert` strip. Add a UI test with a line removed while the save is pending.
   Disposition: accepted. Fix proposed for the continuation launch (frontend-code-review gate), not applied in this launch.
2. Info — `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx:121` and `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:138` (API3, S05 on the backend side): the 409 `UNIT_IN_RECIPE_LINE` text lists FG SKUs of recipes (api.md → F1 delta, at most 20, Trash included). An editor with `item:rm:write` or `item:fg:write` but without `production:recipe:read` reads those SKUs. The web renders `error.message` as React text and adds nothing. The disclosure rule belongs to the API contract (BR47, A-F1-2).
   Disposition: rejected for the frontend, with evidence: the contract documents the text and the web only shows it (`rm-item-form-sheet.test.tsx` and `fg-builder-form.test.tsx` assert the exact server text). Verify after the be merge: the BE security review decides whether the SKU list needs the recipe read key.
3. Info — `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx:52` and `apps/web/src/features/item/fg/builder/components/fg-builder-form.tsx:48` (FA04, DRY, not a security rule): the same 3-line check of 409 `UNIT_IN_RECIPE_LINE` exists in both forms. `AGENTS.md` → Coding guidelines 3 puts a second use in the shared place (`features/item/item-messages.ts`, next to `trashActiveWorkText`). That file is outside the ownership of this launch.
   Disposition: accepted. Move the check to `item-messages.ts` in the continuation launch when the orchestrator grants that path.
Remediation: finding 1 needs the proposed change in `recipe-sheet.tsx` plus one test. Finding 2 needs no frontend change. Finding 3 needs one helper in `item-messages.ts` and two call sites. Nothing is fixed in this launch.
Re-review: done on the T13–T15 commits (`6bd88030f`, `e3958af47`, `b6263d050`) plus this evidence commit. `bun run --cwd apps/web test:logic src/test/production/recipe`: exit 0 (13 files, 125 tests, before the extra limit test; the extra test passes alone and fails when the quantity guard is removed). `bun run --cwd apps/web test:ui src/test/production/recipe`: exit 0 (6 files, 82 tests). `bun run --cwd apps/web test:ui src/test/item src/test/master-unit-conversion`: exit 0 (29 files, 447 tests). `bun run --cwd apps/web typecheck`: exit 0. `bun run --cwd apps/web check:conventions`: exit 0 (0 error, 1 pre-existing warn). `bun run --cwd apps/web check:arch`: exit 0 (4 files, 11 tests). The `check:security` scan runs at the orchestrator step O7 after the commit (it needs `git fetch origin main staging`, not run in this launch).

### Checklist

- Authorization (three layers, FS01): the diff adds no screen, no route, and no sidebar entry. `/production/recipe` keeps `requirePermission(…, recipeRead)`; `/production/recipe/import` keeps `recipeWrite`; the material detail keeps `recipeRead`. The new unit select sits in the edit sheet, which reads `usePermissions().has(PERMISSIONS.production.recipeWrite)`. Without the key the select is disabled (test "a user without write sees the unit but cannot change it") and the footer shows no save action. These layers are UX only. Verify after the be merge: `PUT /api/app/production/recipe/:item_id` calls `requirePerm(production:recipe:write)` and refuses a `unit_id` outside the component options with 400 `INVALID_RECIPE_UNIT` (AC90, AC91); `PUT /api/app/item/rm/:id` and `/item/fg/:id` answer 409 `UNIT_IN_RECIPE_LINE` (AC105, AC106). No raw permission string was added.
- Tokens and session (FS02): no `localStorage`, `sessionStorage`, cookie, or jotai-store write in the diff (grep of the added lines for `localStorage|sessionStorage|navigate(|window.location|import.meta.env|console.` returned no hit). No token handling changed.
- Transport (FA02): no new API call. The save, lookup, detail, and list calls keep their services (`recipe.service.ts` is unchanged; its exact call list for a save with `unit_id` is asserted in `recipe.service.test.ts`). The new fields (`unit_id`, `unit_options`, `quantity_in_item_unit`) are read through the shared Zod schemas, which `recipe.service.ts` parses on every response.
- Env and bundle (FS05): no `import.meta.env` value added; `package.json` and the lockfile are unchanged.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change, no `href` from user data. Unit names, SKUs, the import cell (`unit_text`), and the server messages render as React text. The `data-unit-text` attribute holds a fixed empty string. The default report columns for CSV and print come from `PRODUCTION_RECIPE_REPORT_COLUMN_KEYS` (shared); `recipe-print.ts` is unchanged and still escapes every value.
- Redirects (FS04): no `next` value, no `navigate`, no user-built URL in the diff. The FG Builder changes its own step state only.
- Errors (FS06): no `error.stack`. The 400 `INVALID_RECIPE_UNIT` and the 409 `UNIT_IN_RECIPE_LINE` show `error.message` (backend text) as text; another 409 keeps the fixed text `FAILED_SAVE_MESSAGE` (test "keeps the generic failed-save text for another 409 code", RM and Builder). No console output was added.
- Client trust and integrity (FF05, FS09–FS12):
  - The save body adds `unit_id` (an id the user picked, or null). The shared request schema refuses `quantity_in_item_unit`, `unit_options`, `unit`, and `valid` on a save line (`recipe.schema.test.ts`, AB20), and the converter never sends them. The value in the item unit on the screen is a display value; the server computes the stored value on each read (BR39). The select options come from the server (`unit_options`); a forged `unit_id` is refused by the backend (BR38), which the web shows at the row.
  - The preview helper (`recipe-unit.ts`) parses the typed quantity only after the text regex and the shared quantity limit (`ProductionRecipeQuantitySchema`, at most 1.000.000.000.000 with 6 decimals). A 5000-digit input returns null before any bigint step (test "shows nothing for a quantity above the shared limit"; the test fails when the guard is removed). The server `ratio` strings are digit strings checked by the shared schema; the helper rejects any other text with `UnitRatioError`.
  - Idempotency (FS10, FS12): the recipe save has no `idempotency_key`. It uses the item `version` as the concurrency token (BR33) and the outcome layer (`throwOnUnknownOutcome`, "Kirim Ulang" with the same body). This change adds `unit_id` to that body; the uncertain path resends the stored `body`, so the resend keeps the same unit. The tests of the lost answer are unchanged and green. The forms of RM and FG Builder are unchanged on this point.
  - URLs (FS11): no search param or path segment added.
  - Destructive actions: none added.
- Uploads and downloads: the import page adds a read-only column; the file input and the upload service are unchanged. The web builds no CSV.
- HTTP N+1 (FD06): the unit options arrive in the detail response and in the lookup response (one request each). The sheet sends no request per line or per option. The service test asserts the exact call list (FQ07).
- Dependencies: no package added or changed. `bun run check:audit` is not required.

### Coverage (owasp.md)

- Idempotency: not found. The recipe save is guarded by the item version (BR33) and the outcome layer; the change adds `unit_id` to the body without a new key path. RM and Builder saves are unchanged on this point.
- Race conditions: found, Low (finding 1): the row error of a pending save can land on another row after an edit. The server side (version check, BR33) is unchanged.
- N+1: not found. No API call per row or in a loop (checked: sheet, row, import preview, services).
- A01 Broken Access Control: not found. No new route or screen; guards unchanged; the backend keys are marked "verify after merge". Finding 2 is the disclosure question for the BE gate.
- A02 Security Misconfiguration: n/a. No header, CORS, or env change. The known gap (no CSP in `apps/web`) is unchanged.
- A03 Software Supply Chain Failures: n/a. No dependency change.
- A04 Cryptographic Failures: n/a. No token, key, or secret handling in the diff.
- A05 Injection: not found. No `dangerouslySetInnerHTML`, no print builder change; all values render as React text.
- A06 Insecure Design: not found. The client sends only the picked `unit_id`; the stored value, the options check, and the 409 rules are server-side (BR38, BR39, BR47).
- A07 Authentication Failures: n/a. No auth code in the diff.
- A08 Software or Data Integrity Failures: not found. The save body carries no computed field (AB20).
- A09 Security Logging and Alerting Failures: n/a. The change adds no log call. Activity logging is a backend duty (S02).
- A10 Mishandling of Exceptional Conditions: not found. No stack trace; unknown errors show a fixed Indonesian text; the 400 and 409 texts come from the API.
- API1 Broken Object Level Authorization: n/a. No new object access path in the web app.
- API2 Broken Authentication: n/a.
- API3 Broken Object Property Level Authorization: not found for the web. The body has no owner, role, status, or total. Finding 2 asks the BE gate about the SKU list in the 409 text.
- API4 Unrestricted Resource Consumption: not found. The typed quantity is bounded before any bigint step; no polling or loop was added.
- API5 Broken Function Level Authorization: n/a for the web. The backend keys are marked "verify after merge".
- API6 Unrestricted Access to Sensitive Business Flows: n/a. No new flow.
- API7 Server Side Request Forgery: n/a. No user-supplied URL.
- API8 Security Misconfiguration: n/a. As A02.
- API9 Improper Inventory Management: n/a. No new route.
- API10 Unsafe Consumption of APIs: not found. Every new response field passes the shared Zod schema in the service.

Section result: no high or medium finding. Finding 1 is Low and accepted with a proposed fix for the continuation launch. Finding 2 is Info and rejected for the frontend, with evidence. Finding 3 is Info and accepted for the continuation launch.

Status: PASS
