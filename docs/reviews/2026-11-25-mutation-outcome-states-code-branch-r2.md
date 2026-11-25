# CODE review r2 — mutation-outcome-states (whole branch, Standard, delta, last round)

- Reviewed SHA: 77a7087db (delta 9a90a6a86..77a7087db, 34 files, 5 slices)
- Reviewer: Codex CLI 0.172.0, model `gpt-6.2-sol`, effort `xhigh`, `codex exec -s read-only` (user override of the
  family rule: the reviewer shares the `openai` family with `gpt-6-luna`; plan → Roster change 2026-11-25)
- Verdict: REVISE in all 5 slices

## Slice a reply

Verdict: REVISE  
Summary: [Certain] Callback lama dan pembukaan ulang sheet saat kirim ulang masih berjalan dapat mengizinkan kunci baru saat hasil sebelumnya belum pasti. Batas satu percobaan per PO juga membuang percobaan kedua karena sheet pengiriman lain masih bisa menyimpan.

Round 1 status: s1-F1 → fixed  
s1-F2 → fixed  
s1-F3 → fixed  
s1-F4 → partly fixed  
s1-F5 → fixed  
s1-F6 → fixed  
s1-F7 → partly fixed  
s2-F1 → fixed  
s2-F2 → fixed  
s2-F3 → fixed  
s2-F4 → fixed  
s2-F5 → partly fixed  
s2-F8 → fixed  
s2-F9 → fixed  
s5-F1 → fixed  
s5-F5 → fixed

Findings:

- id: a-F1  
  severity: high  
  rule: FS10, FS12  
  path: apps/web/src/hooks/use-command-outcome.ts:110  
  evidence: `submit` memeriksa `status` dan `pendingAttempt` dari render yang membuat callback. Simpan referensi `submit` saat idle, panggil hingga hasilnya tidak pasti, lalu panggil referensi yang sama dengan payload berbeda. `finally` sudah melepas `inFlight.current`, sehingga panggilan kedua lolos dan `use-command-key.ts:11–13` menerbitkan kunci baru.  
  fix: Simpan penguncian percobaan dalam state yang dapat dibaca langsung oleh callback lama. Tetapkan penguncian sebelum melepas `inFlight` dan uji dua panggilan melalui referensi `submit` yang sama.

- id: a-F2  
  severity: high  
  rule: FS10, FS12  
  path: apps/web/src/hooks/use-command-outcome.ts:50  
  evidence: `outside delta`. `inFlight` hanya berlaku selama satu mount sheet. Saat `Kirim Ulang` masih berjalan, respons 403 dari pembacaan detail menutup sheet dan mempertahankan percobaan (`tracking-detail.tsx:200–218`). Setelah `Periksa Akses` dan `Buka Form`, pengguna dapat membuang percobaan dari sheet baru saat kirim ulang lama masih berjalan. Jika kuantitas mencukupi, submit baru dengan kunci lain dapat membuat pengiriman kedua.  
  fix: Simpan status kirim aktif bersama percobaan di pemilik state yang tetap terpasang. Cegah buang percobaan dan submit baru sampai pengiriman aktif selesai.

- id: a-F3  
  severity: medium  
  rule: FS10, FS12  
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:147  
  evidence: Saat percobaan A tersimpan, `Lihat` membuka pengiriman B dengan `IGNORE_PENDING_ATTEMPT`. Form B masih dapat menampilkan `Simpan` karena `readOnly` hanya memeriksa akses dan mode (`tracking-shipment-form-body.tsx:89`). Jika hasil simpan B tidak pasti lalu pembacaan terminal menutup sheet, kunci B hilang tanpa konfirmasi. Pemeriksaan revisi server menolak revisi lama, tetapi pengguna tetap kehilangan jalur untuk memastikan hasil B.  
  fix: Terapkan mode baca saja pada sheet pengiriman lain selama percobaan A masih ada. Uji bahwa `Lihat` pada B tidak dapat mengirim mutasi.

- id: a-F4  
  severity: medium  
  rule: FS12  
  path: apps/web/src/hooks/use-command-outcome.ts:130  
  evidence: `onCommit` dipanggil di dalam `try` yang menangani hasil mutasi, baik pada `submit` maupun `resend` (`:179`). Jika callback melempar setelah respons sukses, hook menolak hasil simpan. Pada `submit`, `TypeError` bahkan menyimpan kembali percobaan yang sudah terkonfirmasi sebagai `uncertain`.  
  fix: Batasi penanganan kegagalan mutasi pada `mutateAsync`. Tangani kegagalan `onCommit` dan pemilihan target sebagai kegagalan penyegaran sambil tetap mengembalikan hasil simpan sukses.

