# CODE review r3 — mutation-outcome-states (fix-only, user exception after the cap)

- scope: fix-only
- Reviewed SHA: 9fad3bc14 (delta 77a7087db..9fad3bc14, 19 files, 3 slices)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only` (user override of the family rule)
- Verdict: REVISE in all 3 slices

## Slice a reply

Verdict: REVISE
Summary: [Certain] H3 masih terbuka. Simpan pertama yang menunggu koneksi belum mengunci halaman, dan respons dari sheet lama dapat menghapus kunci percobaan yang lebih baru.

Round 2 status: H1 → fixed  
H2 → fixed  
H3 → partly fixed  
M1 → fixed  
M2 → fixed  
M3 → fixed  
M4 → fixed  
M5 (c-F2, c-F3) → fixed  
L (a-F7) → fixed

Findings:

- id: a-F1
  severity: high
  rule: FS10, FS12, BR15
  path: apps/web/src/hooks/use-command-outcome.ts:189
  evidence: [Certain] Tahan respons Simpan A, akhiri sesi act-as, lalu mulai Simpan B pada PO yang sama. Saat respons A tiba, `api.ts:260–264` melempar error identitas. Callback A memanggil `setAttempt(null)`, dan `tracking-detail.tsx:175–176` menghapus percobaan B tanpa memeriksa pemiliknya. Jika pembacaan terminal kemudian melepas sheet B, pemulihan akses dapat membuka Simpan baru dengan kunci berbeda saat B masih berjalan.
  fix: Cocokkan kunci dan identitas sebelum memperbarui atau menghapus percobaan milik halaman. Uji respons A yang tiba setelah B mulai.

- id: a-F2
  severity: high
  rule: FS10, FS12, BR2, BR15
  path: apps/web/src/hooks/use-command-outcome.ts:176
  evidence: [Certain] Saat offline, `mutateAsync` menunggu sebelum `mutationFn` mendaftarkan percobaan di baris 110–118. Halaman masih memegang `null`. Jika hook dilepas lalu dipasang kembali pada halaman yang sama, hook baru dapat mengantrikan payload yang sama. Saat koneksi pulih, kedua mutasi dapat mengirim dengan UUID berbeda.
  fix: Ambil kunci pada pemilik state sebelum mutasi masuk antrean. Uji pelepasan dan pemasangan ulang hook saat Simpan pertama masih terjeda.

- id: a-F3
  severity: medium
  rule: FS12, BR6, BR7
  path: apps/web/src/hooks/use-command-outcome.ts:238
  evidence: [Certain] Buka kembali sheet saat Kirim Ulang dari sheet lama masih berjalan. Jika responsnya 403, error tetap di hook lama dan sheet baru menawarkan Kirim Ulang lagi. Jika responsnya `REASON_REQUIRED`, percobaan dihapus dan sheet baru menutup lewat `tracking-shipment-form-body.tsx:107–110`. Pengguna kehilangan draf dan pesan penolakan.
  fix: Teruskan hasil Kirim Ulang ke sheet yang dipulihkan melalui pemilik percobaan. Pertahankan penolakan akses, atau buka kunci draf dengan pesan untuk kode pasca-replay yang terdaftar.

- id: a-F4
  severity: medium
  rule: FS12, BR9, BR13
  path: apps/web/src/lib/query-refresh.ts:24
  evidence: [Certain] Jalankan Periksa Data dua kali saat offline ketika target aktif belum memiliki data. TanStack `queryClient.ts:520–525` melepas promise refetch yang terjeda karena `throwOnError: true`. Pemanggilan kedua membatalkannya, lalu `query.ts:783–788` melempar `CancelledError` tanpa penangan.
  fix: Pastikan setiap promise refetch yang terjeda memiliki penangan penolakan. Uji Periksa Data berulang saat offline dengan target tanpa data cache.

Coverage: Seluruh delta slice a, keenam file yang ditunjuk, dan jalur terkait pada pemilik state, API, serta TanStack Query. Saya memeriksa kunci, identitas, kode pasca-replay, dan pemisahan hasil Simpan dari refresh serta Periksa Data.

Limitations: Review statis dan baca-saja. SHA checkout dan hasil tes serta gate mengacu pada bukti penulis. Saya tidak menjalankan Git, tes, atau gate.
## Slice b reply

Verdict: REVISE
Summary: [Certain] Respons simpan dari PO sebelumnya dapat menghapus pengunci dan menutup sheet PO yang sedang aktif. Pengguna kemudian bisa mengirim ulang pengiriman yang masih berjalan dengan kunci baru. Sheet yang dipulihkan juga kehilangan penanganan beberapa hasil “Kirim Ulang”.

Round 2 status: H1 → fixed  
H3 → partly fixed  
M3 → fixed  
M4 → fixed  
M5 → fixed  
L (b-F5, c-F6, c-F7) → fixed

Findings:
- id: b-F1
  severity: high
  rule: FS10, FS12, BR2, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:175
  evidence: `outside delta`. Rute `$poSlug/index.tsx:12` merender `TrackingDetail` tanpa `key`, sehingga perpindahan cepat dari PO A ke B dapat mempertahankan komponen yang sama. Mulai POST pada A, pindah ke B, lalu mulai POST pada B. Jika A berhasil lebih dulu, `use-command-outcome.ts:205` menghapus percobaan B melalui callback yang tidak memeriksa pemiliknya. `tracking-shipment-form-body.tsx:152` kemudian menutup sheet B melalui callback di `tracking-detail.tsx:147`. “Tambah Pengiriman” muncul saat POST B masih berjalan. Payload B dapat terkirim lagi dengan kunci baru dan membuat pengiriman kedua jika kuantitas tersisa cukup. Callback penutup yang sama juga dapat menutup sheet “Lihat” pengiriman lain pada PO yang sama.
  fix: Kaitkan perubahan pengunci dengan identitas, target, dan kunci percobaan. Batasi penutupan pada editor yang terkait dengan hasil tersebut. Uji penyelesaian dua POST dalam urutan terbalik setelah perpindahan PO.

- id: b-F2
  severity: medium
  rule: FS12, FQ08, BR7, BR11
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:109
  evidence: Mulai “Kirim Ulang” untuk edit, lalu pulihkan sheet melalui “Buka Form” setelah pembacaan terminal. Jika permintaan lama mendapat `STALE_VERSION` atau `REASON_REQUIRED`, hook lama menghapus percobaan dan menyimpan kegagalan pada instansinya sendiri. Hook yang baru tetap `idle`, sehingga efek di baris 109 menutup sheet dan membuang draf tanpa menampilkan kegagalan. Uji draf di `tracking-shipment-sheet.test.tsx:1189` memakai mock `idle` dan tidak menjalankan transisi ini.
  fix: Teruskan hasil percobaan ke sheet yang dipulihkan. Tutup pada konfirmasi sukses. Untuk penolakan pasca-replay yang diizinkan, buka kunci form, pertahankan draf, dan tampilkan kegagalan.

- id: b-F3
  severity: medium
  rule: FS12, BR6
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:97
  evidence: Buka kembali sheet saat “Kirim Ulang” masih berjalan, seperti pada `tracking-detail-send-lock.test.tsx:189`. Jika permintaan lama kemudian mendapat 403, `use-command-outcome.ts:238` menyimpan penolakan pada hook lama. Percobaan yang diterima hook baru hanya kembali ke fase `uncertain` di baris 249. Hook baru tidak melihat 403, sehingga `canResend` di baris 295 mengaktifkan “Kirim Ulang” lagi.
  fix: Simpan alasan penghentian resend bersama percobaan. Terapkan alasan itu pada visibilitas tombol dan saat handler menerima permintaan resend. Uji 401, 403, dan 404 setelah sheet dipulihkan.

Coverage: Delta slice b dan temuan ronde 2 yang terkait, termasuk M5 bagian c-F4 dan c-F5. Saya menelusuri pengunci lintas unmount, identitas saat kirim, kode pasca-replay, refresh gagal atau terjeda, pemisahan “Periksa Data”, dan klaim pada bukti keamanan.

Limitations: Review statis dan hanya baca. SHA serta hasil tes dan gate berasal dari bukti penulis. Saya tidak menjalankan Git, tes, atau gate, dan tidak mengubah berkas.
## Slice c reply

Verdict: REVISE
Summary: [Certain] Respons terlambat dari sesi lama dapat menghapus kunci percobaan yang masih berjalan di sesi baru. Jika pembacaan terminal kemudian menutup sheet, pengguna dapat mengirim perintah yang sama dengan kunci baru. Dua bagian dokumentasi juga perlu diselaraskan dengan perilaku sheet.

Round 2 status: H1 → fixed  
H3 → partly fixed  
M6 → fixed  
L (d-F3) → fixed  
L (d-F4) → fixed  
L (e-F2) → fixed

Findings:

- id: c-F1
  severity: high
  rule: FS10, FS12, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:176
  evidence: `outside delta`. Pemulihan act-as dapat mengganti identitas tanpa meninggalkan halaman (`use.act-as-session.ts:74`). Jika sesi lama masih menunggu respons A dan sesi baru sudah mengirim B, respons A ditolak oleh pemeriksaan identitas (`api.ts:279`). Handler A memanggil `setAttempt(null)` (`use-command-outcome.ts:189`), dan halaman menghapus B tanpa membandingkan kunci. Jika pembacaan terminal menutup sheet B sebelum responsnya tiba, pemulihan akses dapat membuka form baru. Dengan kuantitas tersisa yang cukup, payload B dapat terkirim lagi dengan kunci baru.
  fix: Kaitkan setiap perubahan pada percobaan dengan kunci dan identitasnya. Terapkan perubahan hanya jika percobaan itu masih tercatat di halaman. Uji respons sesi lama yang tiba saat percobaan sesi baru berjalan.

- id: c-F2
  severity: medium
  rule: FS12, BR14
  path: .agents/skills/frontend-dev-flow/references/rules.md:131
  evidence: FS12 dan `frontend-api-client/references/client.md:359` mewajibkan semua form tulis lain milik komponen yang sama menjadi hanya-baca. `tracking-detail.tsx:129` tetap meneruskan `writable` ke tabel produksi saat percobaan pengiriman aktif. Dialog produksi masih dapat menyimpan (`tracking-production-dialog.tsx:248`).
  fix: Batasi aturan pada form yang berbagi slot percobaan. Sebutkan sheet pengiriman lain pada PO yang sama sebagai contoh pilot.

- id: c-F3
  severity: medium
  rule: FS12, BR15
  path: docs/architecture/0013-mutation-outcome-states.md:51
  evidence: Poin 8 kini mencakup percobaan yang masih berjalan, tetapi baris 57 selalu menempatkan sheet yang dibuka kembali dalam status belum pasti. Diagram baris 120 juga baru menyerahkan percobaan setelah respons hilang. `tracking/ui.md:116–119` menetapkan bahwa sheet menampilkan `Menyimpan...` saat pengiriman masih berjalan.
  fix: Tunjukkan penyerahan kunci, payload, dan fase saat pengiriman dimulai. Jelaskan status sheet saat dibuka kembali sebelum dan sesudah respons dinyatakan hilang.

Coverage: Seluruh delta enam berkas slice C dan temuan ronde 2 yang terkait. Saya menelusuri penguncian saat sheet dilepas, pemeriksaan identitas saat kirim, kode pasca-replay, serta jalur refresh setelah simpan dan `Periksa Data`.

Limitations: Review statis dan hanya-baca. SHA dan hasil gate berasal dari bukti penulis. Skenario respons terlambat ditelusuri dari kode tanpa menjalankan pengujian.
## Dispositions (author)

Checked at 9fad3bc14. Duplicates merged: R3-H1 = a-F1, b-F1, c-F1; R3-M1 = a-F3, b-F2, b-F3.

| ID | Findings | Severity | Disposition | Evidence |
|---|---|---|---|---|
| R3-H1 | a-F1, b-F1, c-F1 | high | Accepted | `tracking-detail.tsx:175-176` replaces or clears the attempt without comparing its key; a stale continuation (old act-as session, or another PO: the route renders `TrackingDetail` without a `poSlug` key, `$poSlug/index.tsx:11`) clears the lock of a send that is still running |
| R3-H2 | a-F2 | high | Accepted | `use-command-outcome.ts:110-118` registers the attempt inside `mutationFn`; an offline-paused submit holds no lock, so a remounted hook can queue a second key |
| R3-M1 | a-F3, b-F2, b-F3 | medium | Accepted | A resend result (403, post-replay code) lands in the old hook instance only; the restored sheet re-offers "Kirim Ulang" or closes and drops the draft |
| R3-M2 | a-F4 | medium | Accepted | `query-refresh.ts:24` leaves a paused refetch promise without a rejection handler; a second check cancels it (`CancelledError`) |
| R3-M3 | c-F2 | medium | Accepted | FS12 text makes every other write form of the owner read-only; the production dialog stays writable. Narrow the text to forms that share the attempt slot |
| R3-M4 | c-F3 | medium | Accepted | ADR 0013 item 8 and the sequence diagram still hand the attempt over after the lost answer |

High and medium findings remain after the user-approved fix-only round; they go to the user.
