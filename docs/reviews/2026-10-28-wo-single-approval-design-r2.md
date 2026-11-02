# Design review r2 — wo-single-approval

Reviewed commit: 65011c70 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: [Certain] Temuan r1 F1, F2, F4–F7 sudah tertutup. F3 masih terbuka: README tetap menyarankan helper per baris, bertentangan dengan flow set-based; bulk juga belum menetapkan lock periode dan kontrak hasil lengkap.

Findings:
- id: F1
  severity: medium
  rule: D09
  path: docs/modules/purchase/wo-single-approval/README.md:42-45
  evidence: README menyarankan `approveWorkOrderWithClient` dipanggil “per row”, sedangkan flow menetapkan satu batch set-based tanpa query per baris. Disposisi F3 r1 belum tuntas.
  fix: Hapus saran pemanggilan per baris dan rujuk strategi batching di `flow.md`.

- id: F2
  severity: medium
  rule: D14
  path: docs/modules/purchase/wo-single-approval/flow.md:90-107
  evidence: Bulk flow membaca status periode setelah mengunci WO, tanpa menyebut `FOR SHARE`. Helper single-row mengunci `rm_forecasts` dengan `FOR SHARE` sebelum mengunci WO (`rm-work-order.shared.ts:35-39,54-58`) untuk mencegah finalisasi periode bersamaan. Urutan lock flow juga tidak sama dengan helper.
  fix: Tetapkan lock periode `FOR SHARE` dalam urutan tetap sebelum lock WO; jelaskan urutan lock bersama single-row.

- id: F3
  severity: medium
  rule: S05
  path: docs/modules/purchase/wo-single-approval/flow.md:90-97
  evidence: Flow mengunci RM “of the category bucket”, tetapi AC3 mengharuskan WO kategori lain menghasilkan 403 per baris. Jika query RM hanya memuat bucket route, flow tidak menjelaskan cara membedakan WO luar-scope dari WO yang tidak ditemukan.
  fix: Tentukan cara memuat dan mengunci semua WO yang dikirim, lalu periksa kategori tiap baris sebelum menulis.

- id: F4
  severity: medium
  rule: H01
  path: docs/modules/purchase/wo-single-approval/api.md:7-9
  evidence: Kontrak bulk hanya menyebut “results per row”; tidak menetapkan field korelasi, status hasil, atau bentuk error. UI harus mempertahankan checkbox dan menampilkan error pada baris yang tepat.
  fix: Definisikan request dan response bersama secara lengkap, termasuk `work_order_id`, status hasil, kode, dan pesan per baris.

- id: F5
  severity: medium
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:84
  evidence: BR6 mewajibkan alasan hanya saat `manual_qty > 0`. WO berjumlah 100 dapat dialokasikan 80 tanpa `manual_qty`; desain belum menjelaskan apakah selisih terhadap kuantitas WO juga wajib beralasan, padahal keputusan pengguna mensyaratkan alasan per baris saat kuantitas PO berbeda dari WO yang disetujui.
  fix: Definisikan kuantitas pembanding dan kapan alasan wajib, termasuk alokasi parsial.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/wo-single-approval/README.md:37
  evidence: Klaim menunjuk `PurchaseOrder.created_by` ke `schema.prisma:1160`, yang berisi `payment_status`. `created_by` berada di baris 1161; `PurchaseApproval.submitted_by` berada di baris 1413.
  fix: Koreksi rujukan baris menjadi 1161 dan 1413.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; seluruh lima dokumen desain; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; backend/frontend rule catalogs; semua path kode yang diminta. HEAD cocok dengan commit `65011c70`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review terbatas pada desain dan pembuktian klaim kode; tidak meninjau implementasi perubahan.
## Dispositions

- F1 accepted: README recommendation now points to the set-based bulk in `flow.md`.
- F2 accepted: bulk lock order matches the single-row path: RM `FOR UPDATE`, period `FOR SHARE`, WO `FOR UPDATE`, each in id order (`flow.md` Bulk WO approval).
- F3 accepted: step 1 reads every sent WO id; scope is classified per row (`NOT_IN_SCOPE` vs `NOT_FOUND`).
- F4 accepted: `api.md` defines the bulk request and response schemas, with per-row `work_order_id`, `status`, `code`, `message`, `work_order`.
- F5 accepted, user decision 2026-10-28: the reason is required whenever the line quantity differs from the open WO quantity. Author moved the check to the completeness gate, so a partial "Tambah ke PO" still saves as a draft (BR6, AC7, AC12, AB4).
- F6 accepted: the citation is in `docs/modules/purchase/README.md:27`, not in this folder; corrected to `schema.prisma:1161`, `:1413`.
- Also: the four r1 assumptions are now user decisions (README → Decisions).
