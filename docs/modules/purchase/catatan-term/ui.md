# Purchase — "Catatan" wording (UI delta)

Status: implemented (`docs/plans/2026-11-23-purchase-catatan-term.md`)
Requirements: [README](README.md) BR1–BR8, AC1–AC12. Text only: no screen, flow, element, action, endpoint, or
permission changes, so this delta has no Screen flow, wireframe, or permission matrix (`module-documentation` →
only the files the change needs).

Rule for every row: replace "Alasan" with "Catatan" and keep the rest of the text (BR1). A submit checklist row and the field it points to keep the same name on purpose (`po-incomplete.ts:33-34` names the field of `po-line-editor.tsx:354,364`); BR2 covers two different texts that would share one label. Title Case labels move to
sentence case (`docs/DESIGN.md` → DS-W). On a screen with another "Catatan", the label keeps its context (BR2).

## Screens and texts

| Screen (file) | Current text | New text | AC |
|---|---|---|---|
| Batalkan PO (`po/components/actions/cancel-dialog.tsx`) | label "Alasan"; placeholder "Alasan pembatalan..."; message "Alasan wajib diisi" | "Catatan pembatalan"; "Catatan pembatalan..."; "Catatan pembatalan wajib diisi" | AC1 |
| Amend PO (`po/components/actions/amend-drawer.tsx`) | label "Alasan perubahan*", aria "Alasan Perubahan"; message "Alasan amend wajib diisi" | "Catatan perubahan*", aria "Catatan perubahan"; "Catatan amend wajib diisi" | AC3 |
| Minta koreksi (`po/components/actions/request-correction-dialog.tsx`) | label "Alasan umum *" (beside the per-item "Catatan (opsional)") | "Catatan umum *" | BR2 |
| Koreksi PO list and messages (`po/po-corrections.ts`, `po/components/po-corrections-table.tsx`) | "Alasan umum wajib diisi"; header "Alasan umum" | "Catatan umum wajib diisi"; "Catatan umum" | BR1 |
| Batal bayar termin (`po/components/actions/unpay-term-dialog.tsx`) | "Alasan pembatalan disimpan pada riwayat PO."; label "Alasan pembatalan pembayaran" | "Catatan pembatalan disimpan pada riwayat PO."; "Catatan pembatalan pembayaran" | BR1 |
| Hapus dokumen termin (`po/components/term-documents/term-document-delete-dialog.tsx`) | label "Alasan hapus" | "Catatan hapus" | BR1 |
| Baris PO in the editor (`po/components/form/po-line-editor.tsx`; the PO header keeps "Catatan") | labels "Alasan Kuantitas Manual", "Alasan qty beda WO", "Alasan Override Harga", "Alasan Override"; placeholders "Alasan kebutuhan kuantitas manual...", "Alasan qty PO berbeda dari sisa kuantitas Work Order...", "Alasan perubahan harga...", "Alasan perbedaan harga atau mata uang..." | "Catatan kuantitas manual", "Catatan qty beda WO", "Catatan override harga", "Catatan override"; "Catatan kebutuhan kuantitas manual...", "Catatan qty PO berbeda dari sisa kuantitas Work Order...", "Catatan perubahan harga...", "Catatan perbedaan harga atau mata uang..." | AC5 |
| Submit checklist and messages (`po/po-incomplete.ts`) | "Alasan qty beda WO", "Alasan override harga", "… wajib diisi" | "Catatan qty beda WO", "Catatan override harga", "… wajib diisi" | BR1 |
| Draft diff (`po/components/form/po-draft-diff.ts`) | "Alasan qty", "Alasan harga", "Alasan qty: …", "Alasan harga: …" | "Catatan qty", "Catatan harga", "Catatan qty: …", "Catatan harga: …" | BR1 |
| PO lines table (`po/components/po-lines-table.tsx`; shows `manual_reason`) | "Alasan: …" | "Catatan qty: …" | BR1 |
| Print PO (`po/components/po-print.ts`; prints `manual_reason` per line, and already prints the PO notes as "Catatan" at `po-print.ts:55`) | "Alasan: …" | "Catatan qty: …" | AC7 |
| Approval history (`po/components/po-approval-history.tsx`) | "Catatan / Alasan:" | "Catatan:" | BR1 |
| Approval policy settings (`po/settings/components/approval-policy-page.tsx`) | label "Alasan perubahan" | "Catatan perubahan" | BR1 |
| Draf terhapus (`po/components/po-deletion-audit-page.tsx`) | card title "Catatan penghapusan"; column "Alasan penghapusan"; detail "Alasan: …" | card title "Riwayat penghapusan"; column "Catatan penghapusan"; detail "Catatan: …" | AC6 |
| Tindak lanjut reject list (`po/components/po-reject-followups.tsx`) | column "Alasan QC" | "Catatan QC" | AC8 |
| Tindak lanjut reject dialog (`po/components/po-reject-followup-dialog.tsx`) | label "Alasan" | "Catatan" | BR1 |
| Panel WO kandidat (`po/candidates/components/candidate-work-order-panel.tsx`) | "Alasan (opsional)" | "Catatan (opsional)" | BR1 |
| Pembatalan penerimaan (`po/receipt/components/reversal-dialog.tsx`) | label "Alasan pembatalan penerimaan"; placeholder "Alasan koreksi..."; message "Alasan pembatalan penerimaan wajib diisi" | "Catatan pembatalan penerimaan"; "Catatan koreksi..."; "Catatan pembatalan penerimaan wajib diisi" | BR1 |
| Tracking change history (`tracking/components/tracking-changes-section.tsx`) | column "Alasan" | "Catatan" | BR1 |
| Tracking shipment (`tracking/components/tracking-shipment-sheet.tsx`, `tracking-shipment-items.tsx`) | label "Alasan"; "Melebihi jumlah pesanan. Alasan wajib diisi." | "Catatan"; "Melebihi jumlah pesanan. Catatan wajib diisi." | BR1 |
| Tracking production (`tracking/components/tracking-production-dialog.tsx`; keeps "Catatan kendala supplier") | label "Alasan koreksi" | "Catatan koreksi" | BR2 |
| Tracking form messages (`tracking/tracking-form.schema.ts`) | "Alasan koreksi wajib diisi"; "Alasan wajib diisi" | "Catatan koreksi wajib diisi"; "Catatan wajib diisi" | BR1 |

