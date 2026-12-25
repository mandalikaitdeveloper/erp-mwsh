# CODE review r5 — Recommendation approval, track fe-purchase

- Reviewed commit: 00da4bf395 (delta 38a019854d..00da4bf395, apps only)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: REVISE (3 medium, 1 low; no high)
- Round: 5
- Review checkout: detached scratch checkout at 00da4bf395; `git status --short` empty before and after

## Slice R5

Verdict: REVISE
Summary: [Certain] Tiga temuan medium masih terbuka. POST Tambah ke PO masih bisa melewati pemeriksaan akses, sheet WO baru bisa mewarisi percobaan lama, dan 404 domain yang tiba setelah dialog Hapus Draf dilepas masih meninggalkan cache basi.

Findings:
- id: R5-F1
  severity: medium
  rule: R37, FS01, FS12
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:110
  evidence: Pemeriksaan langsung hanya berlaku untuk replay. POST pertama dikirim tanpa `beforeSend` di `apps/web/src/lib/api.ts:285`. Saat transport mengulang POST, guard membaca `supplierDeniedRef` dari baris yang sedang tampil. Jika GET supplier sudah mendapat 403 tetapi efek di `rm-supplier-compare-dialog.tsx:126` belum berjalan, guard masih mengizinkan POST. Jika sheet sudah berganti baris, guard dapat membaca status supplier WO lain. Endpoint POST hanya memeriksa izin tulis di `candidates.route.ts:65`.
  fix: Periksa izin terkini dan penolakan supplier untuk kategori serta RM yang tersimpan dalam percobaan. Jalankan pemeriksaan sebelum POST pertama dan setiap pengulangan fisik.

- id: R5-F2
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:163
  evidence: Mulai POST WO A. Saat A hilang dari daftar, sheet menutup dan melewati `discard()` karena `sending` masih benar. Buka WO B sebelum permintaan A selesai. Jika jawaban A hilang, efek kembali melewati `discard()` karena `open` kini benar. `otherReason` di baris 146 lalu memblokir Tambah ke PO pada B dan meminta pengguna membuka A yang sudah hilang.
  fix: Catat key percobaan saat sheet pemiliknya ditutup paksa. Lepas key itu setelah pengiriman selesai, meski sheet WO lain sudah terbuka.

- id: R5-F3
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:53
  evidence: DELETE A berhasil tetapi jawabannya hilang. Pengguna memilih Kirim Ulang lalu pindah ke B sebelum 404 `NotFoundError` tiba. Respons itu tidak memanggil `onCommit` di baris 65. Efek yang menginvalidasi daftar dan menandai detail untuk dihapus berada di dialog A yang sudah dilepas (`po-delete-draft-dialog.tsx:83–92`). Daftar dan detail A dapat tetap menampilkan draf yang sudah dihapus.
  fix: Tangani 404 domain pada pengiriman ulang di hook. Invalidasi daftar dan hapus detail slug yang dikonfirmasi jika dialog sudah dilepas.

- id: R5-F4
  severity: low
  rule: FQ01
  path: apps/web/src/test/purchase/po/delete-draft-form.schema.test.ts:36
  evidence: Tes bernama `a contract without a maximum leaves it undefined` memakai skema yang masih berbatas 500 dan memeriksa pola teks. Jika batas kontrak dihapus, tes di baris 43–47 memakai fallback 500 dan masih mengharapkan input 501 karakter ditolak.
  fix: Uji perilaku dengan skema tanpa batas. Turunkan kasus penolakan panjang dari batas yang benar-benar ditetapkan kontrak.

Round 1 status:

P1-R4-F1: fixed — `use.po-delete-draft.ts:47` menahan DELETE tertunda setelah dialog dilepas. `po-delete-draft-dialog.tsx:137,151` menjaga navigasi sukses.

P1-R4-F2: partly fixed — Pengulangan setelah refresh memanggil guard baru, tetapi pemeriksaan 403 belum terikat pada RM yang dikirim. Lihat R5-F1.

P1-R4-F3: fixed — `use.po-delete-draft.ts:21` mengeluarkan `VALIDATION_ERROR` generik dari kode yang mengakhiri percobaan.

P1-R4-F4: partly fixed — Penutupan manual ditahan selama pengiriman. Pembukaan WO lain sebelum pengiriman lama selesai masih dapat membawa slot lama. Lihat R5-F2.

P1-R4-F5: fixed — `po-command-outcome.ts:42–44` mengubah 404 rute menjadi hasil belum pasti yang dapat dikirim ulang.

P2-R4-F1: fixed — `use.po-delete-draft.ts:21` mempertahankan percobaan setelah `VALIDATION_ERROR` generik.

P2-R4-F2: partly fixed — Transport memeriksa akses lagi setelah refresh, tetapi masih bisa melewati 403 supplier. Lihat R5-F1.

P2-R4-F3: partly fixed — Efek membuang percobaan saat pengiriman selesai jika sheet masih tertutup. Sheet B yang sudah terbuka mencegah pembersihan itu. Lihat R5-F2.

P2-R4-F4: partly fixed — Respons 2xx yang terlambat menghapus cache detail. Respons 404 domain yang membuktikan draf sudah hilang masih melewati pembersihan itu. Lihat R5-F3.

P2-R4-F5: fixed — `po-delete-draft-dialog.tsx:223` hanya meneruskan `maxLength` saat kontrak menetapkan batas. Kekurangan tes dicatat di R5-F4.

P2-R4-F6: fixed — Uji T20 memakai `useActionPoDeleteDraft.submit` di `use.po-recommendation-reads.test.tsx:78`.

Coverage: Seluruh delta `00da4bf395`, 11 temuan ronde 4, jalur pengiriman awal dan ulang, serta pemanggil hook bersama yang terdampak. Reset cache Kandidat pada login, logout, dan lintas tab diperiksa dari sumber lokal karena `auth.cross-tab.ts` tidak ada dalam delta.

Limitations: Review statis. Tes dan gate tidak dijalankan. Pemeriksaan awal `bun run team:whoami` memanggil Git secara tidak langsung untuk membaca `origin/staging` dan gagal. SHA mengikuti delta yang diberikan dan tidak diverifikasi secara independen.

## Dispositions (orchestrator, ARC)

All findings are accepted inside the simplification.

- R5-F1 (medium): accepted. The first POST also passes `beforeSend`; the guard reads the read and write keys and the supplier 403 of the stored category and RM from the attempt (or a ref set synchronously when the GET answers), not from the row on screen.
- R5-F2 (medium): accepted. When the sheet of WO A closes during a send, the attempt of A is cleared once its send ends (also when another sheet opened meanwhile); WO B never inherits the slot of A.
- R5-F3 (medium): accepted. A proving answer after the dialog unmounted (the 404 `NotFoundError` of the resend included) still invalidates the list and evicts the detail of the confirmed slug, from the mutation callbacks rather than from the dialog effect.
- R5-F4 (low): accepted. Make the test build a contract field without a maximum, or rename it to what it checks.
