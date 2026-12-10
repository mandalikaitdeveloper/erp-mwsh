# Frontend Security Review — qc-arrival-single-form (fe track)

Scope: apps/web/src/features/purchase/tracking, apps/web/src/features/qc/incoming (apps/web/src/app/(application)/purchase/tracking unchanged)
Findings: 4 found, 0 open. Severity count: High 0, Medium 0, Low 4. Fixed: F1, F2. Doc changes: F3, F4.
Skill: frontend-security-review
Date: 2026-12-11
Diff: `git diff 392e64820..HEAD -- apps/web/` (HEAD = 719e1fd14 + this record; contract follow-up bf95f632b merged)
Outcome: checkpoint (findings are proposed, not fixed, in this launch)

## Entry points reviewed: 7

1. Shipment sheet save: `tracking-shipment-form-body.tsx` → `useFormTrackingShipment` → `trackingService.createShipment` / `updateShipment` →
   `POST` / `PATCH /api/app/purchase/tracking/:poSlug/shipments[/:shipmentSlug]` (multipart), `purchase:tracking:write`
   (+ `qc:incoming:create` + PO category `receive` when documents go along). Backend: verify after merge.
2. Stored document delete: `tracking-shipment-documents.tsx` → `useActionTrackingDocumentDelete` → `useAttachmentDelete` →
   `DELETE /api/app/qc/attachment/INCOMING/:incomingSlug/:attachmentSlug`, `qc:incoming:create`. Backend: verify after merge.
3. Keterangan: `tracking-remark-dialog.tsx` → `useFormTrackingRemark` → `PATCH /api/app/purchase/tracking/:poSlug/remark`, `purchase:tracking:write`.
4. Tracking list columns ETA, ATA, Keterangan: `tracking-list.tsx` → `GET /api/app/purchase/tracking`, `purchase:tracking:read`.
5. Shipment card steps and note: `tracking-shipment-card.tsx` → `GET .../shipments`.
6. QC incoming list and detail (status, ETA, hint, cancel gate): `incoming-list-table.tsx`, `incoming-detail.tsx`, `incoming-shipment-hint.tsx`.
7. `Terima Fisik` dialog (stored documents): `incoming-receive-dialog.tsx` → `POST /api/app/qc/incoming/:slug/receive` (unchanged), `qc:incoming:receive`.

## Findings

No finding at must-fix security level. Four conformance findings (all 🟡 low; none is an authorization, token, XSS, or integrity bypass).

1. **apps/web/src/features/purchase/tracking/components/tracking-list.tsx:65 — raw `<button>` in the Keterangan cell (DS-N02, FU01, FF08)** · 🟡 low
   Evidence: `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` exits 1 with this one hit.
   Risk: a style and a11y rule break; the `frontend-verify` gate is red on this grep until it is fixed.
   Proposed fix: inside `PopoverTrigger asChild` use the shadcn `Button` (`variant="link"` or `ghost`, `size="sm"`) with the same `aria-label`, `max-w-56 truncate`.
   Disposition: accepted. Fixed in 1cfb2f068: shadcn `Button` (`variant="link"`, `size="sm"`) inside `PopoverTrigger asChild`; `verify-greps.ts --include-ui` exits 0.
2. **apps/web/src/features/purchase/tracking/components/tracking-shipment-documents.tsx:118 — delete gated by both document keys, the matrix names one (FS01)** · 🟡 low
   Evidence: `canDelete={canSend && !locked && deleting.ready}`; `canSend` = `qc:incoming:create` + PO category `receive` (`tracking-access.ts:51-53`).
   ui.md → Permission matrix: "Delete a stored document before receive (`qc:incoming:create`)". A user with the create key and no category receive key sees no delete control.
   Risk: UX only and over-restrictive (the API stays the authority; no bypass). Purchasing roles that hold both keys are not affected.
   Proposed fix: add `canDelete: has(PERMISSIONS.qc.incomingCreate)` to `useTrackingDocumentAccess` and pass it to `StoredDocuments`. Before the change, check the backend delete route for a category read key (incoming-detail.tsx:79 says every attachment write also needs it) and align the matrix text with it.
   Disposition: accepted with a corrected fix. Fixed in 1cfb2f068: the backend delete checks `qc:incoming:create` plus the PO category read key (attachment.service.ts:78-82, attachment.route.ts:25), so `useTrackingDocumentAccess` returns `canDelete` = both keys, not the receive key. New UI test "F2" (create key + category read, no receive key, sees the delete; no category read, no delete): RED before, GREEN after.
