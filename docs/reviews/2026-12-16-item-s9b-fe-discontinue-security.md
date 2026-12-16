# Frontend security review — item S9b Forecast Discontinue on items (fe-discontinue track)

Scope: apps/web/src/features/forecast/discontinue, apps/web/src/app/(application)/forecast/discontinue.tsx (diff `fb1918047..HEAD`, tasks T11 `477f5f472` and T12 `fefb92341`)
Skill: frontend-security-review
Findings: none open. Two notes without a code finding: (1) `bun run check:audit` exits 1 on 10 advisories (1 critical, 4 high) in `cross-spawn`, `unzipper`, and `ws`; this track changes no `package.json` or lock file, so the advisories exist before the change. (2) The plan task T13 names the file `-fe-security.md`; the track ownership names this file, so this file is the evidence of the track.
Remediation: none needed
Re-review: web `test:logic` over `src/test/forecast/discontinue` and `forecast-list-loaders.test.ts` 113 pass; `test:ui` over `src/test/forecast/discontinue` and `src/test/forecast/rm/note/components` 79 pass; `check:conventions` 0 errors; `check:arch` 13 pass; `check:parity` 0 errors; typecheck shows no error in the files of this track (the open errors are in `apps/web/src/features/prodev` and `apps/web/src/test/prodev`, the S9a track); greps for `dangerouslySetInnerHTML`, `localStorage`, `sessionStorage`, `window.location`, `import.meta.env`, `eval(`, `new Function`, and `innerHTML` in the feature folder return no hit; the orchestrator runs `bun run check:security` on the committed head
Re-review: code review round 1 fix (fd1 F1, fd2 F1, loss-dialog dash). The Work Order save now runs through the outcome layer (`useCommandOutcome` with an attempt slot, `throwOnUnknownOutcome` and `isCurrent` in the service): a lost answer keeps the key and the payload, the dialog shows "Status penyimpanan belum pasti" and sends only "Kirim Ulang" with the same pair, "Batal" asks before it closes, and a confirmed failure or a new dialog open gets a new key (FS10, FS12). The save dialog keeps the period of the open. The loss dialog keeps the period of the click for its query and title (FD09). Web `test:logic` over `src/test/forecast/discontinue` and `forecast-list-loaders.test.ts` 113 pass; `test:ui` over `src/test/forecast/discontinue` and `src/test/forecast/rm/note/components` 86 pass; `check:conventions` 0 errors; `verify-greps --include-ui` no hit; typecheck shows no error outside `apps/web/src/features/prodev` and `apps/web/src/test/prodev` (S9a track)
Status: PASS

## Entry points reviewed: 9

| Entry point | Hook → service → backend route | Key |
|---|---|---|
| FG tab list | `useDiscontinueFg` → `listFg` → `GET /forecast/discontinue/fg` | `forecast:rm:read` |
| Loss dialog | `useDiscontinueLoss` → `loss` → `GET /fg/:fg_item_id/loss` | `forecast:rm:read` |
| Anchor save | `useFormDiscontinueAnchor` → `saveAnchor` → `PUT /anchors` | `forecast:rm:adjust` |
| Anchor reset | `useActionDiscontinueAnchorReset` → `resetAnchor` → `DELETE /anchors/:fg_item_id` | `forecast:rm:adjust` |
| Material tab list | `useDiscontinueMaterials` → `listMaterials` → `GET /materials` | `forecast:rm:read` |
| Work Order save | `useActionDiscontinueWorkOrderSave` → `saveWorkOrders` → `POST /materials/work-orders` | `forecast:rm:workorder-write` |
| CSV | `useActionDiscontinueMaterialReport` → `exportMaterialReportCsv` → `POST /materials/report/csv` | `forecast:rm:read` |
| Print | `useActionDiscontinueMaterialPrint` → `listMaterials` + sign-off view → client print host | `forecast:rm:read` |
| Note cell | `RmNoteCell` (existing) → `PUT /forecast/rm/notes/:item_id`, `GET …/history` | edit `forecast:rm:adjust`, history `forecast:rm:read` |

The route files of the backend track merge later: every key above comes from `docs/modules/forecast/discontinue-items/api.md` and the plan. Mark: verify after merge.

