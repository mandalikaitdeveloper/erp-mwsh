---
name: print-report
description: 'Print and PDF output across backend and frontend — the typed table report (POST /report/print and its ALL/SELECTED request from @erp/shared/report/report.schema), src/lib/table-report.ts (row cap, selection membership), the read-only report service, the document print-data endpoint (QC handover), the print HTML builders (renderCanonicalPrintHtml, renderDocumentPrintHtml, *-print.ts such as po-print.ts), the popup flow (useActionTableReport, printTableReport, GenericReportActions, useTableReportSelection), and the grayscale print rule DS-P01. Use when you add or change a print button, a report endpoint, a print layout, a signature block, or a selected-rows report, or when the user says "cetak", "print PDF", "laporan cetak", "cetak terpilih", "tanda tangan di print", "print popup diblokir", "kolom cetak". For the CSV half of a report, also load export-csv.'
---

# Print and Report Output

A print in ERP is HTML that the browser prints. The API returns data, never HTML or a PDF file.
The frontend writes escaped HTML into a popup window, and the user saves it as PDF.

Two shapes exist:

| Shape | Use for | Backend | Frontend renderer |
|---|---|---|---|
| **Table report** | A list dataset (ALL or SELECTED rows) | `POST <base>/report/print` with the shared report request | `renderCanonicalPrintHtml` via `printTableReport` |
| **Document print** | One business document (number, status, items, signatures) | Detail DTO, or `GET /:slug/print-data` when the print needs its own data or permission | `renderDocumentPrintHtml` |

| Reference | Read when |
|---|---|
| `references/backend.md` | You add or change a report endpoint or a print-data endpoint |
| `references/frontend.md` | You add a print button, a renderer, a selection action, or a popup flow |
| `references/implementations.md` | You need the canonical files, the drift list, and the test files |

## 1. When to use

Use this skill for:
- a new dataset in the table report contract (`docs/modules/table-reports.md`);
- a new or changed print layout, header, column set, or signature block;
- a document print (PO, QC handover, a new document type);
- a selected-rows action ("Cetak terpilih").

Do not use it for:
- the CSV file of a report → `export-csv` (same request contract; read both);
- a large background export → `backend-jobs` (`../backend-jobs/references/long-running.md`);
- screen tables and dialogs → `frontend-ui`.

**Tier.** A new report or print-data endpoint is **Standard** at least. It changes the API
contract and adds an export surface (S18). Endpoint plus print button plus a new or changed
`@erp/shared` report schema is **Full** (both tracks and a shared contract, flow §2). A new renderer for data that the page already has is
**Fast** when no endpoint, permission, or shared schema changes. A new permission key makes it
Standard.

## 2. Shared contract

Both tracks depend on these. The `contract` task commits them before the `fe` task starts
(flow §6.2, H07).

| Item | Source | Notes |
|---|---|---|
| Request union | `createReportRequestSchema(idSchema, querySchema, columnSchema)` in `packages/shared/src/report/report.schema.ts` | `scope: "ALL"` or `"SELECTED"` + `selected_ids` (1–50,000, unique) + optional unique `columns`. Strict objects |
| Scope enum | `REPORT_SCOPE` in `packages/shared/src/enums.ts` | `["ALL", "SELECTED"]` |
| Limits | `REPORT_MAX_ROWS = 50_000`, `REPORT_MAX_BODY_BYTES = 16 MiB` | Same file as the request union |
| Response | `ResponseTableReportSchema` → `{ title, columns[{key,label}], rows, total }` | Cells: string, finite number, boolean, null. `total === rows.length`. Row keys equal column keys |
| Dataset schema | `Request<Prefix>ReportSchema`, `Response<Prefix>ReportSchema`, `<X>_REPORT_COLUMN_KEYS` in the module's shared schema | Example: `packages/shared/src/suppliers/supplier.schema.ts`. Column keys are a `z.enum` (D05) |
| Document print data | `Response<X>PrintDataSchema` in the module's shared schema | Example: `ResponseQCHandoverPrintDataSchema` |
| Permission keys | `packages/shared/src/rbac/permissions.ts` | Report: the dataset read key, or a dedicated `*:export` key. Document: a dedicated `*:print` key (`qc:handover:print`) |
| Error texts | `src/lib/table-report.ts` | 400 `Data terlalu besar. Persempit filter; maksimal 50.000 baris.` · 409 `Pilihan data berubah. Refresh dan pilih ulang.` · 413 `Report body exceeds 16 MiB.` |

