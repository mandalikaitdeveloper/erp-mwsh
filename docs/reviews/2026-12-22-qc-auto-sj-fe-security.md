# Frontend Security Review — QC automatic SJ number (fe track)

Scope: apps/web/src/features/qc, apps/web/src/features/purchase/tracking, apps/web/src/components/ui/form/date-picker.tsx (29 source files changed from base `63743280d` to the track head; T12–T15, the T14 notice fix `c9ea0c2e9`, and the CODE review r1 fixes C2–C13 up to `cb33a7d68`)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: on the CODE review r2 fixes C14 and C15 over `867348324`: the error id of `DatePickerForm` comes from `React.useId` and the clear button of "Tanggal SJ asli" is 44 px on a phone; no new input, request, or permission path. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (check:conventions 0 error and 2 existing warnings, check:arch with 4 files and 11 tests, tsc --noEmit, then 526 files and 5454 tests passed); `bun run --cwd apps/web test:ui src/test/qc src/test/purchase src/test/components` → exit 0 (164 files, 2841 tests passed); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0 ("no hit (6a-6i, 1964 added line(s))"). `bun run check:security` runs in orchestrator O7 after the commit. Then on the merge of `origin/main` (`0369fc96a`) in `a26962638` and the tests in `14d5c1fb5`: the focus of the first field with an error (`use.focus-first-error.ts`) and the preview hold join the refusals of "Tidak ada nomor SJ"; the focus moves only inside the form, and no new input, request, or permission path comes in. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (0 error, 3 warnings: the existing two and F003 at 409 lines of `incoming-receive-dialog.tsx`; 526 files and 5456 tests passed); `bun run --cwd apps/web test:ui src/test/qc src/test/purchase/tracking` → exit 0 (68 files, 1813 tests passed). Then on the whole-branch CODE review r1 fix C1 over `cea6550cc`: when the last mark of "Nomor internal" goes, Terima Fisik clears the message of that field in the form; no new input, request, or permission path. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (0 error, 3 warnings: the existing two and F003 at 416 lines of `incoming-receive-dialog.tsx`; 526 files and 5456 tests passed); `bun run --cwd apps/web test:ui src/test/qc` → exit 0 (54 files, 1305 tests passed)
Status: PASS

## Frontend Security Review — QC automatic SJ number

Self-review of the FE position (team mode). The builder of T12–T15 reviewed its own code, so this review does not close the
CODE gate. The `be` track is not merged into this worktree. The route-side items below are "verify after merge" against
`docs/modules/qc/final-decision/api.md` → Goods without an SJ number.

Entry points reviewed: 4

- Terima Fisik (`incoming-receive-dialog.tsx`, `receive-documents.tsx`, `receive-item.tsx`, `internal-batch-number.tsx`) → `useIncomingReceive`
  (`use.incoming.ts`) → `incomingService.receive` (`incoming.service.ts`) → `POST /api/app/qc/incoming/:slug/receive`
  (`qc:incoming:receive` + PO category `read` and `receive`, BR46; no new key). Verify after merge.
- Nomor internal suggestion (`internal-batch-number.tsx`, `internal-batch-suggestion.ts`) → `incomingService.internalBatchSuggestion` →
  `GET /api/app/qc/incoming/:slug/internal-batch-suggestion` (same keys; read only, reserves nothing).
- Ubah Terima Fisik (`incoming-batch-part.tsx`, `incoming-batch-dialog.tsx`, `incoming-batch-fields.tsx`,
  `incoming-supplier-batch-form.schema.ts`) → `useIncomingSupplierBatch` (`use.incoming-supplier-batch.ts`) →
  `incomingService.updateSupplierBatches` → `PATCH /api/app/qc/incoming/:slug/supplier-batches` with the new optional `sj`
  (same keys as Terima Fisik, BR46, BR71). Verify after merge.
- Read-only displays of the mark "Nomor internal" (`incoming-detail.tsx`, `incoming-list-table.tsx`, `po-qc-coverage.tsx`,
  `qc-ui.tsx`, `issue-dialog.tsx`, `issue-detail.tsx`, `tracking-shipment-documents.tsx`, `tracking-shipment-form-body.tsx`,
  `prints/arrival-print.ts`, `prints/lot-document.ts`) → the existing reads; no new request.

No findings.

### Coverage (owasp.md)

