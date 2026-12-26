# CODE review r2 — Recommendation approval, track fe-purchase

- Reviewed commit: 2be1db0e49 (delta fb04901d73..2be1db0e49, apps only, branch feature/recommendation-approval-v3-fe-purchase)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_b7cabefe563f
- Verdict: REVISE (P1: 1 high, 2 medium, 4 low; P2: 1 high, 5 medium, 4 low; 5 shared defects). Round 1: 13 fixed, 9 partly fixed
- Round: 2
- Review checkout: detached scratch checkout at 2be1db0e49; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: [Certain] Tambah ke PO mempertahankan key dan payload selama percobaan masih dapat dijangkau, tetapi kehilangan jalur pemulihan ketika WO hilang dari daftar. Kirim Ulang juga tetap aktif setelah akses baca supplier ditolak. Pada hook Hapus Draf, percobaan menyimpan versi dan alasan tanpa mengikatnya ke slug PO asal.

Findings:
- id: P1-R2-F1
  severity: medium
  rule: FS12, BR27, DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:130
  evidence: Status dan Kirim Ulang hanya tampil jika percobaan cocok dengan WO yang sedang dipilih. Jika alokasi terakhir berhasil dan jawabannya hilang, Periksa Data dapat membuat daftar menghapus baris atau menjawab 403. `candidates-list.tsx:89` dan `:302` lalu menutup sheet. Percobaan masih mengunci Tambah ke PO pada baris lain, tetapi pengguna tidak bisa membuka kembali baris asal. Berpindah tab atau kategori juga melepas komponen pemilik percobaan.
  fix: Simpan percobaan di halaman dan tampilkan pemulihan yang tetap tersedia saat baris hilang. Uji alokasi terakhir dari daftar, lalu jalankan Periksa Data sebelum Kirim Ulang.

- id: P1-R2-F2
  severity: medium
  rule: FS01, R37
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:292
  evidence: Kirim Ulang hanya memeriksa `canResend` dan tampil sebelum cabang `readDenied`. Pada sesi act-as yang kehilangan key baca tetapi masih memegang key tulis dan key Forecast, GET supplier dapat menjawab 403 dengan izin terkini sementara daftar masih terbuka. Tombol tetap mengirim POST, yang menurut `api.md:251` hanya mensyaratkan key tulis.
  fix: Terapkan pemeriksaan baca dan tulis pada Kirim Ulang. Blokir POST setelah GET supplier menjawab 403 dan pertahankan percobaan untuk pemeriksaan.

- id: P1-R2-F3
  severity: high
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:82
  evidence: Percobaan menyimpan `identity` dan `body`. Pengiriman ulang mengambil slug dari render terbaru. Jika halaman detail yang sama berpindah dari draf A ke draf B saat hasil DELETE A belum pasti, Kirim Ulang dapat mengirim versi dan alasan A ke slug B. Jika versi cocok dan izin mengizinkan, DELETE dapat menghapus B.
  fix: Ikat percobaan ke slug saat konfirmasi. Gunakan slug itu untuk pengiriman, pemeriksaan, dan eviksi. Tampilkan pemulihan pada detail PO yang sesuai.

- id: P1-R2-F4
  severity: low
  rule: FS01
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:202
  evidence: Guard bersama kini mengembalikan `null` saat act-as. Pemanggil Forecast masih mengisi `eligible` di `use.recommendation-bulk.ts:31`, sehingga tombol konfirmasi tetap aktif. Klik tidak mengirim permintaan dan tidak memberi alasan.
  fix: Terapkan aturan act-as yang sama pada kelayakan di pemanggil Forecast dan tampilkan alasannya sebelum konfirmasi.

- id: P1-R2-F5
  severity: low
  rule: DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:336
  evidence: Saat hasil belum pasti, Qty dan kurs masih bisa diedit. Kirim Ulang tetap memakai nilai awal, sehingga nilai yang terlihat bisa berbeda dari payload yang dikirim. Sheet juga bisa ditutup langsung melalui `onOpenChange` di baris 241.
  fix: Tampilkan Qty dan kurs percobaan dalam mode baca saja. Minta konfirmasi sebelum menutup sheet dengan hasil yang belum pasti.

- id: P1-R2-F6
  severity: low
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:107
  evidence: `refreshQueryKeys` kosong. Invalidasi berjalan terpisah tanpa meneruskan hasilnya. Jika pembacaan ulang gagal setelah alokasi berhasil, hook tidak dapat menampilkan peringatan bahwa data terbaru gagal dimuat.
  fix: Hubungkan pembacaan ulang ke outcome layer dan tampilkan peringatan dengan aksi Muat Ulang pada halaman yang tetap terbuka.

