# Frontend security evidence — item ui revisions (fe)

Skill: frontend-security-review
Scope: apps/web/src/features/item, apps/web/src/app/(application)/item, apps/web/src/components/ui/table/list-report-toolbar.tsx, apps/web/src/components/ui/form/createable.combobox.tsx, apps/web/src/features/forecast/sales-analytics, apps/web/src/features/inventory/fg, apps/web/src/features/inventory/rm (diff 078b01d79..HEAD, 74 files)
Findings: 1 finding, Low (F1: two comments said the server names the template file; the client sets it). F1 is fixed. No high or medium finding. Verify-after-merge items V1 to V5 are dispositioned with backend evidence (none open).
Remediation: F1 fixed by the comment-only commit a0e0888f0eb010a8ee17e5a5237e1f3765656b56 (`docs(web): correct the template file name comments`). No code change. V1 to V5: no fe change; the orchestrator recorded the backend evidence.
Re-review: head a0e0888f0eb010a8ee17e5a5237e1f3765656b56 (the comment fix commit, parent of the dispositions commit), read again in this launch. Dispositions recorded under Findings and Verify after merge. Sink grep on the changed paths: no new sink. `bun run check:security` not run here; the orchestrator runs it.

## Commits and method

- Range: `078b01d79..a3aa5a260`. Eleven commits touch `apps/web`, from `5301e6a9b` to `a3aa5a260`. Seventy-four files changed.
- Read in full: `.agents/skills/frontend-security-review/SKILL.md`; `.agents/skills/frontend-dev-flow/references/rules.md` (FA, FT, FD, FF, FU, FS, FQ rows); `.agents/skills/backend-dev-flow/references/rules/owasp.md` (report block); `.agents/skills/frontend-auth/SKILL.md` (Fixed design, Checklists A to C); `.agents/skills/frontend-auth/references/files.md`.
- Read in full: `docs/modules/item/ui-revisions/README.md` (BR1 to BR13, AC1 to AC38, AB1 to AB6); `ui.md` (Elements, Permission matrix); `api.md` (template row, issuance PUT row); plan `docs/plans/2026-11-30-item-ui-revisions.md` (T12 to T18 rows, N4 to N7); format reference `docs/reviews/2026-11-29-item-purchase-csv-fe-security.md`.
- Read the diff of every source file in the range: routes and `routeTree.gen.ts`; issuance import, Catat, list screen, list state, report, and search files; item list, filter dialog, filter row, report keys, supplier card, mass edit, panel guard, and messages; FG Builder and RM form; the shared toolbar and its callers in forecast, inventory FG, and inventory RM; the combobox.
- Read the current file, not only the diff, for: `catat-panel.tsx` (lines 55 to 145); `list-report-toolbar.tsx` (full); `issuance-list-screen.tsx` (lines 100 to 130); `lib/utils/print-report.ts` (escape helper and sinks); `lib/utils/table-report.ts` (full); `hooks/use-table-report-actions.ts` (full); `item-print.ts` (full); `table/columns.tsx` (supplier column); `issuance/import.tsx` route guards (FG); `issuance/issuance.service.ts` (PUT).
- Tests: the 2,931 changed test lines were checked by case name (`it`, `test`, `describe` lines of each changed test file). A line-by-line read of the test bodies was not done in this launch. Test names used as evidence: `issuance-search.test.ts`, `issuance-route.test.ts`, `import.service.test.ts` (template), `use.import.test.tsx` (template toast), `import-upload-section.test.tsx`, `catat-page.test.tsx` (panel), `list-report-toolbar.test.tsx`, `item-report-keys.test.ts`, `issuance-print-keys.test.ts`.
- Sink grep, run on the changed paths: `dangerouslySetInnerHTML|innerHTML|document.write|localStorage|sessionStorage|document.cookie|window.location|window.open|eval(|new Function|import.meta.env|console.|idempotency|VITE_|fetch(`. Hits: `refetch(` calls; `window.open` and `document.write` in `fg-print.ts` and `rm-print.ts`; `import.meta.env` in `fg-sheet-link-button.tsx`; `idempotency_key` in inventory stock and reject files. All of these are outside the diff or are `refetch(` calls. The diff adds no sink.
- Shared contract (read only): `packages/shared/src/item/item.schema.ts` (report keys, `ITEM_REQUIRED_REPORT_COLUMN_KEYS`, `ParamItemSchema`); no `idempotency_key` in `packages/shared/src/item/` or `apps/web/src/features/item/`.
- Not run: `bun run check:security`, `bun run check:audit`, any test, any typecheck, any browser run. No code or test file changed.