- Idempotency: not found — the receive keeps one `idempotency_key` per dialog open through the existing dialog session, and an
  uncertain save keeps the key and the payload with `sj_number_absent` (`incoming-receive-dialog.tsx:120-126`, FS10, FS12). The
  replacement goes in the existing command of `useIncomingSupplierBatch`; the `sj` object is part of the kept command, so a resend
  sends the same key and body (`use.incoming-supplier-batch.ts:53-55`). A disabled button is not the guard; the server replay is.
  Recovery after CODE review r1: "Tutup" in the close question of an unknown result ends the attempt and its key (C1 rejected,
  DS-M07). A cancelled Incoming closes "Ubah Terima Fisik" at once; a sure refusal that answers a resend after that close is
  shown and released by the page part (`IncomingBatchRefusal`, `incoming-batch-part.tsx`, C2), so no stale "Periksa Akses" stays.
  A generic 422 is not a sure refusal and keeps the same key and body for "Kirim Ulang" (FS12).
  A restored PO Tracking attempt keeps its pending body for the resend only; the locked SJ number, date, and mark of a received
  shipment come from one shipment snapshot (`shipmentFormWithAttempt`, C3, BR67).
- Race conditions: not found — `expected_sj_number` is the number that the dialog showed. The server compares it under the
  Incoming lock (AB35). `STALE_VERSION`, and `QC_STATE_INVALID` after a marked receive, read the Incoming again
  (`incoming-receive-dialog.tsx:215`). `QC_INTERNAL_BATCH_TAKEN` puts a fresh suggestion in the field (AB33, BR59).
- N+1: not found — no API call per row or in a loop; the mark comes from `sj_number_internal` of the existing responses (FD06).
  The query and service tests assert exact call lists (FQ07).
- A01 Access control / API1 / API5 / API7: not found — no new route, guard, `<Can>`, sidebar entry, or permission key. "Ubah Terima
  Fisik" stays behind `useReceiveAllowed` (`incoming-batch-part.tsx:30`). The UI layers are UX only; `requirePerm` on both
  routes is verify after merge. Tenant isolation n/a.
- A02 Misconfiguration / API8: n/a — no config, header, CORS, or `VITE_*` change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token, cookie, or Web Storage access added (FS02).
- A05 Injection: not found — no `dangerouslySetInnerHTML`, `eval`, or `href`/`src` from data. The two print builders put the SJ
  number with its mark in a `PrintDocumentField` value; `renderDocumentPrintHtml` passes each value through `escapeHtml`
  (`apps/web/src/lib/utils/print-report.ts:421`, FS03, DS-P01).
- A06 Insecure design / API6: not found — with "Tidak ada nomor SJ" the browser sends `sj_number_absent: true` and
  `internal_batch_number`, and omits `sj_number` and `sj_date` (AB32, AC89). `receiveSjFields` gives only the mark
  (`incoming-forms.ts:193-198`); `incoming-receive-dialog.tsx:226` adds `internal_batch_number` apart from it. That number is
  a user-editable value (the suggestion can be changed), so the server must validate it as the internal number of this
  Incoming: format, length, and uniqueness under the Incoming lock (`QC_INTERNAL_BATCH_TAKEN`, BR57–BR59). Verify after merge.
  The SJ date shown with the mark (`receiveAbsentSjDate`) is display only; the server sets it (BR65). The checkbox hides while the Incoming stores an SJ number (BR63), and the server
  refusal is the boundary. The mark "Nomor internal" is read from the server field `sj_number_internal === true`, never derived
  in the browser (BR67).
- A07 Authentication / API2: not found — no auth flow, refresh, or 401/403/429 handling changed (FS07, FS08).
- A08 Data integrity: not found — the replacement form checks the number, the date, and "differs from the internal number" as
  UX only (`incoming-supplier-batch-form.schema.ts:69-90`, BR69); every refusal of the server maps to its field (FF05). A real SJ
  number shows as text and is not in the request body (AC98).
- A09 Logging and alerting: not found — no `console.*` added (FS06).
- A10 Exceptional conditions: not found — a save whose refresh fails shows "Perubahan Terima Fisik tersimpan. Data terbaru gagal
  dimuat." with "Muat Ulang", and never a failed save (FS12). Unknown errors show the existing generic messages.
- API3 Object properties: not found — the requests use the strict `@erp/shared` schemas (`QCSupplierBatchSjInputSchema`, the receive
  `sj_number_absent`); the web form `.extend()`s them without a local wire mirror (FS09).
- API4 Resource consumption: not found — the existing caps (`QC_COUNT_MAX_BOX_LINES`, the file limits) stay; the Surat Jalan file
  becomes optional only with the mark (BR66), and the Packing List stays required.
- API9 Inventory: n/a — no endpoint added or removed.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue

- Authorization: no new screen or key; the dialogs reuse the BR46 keys; route `requirePerm` is verify after merge (FS01).
- Tokens: no Web Storage, `document.cookie`, or server-side store writes (FS02).
- Integrity: no authority fields in requests; `idempotency_key` per dialog open and kept while uncertain; no personal data in URLs
  (FS09–FS12).
- Rendering: no `dangerouslySetInnerHTML`; the print builders escape every value (FS03).
- Uploads: the file inputs are unchanged; the SJ file area only drops its "Wajib" hint with the mark.
- Shared `DatePickerForm`: the change is additive (an error `id` and `aria-describedby` on the trigger, C6); the message is a
  React text node, so no markup reaches the DOM from it.
