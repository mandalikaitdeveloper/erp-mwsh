# CODE review r4 — Recommendation approval, track fe-purchase

- Reviewed commit: 38a019854d (delta 28ef3237ca..38a019854d, apps only, the simplification after r3)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: REVISE (P1: 3 medium, 2 low; P2: 4 medium, 2 low; 3 shared defects; no high)
- Round: 4
- Review checkout: detached scratch checkout at 38a019854d; `git status --short` empty before and after

## Slice P1

Verdict: REVISE  
Summary: [Certain] Hapus Draf kini mengikat slug ke konfirmasi, tetapi DELETE yang masih mengantre dapat berangkat setelah dialog dilepas. Kirim Ulang Tambah ke PO masih dapat melewati penolakan baca supplier saat refresh token.

Findings:
- id: P1-R4-F1  
  severity: medium  
  rule: FS12  
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:132  
  evidence: Konfirmasi hapus A saat offline, pindah ke B, lalu sambungkan kembali. Slot A masih dapat mengirim DELETE ke A. `use-command-outcome.ts:149` memeriksa identitas dan slot, sedangkan `api.ts:285` mengirim tanpa memeriksa `beforeSend`. Jika DELETE sukses, callback lama juga dapat memindahkan pengguna dari B ke daftar.  
  fix: Periksa kepemilikan dialog setelah validasi dan sebelum permintaan tertunda berangkat. Abaikan navigasi hasil jika pengguna sudah berpindah.

- id: P1-R4-F2  
  severity: medium  
  rule: FS01, FS12, R37  
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:109  
  evidence: Jalankan Periksa Data lalu Kirim Ulang. Jika POST menjawab 401 dan GET supplier menjawab 403 selama refresh token, `api.ts:321–323` masih dapat mengulang POST. Guard transport hanya memeriksa identitas dan slot. Endpoint POST hanya mensyaratkan izin tulis.  
  fix: Periksa izin baca, izin tulis, dan penolakan supplier untuk kategori serta RM yang tersimpan sebelum setiap POST. Terapkan pemeriksaan juga setelah refresh token.

- id: P1-R4-F3  
  severity: medium  
  rule: FS12  
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:20  
  evidence: `VALIDATION_ERROR` dianggap bukti bahwa percobaan pertama gagal. Validator rute juga menghasilkan kode itu sebelum handler DELETE (`apps/api/src/lib/validator.ts:13–16`). Respons tersebut dapat melepas percobaan meski hasil DELETE pertama masih belum diketahui.  
  fix: Pertahankan percobaan untuk `VALIDATION_ERROR` generik. Akhiri status belum pasti setelah respons domain yang membuktikan hasil.

- id: P1-R4-F4  
  severity: low  
  rule: FS12, DS-M07  
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:154  
  evidence: Escape menutup sheet ketika POST pertama masih berjalan. `discard()` saat penutupan gagal dan hanya dipanggil sekali. Jika jawaban kemudian hilang, sheet WO B masih terblokir oleh percobaan WO A, sementara Qty dan kurs B dapat diedit.  
  fix: Cegah penutupan manual selama pengiriman. Pastikan penutupan paksa mengakhiri kepemilikan percobaan agar sheet berikutnya dapat dibuka tanpa membawa slot lama.

- id: P1-R4-F5  
  severity: low  
  rule: FS12, DS-M07  
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:206  
  evidence: 404 rute umum mempertahankan pesan belum pasti. Namun hook bersama menganggap semua 404 sebagai penolakan akses (`use-command-outcome.ts:64–66,331–333`). Tombol Kirim Ulang tetap terkunci setelah rute pulih.  
  fix: Perlakukan 404 rute umum sebagai hasil yang masih belum pasti dan dapat dikirim ulang dengan slug, versi, dan alasan yang sama.

