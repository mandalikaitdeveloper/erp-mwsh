# Frontend security evidence — forecast discontinue

Skill: frontend-security-review
Scope: `git diff 0d8b1623..HEAD` (fe track, T9–T11): `apps/web/src/features/forecast/discontinue/`, `apps/web/src/app/(application)/forecast/discontinue.tsx`, `apps/web/src/features/purchase/po/candidates/` (label and `canCorrect`), `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/routeTree.gen.ts`, and their tests. The backend routes are not merged: every route-side item is "verify after merge".
Findings: 3 low findings, no high or medium finding. (1) `components/anchor-dialog.tsx:32-37,62` — the form keeps the month and year of the dialog mount, but the header shows the live URL period; a back navigation while the dialog is open shows one month and saves another (FS09, FD09). (2) `components/fg-tab.tsx:32` and `components/fg-columns.tsx:87` — the reset confirm dialog does not name the month, and `onReset` reads the live period at confirm time; a back navigation while it is open resets the anchor of another month (FS09). (3) `discontinue.service.ts:24,30` — `fgSlug` goes into the path without `encodeURIComponent`; the value comes from API data, so no privilege gain, but a slug with `/` or `?` would change the target path (FA02, robustness).
Remediation: Proposed, not applied (the launch rule: no security fixes in this launch). (1) FgTab stores `{ row, period }` when the user opens the dialog; the dialog shows and submits that captured period. Test: change the period prop after mount and assert the header and the request keep the mount period. (2) Capture the period in the click handler, name it in the description (`Anchor <FG> bulan <Bulan Tahun> dihapus.`), and pass it to `onReset`. Test: the reset call carries the period shown in the dialog. (3) `encodeURIComponent(fgSlug)` in `loss` and `resetAnchor`; update the exact-call assertion in `discontinue.service.test.ts` with a slug that has a reserved character.
Re-review: Not run yet; it follows the fixes. Checked in this pass: `grep -rnE "console\.|dangerouslySetInnerHTML|localStorage|sessionStorage|window\.location|eval\(|new Function|import\.meta\.env|\.stack"` over the new feature and route files returns no hit; `git diff 0d8b1623..HEAD -- package.json bun.lock apps/web/package.json` is empty, so `bun audit` is not needed; `verify-greps.ts --include-ui` reports no hit (6a-6i, 2672 added lines). `bun run check:security` is not run in this launch: it needs `Status: PASS`, and 3 low findings are open.
Status: OPEN

## Entry points reviewed: 7

Route and sidebar guard: `/forecast/discontinue` → `requirePermission(forecast:rm:read)`; sidebar entry `perm: forecast:rm:read`.

| Screen action | Component → hook → service | Backend route and key (plan "API contract", verify after merge) |
|---|---|---|
| FG list | FgTab → `useDiscontinueFg` → `listFg` | `GET /forecast/discontinue/fg` · `forecast:rm:read` |
| Loss check | LossDialog → `useDiscontinueLoss` → `loss` | `GET /forecast/discontinue/fg/:fg_slug/loss` · `forecast:rm:read` |
| Anchor save | AnchorDialog → `useFormDiscontinueAnchor` → `saveAnchor` | `PUT /forecast/discontinue/anchors` · `forecast:rm:adjust` |
| Anchor reset | fg-columns (`ConfirmDialog`) → `useActionDiscontinueAnchorReset` → `resetAnchor` | `DELETE /forecast/discontinue/anchors/:fg_slug` · `forecast:rm:adjust` |
| Material list | MaterialTab → `useDiscontinueMaterials` → `listMaterials` | `GET /forecast/discontinue/materials` · `forecast:rm:read` |
| Work Order save | WorkOrderSaveDialog → `useActionDiscontinueWorkOrderSave` → `saveWorkOrders` | `POST /forecast/discontinue/materials/work-orders` · `forecast:rm:workorder-write` |
| CSV export | MaterialTab → `useActionDiscontinueMaterialReport` → `exportMaterialReportCsv` | `POST /forecast/discontinue/materials/report/csv` · `forecast:rm:read` |

## Checked, no issue

- Authorization (FS01): all three UI layers exist. Keys come from `PERMISSIONS`. `<Can>` wraps the anchor, reset, Work Order save, and CSV controls. The component tests cover a user without `forecast:rm:adjust`, without `forecast:rm:workorder-write`, and without `forecast:rm:read`. The route guard test covers the redirect. No inline super-admin logic.
- Tokens (FS02, FA07): no Web Storage use in the new code. `DataTable` keeps column state in `localStorage` through its existing `tableId` option (UI state only).
- Transport (FA02, FS08): every call goes through `apiFetch` or `apiFetchBlob` in the service. The service test asserts the exact call list.
- Rendering (FS03): no `dangerouslySetInnerHTML`. Names, codes, and messages render as React text. The only print-like output is the server CSV.
- Errors (FS06): the toasts and the inline alerts show `ApiClientError.message` or a generic Indonesian text. No stack, no `console.*`.
- Client trust (FS09, FD09): the Work Order save sends month, year, and the key only. The server recomputes the need and the recommendation. The anchor save sends the user's RM and quantity. The loss values and totals are display only.
- Idempotency (FS10): one key per dialog mount, the same key on a retry of the same payload, a new key when the payload changes, a new key after success. `use.discontinue-material.test.tsx` covers each case. A disabled button is not the guard.
- URL state (FS11): the URL holds the tab, the period, paging, sort, and the search text. No personal data, no ids beyond the shared query schema.
- Downloads: the CSV comes from the backend as a `Blob` through the service. No `exportToCSV`. The request is parsed with the strict shared schema before it is sent.
- Dependencies: none added.

## Coverage

- Idempotency: the Work Order save has one `idempotency_key` per dialog open (FS10). The anchor save and reset are idempotent by their upsert and delete semantics on the server. A replay returns `replayed: true` and the dialog tells the user.
- Race conditions: the report hook drops a second click while an export runs. Findings 1 and 2 are the open race of a period change while a dialog is open.
- N+1: no API call per row or in a loop (FD06). Each tab reads one list call; the loss dialog reads one call. The service test asserts the exact call list (FQ07).
- A01 Access control / API1 / API5 / API7: route guard, `<Can>`, sidebar `perm`; verify the key of each route after the backend merge.
- A02 Misconfiguration / API8: no new env value, no new transport option.
- A03 Supply chain: n/a. The change adds no dependency.
- A04 Cryptography: n/a. `crypto.randomUUID()` creates the idempotency key; no secret handling.
- A05 Injection: values render as React text; the path segment finding is number 3.
- A06 Insecure design / API6: the client sends the period and the user's input; the server owns every computed value.
- A07 Authentication / API2: the calls use `apiFetch` with its existing refresh and 401/429 behavior.
- A08 Data integrity: the Work Order save, the anchor write, and the period lock are server transactions; findings 1 and 2 cover the period shown in a dialog against the period sent.
- A09 Logging and alerting: the UI logs nothing.
- A10 Exceptional conditions: 400/422 details map to the anchor fields; other errors reach the error toast; a failed save keeps the dialog open and the key for the retry.
- API3 Object properties: the request bodies hold only the fields of the shared schemas (strict).
- API4 Resource consumption: both lists are paged with `take` ≤ 100 (shared schema); the CSV is capped on the server.
- API9 Inventory: method, path, and key match the plan's API contract table; compare with the real routes after the backend merge.
- API10 Third-party APIs: n/a. The screens call the ERP API.
