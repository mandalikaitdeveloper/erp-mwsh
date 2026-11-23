# CODE review r1 — Purchase "Catatan" term, fe track

- Reviewed commit: 6fe4b2ece; diff `git diff 1ba7e2e26..6fe4b2ece -- apps/web`, 47 files in 5 slices of at most 10
- Reviewer: AGY 1.5.14, gemini-3.8-flash-high, `agy --mode plan --sandbox` (builder: codex:gpt-6-luna high; reviewer
  of another family, user 2026-11-23; probes pass in the plan ledger)

| Slice | Verdict | Findings |
|---|---|---|
| 1 | REVISE | F1 medium `po-corrections-table.tsx:85` "hanya alasan umum"; F2 low `amend-drawer.tsx:151` placeholder "Jelaskan alasan perubahan PO..." |
| 2 | first run empty (an MCP tool was auto-denied; treated as unread, L004); rerun with a no-MCP rule: REVISE | F1–F3 medium `term-document-delete-dialog.tsx:32`, `approval-policy-page.tsx:141,154` |
| 3 | APPROVED with 2 low | `tracking-production-dialog.tsx:238`, `tracking-shipment-sheet.tsx:193` |
| 4 | APPROVED with 1 low | indentation at `request-correction-dialog.test.tsx:105` |
| 5 | APPROVED | none |

## Dispositions

- All lowercase-"alasan" findings: **accepted**. Root cause: the design inventory was case-sensitive (lesson L259).
  ui.md → "Lowercase texts" now lists them, with `tracking-detail.tsx:85` as well; task T10b (deviation D2) applies them.
- Slice 4 indentation: **accepted**, fixed in T10b.

## Raw replies

### Slice 1

Verdict: REVISE
Summary: Sebagian besar perubahan teks pada slice 1 sudah sesuai dengan pemetaan `ui.md` dan aturan BR2/BR3/BR5. Ditemukan dua teks yang terlewat dan masih memuat kata "alasan" pada UI Purchase sehingga melanggar BR1.

Findings:
- id: F1
  severity: medium
  rule: BR1
  path: apps/web/src/features/purchase/po/components/po-corrections-table.tsx:85
  evidence: Baris 85 menampilkan `<p className="text-xs text-muted-foreground">Tidak ada usulan per baris, hanya alasan umum.</p>`. Kata "alasan umum" masih muncul pada UI saat PO tidak memiliki usulan per baris.
  fix: Ganti string menjadi `<p className="text-xs text-muted-foreground">Tidak ada usulan per baris, hanya catatan umum.</p>`.

- id: F2
  severity: low
  rule: BR1
  path: apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:151
  evidence: Elemen `TextareaForm` masih menggunakan `placeholder="Jelaskan alasan perubahan PO..."`, sementara `label` dan `aria-label` sudah diubah ke "Catatan perubahan". BR1 mewajibkan placeholder juga mengganti "Alasan" menjadi "Catatan".
  fix: Ganti placeholder menjadi `placeholder="Jelaskan catatan perubahan PO..."`.

Coverage:
- 10 berkas implementasi UI pada slice 1 diperiksa penuh baris per baris.
- Kesesuaian teks terhadap [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/ui.md) dan [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/README.md) (BR1, BR2, BR3, BR5, AC1, AC5, AC6).
- Pengecekan aturan `frontend-dev-flow` dan `docs/DESIGN.md` (DS-W02, DS-W03).

Limitations:
- Berkas pengujian (AC1, AC5, AC6, AC7, AC8) tidak berada di dalam diff slice 1 sehingga asersi pengujian diperiksa pada slice berikutnya.
- Tidak menjalankan shell command atau eksekusi tes sesuai batasan no-shell rule.

### Slice 2

Verdict: REVISE
Summary: Slice 2 implements the majority of the "Catatan" text replacements across the 10 reviewed files without altering wire contracts, API schemas, or required validation behaviors. However, three lowercase "alasan" occurrences specified in `ui.md` were missed in `term-document-delete-dialog.tsx` and `approval-policy-page.tsx`. These omissions violate BR1 and AC11, requiring revisions to achieve complete case-insensitive compliance.