- id: P1-R2-F7
  severity: low
  rule: FU08, AC49
  path: apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx:69
  evidence: Satu baris legacy mengaktifkan subjudul lama untuk seluruh daftar campuran. Subjudul itu menyatakan seluruh WO belum masuk draf, padahal baris Rekomendasi dapat mencakup WO yang sudah teralokasi penuh.
  fix: Gunakan subjudul ringkasan untuk daftar dan batasi petunjuk persetujuan atau koreksi pada baris legacy.

Round 1 status:
P1-R1-F1: fixed. Reset sesi menghapus root kandidat dan approvers. `candidates-card.tsx:102` juga mensyaratkan key baca sebelum merender unit.
P1-R1-F2: fixed. `components/index.tsx:132` membuang kategori yang ditolak tab tujuan. Guard tetap menolak kategori terlarang pada URL langsung.
P1-R1-F3: fixed. `candidates-list.tsx:89` membatalkan pilihan saat pembacaan kategori menjawab 403. Tes mencakup urutan 409 lalu 403.
P1-R1-F4: partly fixed. Kirim Ulang memakai key dan body awal. Pemulihan tidak tersedia saat baris asal hilang dari daftar.
P1-R1-F5: partly fixed. Baris legacy menjelaskan akses baca dan sheet melewati GET supplier jika key baca tidak ada. Kirim Ulang masih tersedia setelah GET supplier menjawab 403.
P1-R1-F6: fixed. Kandidat WO menahan persetujuan tunggal dan massal selama act-as. Pemanggil bersama di Forecast masih memiliki regresi pada kontrol konfirmasi.
P1-R1-F7: fixed. `use.candidates.legacy-closed.test.tsx:100` memakai tiga query aktif dan memeriksa pembacaan ulang serta satu write untuk tiap mutasi.
P1-R1-F8: fixed. Tes memeriksa Disetujui 80 KG, Teralokasi 30 KG, dan Sisa 50 KG pada baris yang sama.
P1-R1-F9: fixed. Tes Cetak terpilih memeriksa bahwa hanya baris pilihan yang tercetak dan jumlah permintaan approvers tetap nol.
P1-R1-F10: partly fixed. Daftar yang hanya berisi baris Rekomendasi memakai subjudul baru. Daftar campuran masih memakai subjudul lama.

Coverage: Delta P1, seluruh temuan P1 ronde 1, serta pemanggil yang terdampak pada auth, Forecast, dan detail PO. Delta tidak mengubah implementasi bersama `use-command-outcome`. Jalur create, replace, dan updateFinancials tetap sama dalam `useFormPurchaseOrder`.
Limitations: Review statis terhadap delta, sumber terkait, dan kontrak yang tersedia. Git, tes, gate, dan browser tidak dijalankan. Keadaan runtime dan identitas checkout tidak diverifikasi secara independen.

## Slice P2

Verdict: REVISE
Summary: [Certain] Pada `2be1db0e49`, DELETE mempertahankan body setelah 429 dan memeriksa identitas sebelum dikirim. Percobaan hapus masih dapat memakai slug PO lain, dan beberapa jalur pemulihan kehilangan hasil atau akses ke pengiriman ulang.

Findings:
- id: P2-R2-F1
  severity: high
  rule: FS12
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:82
  evidence: Attempt menyimpan `identity` dan `body` tanpa slug. Jika komponen detail tetap terpasang saat parameter pindah dari PO A ke PO B, `resend()` mengirim body A ke slug B. Server dapat menghapus B jika versi, status, dan izin cocok.
  fix: Ikat attempt ke slug asal. Tampilkan dan jalankan pemulihan hanya untuk slug tersebut. Tambahkan regresi perpindahan dari PO A ke PO B saat hasil A belum pasti.

- id: P2-R2-F2
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/use.po-delete-draft.ts:93
  evidence: Cabang 404 dan 409 membaca status sebelum klasifikasi. Jalur pengiriman ulang juga menerima 400 dan 422 berdasarkan status saja. Respons 404 tanpa body dapat menampilkan “Draft sudah dihapus” meski server belum membuktikannya.
  fix: Pertahankan attempt untuk respons tanpa body. Selesaikan status belum pasti hanya setelah respons membuktikan hasilnya, termasuk 404 PO tidak ditemukan yang didokumentasikan.