## Server and contract messages shown on these screens

| Source | Current text | New text | AC |
|---|---|---|---|
| `apps/api/.../purchase/po/po.service.ts:1590` | "Alasan pembatalan wajib diisi" | "Catatan pembatalan wajib diisi" | AC2 |
| `apps/api/.../purchase/tracking/tracking.service.ts:446,489,681` | "Alasan wajib diisi untuk koreksi pelacakan PO yang sudah selesai" | "Catatan wajib diisi untuk koreksi pelacakan PO yang sudah selesai" | AC4 |
| `apps/api/.../purchase/tracking/tracking.service.ts:578` | "Alasan wajib diisi untuk kuantitas dikirim di atas kuantitas PO" | "Catatan wajib diisi untuk kuantitas dikirim di atas kuantitas PO" | AC4 |
| `packages/shared/src/purchase/po/amend/amend.schema.ts:46` | "Alasan amend wajib diisi" | "Catatan amend wajib diisi" | AC3 |
| `packages/shared/src/purchase/po/settings.schema.ts:16` | "Alasan perubahan wajib diisi" | "Catatan perubahan wajib diisi" | BR4 |
| `packages/shared/src/purchase/po/term-document/term-document.schema.ts:17` | "Alasan hapus wajib diisi" | "Catatan hapus wajib diisi" | BR4 |
| `packages/shared/src/purchase/po/reject-followup/reject-followup.schema.ts:22` | "Alasan wajib diisi" (twice: type error and `min(1)`); "Alasan maksimal 500 karakter" | "Catatan wajib diisi"; "Catatan maksimal 500 karakter" | BR4 |