3. **apps/web/src/components/ui/dialog/dialog.confirm.tsx:87 — busy label is fixed `Memproses...`, ui.md → States says `Menghapus...`** · 🟡 low
   Evidence: `ConfirmDialog` takes no busy label; the delete dialog (`tracking-document-delete-dialog.tsx:33-40`) cannot set one. The test `tracking-shipment-documents.test.tsx` asserts `Memproses...`.
   Risk: wording mismatch only.
   Proposed fix: either add an optional `pendingLabel` prop to the shared `ConfirmDialog` (outside the FE track write scope: needs ARC or a shared-component task) and pass `Menghapus...`, or change ui.md → States to `Memproses...`.
   Disposition: accepted as a doc change. The orchestrator amends ui.md → States to `Memproses...`. No code change.
4. **docs/modules/purchase/shipment-arrival/ui.md → States, row `Dokumen tersimpan (sheet)` — loading and error cells have no component** · 🟡 low
   Evidence: the stored documents come in the shipment response (`saved.documents`), so the sheet has no own load state and shows no "Dokumen gagal dimuat. Coba lagi." (no match in `tracking-shipment-documents.tsx`).
   Risk: doc and code disagree (L230); the shipment sheet's own refresh-failed notice (`TrackingRefreshNotice`, form-body.tsx:302) covers the failure.
   Proposed fix: ARC amends ui.md States to say the sheet uses the shipment error and refresh notices.
   Disposition: accepted as a doc change. The documents come with the shipment DTO, so the row has no own loading or error state. The orchestrator amends ui.md. No code change.

## Checked, no issue

- Authorization (FS01): route guard `requireTrackingAccess` unchanged (`app/(application)/purchase/tracking/route.tsx:7`). Every new write control is gated by `useTrackingWriteAccess` and `<Can perm={TRACKING_WRITE}>` (form-body.tsx:376, remark-dialog.tsx:162, outcome.tsx:65, detail.tsx:116). Keys come from `PERMISSIONS`. No new inline super-admin logic. No sidebar change.
- Tokens and session (FS02, FA07): no Web Storage, no token in a URL or log; no server-side store write added.
- Transport (FS07, FS08, FD03, FA02): every call is in `tracking.service.ts` through `apiFetch`; shipment writes use `formData` and `throwOnUnknownOutcome`. No new `fetch`.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or print builder added. Remark text, notes, file names render as React text. Preview address `previewAddress` allows `https:` and `http:` only on an http page (documents.tsx:36-46) with `rel="noopener noreferrer"`.
- Redirects (FS04): the new links (`/qc/incoming/$slug`, `/purchase/tracking/$poSlug`) use route params from the API response, no user-typed `next`.
- Errors (FS06): server message or generic Indonesian text; no stack, no `console.*` added.
- Client trust and integrity (FF05, FS09, FS10, FS11, FS12, FD09): the shipment, remark, and production commands get `idempotency_key` from the command layer (`use.tracking.ts:222-313`), one per payload and file set, reused while the outcome is uncertain (resend sends the same files and key). No owner, status, or total goes to the API. The delete sends `expected_version` from the shipment response (`qc_incoming.version`, T-fix 719e1fd14) and the server checks it. No personal data in URLs.
- Uploads (FS09): the file input is the shared `ArrivalFileAreaField` (hidden input + shadcn `Button`); size, type, and count limits show in the UI and are enforced by the backend. The client file name is never a path or key.
- Env (FS05): no `VITE_*` added. Dependencies: no package change.

## Coverage (owasp.md)

Access control: UI layers present, API is the authority (verify after merge) · Injection n/a (React text, no HTML, no raw SQL) ·
Idempotency: one key per payload and file set, kept while uncertain (FS10, FS12); delete goes through `useQCMutation` ·
Race conditions: stale revision and stale version handled (409 `STALE_VERSION`, shipment `isStale`, remark `stale`) ·
N+1 / HTTP N+1: none (no API call per row; the delete no longer reads the incoming detail) · Sensitive data: none added.

## L230 table: ui.md `Elements` rows and permission matrix lines