## Checklist

| Area | Result |
|---|---|
| Authorization (FS01) | Route `beforeLoad` uses `requirePermission(PERMISSIONS.forecastRm.read)`; the sidebar entry has `perm: PERMISSIONS.forecastRm.read`; anchor controls sit in `<Can perm={forecastRm.adjust}>`; "Simpan Work Order" in `<Can perm={forecastRm.workOrderWrite}>`; CSV and print in `<Can perm={forecastRm.read}>`; the note edit control sits in `<Can perm={forecastRm.adjust}>` inside `RmNoteCell`. Every key comes from `PERMISSIONS`. UX only: the backend `requirePerm` decides. No new key, no super-admin logic |
| Tokens and session (FS02) | The track touches no token, no Web Storage, and no jotai store write on the server |
| Transport (FS07, FS08) | Every call goes through `apiFetch` or `apiFetchBlob` in `discontinue.service.ts`. No new `fetch`. The path ids go through `encodeURIComponent`, tested with a reserved-character id |
| Env (FS05) | No `import.meta.env` and no `VITE_*` use |
| Rendering (FS03) | No `dangerouslySetInnerHTML`. The print builder gives every cell and the sign-off boxes to `renderSignedTablePrintHtml`, which uses `escapeHtml`; a test prints `<img onerror>` and `<b>` in the item name and SKU and sees them escaped |
| Redirects (FS04) | The track adds no `next` value and no `navigate` with user input |
| Errors (FS06) | The error toast shows `ApiClientError.message` or a fixed Indonesian text; the print hook shows a fixed text for any other error |
| Integrity (FF05, FS09–FS12) | The anchor body holds `fg_item_id`, `anchor_item_id`, quantity, month, year; no status, owner, or total. The Work Order body is `{ month, year, idempotency_key }` (exact call list tested): one key per dialog open, a new key after success, the same key and payload on a resend after a lost answer, a refused changed payload while uncertain (FS12); the server computes the rows. The CSV `selected_ids` are item UUIDs. No personal data in a URL or a query key |
| Destructive action (FF08) | The anchor reset uses `ConfirmDialog` and the action hook; the dialog names the period of the click |
| Uploads and downloads | The CSV comes from the backend as a `Blob` (`apiFetchBlob`); no browser CSV |
| Dependencies | No new package. `check:audit` result in Findings (note 1) |

## Elements and permission matrix (L230)

Source: `docs/modules/forecast/discontinue-items/ui.md`. Paths are under `apps/web/src/`; T = `test/forecast/discontinue/`.