- id: a-F5  
  severity: medium  
  rule: FS12  
  path: apps/web/src/lib/query-refresh.ts:16  
  evidence: Satu target yang hilang atau dinonaktifkan menghentikan seluruh penyegaran sebelum `refetchQueries` dipanggil. Dengan dua key, satu hilang dan satu detail masih tersedia, detail tetap lama meski dapat dimuat ulang.  
  fix: Muat ulang target yang tersedia. Gabungkan hasilnya dengan status target yang hilang agar hasil keseluruhan tetap `false`.

- id: a-F6  
  severity: medium  
  rule: FS12  
  path: apps/web/src/hooks/use-command-outcome.ts:202  
  evidence: `checkData()` memakai target yang sama dengan penyegaran setelah commit. Pemanggil menambahkan `changes` ke target itu (`use.tracking.ts:255–261`). Jika pembacaan riwayat gagal saat detail dan pengiriman berhasil, `Periksa Data` tetap menampilkan kegagalan meski semua pembacaan BR13 berhasil.  
  fix: Pisahkan target `Periksa Data` dari target setelah commit. Uji bahwa kegagalan pembacaan riwayat tidak mengubah hasil `Periksa Data`.

- id: a-F7  
  severity: low  
  rule: FQ01, FQ07  
  path: apps/web/src/test/hooks/use.command-outcome.test.tsx:178  
  evidence: Tes `discard` mengubah payload pada submit berikutnya (`:199`), sehingga tetap lulus jika reset kunci dihapus. Tes di `:72` dan `:94` mengulang skenario `Periksa Data` gagal. Tes di `:205` hanya memeriksa pemulihan dari `refresh-failed`.  
  fix: Kirim payload yang sama setelah `discard` dan bandingkan kedua kunci. Gunakan salah satu tes duplikat untuk membuktikan bahwa `Periksa Data` yang berhasil tetap mempertahankan percobaan tidak pasti.

Coverage: Saya memeriksa seluruh delta slice a dan kedelapan file yang disebutkan. Saya menelusuri pemanggil tracking serta pemeriksaan replay dan revisi server untuk menilai kunci, identitas, kode pasca-replay, penyegaran, dan pemulihan sheet.

Limitations: Review statis ini memakai diff dan bukti verifikasi penulis. SHA checkout, tes, dan gate tidak saya verifikasi ulang sesuai batas baca saja. Saya satu keluarga GPT‑6 dengan salah satu builder, sehingga syarat reviewer lintas keluarga masih terbuka.
## Slice b reply

Verdict: REVISE
Summary: [Certain] Pembacaan terminal masih dapat membuka jalan bagi pembuatan pengiriman kedua dengan kunci baru saat permintaan pertama belum selesai. Delta melindungi upaya yang sudah tercatat, tetapi masih mengizinkan pengeditan pengiriman lain yang hasilnya tidak bisa disimpan jika respons hilang.

Round 1 status: s2-F1 → fixed
s2-F2 → fixed
s2-F3 → fixed
s2-F4 → fixed
s2-F5 → partly fixed
s2-F6 → fixed
s2-F7 → fixed
s2-F8 → fixed
s2-F10 → fixed
s1-F1 → fixed
s5-F1 → fixed
s5-F5 → partly fixed

Findings:
- id: b-F1
  severity: high
  rule: FS10, FS12, BR2, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:200
  evidence: outside delta. `use-command-outcome.ts:117–143` menyimpan upaya pertama di variabel lokal sampai permintaan gagal. Jika GET detail mendapat 404 saat POST masih berjalan, halaman melepas sheet. GET dapat pulih melalui retry 404 (`lib/query.ts:8–14`) sebelum POST selesai. Karena halaman belum memiliki upaya tertunda, “Tambah Pengiriman” muncul kembali. Sheet baru dapat mengirim payload yang sama dengan kunci baru. Bila kuantitas tersisa cukup, kedua POST dapat membuat pengiriman.
  fix: Simpan pengunci pengiriman di halaman sebelum POST dimulai. Pertahankan pengunci saat sheet dilepas dan ubah menjadi upaya tertunda jika hasil POST tidak pasti.

