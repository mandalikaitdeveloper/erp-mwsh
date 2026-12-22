# Frontend Security Review — QC automatic SJ number (fe track)

Scope: apps/web/src/features/qc, apps/web/src/features/purchase/tracking (25 source files changed from base `63743280d` to the track head; T12–T15 and the T14 notice fix `c9ea0c2e9`)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: on the track head `c9ea0c2e9`: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → exit 0 (check:conventions, check:arch with 4 files and 11 tests, tsc --noEmit, then 526 files and 5454 tests passed); `bun run --cwd apps/web test:ui src/test/qc src/test/purchase/tracking` → exit 0 (66 files, 1783 tests passed); `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0 ("no hit (6a-6i, 1589 added line(s))"). `bun run check:security` runs in orchestrator O7 after the commit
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
- A06 Insecure design / API6: not found — the browser sends no internal number, SJ number, or SJ date with "Tidak ada nomor SJ":
  `receiveSjFields` sends only the mark (`incoming-forms.ts`, AB32). The SJ date shown with the mark (`receiveAbsentSjDate`) is
  display only; the server sets it (BR65). The checkbox hides while the Incoming stores an SJ number (BR63), and the server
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