| ui.md row or line | Component (file:line) | Result |
|---|---|---|
| Shipment sheet · Pengiriman group | form-body.tsx:320-332 (Metode, Referensi, Tanggal Kirim, ETA; dates `disabled={received}`) | PASS |
| Shipment sheet · Item table | tracking-shipment-items.tsx:33-81 (qty, `shippable_qty`, per-item destination only with a paired FG) | PASS |
| Shipment sheet · Dokumen area (new files) | documents.tsx:124-145 (`Jenis` select, size, remove; `!canSend` message at :121) | PASS |
| Shipment sheet · Dokumen tersimpan | documents.tsx:62-97, :118 (delete hidden on the last SJ/Packing List file and when locked) | PASS with finding 2 (gate) and finding 3 (busy label) |
| Shipment sheet · Nomor SJ, Tanggal SJ | documents.tsx:159-160 | PASS |
| Shipment sheet · Gudang tujuan | documents.tsx:162-175 (RM options only; lookup enabled only with `canSend && writable`, form-body.tsx:103) | PASS |
| Shipment sheet · Catatan | form-body.tsx:156, :358-363 (required on existing-date change or correction) | PASS |
| Shipment sheet · Hint under Dokumen | documents.tsx:148-155 (hint before the incoming; code, "Dalam Perjalanan", link only with `qc:incoming:read`) | PASS |
| Shipment sheet · Locked state | form-body.tsx:98-100, :316 (`RECEIVED_NOTE`), :354 | PASS |
| Shipment sheet · Field errors | form-body.tsx:183 (`applyTrackingApiError` maps 422 details; files to the Dokumen area) | PASS |
| Shipment sheet · Toast after save | tracking-shipment-outcome.tsx:11-14 | PASS |
| No-access message | documents.tsx:21, :121 | PASS |
| Object page · Section Keterangan | tracking-remark-section.tsx:13-27; tracking-detail.tsx:146 | PASS |
| Object page · Ubah Keterangan | remark-section.tsx:26 via `canEdit={writable}` (detail.tsx:146) | PASS |
| Object page · Shipment card steps | shipment-card.tsx:33-38 | PASS |
| Object page · Shipment card dates and pill | shipment-card.tsx:25, :63-65 | PASS |
| Object page · Shipment card note | shipment-card.tsx:70 | PASS |
| Object page · Shipment card action | shipment-card.tsx:91 (`Ubah` or `Lihat`; no `Tandai Tiba`) | PASS |
| Object page · History timeline | tracking-change.ts (remark and date changes) | PASS |
| Keterangan dialog · Keterangan, Catatan koreksi, Conflict | remark-dialog.tsx:144-155, :133-141 | PASS |
| List · ETA, ATA columns | tracking-list.tsx (`eta`, `ata` columns) | PASS |
| List · Keterangan column and popover | tracking-list.tsx:61-72 | PASS with finding 1 (raw `<button>`) |
| QC list · status, ETA column, overdue pill | incoming-list-table.tsx:67-94; incoming-status.ts:12-17 | PASS |
| QC detail · no `Batal` with a shipment | incoming-detail.tsx:76; use.incoming.ts:216-221 | PASS |
| QC detail · hint with link | incoming-detail.tsx:167; incoming-shipment-hint.tsx:16-25 (link needs `purchase:tracking:read`) | PASS |
| `Terima Fisik` · Dokumen tersimpan (all active) | incoming-receive-dialog.tsx (`storedDocuments`, document type label) | PASS |
| `Terima Fisik` · SJ fields, received date | incoming-receive-dialog.tsx:31-80 (unchanged rules) | PASS |
| Matrix · Shipment save without documents | `useTrackingWriteAccess` (tracking-access.ts:41-44) | PASS |
| Matrix · Shipment save with documents | `useTrackingDocumentAccess` (tracking-access.ts:51-54) | PASS |
| Matrix · Delete a stored document before receive | documents.tsx:118 | Gap: finding 2 |
| Matrix · Edit Keterangan | detail.tsx:146, remark-dialog.tsx:162 | PASS |
| Matrix · Read tracking list and detail | route.tsx:7 | PASS |
| Matrix · `Terima Fisik` | incoming-detail.tsx:75 (`qc:incoming:receive` + category) | PASS |
| Matrix · QC `Batal` with a shipment denied | incoming-detail.tsx:76 | PASS |
| Matrix · `Tandai Tiba` removed | no match in `apps/web/src` (arrival sheet deleted) | PASS |
| States · Section Keterangan empty | remark-section.tsx:18 | PASS |
| States · Keterangan dialog busy | remark-dialog.tsx:163 (`Menyimpan...`, close blocked :107) | PASS |
| States · Dokumen tersimpan loading and error | none | Gap: finding 4 |
| States · delete busy `Menghapus...` | dialog.confirm.tsx:87 (`Memproses...`) | Gap: finding 3 |
| States · Shipment sheet busy | form-body.tsx:376 (`Menyimpan...`) | PASS |

Remediation: findings 1 and 2 fixed in 1cfb2f068; findings 3 and 4 are doc changes by the orchestrator.
Re-review: HEAD 8d59e49df (merged branch): `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` → exit 0 (see the commit that records this line). Earlier at 1cfb2f068: `apps/web gate`, `test:ui`, `verify-greps.ts --include-ui`, `check:parity` all exit 0.
Status: PASS