- id: b-F2
  severity: medium
  rule: FS10, FS12, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:147
  evidence: Saat upaya A tertunda, baris B berlabel “Lihat”. Sheet B tetap menawarkan “Simpan” karena `tracking-shipment-form-body.tsx:85–89` menentukan akses tulis dari kapabilitas PO. Jika respons simpan B hilang, `IGNORE_PENDING_ATTEMPT` membuang kunci dan payload B. Pengaman revisi menolak pengulangan PATCH dengan revisi lama setelah commit. Pengguna tetap kehilangan cara memastikan hasil B dengan kunci yang sama.
  fix: Untuk mempertahankan batas satu upaya per PO, buka pengiriman lain dalam mode baca saja dan blokir submit di handler. Uji bahwa membuka B tidak mengirim mutasi dan upaya A tetap tersedia.

- id: b-F3
  severity: medium
  rule: FS12, BR13
  path: apps/web/src/features/purchase/tracking/use.tracking.ts:255
  evidence: `refreshQueryKeys` kini mencakup `changes`. `checkData()` memakai daftar yang sama dengan refresh pascacommit (`use-command-outcome.ts:86–98,201–206`). Jika detail dan pengiriman berhasil dimuat tetapi riwayat gagal, “Periksa Data” melaporkan kegagalan meski semua pembacaan yang diwajibkan BR13 berhasil.
  fix: Gunakan target khusus “Periksa Data” yang mencakup detail PO, daftar pengiriman, dan detail pengiriman saat edit. Sertakan riwayat pada refresh pascacommit.

- id: b-F4
  severity: medium
  rule: FD05, BR9
  path: apps/web/src/features/purchase/tracking/use.tracking.ts:260
  evidence: Jika GET riwayat pertama masih berjalan tanpa data cache ketika simpan berhasil, TanStack Query 5.104 memakai kembali promise GET itu saat `refetchQueries` (`query.ts:595–608`). Jika respons berisi data sebelum commit, `query-refresh.ts:23–35` tetap menganggapnya segar karena hitungan pembaruan naik. Riwayat dapat melewatkan perubahan baru tanpa memunculkan pemberitahuan refresh.
  fix: Pastikan refresh pascacommit memulai pembacaan baru untuk target yang sudah memiliki GET aktif tanpa data cache. Uji dengan menahan respons GET riwayat sampai sesudah simpan berhasil.

- id: b-F5
  severity: low
  rule: BR11
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:117
  evidence: Payload yang dipulihkan menjadi `defaultValues`, sehingga `isDirty` bernilai `false`. Jika resend ditolak dengan `REASON_REQUIRED`, form terbuka kembali dengan perubahan pengguna. Menekan “Batal” sebelum mengetik apa pun langsung membuang draf karena pemeriksaan di baris 128 tidak meminta konfirmasi.
  fix: Gunakan data tersimpan sebagai dasar pemeriksaan perubahan, termasuk saat nilai awal yang ditampilkan berasal dari upaya tertunda.

Coverage: Delapan file slice b, delta yang disediakan, dan jalur pendukung untuk identitas saat pengiriman, kode pascareplay, refresh gagal atau tertunda, serta pemulihan upaya setelah pembacaan terminal. Bukti keamanan dan hasil pemeriksaan dari penulis turut diperiksa.

Limitations: SHA dan hasil pemeriksaan diterima dari penulis. Skenario ditelusuri lewat pembacaan kode. Verifikasi lintas keluarga model untuk kontribusi builder GPT memerlukan reviewer dari keluarga lain.
## Slice c reply

Verdict: REVISE
Summary: [Certain] Saat satu pengiriman berstatus belum pasti, tombol “Lihat” masih membuka form pengiriman lain yang bisa menyimpan. Jika respons penyimpanan kedua hilang, halaman membuang percobaannya. Guard revisi menolak PATCH dengan revisi lama, tetapi klien masih bisa mengirim ulang edit dengan key baru tanpa mengetahui hasil percobaan pertama.

Round 1 status:
s3-F1 → partly fixed  
s3-F2 → fixed  
s3-F3 → partly fixed  
s3-F4 → fixed  
s3-F5 → partly fixed  
s3-F6 → fixed

