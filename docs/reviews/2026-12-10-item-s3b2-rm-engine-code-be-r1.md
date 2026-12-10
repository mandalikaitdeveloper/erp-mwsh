# CODE review be r1 — item S3b-2 RM engine

- Reviewed commit: 3415b1c7d (be, diff 48310b0e8..3415b1c7d, 41 files in 5 slices)
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, five parallel slices

## Slice s1 — run engine, worker, run route service

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Ada satu temuan low: fallback untuk item dengan teks rusak melaporkan ID, bukan SKU.

Findings:
- id: s1-F1
  severity: low
  rule: BR22
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:380
  evidence: Saat pembacaan item gagal karena byte sequence rusak, kode menambahkan `only` (ID item) ke `skippedItemIds`. Hasilnya kemudian ditambahkan ke `skippedSkus`, yang dikirim sebagai `skipped_items`; rencana T9 menetapkan respons berisi SKU.
  fix: Ambil SKU item yang dapat dibaca pada jalur fallback, lalu gunakan SKU itu dalam `skipped_items`.

Coverage: Membaca semua 11 potongan diff, alur pemilihan item, mode gate, query dan penguncian per chunk, upsert forecast/safety stock/keputusan model, worker, layanan enqueue, serta verifikasi terhadap bagian rencana yang relevan. Tidak menjalankan tes atau gate.
Limitations: Tidak memeriksa cakupan tes secara langsung karena diff slice ini tidak memuat berkas tes. Tidak menjalankan tes atau gate sesuai instruksi.

## Slice s2 — item usage, RM_ENGINE read path, buffer read

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice s2. Jalur penggunaan item, pembacaan RM_ENGINE, dan pengurutan kebutuhan buffer sesuai aturan serta verifikasi T8, T12, dan T13 yang ditinjau.

Findings:
- Tidak ada.

Coverage: Lima diff chunk; implementasi usage, RM_ENGINE source dan read path, scope dan sort, serta buffer read SQL. Saya membandingkan bagian terkait dengan BR22–BR27, AC27–AC33, BR8–BR9 issuance-mode, dan verifikasi T8, T12, T13.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya tidak memeriksa slice lain dalam track ini.

## Slice s3 — write paths: manual update, safety, reset

Verdict: APPROVED  
Summary: [Certain] Perubahan pada slice ini memakai `item_id` untuk jalur mutasi dan reset yang ditinjau. Pemeriksaan tidak menemukan temuan high atau medium terhadap aturan bisnis, transaksi, lock, atau tes yang diperiksa.

Findings:
- Tidak ada.

Coverage: Membaca semua lima diff secara berurutan; memeriksa kedua file target, aturan eligibility, baris T11 dan verifikasinya, BR22–BR27 serta AC27–AC33 yang relevan, dan tes mutasi/reset.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan tes dibatasi pada kasus mutasi/reset dan kontrak yang relevan dengan slice ini.

## Slice s4 — tests of the run, route, worker, usage

Verdict: REVISE
Summary: **[Certain]** Cakupan utama run, route, worker, penggunaan, lock, dan perlindungan baris lama terlihat dalam diff. Satu test mengklaim tidak ada query, tetapi tidak memeriksa jumlah query.

Findings:
- id: s4-F1
  severity: low
  rule: L235
  path: apps/api/src/test/forecast/rm/rm-usage.item.test.ts:129
  evidence: Test berjudul `"returns an empty map without a query for no items or no periods"` hanya memeriksa `size` hasil; tidak menghitung atau memantau query.
  fix: Tambahkan pemeriksaan yang membuktikan `loadItemUsageMap` tidak menjalankan query untuk kedua input kosong, atau ubah judul agar hanya menyatakan hasil map kosong.

Coverage: Seluruh 23 potongan diff; test run shared/service/route, lookup count, usage, activity logger, dan pemeriksaan arsitektur reader; konteks flow, API, dan README modul.
Limitations: Berkas plan yang disebutkan tidak ditemukan pada path yang diberikan. Saya tidak menjalankan tes atau gate, sesuai instruksi.

## Slice s5 — tests of writes, read path, buffer, outside callers

Verdict: APPROVED
Summary: Tidak ada temuan terbuka pada slice s5. Diff dan tes yang berubah konsisten dengan aturan BR/AC yang dapat diverifikasi dari dokumen modul.

Findings:
- none

Coverage: Membaca seluruh 19 diff berurutan; meninjau tes tulis, eligibility dan race, reset, read path, buffer, issuance order, fixture, route, dan caller luar. Mencocokkan klaim dengan BR22–BR27, AC27–AC33, AC16, serta bukti keamanan yang tersedia. Tidak menjalankan tes atau gate.
Limitations: Plan yang dirujuk tidak tersedia di workspace ini, sehingga Verification T8–T13 dan ledger plan tidak dapat diperiksa.

## Dispositions

- No high or medium finding in any slice; the round counts as APPROVED (`review-loop.md` step 6). The two low findings are fixed on this branch (no deferred follow-ups), then a fix-only delta round checks them.
- s1-F1 (low): accepted. The corrupt-text fallback of the item selection adds the item id to `skippedItemIds`, so `skipped_items` can hold an id; plan T9 and api.md:56 say SKUs. Fix: report the SKU (or a readable placeholder when the SKU itself cannot be read) and add a test.
- s4-F1 (low): accepted. The test title claims "without a query" but asserts only the map size. Fix: count the queries (spy on the db client) or rename the title.
- Limitation note (s4, s5): the reviewers could not open the plan path; the plan is on `feature/item-s3b2-rm-engine` in the feature worktree. Their findings did not depend on it.