Contract-lock order:
1. Add `<X>_REPORT_COLUMN_KEYS`, the query schema, and the request and response schemas with
   their `.schema.test.ts` (no migration: a report reads data only).
2. Add a permission key only when the dataset needs one (`*:export`, `*:print`).
3. Run `bun run --cwd packages/shared gate` and `bun run check:parity`. Commit. Record the SHA.

## 3. Backend

Details and code shapes: `references/backend.md`.

| Layer | What | Skill | Rules |
|---|---|---|---|
| Schema | BE `<feature>.schema.ts` re-exports the shared report schemas | `backend-endpoint` | H01 |
| Service | `reportRows(request)`: one read-only `RepeatableRead` transaction, count first, `assertReportSize`, `assertSelectedMembership`, stable order, batches of 1,000 ids | `backend-endpoint`, `backend-database` | S18, D04, D05, D09 |
| Controller | `getValidated` → service → `logActivity` (metadata only) → `sendSuccess(c, data, 200)` | `backend-endpoint` | H02, H05, S02 |
| Route | `POST /report/print`: `requirePerm` → `bodyLimit(REPORT_MAX_BODY_BYTES)` → `validate("json", …)`. Mount before `/:slug` routes | `backend-endpoint`, `backend-auth` | S01, S06 |
| Print data | `GET /:slug/print-data`: read key + print key, scope check in the service | `backend-endpoint`, `backend-auth` | S01, S05 |
| Tests | Service: cap, membership 409, column projection, order. Route: 200, 401, 403, 413, 422 | `backend-testing` | T01, T02 |

## 4. Frontend

Details and code shapes: `references/frontend.md`.

| Layer | What | Skill | Rules |
|---|---|---|---|
| Service | `report(body)`: `apiFetch` POST, parse the request and the response with the shared schemas | `frontend-api-client` | FA02, FT02, FD02 |
| Action hook | `useAction<X>Report()` wraps `useActionTableReport` (`@/hooks/use-table-report-actions`) and builds the request from a snapshot | `frontend-api-client` | FD10, FD03 |
| Selection | `useTableReportSelection({ actor, dataset, query })`: resets when actor, dataset, or filters change | `frontend-api-client` | FD04 |
| Buttons | Global toolbar actions build `ALL`. `GenericReportActions` in `DataTable` `renderSelectedActions` builds `SELECTED` | `frontend-ui` | FU01, FU04, FU05 |
| Gating | `<Can perm>` around print buttons; route guard already exists on the list | `frontend-auth` | FS01 |
| Renderer | `render<X>Report(report, preparedBy)` in `<feature>/components/<x>-print.ts`; escape every value | `frontend-ui` | FS03, DS-P01 |
| Tests | Service call shape, request builder, renderer escaping, popup helper | `frontend-testing` | FQ01, FQ07 |

**States.** `idle` → `pending` (`isPending` disables both buttons; a ref guard drops a second
click) → `done` (popup prints) or `error` (`errorAtom` toast, popup closed). Popup blocked →
error "Izinkan pop-up untuk mencetak laporan". Empty result → error "Tidak ada data untuk
dicetak". No query invalidation: a report changes no data.

## 5. Tests

Test-first per `docs/conventions/testing-policy.md`:
- **Shared:** request union (ALL vs SELECTED, duplicates, max rows, strict keys) and response
  refinements.
- **Backend:** service and route tests in `apps/api/src/test/reports/` or the module test folder.
  Cover the row cap, stale selection (409), a column without permission, 413 before validation,
  and the activity log.
- **Frontend logic:** service (`apiFetchMock.mock.calls` exact), the request builder (drops
  `page`, `take`, `visibleColumns`), and the renderer (escaping, `—` for null). Mock
  `window.open` in a renderer or popup test.
- **Presentation:** layout and page breaks get visual review, not unit tests.
- Before you approve A4 pagination of a PO print, render a short PO with supplier and third-party charges.
  The third-party table took the space of the signatures (L295).
- **QA black box:** a print is a user-facing state. Add its cases to the QA report (`docs/qa/`)
  when `docs/qa/README.md` requires a QA report. On Fast or Bug without a report, record the checks in the plan mini `## Record`.
- In Orca browser QA, capture the print HTML from the print-host `BroadcastChannel`; `window.print` blocks the print tab.
  Patch `BroadcastChannel.prototype.postMessage` in the ERP tab and read the `html` of the `report` message (L270).