Findings:
- id: c-F1
  severity: high
  rule: FS10, FS12, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:147
  evidence: outside delta. Baris 132 mengubah aksi menjadi “Lihat”, tetapi form menentukan hak tulis sendiri di `tracking-shipment-form-body.tsx:85–89`. Pengguna bisa menyimpan pengiriman B saat percobaan A masih tertunda. Jika respons B hilang, `IGNORE_PENDING_ATTEMPT` membuang key dan payload B. Terminal read berikutnya bisa menutup form B, lalu form yang dibuka kembali bisa mengirim dengan key baru. Tes di `tracking-detail.test.tsx:297` memeriksa bahwa A bertahan, tetapi tidak memeriksa apakah form B bisa menyimpan.
  fix: Jadikan form pengiriman lain hanya-baca selama A tertunda. Tambahkan tes UI yang membuktikan form B tidak dapat mengirim PATCH.

- id: c-F2
  severity: medium
  rule: FQ08
  path: apps/web/src/test/purchase/tracking/use.tracking.test.tsx:791
  evidence: Tes pergantian identitas tetap lulus jika `resend()` langsung mengembalikan `blocked` saat offline. Tes di baris 820 juga menerima `refresh-failed` tanpa membuktikan query benar-benar berstatus `paused`.
  fix: Pastikan mutasi terjeda sebelum mengganti identitas. Tunggu query target memiliki data, lalu periksa `fetchStatus === "paused"` setelah commit.

- id: c-F3
  severity: medium
  rule: FQ07, BR11
  path: apps/web/src/test/purchase/tracking/use.tracking.test.tsx:736
  evidence: Perbandingan key menerima pola `[undefined, undefined, K1, K2]`. Tes `STALE_VERSION` di baris 742 juga tetap lulus jika cache diinvalidasi dengan `refetchType: "none"` atau jika detail pengiriman ikut dimuat ulang.
  fix: Periksa empat panggilan dan UUID pada setiap body. Setelah `STALE_VERSION`, periksa jumlah panggilan detail pengiriman dan status invalidasi cache.

- id: c-F4
  severity: medium
  rule: FQ02, AC11
  path: apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx:1126
  evidence: Tes replay `STALE_VERSION` memeriksa bahwa “Simpan” muncul kembali. Tes tetap lulus jika fieldset masih terkunci setelah hasil replay.
  fix: Periksa fieldset aktif dan draft tetap utuh. Pertahankan asersi bahwa “Simpan” dinonaktifkan sampai data dimuat ulang.

- id: c-F5
  severity: medium
  rule: FQ02
  path: apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx:1141
  evidence: Kedua tes penolakan aksi menunggu 50 ms tanpa memastikan mock `submit` atau `resend` benar-benar mengembalikan `sent: false`. Tes tetap lulus jika handler tidak terpanggil.
  fix: Pasang spy pada cabang yang mengembalikan `sent: false`. Tunggu spy terpanggil, lalu periksa sheet dan atom notifikasi.

- id: c-F6
  severity: low
  rule: "-"
  path: apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx:35
  evidence: `createCanResendOverride` selalu bernilai `undefined`. Tes `TypeError` di baris 1173 juga mengulang kasus tabel di baris 1187.
  fix: Hapus override yang tidak terpakai. Pertahankan satu kasus `TypeError` beserta asersi bahwa sheet tetap terbuka.

- id: c-F7
  severity: low
  rule: AC6
  path: apps/web/src/test/purchase/tracking/tracking-detail.test.tsx:375
  evidence: Tes berlabel AC6 hanya menjalankan simpan pertama dengan refresh sukses. Replay dari percobaan yang kehilangan respons diuji di baris 249.
  fix: Pindahkan label AC6 ke tes yang menjalankan “Kirim Ulang”.

Coverage: Memeriksa delta keenam file `tracking-detail.test.tsx`, `tracking-form.test.ts`, `tracking-real-date-picker.test.tsx`, `tracking-shipment-sheet.test.tsx`, `tracking.service.test.ts`, dan `use.tracking.test.tsx`. Menelusuri penyimpanan key dan payload, identitas saat offline, kode pascareplay, hasil refresh, “Periksa Data”, serta pemulihan percobaan setelah terminal read dan saat pengiriman lain dibuka.

Limitations: Review statis dan hanya-baca. Tidak menjalankan Git, tes, atau gate. Status eksekusi dan SHA mengacu pada bukti yang diberikan author.
## Slice d reply

Verdict: REVISE  
Summary: [Certain] Panel “Lihat” masih bisa menyimpan perubahan pengiriman kedua saat PO memiliki percobaan tertunda. Jika respons penyimpanan kedua hilang, halaman membuang kuncinya. Panduan formulir juga masih salah menggolongkan sebagian respons 5xx.