## Findings

### F1 — Low — `apps/web/src/features/item/issuance/import/import-view.ts:22` and `apps/web/src/features/item/issuance/import/import.service.ts:49`

- Scenario: Both comments say the server names the template file. `api.md` (template row) says the server sends `Content-Disposition`. The client never reads that header. The client sets the same name from constants. No user value reaches the name ([Certain]). A later server change could drift from the client name without a test failure.
- Risk: No security impact ([Certain]). Maintenance drift only.
- Proposed fix: Change both comments to say the client sets the name, as `api.md` names it. Reading the header needs a change to `apiFetchBlob`; the comment fix is smaller.
- Disposition: accepted by the orchestrator and fixed in `a0e0888f0eb010a8ee17e5a5237e1f3765656b56`. Both comments now say the client sets the name from constants and the server sends the same name in `Content-Disposition`. Comment text only; no code change.

## Checklist (frontend-security-review, sections 1 to 10)

### 1. Authorization (FS01)

Section result: pass, with verify-after-merge items V1 and V4.

| Action | Route guard | UI gate in the screen | Matrix (ui.md) | Result |
|---|---|---|---|---|
| FG and RM item list | read (unchanged) | "Filter", "CSV", "Print PDF": `Can perm={perms.read}` (`item-list-screen.tsx`); "Aksi" menu shown for `canWrite \|\| has(read)` (line 230) | Filter, CSV, Print PDF: item reader and writer allow | pass |
| "Aksi" bulk items | read (unchanged) | `canWrite && !isTrash` (`item-list-screen.tsx`) | write only | pass |
| "CSV Terpilih", "Print PDF Terpilih" (item) | read | `Can perm={perms.read}` (`item-list-screen.tsx:243-244`) | read | pass |
| Issuance list and rekap: "CSV" and "CSV Terpilih" | read (unchanged) | `Can perm={perms.export}` (`issuance-list-screen.tsx:106,118`) | CSV with `export` | pass |
| Issuance "Print PDF" and "Print PDF Terpilih" | read | none inside the list (route is read-gated) | read | pass |
| "Catat" header | read | `Can perm={perms.write}` (`issuance-list-screen.tsx`, header) | write | pass |
| "Catat" empty state and row action | read | `canWrite` (`issuance-empty-state`, row `onCatat`) | write | pass |
| Catat side panel mount | read (list route) | `{canWrite && props.catatPanel}` (`issuance-list-screen.tsx:192`) | write | pass (see note) |
| Template download | import page route guard `PERMISSIONS.item.fgIssuanceImport` / `rmIssuanceImport` (`app/(application)/item/issuance/fg/import.tsx`) | page is import-gated | import | pass; backend V1 |

- Note on Catat: the `/catat` route had its own `requirePermission(write)`. The route is removed. A sub-view cannot have a `beforeLoad`. The mount condition `canWrite` is the UX layer. The backend PUT and entry GET need write (V5). A read-only user who types `?panel=catat` sees no panel ([Certain]). Not a finding.
- Every permission key comes from `PERMISSIONS` or the `ISSUANCE_PERMS` / `ITEM` key map. No raw string key was added ([Certain]).
- No new super-admin logic inline ([Certain]).
- Sidebar entries unchanged ([Certain]).

### 2. Tokens and session (FS02, FA07)

Section result: pass. No token, cookie, Web Storage, or server-store write is added. `window.localStorage.clear()` appears only in test files. The diff does not touch `auth.*`, `resolveAuthToken`, or `jotaiStore` ([Certain]).

### 3. Transport and auth errors (FS07, FS08, FD03)

