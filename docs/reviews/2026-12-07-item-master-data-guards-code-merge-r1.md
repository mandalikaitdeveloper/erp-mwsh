# Review CODE merge r1 — item master data guards

Reviewed commit: `0ee98ff20` (delta `516bd885d..0ee98ff20`, merge of origin/staging and the AC12 fix) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium

```text
Verdict: REVISE  
Summary: [Certain] Konflik mempertahankan tampilan error daftar dan notifikasi AC12. Namun, saat daftar belum punya data, `savedStale` tetap menyembunyikan error pemuatan; tes juga belum mencakup percobaan ulang yang gagal.

Findings:
- id: F1
  severity: medium
  rule: DS-M01
  path: apps/web/src/features/master/unit/components/index.tsx:129
  evidence: Jika penyimpanan berhasil sebelum pemuatan pertama selesai, lalu refresh gagal, `savedStale` bernilai `true` saat `data` masih kosong. Kondisi `isError && !savedStale` menyembunyikan `TableLoadError`, sehingga pengguna hanya melihat peringatan data terbaru gagal dimuat tanpa error pemuatan daftar yang menjelaskan daftar kosong.
  fix: Sembunyikan `TableLoadError` hanya ketika `savedStale` aktif dan data daftar sebelumnya tersedia. Tambahkan tes untuk kegagalan refresh saat data masih kosong.
- id: F2
  severity: low
  rule: -
  path: apps/web/src/test/master-unit/unit-refresh-notice.test.tsx:60
  evidence: Tes AC12 hanya menguji klik “Muat Ulang” ketika `service.list` berhasil. Tidak ada tes yang memastikan peringatan tetap muncul setelah percobaan ulang gagal.
  fix: Tambahkan kasus ketika refetch gagal dan tegaskan peringatan AC12 tetap tampil.

Coverage: Membaca diff yang diberikan, komponen daftar unit, tes notifikasi AC12 dan error daftar, serta AC12 dan DS-M01/DS-M07.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; tidak memeriksa berkas di luar cakupan yang ditentukan.```

## Dispositions

- F1 (medium): accepted. Sent to the fe worker: hide TableLoadError only over rows from an earlier load.
- F2 (low): accepted. Sent to the fe worker: a failed Muat Ulang keeps the notice and the rows.