## Lowercase texts (added after CODE review of the fe track: the first inventory searched "Alasan" case-sensitively)

| Source | Current text | New text | AC |
|---|---|---|---|
| `po/components/po-corrections-table.tsx:85` | "Tidak ada usulan per baris, hanya alasan umum." | "Tidak ada usulan per baris, hanya catatan umum." | BR1 |
| `po/components/actions/amend-drawer.tsx:151` (placeholder) | "Jelaskan alasan perubahan PO..." | "Jelaskan catatan perubahan PO..." | BR1 |
| `po/settings/components/approval-policy-page.tsx:141` | "… Tinjau pilihan dan alasan Anda, lalu tekan Terapkan lagi." | "… Tinjau pilihan dan catatan Anda, lalu tekan Terapkan lagi." | BR1 |
| `po/settings/components/approval-policy-page.tsx:154` (placeholder) | "Jelaskan alasan perubahan ini" | "Jelaskan catatan perubahan ini" | BR1 |
| `po/components/term-documents/term-document-delete-dialog.tsx:32` | "… disembunyikan dari termin; alasannya dicatat di riwayat PO." | "… disembunyikan dari termin; catatannya disimpan di riwayat PO." | BR1 |
| `tracking/components/tracking-production-dialog.tsx:238` (placeholder) | "PO sudah selesai. Jelaskan alasan koreksi" | "PO sudah selesai. Jelaskan catatan koreksi" | BR1 |
| `tracking/components/tracking-shipment-sheet.tsx:193`, `tracking/components/tracking-detail.tsx:85` | "PO sudah selesai. Perubahan membutuhkan alasan koreksi." | "PO sudah selesai. Perubahan membutuhkan catatan koreksi." | BR1 |
| `apps/api/.../purchase/internal/purchase-order.mapper.shared.ts:507,514,520,532,547,553` | "Timeline <TYPE> wajib memiliki alasan" | "Timeline <TYPE> wajib memiliki catatan" | BR4 |

## New contract messages (BR8)

| Source | Field | New messages (missing or empty / too long) | AC |
|---|---|---|---|
| `packages/shared/src/purchase/po/po.schema.ts:111` (PO line) | `manual_reason` (optional) | "Catatan qty beda WO tidak boleh kosong" / "Catatan qty beda WO maksimal 500 karakter" | BR8 |
| `po.schema.ts:115` (PO line) | `override_reason` (optional) | "Catatan override harga tidak boleh kosong" / "Catatan override harga maksimal 500 karakter" | BR8 |
| `po.schema.ts:182` (`RequestPurchaseOrderSchema`; the cancel route makes it required, `po.route.ts:78-82`) | `reason` | "Catatan pembatalan wajib diisi" / "Catatan pembatalan maksimal 500 karakter" | AC12 |
| `po.schema.ts:265` (`RequestPurchaseOrderDeleteSchema`) | `reason` (optional) | "Catatan penghapusan tidak boleh kosong" / "Catatan penghapusan maksimal 500 karakter" | BR8 |
| `po.schema.ts:318` (`RequestPurchaseOrderPaymentTermUnpaySchema`) | `reason` (required) | "Catatan pembatalan pembayaran wajib diisi" / "Catatan pembatalan pembayaran maksimal 500 karakter" | BR8 |

Unchanged on purpose: `packages/shared/src/purchase/po/compat-*/*.frozen.ts` (frozen copies), every field key, and
every screen outside Purchase (BR5, BR7).

## Module docs that quote the old text

`docs/modules/purchase/wo-single-approval/ui.md:90-93`, `wo-single-approval/README.md:170`,
`tracking/ui.md:68,98`, `flow-simplify/ui.md:114`, `receipt-flow/ui.md:102,118`: update the quoted labels to the
new text.