Round 1 status:  
P1-R3-F1: partly fixed. `po-delete-draft-dialog.tsx:132` memakai slug A dari konfirmasi, tetapi permintaan tertunda masih bisa berangkat setelah dialog A dilepas.  
P1-R3-F2: partly fixed. Guard dijalankan saat mutasi dilanjutkan dari antrean offline, tetapi tidak saat transport mengulang POST setelah refresh token.  
P1-R3-F3: fixed. Dialog tidak lagi memasang observer `skipToken` pada query detail. `use.po-delete-draft.ts:55–59` membaca detail lewat service dan mengisi cache.  
P1-R3-F4: fixed. Panel lintas tab dihapus sesuai keputusan ronde 3. Sheet yang terbuka menampilkan dan mengakui penolakan final pada `rm-supplier-compare-dialog.tsx:242–251`.  
P1-R3-F5: fixed. Disposisi ronde 3 menutup temuan ini dengan menghapus panel pemulihan setelah sheet ditutup. Delta menghapus `AddToPoRecovery`.  
P1-R3-F6: partly fixed. Konfirmasi Tutup membuang percobaan yang sudah berhenti, tetapi penutupan saat POST pertama berlangsung masih dapat membawa slot ke pembukaan berikutnya.

Coverage: Delta P1 untuk `38a019854d`, enam temuan ronde 3, pengiriman awal dan ulang, pemanggil hook serta pembantu PO bersama, dan reset cache Kandidat pada jalur login, logout, dan lintas tab.

Limitations: Review statis. Git, tes, dan gate tidak dijalankan. Delta tidak memuat hunk untuk `use-command-outcome.ts` atau `auth.cross-tab.ts`, sehingga keduanya diperiksa dari sumber lokal sebagai konteks.

## Slice P2

Verdict: REVISE
Summary: [Certain] Empat temuan medium masih terbuka. DELETE dapat mengakhiri status belum pasti tanpa bukti domain, dan POST dapat dikirim ulang setelah akses baca ditolak. Respons yang tiba setelah dialog ditutup juga dapat memblokir WO lain atau meninggalkan detail PO yang sudah dihapus di cache.

Findings:
- id: P2-R4-F1
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:20
  evidence: `DELETE_POST_REPLAY_CODES` memuat `VALIDATION_ERROR`. Validator rute dapat mengembalikan kode itu sebelum handler DELETE berjalan (`deleted-draft.route.ts:17`, `validator.ts:15`). Hook bersama memperlakukannya sebagai penolakan final dan dialog melepas percobaan, meskipun hasil DELETE pertama masih belum diketahui.
  fix: Keluarkan `VALIDATION_ERROR` generik dari daftar. Akhiri percobaan hanya untuk respons domain yang membuktikan hasilnya.
- id: P2-R4-F2
  severity: medium
  rule: R37, FS01
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:109
  evidence: Guard baca berjalan sekali di `execute`. Jika POST ulang mendapat 401 dan GET supplier mendapat 403 selama refresh token, `api.ts:321–324` dapat mengirim POST lagi. Guard transport hanya memeriksa identitas dan kepemilikan percobaan. Endpoint POST mensyaratkan izin tulis saja (`candidates.route.ts:64–65`).
  fix: Periksa izin dan penolakan baca supplier tepat sebelum setiap pengiriman fisik, termasuk setelah refresh token. Pertahankan key dan payload ketika guard menolak.
- id: P2-R4-F3
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:154
  evidence: Sheet dapat ditutup saat POST pertama berjalan. Efek pada baris 160–163 mencoba `discard()` sekali dan gagal selama pengiriman. Jika jawaban lalu hilang dan WO A sudah keluar dari daftar, sheet WO B mewarisi slot A. Tombol Tambah ke PO tetap terblokir, sementara A tidak bisa dibuka.
  fix: Blokir penutupan oleh pengguna selama pengiriman. Jika sheet ditutup oleh perubahan data, bersihkan percobaan milik sheet itu setelah pengiriman selesai.
- id: P2-R4-F4
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:90
  evidence: Jika pengguna pindah dari PO A ke PO B saat DELETE A berjalan, dialog A dilepas sebelum `ended.current` diisi. Jika DELETE kemudian berhasil, invalidasi mengecualikan detail A (`use.po-delete-draft.ts:51`) dan satu-satunya cleanup sudah lewat. Membuka kembali A dapat menampilkan draf yang sudah dihapus dari cache.
  fix: Hapus cache slug yang dikonfirmasi saat keberhasilan tiba jika dialog sudah dilepas. Jalankan navigasi sukses hanya selama dialog itu masih aktif.