Findings:
- id: F1
  severity: medium
  rule: BR1
  path: apps/web/src/features/purchase/po/components/term-documents/term-document-delete-dialog.tsx:32
  evidence: Line 32 retains `"disembunyikan dari termin; alasannya dicatat di riwayat PO."`. Per [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/ui.md#L58) (Lowercase texts), this description must be `"… disembunyikan dari termin; catatannya disimpan di riwayat PO."`.
  fix: Replace `"disembunyikan dari termin; alasannya dicatat di riwayat PO."` with `"disembunyikan dari termin; catatannya disimpan di riwayat PO."`.

- id: F2
  severity: medium
  rule: BR1
  path: apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx:141
  evidence: Line 141 conflict alert message retains `"Tinjau pilihan dan alasan Anda, lalu tekan Terapkan lagi."`. Per [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/ui.md#L56), this text must be `"… Tinjau pilihan dan catatan Anda, lalu tekan Terapkan lagi."`.
  fix: Replace `alasan Anda` with `catatan Anda`.

- id: F3
  severity: medium
  rule: BR1
  path: apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx:154
  evidence: Line 154 retains `placeholder="Jelaskan alasan perubahan ini"`. Per [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/ui.md#L57), this placeholder must be `"Jelaskan catatan perubahan ini"`.
  fix: Replace `placeholder="Jelaskan alasan perubahan ini"` with `placeholder="Jelaskan catatan perubahan ini"`.

Coverage:
- Files reviewed in full (150 lines per chunk):
  - [po-lines-table.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/components/po-lines-table.tsx)
  - [po-print.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/components/po-print.ts)
  - [po-reject-followup-dialog.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/components/po-reject-followup-dialog.tsx)
  - [po-reject-followups.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/components/po-reject-followups.tsx)
  - [term-document-delete-dialog.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/components/term-documents/term-document-delete-dialog.tsx)
  - [po-corrections.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/po-corrections.ts)
  - [po-incomplete.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/po-incomplete.ts)
  - [reversal-dialog.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/receipt/components/reversal-dialog.tsx)
  - [approval-policy-page.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/po/settings/components/approval-policy-page.tsx)
  - [tracking-changes-section.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/tracking/components/tracking-changes-section.tsx)
- Requirements checked:
  - Text parity against [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/README.md) (BR1, BR2, BR3, BR5, BR6, AC7, AC8, AC11) and [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/ui.md).
  - Validation that field names (`reason`, `manual_reason`, `override_reason`), wire schema contracts, API endpoints, and required statuses remained unchanged (BR3, BR5).
  - Label distinctness on screens with multiple notes (e.g. `po-lines-table.tsx`, `po-print.ts` AC7).
  - Frontend conventions and UX writing standards (DS-W02, DS-W03, FF01).

Limitations:
- Slice 2 diff includes only implementation files; corresponding test files for AC7 and AC8 are allocated to other slices and were not part of this slice review.
- No shell commands or automated test suites were run due to the strict No-shell and No-MCP execution constraints.

### Slice 3

Verdict: APPROVED
Summary: [Certain] Seluruh teks yang diubah pada slice 3 sesuai secara persis dengan spesifikasi ui.md tanpa mengubah behavior, contract, atau state field. Pengujian memvalidasi teks baru secara tepat, termasuk pemenuhan kriteria AC1 dan AC6. Dua temuan berderajat low dicatat sebagai observasi sisa teks placeholder dan deskripsi yang belum terselaraskan dengan BR1.

Findings:
- id: F1
  severity: low
  rule: BR1
  path: apps/web/src/features/purchase/tracking/components/tracking-production-dialog.tsx:238
  evidence: Placeholder textarea masih memuat `PO sudah selesai. Jelaskan alasan koreksi` saat mode koreksi, padahal label pada baris 235 telah diubah menjadi `Catatan koreksi`.
  fix: Ubah teks placeholder menjadi `PO sudah selesai. Jelaskan catatan koreksi`.
- id: F2
  severity: low
  rule: BR1
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx:193
  evidence: `SheetDescription` memuat teks `PO sudah selesai. Perubahan membutuhkan alasan koreksi.` saat mode koreksi aktif.
  fix: Ubah teks deskripsi menjadi `PO sudah selesai. Perubahan membutuhkan catatan koreksi.`.

Coverage:
- Dokumen acuan: [README.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/README.md) (BR1–BR8, AC1–AC12), [ui.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/modules/purchase/catatan-term/ui.md) (tabel Screens and texts), dan plan [2026-11-23-purchase-catatan-term.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/plans/2026-11-23-purchase-catatan-term.md) (T10, T11, N1, N2).
- Katalog aturan: [rules.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/.agents/skills/frontend-dev-flow/references/rules.md) (FA, FT, FD, FF, FU, FS, FQ) dan [DESIGN.md](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/docs/DESIGN.md) (DS-W02, DS-W03).
- 10 file slice 3 dibaca penuh (150 baris per pembacaan):
  1. [tracking-production-dialog.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/tracking/components/tracking-production-dialog.tsx)
  2. [tracking-shipment-items.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/tracking/components/tracking-shipment-items.tsx)
  3. [tracking-shipment-sheet.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/tracking/components/tracking-shipment-sheet.tsx)
  4. [tracking-form.schema.ts](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/features/purchase/tracking/tracking-form.schema.ts)
  5. [candidate-work-order-panel.test.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/test/purchase/po/candidates/components/candidate-work-order-panel.test.tsx)
  6. [amend-drawer.flags.test.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/test/purchase/po/components/amend-drawer.flags.test.tsx)
  7. [amend-drawer.qty.test.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/test/purchase/po/components/amend-drawer.qty.test.tsx)
  8. [po-actions.test.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/test/purchase/po/components/po-actions.test.tsx)
  9. [po-deletion-audit-page.test.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/test/purchase/po/components/po-deletion-audit-page.test.tsx)
  10. [po-detail.test.tsx](file:///Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Fix-bug-take-pagination-inconsisten-Purchase/apps/web/src/test/purchase/po/components/po-detail.test.tsx)
- Verifikasi teks UI: teks label `"Catatan koreksi"`, `"Catatan"`, pesan over-shipped `"Melebihi jumlah pesanan. Catatan wajib diisi."`, serta pesan validasi `"Catatan koreksi wajib diisi"` dan `"Catatan wajib diisi"` cocok persis dengan `ui.md`.
- Verifikasi pembedaan label (BR2): `tracking-production-dialog.tsx` tetap membedakan `"Catatan kendala supplier"` dan `"Catatan koreksi"`; `amend-drawer.tsx` membedakan catatan header PO dan `"Catatan perubahan"`.
- Verifikasi cakupan pengujian: AC1 terpenuhi pada `po-actions.test.tsx` (validasi dialog pembatalan); AC6 terpenuhi pada `po-deletion-audit-page.test.tsx` (`"Riwayat penghapusan"`, `"Catatan penghapusan"`, `"Catatan: Draft percobaan"`). Tidak ada tes yang hanya mengonfirmasi implementasi internal.
- Verifikasi integritas kontrak (BR3, BR5, N2): nama field API (`reason`), struktur DTO, dan status keharusan input tidak berubah; nilai fixture input `"Alasan ..."` pada tes dipertahankan.

Limitations:
- Tidak menjalankan pengujian unit secara langsung melalui shell sesuai instruksi no-shell rule.
- Pemeriksaan dibatasi pada 10 file slice 3 berdasarkan diff tersimpan di `/tmp/po-review/fe-slice-3.diff`.

### Slice 4

Verdict: APPROVED  
Summary: [Certain] Seluruh teks UI yang diubah pada 10 file tes slice 4 cocok persis dengan pemetaan teks baru di `ui.md` tanpa mengubah perilaku, nama prop, nama field payload API (`override_reason`, `manual_reason`, `reason`), atau status required (BR3, BR5). Pengujian AC5, AC7, dan AC8 terbukti secara konkret pada file tes terkait, teks catatan majemuk tetap mempertahankan distingsi label (BR2), dan nilai input pengujian berbasis "Alasan" tetap dipertahankan sesuai N2.

Findings:
- id: F1
  severity: low
  rule: "-"
  path: apps/web/src/test/purchase/po/components/request-correction-dialog.test.tsx:105
  evidence: Baris `fireEvent.change(screen.getByLabelText(/Catatan umum/), { target: { value: "Cek qty" } });` terindentasi 12 spasi, sedangkan baris sebelum dan sesudahnya di dalam fungsi `test(...)` menggunakan 8 spasi.
  fix: Kurangi 4 spasi pada baris 105 menjadi 8 spasi agar indentasi selaras dengan konteks blok fungsi.

Coverage: [Certain] 10 file tes pada slice 4 dibaca tuntas 150 baris sekaligus (`po-editor.test.tsx`, `po-editor.wo-single-approval.integration.test.tsx`, `po-editor.wo-single-approval.test.tsx`, `po-print.test.ts`, `po-receipt-flow.test.tsx`, `request-correction-dialog.test.tsx`, `submit-dialog.integration.test.tsx`, `po-draft-diff.test.ts`, `po-incomplete.test.ts`, `po-corrections.test.ts`); diff slice `/tmp/po-review/fe-slice-4.diff`; `AGENTS.md`; `docs/modules/purchase/catatan-term/README.md` (BR1–BR8, AC1–AC12); `docs/modules/purchase/catatan-term/ui.md` ("Screens and texts"); plan `docs/plans/2026-11-23-purchase-catatan-term.md` (T10, T11, N1, N2); serta aturan `frontend-dev-flow/references/rules.md` dan `docs/DESIGN.md` (DS-W02, DS-W03). Verifikasi membuktikan AC5 (`po-editor.wo-single-approval.test.tsx:69-74`: "Catatan qty beda WO" dan header "Catatan"), AC7 (`po-print.test.ts:149-151`: "Catatan qty: ..." dan "Catatan"), AC8 (`po-receipt-flow.test.tsx:102`: "Catatan QC"). Ketentuan N2 dipatuhi pada `po-print.test.ts:144`, `request-correction-dialog.test.tsx:71,74`, dan `po-corrections.test.ts:61`.

Limitations: Mematuhi no-shell rule secara ketat: tidak menjalankan perintah shell, git, maupun test runner (`vitest` / `bun test`). Review terbatas pada slice 4 dari 5; file untuk AC1 (`cancel-dialog.test.tsx`) dan AC6 (`po-deletion-audit-page.test.tsx`) tidak berada pada slice ini sehingga pembuktian tesnya tidak tercakup di sini.

### Slice 5

Verdict: APPROVED
Summary: [Certain] Seluruh teks yang diubah pada slice 5 cocok persis dengan pemetaan teks baru di `ui.md`. Struktur payload API, nama field `reason`, sifat required, serta batas validasi tetap terjaga tanpa perubahan perilaku (BR3, BR5), dan pembedaan label pada dialog bertumpuk memenuhi BR2.

Findings:
(none)

Coverage:
- Memeriksa file diff `/tmp/po-review/fe-slice-5.diff` dan membaca 7 file uji secara lengkap:
  1. `apps/web/src/test/purchase/po/po-reject-followup.test.ts`
  2. `apps/web/src/test/purchase/po/receipt/reversal-dialog.test.tsx`
  3. `apps/web/src/test/purchase/po/settings/approval-policy-form.schema.test.ts`
  4. `apps/web/src/test/purchase/po/settings/approval-policy-page.test.tsx`
  5. `apps/web/src/test/purchase/tracking/tracking-form.test.ts`
  6. `apps/web/src/test/purchase/tracking/tracking-production-dialog.test.tsx`
  7. `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx`
- Memeriksa kesesuaian terhadap dokumen modul `README.md` (BR1–BR8, AC1–AC12), `ui.md` ("Screens and texts", "Server and contract messages", "New contract messages"), serta rencana `2026-11-23-purchase-catatan-term.md` (T10, T11, N1, N2).
- Verifikasi teks UI & pesan validasi:
  - `po-reject-followup.test.ts`: pesan validasi form reject followup berubah tepat menjadi `"Catatan wajib diisi"`.
  - `reversal-dialog.test.tsx`: label `"Catatan pembatalan penerimaan"` dan pesan validasi `/catatan pembatalan penerimaan wajib diisi/i` sesuai `ui.md`. Field payload tetap `reason`. Nilai input `"Alasan lain"` pada baris 132 dipertahankan sesuai N2.
  - `approval-policy-form.schema.test.ts` & `approval-policy-page.test.tsx`: label `"Catatan perubahan"`, pesan error `"Catatan perubahan wajib diisi"`, dan pesan batas panjang `"Catatan perubahan maksimal 500 karakter"` sesuai `ui.md` / BR8. Payload mutasi tetap mengirim `reason`.
  - `tracking-form.test.ts`: pesan error validasi koreksi pada completed PO tepat `"Catatan koreksi wajib diisi"`.
  - `tracking-production-dialog.test.tsx`: label `"Catatan koreksi"` tetap berbeda dengan `"Catatan kendala supplier"` sesuai BR2. Asterisk `*` terpasang pada field yang tepat. Pesan validasi `"Catatan koreksi wajib diisi"` teruji saat save kosong.
  - `tracking-shipment-sheet.test.tsx`: label `"Catatan"`, peringatan over-shipment `"Melebihi jumlah pesanan. Catatan wajib diisi."`, dan error required `"Catatan wajib diisi"` sesuai `ui.md`.
- AC6 ("Riwayat penghapusan") berada di luar file slice ini (`po-deletion-audit-page.test.tsx`).
- Aturan FQ01–FQ07, FF01–FF08, FU01–FU10, serta DS-W02/DS-W03 terpenuhi. Tidak ada tes yang dilemahkan atau hanya menguji implementasi internal.

Limitations:
- Sesuai aturan no-shell, peninjau tidak menjalankan shell command (git, bun test, typecheck, lint).
- Peninjauan dibatasi secara ketat pada perubahan di slice 5 (7 file test di atas) beserta artefak diff dan modul dok yang dirujuk. File pada slice 1–4 tidak diuji ulang.

