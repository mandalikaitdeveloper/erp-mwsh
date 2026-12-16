# Frontend security review — item slice S9a Prodev on items (fe track)

Scope: apps/web/src/features/prodev/, apps/web/src/features/item/fg/builder/components/, apps/web/src/app/(application)/prodev/ (diff `fb1918047..HEAD`, tasks T18 `1e2e5a3be` and T19 `e3daccc97`; the route files are unchanged and were read for their guards)
Skill: frontend-security-review
Findings: none open. Two notes without a code change: (1) `mapServerPath` copies the leaf of a server error path into a form field name; it only places an error message on a field and never sets a value, so no authority passes; (2) the Prodev routes and the Work Order endpoints were read against `docs/modules/prodev/items/api.md` because the `be` track is not merged yet: the permission keys and the 404 of an old Projection are "verify after merge" for the whole-branch CODE review
Remediation: none needed
Re-review: after the evidence commit `9d7592b4d`, `bun run check:security -- --base 67fd2b8bd10d25569128585c4ebf6c6d33e6e751 --head HEAD` printed `security-quality: PASS (88 changed files, 1 security scope(s))` (exit 0); `test:logic src/test/prodev` 166 pass; `test:ui` of the T19 list 219 pass; `check:conventions` 0 error; `check:arch` 13 pass; `check:parity` 0 error; the web type check shows errors only in the S9b `features/forecast/discontinue/` and its tests
Status: PASS

Re-review: after CODE review round 1, `use.bom-copy.ts` keeps a request generation per row, so only the latest copy of a row writes its result and clears its loading mark; no new endpoint, mutation, token, or input path; `test:logic src/test/prodev` 168 pass (2 new, RED first); `test:ui` of the T19 list 199 pass (3 new unit-select cases); `check:conventions` 0 error; the web type check shows errors only in the S9b `features/forecast/discontinue/` tests

Re-review: after the live QA fixes (Q1–Q3; commits 18f590c3c, bcd5dbee8, 0eb87c0b7, last code commit ed9935cfe), the Projection modal gives "Lanjut" and "Simpan" distinct `key`s (QA Q2), `useProdevProjection` gives an inactive list observer its own query key (QA Q3), and the item FG status, Others, and Trash hooks show the `ApiClientError` message of a 409 "Item dikelola Prodev" (QA Q1, text from the backend, no raw error text); no new endpoint, token, storage, redirect, or input path; the API is unchanged; `test:ui src/test/prodev src/test/item/fg` 200 pass; `test:logic` of the same paths 388 pass (4 new, RED first); web `typecheck` exit 0; `verify-greps --include-ui` no hit

## Entry points reviewed: 9

| Entry point | Chain | Permission (ui.md and api.md) |
|---|---|---|
| Projection modal save | `form-dialog.tsx` → `useFormProdevProjection` → `projection.service.ts` `create` / `update` → `POST` / `PUT /prodev/projections` | `prodev:manage` |
| Step 1 and 2 lookups | `use.option.ts` → `option.service.ts` `referenceGroups`, `referenceMembers`, `adoptableGroups`, `fgOptions` | `prodev:manage` |
| Step 3 material combobox | `use.option.ts` `useProdevComponentOptions` → `componentOptions` → `GET /prodev/component-options` | `prodev:manage` |
| Step 3 recipe copy | `use.bom-copy.ts` → `useProdevReferenceRecipeLoader` → `referenceRecipe` → `GET /prodev/reference-items/:item_id/recipe` | `prodev:manage` |
| Forecast adjust | `forecast-adjust-dialog.tsx` → `useActionProdevProjection` → `PATCH …/forecast` | `prodev:manage` |
| Corrections | `corrections-dialog.tsx` → `saveCorrections` → `PUT …/recommendation/corrections` | `prodev:manage` |
| Draft Work Order save and discard | `work-order-dialog.tsx`, `discard-draft.tsx` → `useFormProdevWorkOrder` (one `idempotency_key` per dialog open), `discardWorkOrders` → `POST` / `DELETE …/work-orders` | `prodev:manage` |
| Finish | `finish-action.tsx` → `finish` → `POST …/finish` | `prodev:finish` |
| FG Builder note | `fg-builder-prodev-note.tsx` reads `prodev_projection` of the item detail; the link to `/prodev/$id` | `item:fg:read` (screen), `prodev:read` (link) |