- id: P2-R2-F3
  severity: medium
  rule: FD05, DS-M07
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:62
  evidence: Submit mengambil versi langsung dari cache, sedangkan validasi alasan dan isi dialog masih memakai `po`. Jika cache menerima versi 5 sebelum dialog merendernya, konfirmasi atas versi 3 dapat menghapus versi 5 tanpa peninjauan.
  fix: Gunakan status, versi, dan syarat alasan dari detail yang sama. Minta konfirmasi baru jika detail berubah sebelum submit.

- id: P2-R2-F4
  severity: medium
  rule: DS-M07
  path: apps/web/src/features/purchase/po/components/po-delete-draft-outcome.tsx:42
  evidence: Panel pemulihan mengabaikan hasil `flow.resend()`. Jika detail gagal dimuat sementara dan pengiriman ulang berhasil, hook kembali ke `idle`. Pengguna kembali melihat “Gagal memuat PO” tanpa mengetahui penghapusan berhasil.
  fix: Tangani hasil `deleted` dari panel pemulihan. Jalankan navigasi ke daftar seperti pada keberhasilan dari dialog.

- id: P2-R2-F5
  severity: medium
  rule: FS12, DS-M07, BR27
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:241
  evidence: Setelah alokasi terakhir berhasil dengan jawaban hilang, “Periksa Data” dapat membuat pembacaan kategori menjawab 403. `candidates-list.tsx:88` lalu menutup sheet. Attempt masih di hook, tetapi pengguna kehilangan akses ke “Kirim Ulang” untuk key yang tersimpan.
  fix: Tampilkan pemulihan attempt di luar sheet baris. Pertahankan replay yang memenuhi izin meski baris hilang, dan sembunyikan aksi lama.

- id: P2-R2-F6
  severity: medium
  rule: R37, FS01
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:292
  evidence: Jika pembacaan supplier menjawab 403 saat hasil POST belum pasti, `readDenied` menyembunyikan supplier. “Kirim Ulang” masih dapat mengirim POST karena tombol hanya memeriksa `canResend`. API POST mensyaratkan key tulis, sedangkan R37 juga mensyaratkan akses baca.
  fix: Periksa akses baca dan tulis sebelum replay. Pertahankan status belum pasti dan tampilkan alasan akses saat pengiriman diblokir.

- id: P2-R2-F7
  severity: low
  rule: FF08
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:97
  evidence: Konfirmasi penghapusan masih memakai `Dialog` langsung. `ConfirmDialog` hanya dipakai untuk konfirmasi menutup hasil yang belum pasti.
  fix: Gunakan `ConfirmDialog` varian `destructive` untuk konfirmasi penghapusan.

- id: P2-R2-F8
  severity: low
  rule: FF01, FF02
  path: apps/web/src/features/purchase/po/delete-draft-form.schema.ts:13
  evidence: `.extend()` mengganti field `reason` dengan schema baru yang mengulang trim dan batas 500 karakter. Perubahan batas di kontrak bersama dapat membuat validasi form berbeda.
  fix: Turunkan validasi alasan yang terisi dari field kontrak bersama. Tambahkan hanya aturan form untuk alasan kosong dan alasan wajib.

- id: P2-R2-F9
  severity: low
  rule: DS-M07
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:107
  evidence: `refreshQueryKeys: []` membuat outcome menganggap refresh berhasil. Refetch sebenarnya berjalan dari `onCommit`, sehingga kegagalannya tidak muncul sebagai peringatan setelah penyimpanan.
  fix: Hubungkan pembacaan pascapenyimpanan ke hasil refresh pada outcome. Pertahankan pesan berhasil dan tampilkan aksi “Muat Ulang” saat refresh gagal.

- id: P2-R2-F10
  severity: low
  rule: DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:336
  evidence: Qty dan kurs masih bisa diedit selama status belum pasti. “Kirim Ulang” tetap memakai payload awal, sehingga nilai pada layar dapat berbeda dari nilai yang dikirim.
  fix: Jadikan Qty dan kurs read-only selama attempt belum pasti. Tampilkan nilai dari payload yang tersimpan.