| # | Element or matrix line | Component | Test or visual | Result |
|---|---|---|---|---|
| 1 | FG tab row: `sku`, `name`, anchor name, quantity with its stock unit | features/forecast/discontinue/components/fg-columns.tsx | T/components/fg-tab.test.tsx: "AC16: shows the headers SKU, NAMA, MATERIAL ANCHOR, and the quantity with its stock unit" | PASS |
| 2 | Anchor dialog combobox: SKU, name, unit; quantity unit suffix | components/anchor-dialog.tsx | T/components/anchor-dialog.test.tsx: "lists each recipe material by SKU, name, and unit in the combobox"; "shows the stock unit of the anchor material as the quantity suffix" | PASS |
| 3 | Anchor save sends `fg_item_id`, `anchor_item_id`, quantity, month, year | anchor-form.schema.ts, anchor-dialog.tsx | T/anchor-form.schema.test.ts: "builds the wire body of fg_item_id, …"; T/discontinue.service.test.ts: "saves an anchor with PUT and the request body of item ids"; anchor-dialog.test.tsx: "starts from the saved anchor and sends …" | PASS |
| 4 | Anchor reset calls `DELETE /anchors/:fg_item_id` | components/fg-columns.tsx, fg-tab.tsx | T/discontinue.service.test.ts: "resets an anchor with DELETE …"; fg-tab.test.tsx: "resets the anchor of that FG item and period after the confirm dialog (DELETE /anchors/:fg_item_id)" | PASS |
| 5 | Loss dialog: SKU, Nama, Satuan, Stok, Open PO; no "Di QC" | components/loss-dialog.tsx | T/components/loss-dialog.test.tsx: "shows the columns SKU, Nama, Satuan, Stok, Open PO, Kebutuhan and no Di QC column" | PASS |
| 6 | Material tab: SKU, NAMA with the [FG or RM] badge; no "Di QC"; sort keys `sku`, `name`, `total_need`, `recommendation` | components/material-columns.tsx | T/components/material-tab.test.tsx: "AC16: shows the headers SKU and NAMA with the [FG or RM] badge and no Di QC column"; "sorts by the sku, name, total_need, and recommendation keys"; T/discontinue-search.test.ts sort-key cases | PASS |
| 7 | Note cell: edit and history for `forecast:rm:adjust`, history for `forecast:rm:read` (AC14) | components/material-columns.tsx → `RmNoteCell` | material-tab.test.tsx: "AC14: shows the stored note with its edit and history controls …"; "AC14: opens the item note edit dialog and the history dialog from the row"; "AC14: shows a dash and an add control …"; the `rm-note-*` tests stay green (79 pass in the run) | PASS |
| 8 | "Simpan Work Order" sends `{ month, year, idempotency_key }`; `skipped[]` by SKU with "Periode material sudah difinalisasi" | components/work-order-save-dialog.tsx, use.discontinue-material.ts | T/use.discontinue-material.test.tsx: "sends a UUID idempotency_key with the period" (exact call); work-order-save-dialog.test.tsx: "AC11: lists the counts and each skipped material by SKU with its reason" | PASS |
| 9 | CSV sends item UUID `selected_ids`; columns `sku`, `name`, no `in_qc` | use.discontinue-material.ts, discontinue-state.ts | use.discontinue-material.test.tsx: "sends the selected item UUIDs only for SELECTED"; discontinue-search.test.ts: "maps the Work Order column … and the removed in_qc key"; material-tab.test.tsx: "sends the item UUIDs of the selected rows to the CSV (selected_ids)" | PASS |
| 10 | Print: headers SKU and Nama, no "Di QC" | discontinue-print.ts | T/discontinue-print.test.ts: "AC16: prints the headers SKU and Nama, … and no Di QC column"; "escapes an item name and an item SKU" | PASS |
| 11 | Matrix: read only, no anchor, Work Order, or sign action | fg-columns.tsx, material-tab.tsx | fg-tab.test.tsx: "hides the anchor and reset buttons from a user without forecast:rm:adjust"; material-tab.test.tsx: "read only: no Work Order save and no note edit control …" | PASS |
| 12 | Matrix: `forecast:rm:adjust` gives anchor and note edit | fg-columns.tsx, rm-note-cell.tsx | fg-tab.test.tsx: "shows the anchor and reset buttons to a user with forecast:rm:adjust"; material-tab.test.tsx: "forecast:rm:adjust: the note cell shows the edit control beside the history control" | PASS |
| 13 | Matrix: `forecast:rm:workorder-write` gives "Simpan Work Order" | material-tab.tsx | material-tab.test.tsx: "forecast:rm:workorder-write: shows Simpan Work Order and no note edit control"; "shows the Work Order save button to a user with …" | PASS |
| 14 | Matrix: `forecast:rm:finalize` gives the PPIC sign; candidate-approve key gives "Diketahui" | components/material-sign-off.tsx (unchanged), sign-off hooks | T/components/material-sign-off.test.tsx (unchanged, 79 pass); the finalize case of the tab: material-tab.test.tsx "forecast:rm:finalize: shows no Work Order save …" | PASS |
| 15 | Visual: `/forecast/discontinue` both tabs, anchor dialog, loss dialog, print | – | Browser verification: skipped — not requested (FQ06). The joint QA live run covers it | PASS (visual pending) |

## Coverage (owasp.md)