Section result: pass. New calls use `apiFetch` / `apiFetchBlob` in services only (`issuance/import/import.service.ts` `template`; FA02). No new `fetch`. The template mutation (`use.import.ts`) has an `onError` toast; no error is swallowed (FD03). The query client retry rules are unchanged.

### 4. Env and bundle (FS05)

Section result: pass. No `import.meta.env` is added. No `VITE_*` value is added. `apps/web/.env.example` is not in the diff.

### 5. Rendering untrusted content (FS03)

Section result: pass.

- No `dangerouslySetInnerHTML` in the diff.
- Print HTML: `renderCanonicalPrintHtml` escapes the title, subtitle, every column label, every cell, and `preparedBy` through `escapeHtml` (`lib/utils/print-report.ts:21-30`, uses at lines 49, 58, 69, 231-236, 252-253). `renderItemReport` maps boolean cells to "Ya" or "Tidak" before the sink (`item-print.ts:6-8`). The mapping cannot skip the sink ([Certain]).
- The print window receives the output through `popup.document.write` in `table-report.ts` (unchanged; pre-existing `popup.opener = null`).
- Item and issuance list cells render as React text ([Certain]).
- No new `href` or `src` built from user data. No new `target="_blank"` link.
- No `eval`, `new Function`, or string timer ([Certain]).

### 6. Redirects (FS04)

Section result: pass. The panel changes only search keys with `navigate({ search })` (`issuance-list-state.ts`, `issuance-search.ts`). No `window.location` or `navigate({ to })` takes a user value. The old `router.history.back()` in the Catat close path is removed, so no history value reaches a redirect ([Certain]).

### 7. Errors (FS06)

Section result: pass.

- Template download failure: fixed Indonesian text "Template gagal diunduh. Coba lagi." (`use.import.ts`). The backend text is not shown.
- Report failure: `use-table-report-actions.ts` shows `error.message` (backend text, FS06 allows it) or "Gagal membuat laporan".
- Catat save failure: `catatFailureMessage` and field mapping (unchanged logic, moved to the panel).
- No stack trace, no `console.*`, no token in a log ([Certain]).

### 8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12)

Section result: pass.

- Authority fields: the Catat save body has `item_id`, year, month, and changed channel quantities. No owner, role, status, or total is sent. The total in the panel is display only (`catat-panel.tsx`, `catatTotal`) ([Certain]).
- Catat save idempotency: the issuance PUT uses absolute values. `api.md` (PUT row): "absolute values, so a repeat gives the same result". The schema has no `idempotency_key`, so FS10 does not apply. A resend (uncertain state) sends the same body (`catat-panel.tsx:119-139`). A single flight guards the send, and the form is read-only while busy. FS12 states are kept.
- Item and issuance report requests: `columns` come from visible table column ids through a fixed map (`item-report-keys.ts`, `issuancePrintKeys`). The server validates the keys (`RequestReportFgItemSchema` enum). The client filter does not grant access.
- Template: a GET with `mode` from a fixed union, parsed with `QueryItemIssuanceImportTemplateSchema` before the request.
- Filter dialog draft values are display state. Only "Terapkan" writes them to the URL. The server validates them (`item-search.ts`, unchanged).
- Search params: `catat_item_id` through `ParamItemSchema` (`z.guid`); `catat_year` and `catat_month` through the shared entry schema, kept only as a pair; `panel` accepts only `"catat"`. Filter values keep the existing item route `validateSearch` (unchanged). The panel keys are removed before the list query (`listSearchOf`).
- No personal data in URLs: keys hold ids, periods, filters, sort, and paging ([Certain]).
- Destructive actions: none added. The discard dialog uses `ConfirmDialog`.

### 9. Uploads and downloads

Section result: pass.

- The import upload path is unchanged. The upload input is not changed.
- Template download: `apiFetchBlob` in the service, `downloadBlob` in the hook. The file name is built from constants (`issuanceImportTemplateFileName`). No client name is used as a path or key ([Certain]).
- CSV exports come from the backend as a `Blob` (`downloadTableReportCsv`, `useActionTableReport`). The browser builds no CSV. `exportToCSV` is not used in this diff ([Certain]).
- Formula escaping for the template and the CSV is server side (`csvResponse`; V1 covers the check after merge).