Round 1 status:
P2-R1-F1: partly fixed — 502 dan 429 mempertahankan attempt, tetapi beberapa 4xx masih dianggap bukti dari status saja (`use.po-delete-draft.ts:93–112`).
P2-R1-F2: partly fixed — hasil GET disimpan dan reload memblokir submit, tetapi submit dapat mengambil versi cache yang belum dirender (`use.po.ts:570`, `po-delete-draft-dialog.tsx:77`).
P2-R1-F3: partly fixed — panel halaman bertahan setelah detail menjawab 404, tetapi panel mengabaikan replay yang berhasil (`po-detail-page.tsx:84–87`, `po-delete-draft-outcome.tsx:42`).
P2-R1-F4: fixed — penutupan fase `gone` menuju daftar dan cleanup menghapus cache detail (`po-delete-draft-dialog.tsx:84–90`, `use.po-delete-draft.ts:63–66`).
P2-R1-F5: fixed — `mutationFn` memeriksa identitas konfirmasi dan meneruskan guard ke transport (`use.po.ts:551–556`).
P2-R1-F6: partly fixed — daftar menampilkan alasan akses dan GET supplier dilewati tanpa key baca, tetapi replay masih tersedia setelah GET supplier menjawab 403 (`candidates-list.tsx:114–116`, `rm-supplier-compare-dialog.tsx:121–125`, `:292`).
P2-R1-F7: partly fixed — form memakai resolver dan converter DTO, tetapi mengganti validasi field alasan bersama (`po-delete-draft-dialog.tsx:43–44`, `delete-draft-form.schema.ts:11–22`).
P2-R1-F8: partly fixed — judul, label aksi, dan posisi peringatan sudah sesuai. Konfirmasi hapus masih memakai `Dialog` langsung (`po-delete-draft-dialog.tsx:97–114`, `:125–134`).
P2-R1-F9: fixed — sel Sumber memakai primitive tabel dan label Priority bertipe enum bersama (`po-lines-table.tsx:86`, `po.labels.ts:5`).
P2-R1-F10: fixed — tes membedakan versi awal 3 dan hasil GET 5, lalu memeriksa body DELETE tanpa pembaruan props (`po-delete-draft-dialog.test.tsx:226–236`).
P2-R1-F11: fixed — tes merender halaman detail dengan PO Lokal dan key Impor saja, lalu memeriksa penolakan dan ketiadaan Sumber (`po-detail-page.delete.test.tsx:146–152`).
P2-R1-F12: fixed — tes membuka dialog, memeriksa alasan opsional, lalu memastikan body kosong hanya membawa `expected_version` (`po-detail-page.delete.test.tsx:161–173`).

Coverage: Delta P2, 12 temuan ronde 1, kontrak baca dan hapus, pemulihan Tambah ke PO, kolom Sumber, serta reset cache kandidat dan approvers. Penelusuran statis menemukan perubahan cache bersifat aditif. Implementasi hook outcome bersama serta jalur `create`, `replace`, dan `updateFinancials` berada di luar hunk perubahan.

Limitations: Review statis berdasarkan delta dan sumber terkait. SHA tidak diverifikasi secara independen. Git, tes, gate, dan browser tidak dijalankan.

## Dispositions (orchestrator, ARC)

All findings are accepted. P1-R2-F3 and P2-R2-F1 are one defect; P1-R2-F1 and P2-R2-F5 are one; P1-R2-F2 and P2-R2-F6 are one; P1-R2-F5 and P2-R2-F10 are one; P1-R2-F6 and P2-R2-F9 are one.

- P1-R2-F3, P2-R2-F1 (high): accepted. Bind the delete attempt to the slug of the confirmation; send, check, and evict with that slug only; show the recovery only on the detail of that slug. Regression: the detail moves from draft A to draft B while A is uncertain; "Kirim Ulang" never sends to B.
- P1-R2-F1, P2-R2-F5 (medium): accepted. Keep the "Tambah ke PO" attempt at the page level with a recovery notice that stays when the row leaves the list or the sheet closes (a 403 reread included). Test: the last allocation with a lost answer, "Periksa Data", then "Kirim Ulang".
- P1-R2-F2, P2-R2-F6 (medium): accepted. "Kirim Ulang" of "Tambah ke PO" requires the read and the write access; after a supplier GET answers 403 the POST is blocked, the attempt stays for the check, and the access reason shows.
- P2-R2-F2 (medium): accepted. Classify every delete outcome before the status branches; a 404, 409, 400, or 422 without a proving body keeps the attempt; only a documented proving answer ends it.
- P2-R2-F3 (medium): accepted. The submit uses the status, the version, and the reason rule of the same detail that the dialog shows; when the detail changed before the submit, ask for a new confirmation.
- P2-R2-F4 (medium): accepted. The recovery panel handles the `deleted` result of `flow.resend()` and navigates to the list, as the dialog success does.
- P1-R2-F4, P1-R2-F5/P2-R2-F10, P1-R2-F6/P2-R2-F9, P1-R2-F7, P2-R2-F7, P2-R2-F8 (low): accepted as their fix lines say. For P1-R2-F4 the Forecast caller is outside fe-purchase: if the fix needs a file outside the Ownership row, stop with Outcome: checkpoint and name it.