## Checklist

| Area | Result |
|---|---|
| Authorization (FS01) | Routes `/prodev` and `/prodev/$id` keep `requirePermission(PERMISSIONS.prodev.read)` and the sidebar entry keeps `perm: PERMISSIONS.prodev.read` (unchanged files, read). Write controls keep `useCanEditProjection` (`prodev:manage` on an `OPEN` Projection), `<Can>`, and `FinishAction` (`prodev:finish`). Every key comes from `PERMISSIONS`. New UI cases prove the three matrix lines (`detail.test.tsx` → "prodev permission matrix"). The link of the FG Builder note needs `prodev:read` (`fg-builder-prodev-note.test.tsx`); UX only, the backend and the route guard decide |
| Tokens and session (FS02) | No token, user, or Projection value goes to Web Storage, a URL, or a query key. No change in `auth` files |
| Transport (FS07, FS08, FD03) | Every call is `apiFetch` in `option.service.ts` or `projection.service.ts`; no new `fetch`. The item id path segment of `referenceRecipe` goes through `encodeURIComponent`. No try/catch in a service |
| Env and bundle (FS05) | No `import.meta.env`, no `VITE_*` in the diff |
| Rendering (FS03) | No `dangerouslySetInnerHTML`, `eval`, or `new Function`. `recommendation-print.ts` passes every cell, header, title, and empty text through `renderSignedTablePrintHtml`, which calls `escapeHtml` on each value (`lib/utils/print-signature.ts`); `recommendation-print.test.ts` proves a `<script>` name is escaped. The only `href` is the router `Link` with the Projection id as a param |
| Redirects (FS04) | No `navigate` or `window.location` with a user value in the diff |
| Errors (FS06) | `toastMessage` shows the text of an `ApiClientError` or a fixed Indonesian text; tests assert the generic text for a plain error (modal save, row load, recipe load, corrections, Work Order, discard, finish). No `error.stack`, no `console.*` |
| Client trust and integrity (FF05, FS09–FS12) | A new member sends only `{ sku, reference_item_id, bom }`; a saved or adopted member sends `{ item_id, reference_item_id, bom }`. No size, category, status, role, `plan_purchase`, or supplier goes to the API (AB1; `projection-form.test.ts` → "never sends a copied attribute"). A recipe line sends `component_item_id`, `quantity`, `unit_id`, `use_size_calc`; the converted quantity and the unit list stay display data. Corrections and Work Orders send `item_id`, quantity, and the version the user read. The Work Order upsert keeps one `idempotency_key` per dialog open, a new key when the payload changes, and a reset after success (`use.projection.test.tsx`, unchanged and green). URLs hold ids only (`/prodev/$id`) |
| Destructive actions (FF08) | Discard draft, delete Projection, and finish stay behind `ConfirmDialog` |
| Uploads and downloads | None in the diff |
| Dependencies | No package change; `check:audit` not needed |

## OWASP coverage (frontend part)

| Topic | Result |
|---|---|
| Access control | The API is the boundary; the UI layers are UX only; the key list above is "verify after merge" against the real routes |
| Injection and XSS | No HTML rendering; print values escaped |
| Idempotency and race | One `idempotency_key` per Work Order dialog open (FS10); no new mutation without the existing hooks |
| N+1 | The step 3 copy calls one recipe endpoint per member without lines, as before (`useBomCopy`), through the query cache; no call per table row |
| Data exposure | The Projection response carries SKU and name only; no personal data in URLs or keys |