## 6. Plan task rows

Copy and adjust. `Files` lists exact paths.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | shared contract | `packages/shared/src/<module>/<scope>.schema.ts`, `.schema.test.ts` (`<X>_REPORT_COLUMN_KEYS`, `Request/Response<X>ReportSchema`) | `print-report`, `backend-module` | H01, D05 | `cd packages/shared && bun test src/<module>` (fails first); `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | – |
| T2 | be | BE | endpoint | `<module>.service.ts` (`reportRows`), `<module>.controller.ts`, `<module>.route.ts`, `apps/api/src/test/<module>/` | `print-report`, `backend-endpoint`, `backend-testing` | S01, S02, S06, S18, D04, H05 | `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/<module>/` (fails first) | T1 |
| T3 | fe | FE | api-client | `features/<module>/<scope>.service.ts`, `use.<scope>.ts`, `apps/web/src/test/<module>/` | `print-report`, `frontend-api-client`, `frontend-testing` | FA02, FT02, FD10, FQ07 | `bun run --cwd apps/web test:logic src/test/<module>` (fails first) | T1 |
| T4 | fe | FE | ui | `features/<module>/components/<x>-print.ts`, `components/index.tsx` | `print-report`, `frontend-ui`, `frontend-auth` | FS01, FS03, FU01, DS-P01 | renderer test (fails first); `visual: print preview A4 landscape` | T3 |
| T5 | docs | ARC | docs | `docs/modules/table-reports.md`, `docs/modules/<module>/api.md`, Postman | `module-documentation` | – | links resolve; `bun run --cwd apps/api postman:validate` | T2, T4 |
| T6 | qa | QA | qa | `docs/qa/<YYYY-MM-DD>-<topic>.md` → Black box, White box | `frontend-testing`, `backend-testing`, `backend-security-review`, `frontend-security-review` | – | Per `docs/qa/README.md`: BB cases: print preview, over cap, no permission; WB row per BR; every row PASS | T5 |

Add the `self-review` and `hand-off` rows of each position group from the `feature-plan`
template (`.agents/skills/feature-plan/templates/plan.md`). The `qa` row exists only when `docs/qa/README.md` requires a
QA report; otherwise the plan records `QA report: n/a — <reason>`.

## 7. Checklist

- [ ] The request comes from `createReportRequestSchema`; no local request type (H01, FT02).
- [ ] The service counts before it reads rows and calls `assertReportSize` (S18).
- [ ] SELECTED ids are checked with `assertSelectedMembership` inside the same transaction (S18).
- [ ] Sort columns come from a `z.enum` and end with a unique tie-break (D05).
- [ ] The route has `requirePerm`, `bodyLimit`, and `validate("json")` in this order (S01, S06, H02).
- [ ] The controller writes `logActivity` with scope and column count, never row data (S02).
- [ ] The popup opens synchronously in the click. A new or changed print uses the noopener print
      host (`printTableReportInHost`, L057); a legacy popup sets `opener = null`.
- [ ] Every interpolated value passes through an `escapeHtml` (FS03).
- [ ] Print CSS is grayscale; screen tokens are not used in print (DS-P01).
- [ ] Keep each quantity on one line when a wide print table gets a larger font (L097).
- [ ] Global actions send ALL; selected actions send SELECTED with the selected ids.
- [ ] `docs/modules/table-reports.md` lists the new dataset, and the QA report has its cases
  when `docs/qa/README.md` requires a report.

## 8. Anti-patterns

| Do not | Do instead |
|---|---|
| Return HTML or a PDF from the API | Return `ResponseTableReportDTO` or a print-data DTO |
| Print only the current page | Send the effective query; the API returns all rows |
| Read rows, then check the cap | `count()` first, then `assertReportSize` |
| Open the popup after `await` | Open it in the click handler; popup blockers block late opens |
| Script-print a `document.write` popup in the ERP tab's browsing context group (it freezes the ERP tab while the dialog is open) | Print in the noopener host `print-host.html` (`references/frontend.md` → Host flow, L057) |
| Interpolate a value without escaping | `escapeHtml` on every value, also numbers and labels |
| Use `bg-primary` or brand colors in print | Grayscale only (DS-P01) |
| Add a new GET `/export-rows` print path | Use `POST /report/print` (the GET paths are legacy) |
| Write a new HTML builder with its own CSS for a list | Call `renderCanonicalPrintHtml` |
