# Item S12a — CODE review be r2

Reviewed SHA: 66c64b444 · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Delta: git diff 04467e1f1..66c64b444 · Verdict: REVISE with one low finding only, which counts as APPROVED (review-loop step 6) · Open high/medium: 0

Verdict: REVISE  
Summary: **[Likely]** Perbaikan temuan round 1 sudah ada. Delta menambahkan blocker yang dapat menolak kategori valid ketika nama memiliki tab di awal atau akhir.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/scripts/item-migration/snapshot-items.ts:53
  evidence: Query memakai `btrim(name)`, yang hanya menghapus spasi biasa. Tahap penulisan memakai JavaScript `.trim()` di `stage-items.ts:123`, yang juga menghapus tab. Nama RM dengan 100 karakter isi dan tab di sekelilingnya lolos tahap penulisan setelah dipangkas, tetapi query mengukur lebih dari 100 karakter dan memblokir migrasi.
  fix: Samakan pemangkasan pada query blocker dengan aturan `.trim()` yang dipakai saat menulis kategori, lalu ukur nama hasil pemangkasan itu.

Coverage: Membaca kelima chunk delta sesuai urutan. Memeriksa perbaikan tabrakan kunci efektif, lock tabel sumber dan target, blocker panjang nama kategori, penghapusan precondition dokumen kondisi, tes apply paralel, dan pemeriksaan nama constraint `rm_stocks_qty_nonnegative_check`.  
Limitations: Tes tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau.

Disposition F1 (low): accepted; fixed on the branch before ready (fix dispatch), covered by the whole-branch CODE review.