- id: P2-R4-F5
  severity: low
  rule: FF02
  path: apps/web/src/features/purchase/po/delete-draft-form.schema.ts:13
  evidence: `maxLength ?? 500` mempertahankan batas lokal. Jika skema bersama menghapus batas panjang, textarea masih membatasi alasan ke 500 karakter.
  fix: Teruskan batas dari skema bersama dan biarkan `maxLength` kosong jika kontrak tidak menetapkan batas.
- id: P2-R4-F6
  severity: low
  rule: FQ01, FD05
  path: apps/web/src/features/purchase/po/use.po.ts:538
  evidence: Pemeriksaan T20 untuk invalidasi Recommendation masih memakai `form.remove` (`use.po-recommendation-reads.test.tsx:69–74`). Dialog produksi kini memakai `useActionPoDeleteDraft`, sehingga pemeriksaan itu tidak mencakup penulis yang dipakai pengguna.
  fix: Jalankan pemeriksaan T20 melalui `useActionPoDeleteDraft`.

Round 1 status:
P2-R3-F1: partly fixed. `po-command-outcome.ts:19–22` membedakan 404 rute dari 404 domain. `VALIDATION_ERROR` generik masih melepas percobaan, sesuai P2-R4-F1.  
P2-R3-F2: fixed. `po-delete-draft-dialog.tsx:74–81,125–132` menyimpan versi saat dialog dibuka dan meminta konfirmasi ulang jika versi yang ditampilkan berubah.  
P2-R3-F3: fixed. `po-detail-actions.tsx:185–192` memberi setiap slug dialog sendiri. Hasil Periksa Data dari A tidak dapat melepas slot B.  
P2-R3-F4: fixed. Sesuai keputusan pengguna, delta menghapus provider halaman. Sheet menangani penolakan final dan melepas slot di `rm-supplier-compare-dialog.tsx:242–251`.  
P2-R3-F5: partly fixed. `rm-supplier-compare-dialog.tsx:123–137` mempertahankan penolakan 403 saat pembacaan berikutnya gagal. Pengiriman ulang setelah refresh token masih dapat melewati guard, sesuai P2-R4-F2.  
P2-R3-F6: fixed. Sesuai disposisi pengguna, `use.candidates.ts:101–107` menghapus status pemulihan pembacaan di halaman setelah sheet ditutup.  
P2-R3-F7: partly fixed. `delete-draft-form.schema.ts:8` menurunkan skema form dari kontrak bersama. Fallback `500` masih ada, sesuai P2-R4-F5.

Coverage: Delta P2 untuk `38a019854d`, tujuh temuan ronde 3, kontrak DELETE dan Tambah ke PO, serta pemanggil hook bersama yang terkait. Delta tidak mengubah implementasi hook bersama. Reset cache lokal di `auth.cross-tab.ts:44` mencakup kandidat, supplier, dan approver melalui root query yang sama.

Limitations: Review statis. Berkas delta tidak memuat hunk `auth.cross-tab.ts`, sehingga pemeriksaan reset cache memakai sumber lokal. SHA checkout tidak diverifikasi secara independen. Git, tes, gate, dan browser tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted within the simplification decision (the attempt lives in its dialog; no page-level recovery). P1-R4-F2 and P2-R4-F2 are one defect; P1-R4-F3 and P2-R4-F1 are one; P1-R4-F4 and P2-R4-F3 are one.

- P1-R4-F1 (medium): accepted. Use the opt-in `ownerGuard` and `beforeSend` of fe-basis for the delete dialog: the queued DELETE checks that its dialog still owns the slot right before it leaves; a success callback of a dialog that is gone does not navigate.
- P1-R4-F2, P2-R4-F2 (medium): accepted. The `beforeSend` of "Tambah ke PO" checks the read and write keys and the last supplier 403 for the stored category and RM before every POST, also the resend after a token refresh.
- P1-R4-F3, P2-R4-F1 (medium): accepted. A generic `VALIDATION_ERROR` keeps the attempt; only a domain answer that proves the outcome ends it.
- P1-R4-F4, P2-R4-F3 (medium): accepted. The user cannot close the sheet while a send runs; when a data change closes the sheet, its attempt is cleared once the send ends.
- P2-R4-F4 (medium): accepted. On a success after the dialog unmounted, evict the cache of the confirmed slug; navigate only while that dialog is active.
- P1-R4-F5, P2-R4-F5, P2-R4-F6 (low): accepted as their fix lines say.