Round 1 status: s4-F1 → fixed  
s4-F2 → fixed  
s4-F3 → fixed  
s4-F4 → partly fixed  
s4-F5 → partly fixed  
s4-F6 → fixed  
s4-F7 → fixed

Findings:
- id: d-F1
  severity: high
  rule: FS10, FS12, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:147
  evidence: **outside delta.** Saat percobaan A tertunda, pengguna dapat memilih “Lihat” untuk pengiriman B. Form B menghitung izin tulis sendiri dan tetap bisa menyimpan (`tracking-shipment-form-body.tsx:85–101`). Jika respons B hilang, `IGNORE_PENDING_ATTEMPT` membuang payload dan kuncinya. Pembacaan terminal berikutnya menutup panel dan menghilangkan status B. Saat B dibuka kembali, formulir dapat mengirim kunci baru dengan revisi terbaru. Pembanding revisi server hanya memeriksa revisi yang dikirim (`tracking.service.ts:701`).
  fix: Jadikan panel pengiriman lain hanya-baca selama satu percobaan tertunda. Tambahkan uji dengan pengguna yang memiliki izin tulis dan pastikan form kedua tidak memanggil layanan simpan.

- id: d-F2
  severity: medium
  rule: FS12
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:49
  evidence: Pengecualian baru mengarahkan semua 5xx pada operasi S11 ke status tidak pasti. FS12 dan AC5 menetapkan bahwa respons pertama 503 dengan kode domain selain `INTERNAL_SERVER_ERROR` adalah kegagalan terkonfirmasi.
  fix: Pilih pesan berdasarkan hasil `classifyMutationOutcome` untuk percobaan pertama. Gunakan daftar kode pasca-replay untuk menilai penolakan “Kirim Ulang”.

- id: d-F3
  severity: low
  rule: FS12
  path: .agents/skills/frontend-api-client/references/client.md:356
  evidence: Frasa “confirmed send” menyebut pengiriman permintaan sebagai syarat pesan sukses. `use-command-outcome.ts:124–132` mengembalikan `sent: true` setelah mutasi berhasil.
  fix: Nyatakan bahwa pemanggil menampilkan pesan sukses hanya setelah respons server mengonfirmasi keberhasilan penyimpanan.

- id: d-F4
  severity: low
  rule: FS12
  path: .agents/skills/frontend-api-client/SKILL.md:15
  evidence: `apiErrorCode` sudah masuk daftar ekspor di `references/client.md:8`. Daftar utama di halaman skill masih melewatkannya, sehingga satu bagian dari s4-F4 tersisa.
  fix: Tambahkan `apiErrorCode` ke daftar ekspor `@/lib/api` di halaman skill.

Coverage: Saya membaca seluruh delta enam file slice d dan mencocokkannya dengan tujuh temuan putaran pertama, FS10, FS12, FQ07, FQ08, serta bagian terkait dari plan dan ADR 0013. Saya juga menelusuri kode penjaga identitas, penolakan pasca-replay, pemisahan refresh setelah simpan dari “Periksa Data”, dan penyimpanan percobaan saat akses terputus atau pengiriman lain dibuka.

Limitations: SHA dan hasil gate berasal dari bukti penulis. Saya memakai diff yang disediakan dan pemeriksaan statis file lokal sesuai batas baca saja. Slice lain berada di luar cakupan tinjauan ini.
## Slice e reply

Verdict: REVISE
Summary: [Certain] Saat satu upaya tertunda sudah tersimpan, membuka pengiriman lain masih memungkinkan edit yang kehilangan kunci jika hasilnya tidak pasti. ADR 0013 juga belum menyebut bahwa uji FQ08 harus memverifikasi respons replay.

Round 1 status:  
s4-F6 → partly fixed  
s5-F1 → fixed  
s5-F2 → partly fixed  
s5-F3 → fixed  
s5-F4 → fixed  
s5-F5 → fixed  
s5-F6 → fixed  
s5-F7 → fixed  
s5-F8 → fixed  
s5-F9 → fixed

Findings:

- id: e-F1
  severity: high
  rule: FS10, FS12, BR15
  path: apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:147
  evidence: [Certain] `outside delta`. Saat A tertunda, tombol `Lihat` untuk B membuka form yang tetap bisa menyimpan karena `tracking-shipment-form-body.tsx:85–101` menghitung izin tulis sendiri. Jika PATCH B commit dan responsnya hilang, `IGNORE_PENDING_ATTEMPT` membuang kunci B. Respons GET PO 403 kemudian menutup form B tanpa konfirmasi. Saat akses pulih, hanya A bisa dipulihkan. B dapat dibuka lagi dan dikirim dengan kunci baru. Pengecekan di `tracking.service.ts:701` menolak revisi lama, tetapi menerima revisi terbaru. Jika pengguna lain sempat mengubah kembali nilai B, pengiriman ulang edit yang sama bisa tercatat sebagai perubahan baru.
  fix: Teruskan mode hanya baca sampai ke form pengiriman lain selama slot upaya tertunda terisi. Uji bahwa `Lihat` tetap berfungsi dan tidak bisa mengirim PATCH, lalu verifikasi A dapat dipulihkan setelah respons terminal.
- id: e-F2
  severity: low
  rule: FQ08
  path: docs/architecture/0013-mutation-outcome-states.md:68
  evidence: [Certain] ADR sudah mencantumkan lima jalur uji dan serah terima ke halaman. Namun frasa “a resend with the same key and payload” hanya menetapkan isi permintaan. FQ08 di `rules.md:144` juga mewajibkan resend menerima respons replay.
  fix: Nyatakan bahwa resend menerima respons replay dan menghasilkan satu konfirmasi sukses, sesuai FQ08 dan `patterns.md:182`.

Coverage: Seluruh delta enam berkas slice e, yaitu ADR 0013, `tracking/ui.md`, panduan keamanan frontend, dua berkas desain frontend, dan katalog OWASP. Saya mencocokkan temuan putaran pertama dengan aturan, hook, alur sheet, pengecekan revisi server, dan pengujian terkait. Pemeriksaan mencakup identitas saat kirim, kode yang membuka form, pemisahan hasil refresh, dan pemulihan upaya tertunda.

Limitations: Review statis sesuai batas baca-saja. Hasil gate dan pengujian berasal dari bukti builder. SHA checkout tidak diverifikasi secara independen.
## Dispositions (author, at the cap)

Checked against the code at 77a7087db. Duplicates merged: H1 = a-F3, b-F2, c-F1, d-F1, e-F1; H3 = a-F2, b-F1; M3 = a-F6, b-F3.

| ID | Findings | Severity | Disposition | Owner | Evidence |
|---|---|---|---|---|---|
| H1 | a-F3, b-F2, c-F1, d-F1, e-F1 | high | Accepted | FE | `tracking-detail.tsx:147` passes `IGNORE_PENDING_ATTEMPT`; `tracking-shipment-form-body.tsx:85-89` keeps "Simpan" for another shipment |
| H2 | a-F1 | high | Accepted | FE | `use-command-outcome.ts:110` reads the lock from the render closure |
| H3 | a-F2, b-F1 (outside delta) | high | Accepted | FE | The page stores the attempt only after a failure; a terminal read during an in-flight send drops the lock |
| M1 | a-F4 | medium | Accepted | FE | `onCommit` runs inside the mutation try (`use-command-outcome.ts:130,179`) |
| M2 | a-F5 | medium | Accepted | FE | `query-refresh.ts:16` returns before any refetch when one target is missing |
| M3 | a-F6, b-F3 | medium | Accepted | FE | `checkData` uses the post-commit targets incl. `changes` (`use.tracking.ts:255-261`) |
| M4 | b-F4 | medium | Accepted | FE | `query-core` `query.ts:595-608` reuses an in-flight fetch without data |
| M5 | c-F2, c-F3, c-F4, c-F5 | medium | Accepted | FE | Tests pass without proving the paused state, the UUIDs, the unlocked fieldset, or the refused branch |
| M6 | d-F2 | medium | Accepted | ARC | `server-errors-and-dialogs.md:49` says every 5xx is uncertain; FS12 says a 5xx with another domain code is a failure |
| L | a-F7, b-F5, c-F6, c-F7 | low | Accepted | FE | Weak or duplicate tests; restored payload not dirty; AC6 label |
| L | d-F3, d-F4, e-F2 | low | Accepted | ARC | Wording in `client.md:356`, `SKILL.md:15`, ADR 0013 item 11 |

Round 2 is the Standard cap. High and medium findings remain open, so the loop stops here and goes to the user
(`review-loop.md` step 7, flow §5).
