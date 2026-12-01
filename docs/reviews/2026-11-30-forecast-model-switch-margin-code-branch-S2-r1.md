# CODE review branch slice S2 r1 — forecast-model-switch-margin

- Reviewed commit: `4c9c11273` (diff `248b98294..4c9c11273`, slice S2)
- Reviewer: codex (Orca 1.4.283), model `gpt-6.1-sol`, effort `medium`; review worktree clean before and after

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice S2 di commit 4c9c11273. Migrasi sesuai schema akhir dan aturan data; tiga temuan low terkait dokumentasi masih terbuka.

Findings:
- id: F1
  severity: low
  rule: module-documentation §Rules 2
  path: docs/modules/forecast/model-switch-margin/api.md:20
  evidence: Bagian "Model history response" menyalin seluruh field respons dan nullability dari ResponseRmModelHistorySchema serta ResponseRmModelHistoryItemSchema. Aturan menyatakan "api.md names endpoints, permissions, and error cases. It never copies Zod fields." Salinan saat ini cocok, tetapi membuat sumber kontrak kedua.
  fix: Ganti daftar field dengan tautan ke packages/shared/src/forecast/rm/rm-model-history.schema.ts. Pertahankan penjelasan satuan MAPE, batas 36 periode, dan tujuan endpoint.

- id: F2
  severity: low
  rule: module-documentation §Rules 2, 10
  path: docs/modules/forecast/model-switch-margin/ui.md:54
  evidence: Elements menamai tombol "Simpan (existing)"; narasi baris 37 dan wireframe baris 45 memakai "Simpan". Kode gabungan apps/web/src/features/forecast/settings/components/global-settings-panel.tsx:326 menampilkan "Simpan Pengaturan". Panduan label tidak sama dengan layar yang akan diperiksa QA.
  fix: Selaraskan label tombol pada Screen flow, narasi, wireframe, dan Elements menjadi "Simpan Pengaturan".

- id: F3
  severity: low
  rule: module-documentation §Rules 4 (L180)
  path: docs/modules/forecast/model-switch-margin/flow.md:24
  evidence: Teks node Mermaid berisi "MARGIN_OFF; the previous model"; node baris 47 juga berisi "first run of M; may be none". Aturan melarang titik koma dalam teks diagram Mermaid. Temuan ini merupakan pelanggaran format; kegagalan render tidak diuji.
  fix: Ganti kedua titik koma dengan koma atau kata "then".

Coverage: Membuka seluruh sembilan berkas S2: apps/api/prisma/schema.prisma; kedua migration.sql 20261130080058_forecast_model_switch_margin dan 20261130084623_forecast_model_decision_mape_width; README.md, data.md, api.md, ui.md, flow.md dalam docs/modules/forecast/model-switch-margin/; serta apps/api/docs/postman/erp-flamboyan.postman_collection.json. Membaca diff S2 dari 248b98294, AGENTS.md, CLAUDE.md, docs/product-context.md, aturan backend/frontend, module-documentation, plan beserta Ledger, dan hasil review per-track. Memeriksa kolom, nullability, defaults, enum, keenam named CHECK, unique key, FK cascade, pelebaran ketiga MAPE menjadi Decimal(14,2), dan tidak adanya DROP aktif. Memeriksa status implemented, BR1–BR13, keberadaan berkas tes Covered by AC1–AC29, serta nama kasus AC dan AB terkait. Mencocokkan metode, path, permission, status sukses, error, body Postman, shared schema, route, controller, dan service. Mencocokkan field margin, help text, placeholder history, tujuh label alasan, isi dialog, loading/empty/error/404, gating Master RM, serta staleTime 30 detik dengan kode gabungan. Idempotency: rerun periode yang sama memakai unique key dan upsert; previous_model tidak diperbarui. Race conditions: chunk mengunci RM dengan urutan id, membaca ulang previous model, dan menulis keputusan hanya untuk bulan awal yang benar-benar ditulis; FINALIZED dilewati. N+1: previous-model read memakai satu query batch, keputusan ditulis dengan unnest, dan history memakai dua query terbatas tanpa query dalam mapping. Tidak ditemukan cacat integritas baru pada tiga kelas tersebut.

Limitations: Tidak menjalankan tes, gate, browser, migrasi, query database, atau EXPLAIN sesuai instruksi. Penerapan migrasi dan hasil runtime tidak diverifikasi ulang; bukti Ledger merupakan laporan builder. Pemeriksaan schema dan Postman berfokus pada perubahan S2 serta konteks terkait, bukan audit seluruh model dan request lama. Tidak membuka kembali risiko lama rm_forecasts.mape dan temuan per-track yang sudah didisposisikan tanpa bukti baru.

## Dispositions (orchestrator, 2026-11-30)

APPROVED. Low findings F1–F3 accepted and fixed in the docs records commit after `4c9c11273` (api.md links the shared schema; ui.md "Simpan Pengaturan"; no semicolons in flow.md Mermaid nodes).