### 10. Dependencies

Section result: pass. No `package.json` or lockfile change in the range ([Certain]). `check:audit` not run (no dependency change, so not required).

## Coverage (owasp.md)

- Idempotency: not found. The Catat save is an existing absolute PUT with no `idempotency_key` in its schema; a resend keeps the same body and the form stays read-only while busy (`catat-panel.tsx:119-139`). The template and the report requests are reads. FS10 does not apply here (no shared request schema in `packages/shared/src/item/` carries `idempotency_key`).
- Race conditions: not found. No new write path. The Catat save uses a single flight (`useSingleFlight`). The server race (BR15) is not in this branch: verify after merge (V5).
- N+1: not found. Each new call runs once per click or per screen load: the template is one GET per click; the lists make one request each. No loop over rows calls the API (FD06). The service test asserts the exact call (`import.service.test.ts`, template cases).
- A01 Access control / API1 / API5 / API7: not found. No new route in this branch. Route guards and UI gates match `ui.md` (section 1). Backend `requirePerm` on the template route, the report routes, and the entry and PUT routes is verify after merge (V1, V4, V5).
- A02 Misconfiguration / API8: not found. No header, CSP, or config change. The known gap (no CSP in `apps/web`, FS08) is unchanged.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No token or key change.
- A05 Injection: not found. Print cells and labels pass `escapeHtml`. CSV and template formula escaping are server side (V1, V3).
- A06 Insecure design / API6: not found. The client adds no authority. The server computes totals and status. Abuse cases AB1 to AB6 are backend (V1, V2, V3).
- A07 Authentication / API2: n/a. No auth change.
- A08 Data integrity: not found. No new client write path. The PUT is absolute (V5).
- A09 Logging and alerting: n/a. No logging change.
- A10 Exceptional conditions: not found. Fixed template toast; backend text only for report errors; no stack trace rendered.
- API3 Object properties: not found. Request bodies come from user input and fixed values. Supplier report keys are sent when the Supplier column is visible, which is always (V2).
- API4 Resource consumption: not found. One request per click. The template row cap (50,000) is server side (V1).
- API9 Inventory: n/a in this branch. The template route is in the backend track (V1).
- API10 Third-party APIs: n/a. No third-party API.

## Verify after merge

These checks needed the backend track. The orchestrator verified them after the backend merge. Each item has a disposition.

- V1: Disposition: verified. `GET /api/app/item/issuance/{fg,rm}/import/template` has the `import` key check, 401 without a token, 403 for the other type's key, 400 for a bad mode, and the cap (cap answers the file, cap + 1 answers 422). Evidence: `apps/api/src/test/item/issuance/import/import.template.test.ts` (401, 403, 403 cross-type, 400, cap and cap + 1 → 422). CSV escaping is server side.
- V2: Disposition: verified, no change. The server hides supplier cells from a user without supplier read (purchase BR8, `apps/api/src/modules/application/item/shared/item-report.shared.ts`). The FE sends supplier keys with the visible Supplier column; the server controls the data.
- V3: Disposition: verified. `apps/api/src/test/item/item-report.test.ts` shows the request validator answers 422 (not 400) for a key outside the enum, including `description`. `api.md` records this.
- V4: Disposition: verified. The report routes use the keys of `api.md`. The same 422 note applies. Evidence: the same backend test file.
- V5: Disposition: verified, routes unchanged. The issuance PUT keeps absolute values and needs `write`; the entry GET needs `write`.

## Checked, no issue

- Print path: escaping at the single sink; boolean mapping before the sink.
- Download names: constants only.
- Catat save: absolute values; resend keeps the body; single flight; read-only while busy.
- URL keys: validated by value; panel keys dropped as a pair; no personal data.
- Authority: no owner, role, status, or total sent; totals are display only.
- Error text: fixed toasts for the template; backend text for reports; no stack.
- Storage and env: none added.
- Dependencies: none changed.
- Route guards: the template uses the `import` key; the report and Catat gates match `ui.md`.

Status: PASS