- Idempotency: found: the Work Order save sends one `idempotency_key` per dialog open and keeps it with its payload while the outcome is uncertain (exact call list tested); the anchor save and reset are upserts and a hard delete on the server (not an S11 write)
- Race conditions: not found: the track adds no client state that races; the CSV and print hooks hold a busy ref against a second click; the backend owns the locks
- N+1: not found: no API call in a loop or per row; the print hook loads the page and the sign-off view in one `Promise.all`
- A01 Access control / API1 / API5 / API7: found: three UI layers match the keys of `api.md`; UI is UX only, route files verify after merge
- A02 Misconfiguration / API8: n/a: no env or header change
- A03 Supply chain: not found in this change: no dependency change; `check:audit` exit 1 comes from existing advisories (Findings, note 1)
- A04 Cryptography: n/a: no token or key code
- A05 Injection: not found: no HTML rendering; print values escaped (test with markup); path ids encoded
- A06 Insecure design / API6: found: the server computes every Work Order row; the client sends only the period
Re-review: code review round 2 fix (fd3 F1, fd1 F1). The page `ForecastDiscontinue` now owns the Work Order save attempt slot and passes it to the material tab and the save dialog, so an unmounted dialog cannot lose a running send or an uncertain attempt, and a tab that mounts over a held attempt reopens the dialog with the same key and payload (FS10, FS12). No close and no confirm is offered while a send runs. The confirmed close calls `save.discard()` first, as the other outcome-layer users do (`approve-dialog`, `record-payment-dialog`), and the dialog stays open when the discard fails. Web `test:logic` over `src/test/forecast/discontinue` and `forecast-list-loaders.test.ts` 114 pass; `test:ui` over `src/test/forecast/discontinue` and `src/test/forecast/rm/note/components` 90 pass; `check:conventions` 0 errors; `verify-greps --include-ui` no hit; typecheck shows no error outside `apps/web/src/features/prodev` and `apps/web/src/test/prodev` (S9a track)
Re-review: code review round 3 fix (fd1 F1, fd3 F1). The material tab opens the save dialog whenever the page-owned slot holds an attempt, on mount or after a later slot change, and keeps it open after the attempt clears so a result stays visible; the new page test `discontinue-page.test.tsx` holds an uncertain attempt, switches to the FG tab and back, and checks the dialog and the resend use the same key and payload (FS12). Web `test:logic` 114 pass; `test:ui` over `src/test/forecast/discontinue` and `src/test/forecast/rm/note/components` 92 pass; `check:conventions` 0 errors; `verify-greps --include-ui` no hit; typecheck shows no error outside the S9a prodev paths
Re-review: code review round 4 fix (fd3 F1, fd1 F1). The material tab no longer sets state during render: the dialog is open when the user opened it or when the page-owned slot holds an attempt, and an effect latches the open state so a result stays visible after a commit releases the attempt. The duplicate comment is removed. The attempt slot, key, and payload flow is unchanged (FS10, FS12). Web `test:logic` 114 pass; `test:ui` 92 pass; `check:conventions` 0 errors; `verify-greps --include-ui` no hit; typecheck shows no error outside the S9a prodev paths
Re-review: code review round 5 fix (fd3 F1, FT05). The effect that copied the held-attempt state into `saveOpen` is removed: the dialog is open when `saveOpen` is set or the slot holds an attempt, derived in render. The save dialog calls a new `onSendStart` prop when a send or a resend starts, and the tab sets `saveOpen` there, so a result stays visible after a commit clears the slot. The attempt slot, key, and payload flow is unchanged (FS10, FS12). Web `test:logic` 114 pass; `test:ui` 93 pass (one new test: held attempt, Kirim Ulang, slot clears, result stays until Tutup); `check:conventions` 0 errors; `verify-greps --include-ui` no hit; typecheck shows no error outside the S9a prodev paths
- A07 Authentication / API2: n/a: no auth code
- A08 Data integrity: found: no status, owner, or total goes to the API as an authority
- A09 Logging and alerting: n/a: no `console.*` in the feature
- A10 Exceptional conditions: found: errors show backend text or a fixed Indonesian text; the 400 anchor detail maps onto the quantity field
- API3 Object properties: found: request bodies are built from the shared strict schemas; the converter sends only the named fields
- API4 Resource consumption: found: the CSV request holds no page or take (strict schema); the backend owns the export cap (AB4)
- API9 Inventory: n/a: no new endpoint on the web side
- API10 Third-party APIs: n/a: none
