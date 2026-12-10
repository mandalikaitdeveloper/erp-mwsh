# CODE review branch part B r1 — po-arrival-document-open-po

- Reviewed commit: 50b39350c (integrated; diff 42f599151..50b39350c, 3 slices)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort medium

## Slice brb-s1

Verdict: APPROVED  
Summary: [Certain] HEAD cocok dengan `50b39350c`. Tidak ada temuan high atau medium pada migrasi, schema Prisma, dan kontrak `@erp/shared` Part B yang diperiksa.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; aturan D01, D11–D14, H01, H06; checklist `backend-database`; migrasi `qc_direct_receipt`; model dan enum Prisma; enum serta schema shared untuk arrival, receive, lookup, `paired_fg`, dan tujuan pada item/lot; tes schema terkait; bagian Part B `data.md`, `api.md`, plan, bukti security, dan catatan CODE sebelumnya. Saya memeriksa preservasi data, CHECK, FK, idempotensi, race, N+1, dan cakupan kasus kontrak.

Limitations: Pemeriksaan statis saja. Saya tidak menjalankan tes atau gate sesuai instruksi.
## Slice brb-s2

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium pada penanganan error tujuan gudang. Backend dapat menolak tujuan dengan `QC_DESTINATION_NOT_ALLOWED`, tetapi kedua alur web tidak mengklasifikasikannya sebagai penolakan pasti.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/qc/incoming/use.incoming.ts:99
  evidence: `RECEIVE_POST_REPLAY_CODES` tidak memuat `QC_DESTINATION_NOT_ALLOWED`. Kode itu dapat muncul setelah replay check saat `resolveReceiveDestinations` memvalidasi tujuan receive (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:951`; validasi di `incoming-arrival.shared.ts:245`). Contoh: pasangan FG menjadi tidak aktif, lalu receive ditolak; web menandai hasilnya uncertain dan mempertahankan percobaan, sehingga pengguna tidak dapat memperbaiki tujuan. Alur Tandai Tiba memiliki celah serupa: `TRACKING_ARRIVAL_POST_REPLAY_CODES` di `use.tracking.ts:216` juga tidak memuat kode tersebut.
  fix: Tambahkan `QC_DESTINATION_NOT_ALLOWED` ke daftar kode pasca-replay untuk receive dan arrival, lalu pastikan penolakan tujuan membuka percobaan agar pengguna dapat memperbaikinya.

Coverage: Membaca `AGENTS.md`, rule catalog backend (H01–H06) dan frontend (FA02, FS10, FS12, FQ07), diff slice, file yang berubah pada commit, docs modul dan plan, security evidence, serta catatan review BE/FE sebelumnya. Memeriksa payload arrival dan receive, dua lookup beserta permission route, kode error tujuan pada server, aktivitas mutation, idempotensi, race, N+1, contract tests, dan service tests yang terkait.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review statis; tidak memverifikasi perilaku runtime atau database.
## Slice brb-s3

Verdict: REVISE  
Summary: [Certain] Ada deskripsi Postman yang bertentangan dengan alur `DIRECT` pada payload arrival dan receive. Status PRD tetap `qa`, sesuai tahap QA yang tercatat di plan.

Findings:
- id: F1
  severity: medium
  rule: module-documentation rule 2
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:15796,19190
  evidence: Deskripsi arrival menyebut incoming dibuat dengan `coverage_rule COUNT, no destination`, meski payload pada baris 15803 mengirim `destination_warehouse_slug` dan Part B menetapkan incoming `DIRECT`. Deskripsi receive menyebut posting ke QC warehouse dan lot masuk `HOLD`, lalu menyatakan bahwa incoming `DIRECT` mem-posting `GOOD` ke tujuan.
  fix: Perbarui deskripsi kedua endpoint agar menjelaskan alur `DIRECT` sebagai alur arrival baru dan `COUNT` sebagai alur lama.
  
Coverage: Hash commit cocok. Membaca AGENTS.md, aturan module-documentation, writing standard, seluruh dokumen modul arrival-document, plan, bukti keamanan, review BE/FE Part B, receipt-flow, handover-to-fg, PRD, dan bagian terkait koleksi Postman. Memeriksa status, aturan superseded, handover note, payload arrival dan receive, kedua lookup, links, serta skenario idempotensi, race, dan N+1 dalam cakupan dokumentasi.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan kontrak dan implementasi bersifat statis; deskripsi Postman yang bertentangan mencegah persetujuan dokumentasi.
## Dispositions

- brb-s2 F1 (FS12): accepted — fe fix dispatch: QC_DESTINATION_NOT_ALLOWED and WAREHOUSE_STOCK_ROLE_INVALID resolve the attempt as a confirmed rejection in Terima Fisik and Tandai Tiba.
- brb-s3 F1: accepted, fixed in the next commit (Postman arrival and receive descriptions describe DIRECT as the new flow and COUNT as the old flow).
- brb-s1: APPROVED.
