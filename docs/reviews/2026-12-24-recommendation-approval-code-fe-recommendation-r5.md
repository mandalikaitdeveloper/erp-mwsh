# CODE review r5 — Recommendation approval, track fe-recommendation

- Reviewed commit: d262cc4b35 (delta 263848cebe..d262cc4b35)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_2af514b47ad7
- Verdict: REVISE as returned (3 medium, 1 low; no high). After the dispositions: no high and no medium, so the track gate is APPROVED
- Round: 5
- Review checkout: detached scratch checkout at d262cc4b35; `git status --short` empty before and after

## Slice R5

Verdict: REVISE  
Summary: [Certain] Dua perbaikan masih menyisakan masalah pada alur persetujuan. Sheet dapat memakai fingerprint lama setelah memuat halaman berikutnya, dan peringatan muat ulang dapat hilang saat data masih gagal dibaca.

Findings:
- id: R5-F1
  severity: medium
  rule: BR8, BR13, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-sheet.tsx:160
  evidence: Setelah Belum Siap menyimpan baris terbaru, buka Semua dengan halaman pertama lama di cache. Jika muat ulang gagal, Muat lebih banyak masih tersedia. Saat halaman kedua berhasil dimuat, `dataUpdatedAt` naik untuk seluruh daftar. Baris lama di halaman pertama kembali mengaktifkan Setujui, dan Tolak mengambil fingerprint lama.
  fix: Bandingkan waktu baca halaman yang memuat unit. Perbarui waktu baca pilihan setelah pembacaan berhasil, meski referensi baris tetap sama.
- id: R5-F2
  severity: medium
  rule: FS12, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:154
  evidence: Setelah simpan Januari berhasil dan muat ulang gagal, tetap di Februari sampai cache Januari kedaluwarsa. Coba Lagi tidak mengirim permintaan karena query Januari sudah hilang. `getQueryState` mengembalikan `undefined`, dan kondisi `!== "error"` menghapus peringatan.
  fix: Pastikan query unit asal tersedia saat pengguna mencoba lagi. Hapus peringatan setelah pembacaan unit itu berhasil.
- id: R5-F3
  severity: medium
  rule: FS12, FD05
  path: apps/web/src/features/forecast/recommendation/components/recommendation-unit-panel.tsx:224
  evidence: Simpan Januari berhasil, tetapi muat ulang gagal. Simpan Februari juga berhasil, tetapi muat ulang Februari gagal sementara Januari masih gagal dibaca. Cabang `: dialogUnit` mengganti Januari dengan Februari. Setelah Coba Lagi berhasil untuk Februari, peringatan Januari ikut hilang.
  fix: Simpan kegagalan muat ulang per unit. Hapus hanya entri untuk unit yang berhasil dibaca.
- id: R5-F4
  severity: low
  rule: FQ02
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.router.test.tsx:47
  evidence: Tes memakai `Link` asli dan memeriksa perubahan grup, periode, serta penutupan Sheet. `renderOnRoute` membuat ulang `/forecast/rm` dengan validator dan komponen sendiri, sehingga integrasi pada rute produksi belum tercakup.
  fix: Pasang rute Forecast RM produksi pada router dalam memori dan pertahankan pemeriksaan navigasi serta penutupan Sheet.

Round 1 status:
- R4-F1: partly fixed. Baris Belum Siap kini menggantikan snapshot pilihan saat pindah ke Kosong. Paginasi masih dapat membuat baris lama dianggap baru.
- R4-F2: partly fixed. Membuka dan membatalkan dialog Februari mempertahankan target Januari. Cache yang kedaluwarsa atau kegagalan kedua masih dapat menghapus peringatan Januari.
- R4-F3: fixed. Kedua tes menunggu “Perbarui pratinjau dulu” sebelum memeriksa bahwa Setujui nonaktif.
- R4-F4: partly fixed. Tes memverifikasi navigasi dan penutupan Sheet pada rute uji. Rute Forecast RM produksi belum dipasang.
- R4-F5: fixed. Tes memicu kegagalan daftar sebelum pengiriman pertama, memeriksa Setujui nonaktif, dan memastikan nol panggilan approve.

Coverage: Seluruh `delta-r5.diff` untuk `d262cc4b35`, status R4-F1 sampai R4-F5, dan dampak langsung perubahan pada cache pilihan, pemuatan ulang per unit, serta tes navigasi.  
Limitations: Review statis dalam sandbox baca-saja. Identitas commit mengikuti delta yang diberikan. Git, tes, gate, dan browser tidak dijalankan.

## Dispositions (orchestrator, ARC)

The severity rule of the review loop keeps high and medium for business logic, data integrity, contract, race, or security.
The server is the authority for every finding below, so each one is a screen defect only. Each is set to low and is fixed on this branch.

- R5-F1 (medium → low): the server rejects a stale fingerprint. Approve needs the request, content, and level-1 fingerprints to be equal (BR7, 409 `SIGN_OFF_STALE`).
  Reject needs the request fingerprint to equal the content now (BR13). Bulk approve skips a changed unit with its cause (BR8).
  So a stale selection row cannot write wrong data. Fix: no page timestamp tracking. Make sure a 409 or a skipped unit shows its cause and refetches the list.
- R5-F2, R5-F3 (medium → low): after a saved change, a failed reload is a read error of that unit only.
  The cross-unit refresh warning is page-level recovery, which the decision "Sederhanakan pemulihan" (2026-12-25) excludes.
  Fix: remove the custom refresh-warning state and its origin unit. Show the standard error state of the unit query that the panel shows, with "Coba Lagi" as its refetch.
  The error is per unit by construction; a unit whose query left the cache reads again when it opens.
- R5-F4 (low): accepted as its fix line says.

Decision "Lewati ronde low-only" (2026-12-25) applies: the lows are fixed without another round. The O7 whole-branch CODE review covers the head.
