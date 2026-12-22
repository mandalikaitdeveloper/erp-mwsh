# CODE review of the QC error focus, round 1

- Reviewed commit: `9fcabe374` (`63743280d..9fcabe374`)
- Reviewer: codex (Codex CLI 0.179.0, Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high, two slices
- Builder: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| A-F1, B-F1 lost answer shown as a failure | high | Accepted. The user took the four dialogs out (Tambah Lampiran, Hapus Lampiran, Selesaikan Pinjaman, `QCReasonDialog`). Their source and tests are back at `63743280d`. They get DS-M07 and FS12 in their own change (L456) |
| B-F2 `../../` import | high | Closed: the file left the change |
| A-F2 second save moves no focus | medium | Accepted, fixed: `focusFirstError` is `onInvalid` of `handleSubmit` in every dialog. RED, then GREEN (L609) |
| A-F3 react-hook-form focuses again | medium | Upload dialog: closed, left the change. Same cause in the other dialogs: `shouldFocusError: false` in all five forms |
| A-F4 the close question takes the focus back | medium | Closed for `QCReasonDialog`, which left the change. Not reachable in the five dialogs: their close is off while a save runs, and the question covers "Kirim Ulang" |
| A-F5 disabled select | medium | Accepted, fixed: the request waits for the select to open. RED, then GREEN |
| A-F6 error text not linked to the file button | low | Accepted, fixed in `arrival-files.tsx` with `aria-describedby` |
| A-F7, B-F4 no failing run for some tests | low, medium | Accepted. The named tests left the change. A mutation check broke each focus call of the five dialogs: 11, 9, and 2 tests failed |
| B-F3 tests start with the focus on the target | medium | Accepted, fixed: each save starts from its button, and the test waits for `aria-invalid` |
| B-F5 ledger rows in the task table | low | Accepted, fixed |
| B-F6 copied wrapper | low | Accepted, fixed: `QCFormError` holds `data-form-error` and `tabIndex` |

## Reply, slice A (Terima Fisik, reason dialog, attachments)

Verdict: REVISE
Summary: [Certain] Saya meninjau 10 berkas pada 9fcabe374 dan menelusuri jalur penolakan hingga kontrol formulir. Penyimpanan ulang dapat melewati fokus, dan dialog lama masih memperlakukan jawaban yang hilang sebagai penolakan. Perbaiki jalur tersebut dan uji fokus setelah callback tertunda selesai.
Findings:
- id: F1
  severity: high
  rule: FS10, FS12, DS-M07, FQ08
  path: apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx:87-93
  evidence: [Certain] Server menyimpan unggahan, lalu koneksi putus. onError memfokuskan pesan kegagalan dan membiarkan judul diedit. Perubahan judul menghasilkan kunci baru di incoming/qc-mutation.ts:15-18. Jalur sama ada di attachment-delete-dialog.tsx:65-72 dan qc-reason-dialog.tsx:111-114 tanpa recovery. docs/DESIGN.md:916 mewajibkan migrasi saat dialog ini diubah.
  fix: Gunakan useQCCommand milik halaman untuk operasi tersebut. Kunci data saat hasil belum pasti. Pertahankan kunci dan payload untuk Kirim Ulang. Fokuskan hanya penolakan pasti dan uji FQ08.
- id: F2
  severity: medium
  rule: FU10, DS-O04, N2-N4
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:232-263
  evidence: [Certain] Simpan dua kali tanpa Packing List. receive-documents.tsx:32-39 hanya mengamati nilai berkas. Galat manual pada kolom tak terdaftar bertahan, sehingga React Hook Form melewati onValid kedua. Tidak ada onInvalid atau ref berkas untuk memindahkan fokus. Hal serupa terjadi jika konfirmasi tetap kosong di qc-reason-dialog.tsx:124-139,156.
  fix: Berikan focusFirstError sebagai onInvalid pada kedua handleSubmit. Uji dua penolakan berturut-turut untuk tombol berkas dan kotak konfirmasi.
- id: F3
  severity: medium
  rule: FU10, DS-O04, N3
  path: apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx:49-52
  evidence: [Likely] Tekan Unggah dengan Tipe dokumen dan Judul kosong. SelectForm tidak meneruskan field.ref, sedangkan InputForm meneruskannya. React Hook Form 7.85.0 memanggil _focusError lagi melalui setTimeout setelah onInvalid. Judul dapat merebut fokus dari Tipe dokumen setelah waitFor pada attachment-dialogs.test.tsx:602 lolos.
  fix: Atur shouldFocusError ke false pada formulir unggah. Pastikan fokus tetap pada Tipe dokumen setelah timer React Hook Form selesai.
- id: F4
  severity: medium
  rule: FU10, DS-O04, N2
  path: apps/web/src/features/qc/components/qc-reason-dialog.tsx:79-80
  evidence: [Likely] Saat Kirim Ulang pada Balik Pengeluaran berjalan, aktifkan Tutup lewat keyboard. Jika STALE_VERSION tiba saat pertanyaan terbuka, acknowledge menutup pertanyaan dan melepas kunci fokus. Setelah animasi, leave-unknown-save.tsx:17-18 mengembalikan fokus ke tombol pembuka yang kini bertuliskan Batal, menimpa fokus pesan.
  fix: Tunda fokus sampai onCloseAutoFocus pertanyaan selesai seperti alur 110%. Batalkan permintaan fokus jika sesi berakhir. Uji penolakan selama pertanyaan terbuka.
- id: F5
  severity: medium
  rule: FU10, DS-O04, N2-N3, L590
  path: apps/web/src/features/qc/use.focus-first-error.ts:25-29
  evidence: [Certain] Pada DIRECT, simpan saat daftar gudang masih dimuat. Server menolak gudang tersimpan yang sudah nonaktif dengan 422. receive-item.tsx:197-207 menampilkan satu SelectForm nonaktif tanpa pesan root. Hook menandai permintaan selesai sebelum menemukan target. Saat daftar tersedia, fokus tidak berpindah.
  fix: Jika hanya gudang yang ditolak dan masih dimuat, fokuskan pesan yang dapat menerima fokus atau tunggu kontrol aktif dalam sesi yang sama. Uji dengan respons daftar tertunda.
- id: F6
  severity: low
  rule: FU05, DS-O04
  path: apps/web/src/features/qc/attachment/components/attachment-dropzone.tsx:52-58
  evidence: [Certain] Setelah berkas ditolak, fokus kembali ke Pilih file. data-field-error tidak menghubungkan tombol dengan teks galat yang sudah tampil. Masalah yang sama ada di arrival-files.tsx:72,121. Pembaca layar tidak mendapat deskripsi galat dari tombol saat fokus kembali.
  fix: Beri pesan id unik dengan useId dan gunakan aria-describedby pada tombol selama pesan tampil. Uji deskripsi aksesibelnya.
- id: F7
  severity: low
  rule: L009
  path: docs/plans/2026-12-22-qc-error-focus.md:36
  evidence: [Certain] Catatan menyatakan tes hapus ditulis setelah implementasi tanpa RED. Tidak ada bukti uji mutasi sesuai docs/conventions/testing-policy.md:24-28. Untuk alasan kosong, fokus bawaan React Hook Form dapat meloloskan attachment-dialogs.test.tsx:624 meski callback fokus dihapus.
  fix: Uji mutasi setiap jalur fokus secara terpisah dan catat hasilnya di ledger. Pastikan hilangnya fokus pada pesan server menggagalkan tes.
Coverage: 10 berkas, pemanggil, formulir bersama, sesi, konfirmasi 110%, respons terlambat, pengiriman ulang, kunci idempotensi, dan bukti keamanan. Tidak ada panggilan API per baris baru atau N+1 dalam diff.
Limitations: Tinjauan statis sesuai tugas. Saya memakai hasil verifikasi penulis tanpa menjalankan tes, build, gate, browser, atau pembaca layar.

## Reply, slice B (Issue, Penyerahan)

Verdict: REVISE
Summary: [Certain] Selesaikan Pinjaman memperlakukan jawaban yang hilang sebagai penolakan dan memfokuskan pesan gagal. Empat dialog lain membedakan penolakan pasti dari hasil yang belum pasti.
Findings:
- id: F1
  severity: high
  rule: FS10, FS12, DS-M07, FQ08
  path: apps/web/src/features/qc/issue/components/issue-settlement-dialog.tsx:68-69
  evidence: Server menyimpan penyelesaian 2 unit, lalu koneksi putus. Penanganan semua galat memfokuskan pesan gagal dan membiarkan formulir bisa diedit. Mengubah jumlah menjadi 3 menghasilkan kunci baru, seperti pada apps/web/src/test/qc/issue/use.issue.test.tsx:124-143. Jalur lama memakai useQCMutation tanpa perlindungan jawaban hilang (use.issue.ts:75-80, issue.service.ts:49-54). docs/DESIGN.md:916 mewajibkan penerapan FS12 saat dialog ini diubah.
  fix: Gunakan useQCCommand pada halaman seperti Pengembalian. Pertahankan kunci dan isi selama hasil belum pasti, kunci kolom, dan sediakan Kirim Ulang. Fokuskan kesalahan hanya setelah penolakan pasti. Uji jawaban hilang dan pengiriman ulang sesuai FQ08.
- id: F2
  severity: high
  rule: FA05
  path: apps/web/src/features/qc/issue/components/issue-settlement-dialog.tsx:11
  evidence: Impor baru dari folder issue/components menuju akar qc memakai ../../use.focus-first-error. Jalur lintas folder ini melanggar aturan wajib FA05.
  fix: Gunakan @/features/qc/use.focus-first-error seperti pada empat dialog lainnya.
- id: F3
  severity: medium
  rule: FQ02, T2
  path: apps/web/src/test/qc/issue/issue-return.test.tsx:112-115, apps/web/src/test/qc/penyerahan/penyerahan-actions.test.tsx:157-160
  evidence: Radix memfokuskan Jumlah pertama dan Alasan saat dialog masing-masing dibuka. Untuk jumlah -1 atau alasan kosong, fireEvent.click tidak memindahkan fokus ke tombol. Pemeriksaan activeElement bisa langsung lolos sebelum muncul pesan, sekalipun fokus setelah penolakan rusak.
  fix: Fokuskan tombol simpan sebelum klik. Tunggu pesan validasi atau aria-invalid pada kolom tujuan, lalu periksa activeElement dengan toBe.
- id: F4
  severity: medium
  rule: L009, T2
  path: docs/plans/2026-12-22-qc-error-focus.md:36
  evidence: Catatan T2 menyebut tes penyelesaian ditulis sesudah implementasi tanpa RED. Tidak ada bukti uji mutasi untuk jumlah -1 dan penolakan server atas alasan di apps/web/src/test/qc/issue/issue-return.test.tsx:125-140. docs/conventions/testing-policy.md:24-28 mewajibkan bukti tersebut.
  fix: Nonaktifkan masing-masing panggilan fokus secara terpisah. Pastikan tes terkait gagal, pulihkan kode, lalu catat hasil gagal dan lulus di ledger.
- id: F5
  severity: low
  rule: docs/ai-development-flow.md §7
  path: docs/plans/2026-12-22-qc-error-focus.md:35-37
  evidence: Saat membaca Ledger di baris 55-61, peninjau menemukan tabel kosong. Tiga baris bukti dengan tujuh kolom berada dalam tabel Tasks dengan delapan kolom.
  fix: Pindahkan ketiga baris bukti ke tabel Ledger.
- id: F6
  severity: low
  rule: AGENTS.md §3 DRY
  path: apps/web/src/features/qc/issue/components/issue-dialog.tsx:266
  evidence: Untuk penolakan tanpa kolom, kelima dialog menyalin pembungkus data-form-error dan tabIndex yang sama. Perubahan target fokus berikutnya harus diperbarui di setiap salinan.
  fix: Satukan penanda dan tabIndex dalam komponen pesan QC yang dipakai kelima dialog. Pertahankan perilaku pemanggil di luar rencana.
Coverage: 9fcabe374. Lima dialog Issue dan Penyerahan, empat berkas tes, pemanggil, komponen formulir, serta hook fokus, sesi, dan perintah. Idempotensi dan pengiriman ulang tercakup di F1. Saya memeriksa penguncian, respons terlambat, buka ulang, urutan fokus, dan pesan formulir. Tidak ada panggilan API per baris baru atau kondisi balapan baru yang teridentifikasi.
Limitations: Tinjauan hanya baca memakai bukti penulis. Saya tidak menjalankan tes, build, pemeriksaan otomatis, peramban, atau pembaca layar. Hasil lengkap test:ui menunggu CI.
