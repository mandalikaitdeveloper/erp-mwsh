# CODE review r1 — Recommendation approval, track fe-purchase

- Reviewed commit: fb04901d73 (range 635ad3cbfe..fb04901d73, apps only, branch feature/recommendation-approval-v3-fe-purchase)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 2 parallel slices (P1 Kandidat WO tab, T62; P2 PO detail, Hapus Draf, sweep, T63 and T65)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca workers
- Verdict: REVISE (P1: 1 high, 5 medium, 4 low; P2: 5 medium, 6 low; one medium shared)
- Round: 1
- Review checkout: detached scratch checkout at fb04901d73; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: [Certain] Pada `fb04901d73`, cache Kandidat WO dapat menampilkan data dari akun sebelumnya. Perpindahan tab yang sah juga dapat berakhir 403, dan penolakan akses dapat meninggalkan aksi lama terbuka.

Findings:
- id: P1-R1-F1
  severity: high
  rule: FS01, BR21, BR27
  path: apps/web/src/features/purchase/po/candidates/candidates.queries.ts:8
  evidence: Cache kandidat hanya dibedakan menurut kategori dan periode. Login dan logout membersihkan cache personal, tetapi `auth.cross-tab.ts:30` tidak menyertakan kandidat atau approvers. Jika akun Forecast membuka LOCAL lalu akun Purchase dengan key kandidat masuk di tab browser yang sama, akun Purchase dapat langsung melihat baris alur baru dari cache yang masih segar. Arah sebaliknya juga bermasalah. `candidates-card.tsx:49` menonaktifkan pengambilan approvers tanpa key baca, tetapi baris 98 tetap merender `CandidatesUnits` dari cache.
  fix: Pisahkan cache kandidat menurut sesi dan cakupan akses, atau hapus cache terkait ketika identitas atau izin berubah. Syaratkan key baca PO saat merender `CandidatesUnits`. Uji pergantian akun pada kategori dan periode yang sama.

- id: P1-R1-F2
  severity: medium
  rule: FS01, FD04, AC56
  path: apps/web/src/features/purchase/po/components/index.tsx:180
  evidence: Perpindahan tab mempertahankan `category` lama. Pengguna dengan kandidat dan baca LOCAL serta baca IMPORT mendapat 403 saat berpindah dari Draf IMPORT ke Kebutuhan WO, meski LOCAL tersedia. Pintasan “Buat PO dari WO” pada baris 171 memakai patch yang sama. Sebaliknya, pengguna Forecast dengan baca LOCAL mendapat 403 saat berpindah dari Kebutuhan WO IMPORT ke Draf.
  fix: Saat berpindah tab, pertahankan kategori jika tersedia di tab tujuan. Jika kategori tidak tersedia, hapus parameter itu agar guard memilih kategori pertama yang diizinkan. Pertahankan penolakan untuk URL langsung dengan kategori terlarang.

- id: P1-R1-F3
  severity: medium
  rule: FS01, BR27, AC28d
  path: apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx:274
  evidence: Setelah mutasi mendapat `RECOMMENDATION_LEGACY_CLOSED`, pembacaan ulang kategori dapat menjawab 403 sambil mempertahankan data lama di cache. Alert pada baris 151 mengganti isi tabel, tetapi sheet di luar cabang itu tetap terbuka karena `selectedCandidate` masih ditemukan. Pengguna masih dapat menekan aksi lama setelah kategori ditolak.
  fix: Tutup pilihan detail dan sembunyikan aksi lama saat pembacaan kategori menjawab 403. Uji dari sheet yang sudah terbuka, lalu kembalikan 409 pada mutasi dan 403 pada pembacaan ulang.

- id: P1-R1-F4
  severity: medium
  rule: FS10, FS12, DS-M07
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:191
  evidence: Jika POST berhasil tetapi jawabannya hilang, sheet menampilkan kegagalan umum dan mengaktifkan kembali input. Mengubah payload atau membuka ulang sheet membuat key baru di `use.candidates.ts:69–77`. Akibatnya, percobaan berikutnya dapat menjadi alokasi kedua. Jika percobaan pertama menutup unit legacy, percobaan dengan key baru juga dapat mendapat 409 dan menyembunyikan keberhasilan pertama.
  fix: Tangani hasil yang belum pasti lewat `use-command-outcome`. Simpan key dan payload awal untuk “Kirim Ulang” hingga hasilnya diketahui. Uji respons yang hilang setelah alokasi terakhir menutup unit.

- id: P1-R1-F5
  severity: medium
  rule: FS01, R37
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:117
  evidence: Endpoint supplier mensyaratkan key baca menurut `api.md:249`, tetapi query supplier tidak memeriksa `canReadPo`. Alasan “Perlu akses baca PO” berada di cabang yang baru tampil setelah supplier berhasil dimuat. Pada halaman Kandidat WO, `candidates-card.tsx:96` juga menyembunyikan jalan masuk ke sheet bagi pengguna Forecast tanpa key baca. Jalur tanpa key baca tidak dapat menampilkan alasan yang ditetapkan `ui.md:32`.
  fix: Tampilkan alasan akses pada aksi legacy yang tersedia dari halaman. Lewati query supplier saat key baca tidak ada. Uji dari halaman dengan respons API yang sesuai kontrak.

- id: P1-R1-F6
  severity: medium
  rule: FS01
  path: apps/web/src/features/purchase/po/candidates/components/candidate-work-order-panel.tsx:165
  evidence: Tombol persetujuan WO tunggal hanya memeriksa key kandidat. Persetujuan massal memakai pemeriksaan yang sama di `use.candidates.ts:207`. Keduanya tetap menawarkan dan mengirim persetujuan saat act-as, meski `api.md:252` menetapkan `forbidActAs`.
  fix: Terapkan pemeriksaan act-as pada aksi persetujuan tunggal dan massal. Uji bahwa sesi act-as tidak dapat mengirim kedua aksi.

- id: P1-R1-F7
  severity: low
  rule: FQ01, T62
  path: apps/web/src/test/purchase/po/candidates/use.candidates.legacy-closed.test.tsx:85
  evidence: Tes menyemai cache lalu memeriksa `isInvalidated`. Tidak ada query baca aktif. Mutasi yang hanya menandai cache kedaluwarsa tetap lulus meski tidak menjalankan pembacaan ulang yang diminta T62.
  fix: Pasang query kandidat dan PO yang aktif. Untuk keempat mutasi, periksa pembacaan ulang dan tepat satu permintaan tulis.

- id: P1-R1-F8
  severity: low
  rule: FQ02, AC49
  path: apps/web/src/test/purchase/po/candidates/components/candidates-list.recommendation.test.tsx:60
  evidence: Satu-satunya assertion untuk kolom Disetujui memakai nilai 60 KG, sama dengan nilai Teralokasi. Kolom Disetujui yang keliru membaca `allocated_qty` tetap lulus.
  fix: Pertahankan kasus revisi 60 KG. Tambahkan baris dengan nilai Disetujui, Teralokasi, dan Sisa yang berbeda, lalu periksa ketiganya.

- id: P1-R1-F9
  severity: low
  rule: FQ04, T62
  path: apps/web/src/test/purchase/po/candidates/components/candidates-card.forecast.test.tsx:67
  evidence: Tes cetak untuk akun Forecast hanya menekan “Cetak / PDF”. T62 juga meminta bukti bahwa “Cetak terpilih” bekerja tanpa permintaan approvers.
  fix: Pilih satu dari dua baris, tekan “Cetak terpilih”, lalu periksa isi laporan dan pastikan tidak ada permintaan approvers.

- id: P1-R1-F10
  severity: low
  rule: FU08
  path: apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx:68
  evidence: Subjudul masih menyatakan bahwa WO belum seluruhnya masuk draf dan meminta pengguna menyetujui atau mengoreksi WO. Baris alur baru mencakup WO yang sudah teralokasi penuh dan mengarahkan persetujuan ke Rekomendasi.
  fix: Sesuaikan subjudul dengan isi daftar. Tampilkan petunjuk aksi hanya untuk alur legacy.

Coverage: Review statis slice P1 mencakup guard dan navigasi PO, picker kategori, kolom total dan satuannya, aksi tunggal dan massal, respons 403, empat jalur penutupan legacy, approvers, cetak, dan tes terkait. Fallback ke Draf untuk akun dengan key baca PO saja, perlakuan payload lama tanpa `work_order_flow`, invalidasi root `purchase-po`, dan penghapusan notifikasi teks biasa tidak menghasilkan temuan tersendiri.

Limitations: Penilaian backend mengikuti `api.md` dan skema terkunci. Review memakai diff yang diberikan dan berkas yang tersedia dalam mode baca saja, tanpa menjalankan Git, tes, gate, atau browser. Bukti RED dan GREEN untuk mutasi N18 tidak dapat diverifikasi secara independen.

## Slice P2

Verdict: REVISE
Summary: [Certain] Pada `fb04901d73`, kolom Sumber membaca label unit dan snapshot Priority dari kontrak, dan pengiriman ulang pertama memakai body awal. Alur Hapus Draf masih dapat kehilangan status penghapusan, mengirim versi usang, atau menjalankan DELETE dengan identitas sesi yang berbeda. Alasan akses baca untuk Tambah ke PO juga belum tampil pada jalur yang ditentukan.

Findings:
- id: P2-R1-F1
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:64
  evidence: Hanya `ApiOutcomeUnknownError` yang masuk ke status tidak pasti. Respons 502 tanpa body ditampilkan sebagai kegagalan, padahal DELETE mungkin sudah berhasil. Jika percobaan pertama kehilangan jawaban dan Kirim Ulang mendapat 429, `setAttempt(null)` membuang body sementara fase tetap `uncertain`. Tombol Kirim Ulang masih aktif, tetapi klik berikutnya tidak mengirim apa pun.
  fix: Gunakan `classifyMutationOutcome`. Simpan body selama hasil belum pasti. Akhiri status tersebut hanya saat respons membuktikan hasilnya, termasuk 404 PO tidak ditemukan yang didokumentasikan.

- id: P2-R1-F2
  severity: medium
  rule: DS-M07, FD05
  path: apps/web/src/features/purchase/po/use.po.ts:548
  evidence: `probeDraft` membuang data hasil GET dan hanya mengembalikan `EXISTS`. Jika GET membaca versi 5 saat detail masih menampilkan versi 3, Periksa Data membuka form, lalu submit di `po-delete-draft-dialog.tsx:95` kembali mengirim versi 3. Jalur 409 juga mengizinkan submit berikutnya saat reload masih berjalan.
  fix: Gunakan detail terbaru untuk meninjau status dan versi draf sebelum membuka konfirmasi baru. Pertahankan body awal jika hasil permintaan sebelumnya masih belum pasti.

- id: P2-R1-F3
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/purchase/po/components/po-detail-actions.tsx:185
  evidence: Attempt disimpan di dialog yang hanya terpasang saat PO masih `DRAFT` dan pengguna masih memegang izin hapus. Jika DELETE berhasil tetapi jawabannya hilang, refetch detail dapat menerima 404 dan `po-detail-page.tsx:82` mengganti seluruh detail dengan pesan gagal muat. Dialog dan body yang diperlukan untuk Kirim Ulang ikut hilang.
  fix: Simpan attempt sejak pengiriman pertama di halaman detail. Pertahankan status dan jalur pemeriksaan ketika detail tidak dapat dirender.

- id: P2-R1-F4
  severity: medium
  rule: FD05
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:115
  evidence: Setelah 404 pada pengiriman ulang, hook sengaja mengecualikan detail draf dari invalidasi agar pesan “Draft sudah dihapus” tetap tampil. Menutup pesan lewat Escape atau tombol tutup hanya menutup dialog. Detail draf dari cache masih tampil dan menu Hapus Draf dapat dibuka lagi.
  fix: Arahkan semua cara menutup fase `gone` ke daftar. Invalidasi atau eviksi detail yang sudah terhapus setelah halaman detail dilepas.

- id: P2-R1-F5
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/po/use.po.ts:539
  evidence: Variabel DELETE membawa slug, versi, dan alasan tanpa identitas asal. Jika mutasi tertunda saat offline lalu sesi act-as berakhir sebelum mutasi dilanjutkan, `mutationFn` dapat mengambil token sesi baru melalui `apiFetch`. Pengecekan sesi di transport dimulai saat request berjalan, sehingga tidak mengenali identitas yang mengonfirmasi penghapusan.
  fix: Ikat attempt ke identitas saat konfirmasi. Periksa identitas di dalam `mutationFn` sebelum DELETE pertama maupun setiap pengiriman ulang.

- id: P2-R1-F6
  severity: medium
  rule: R37, FS01
  path: apps/web/src/features/purchase/po/candidates/components/rm-supplier-compare-dialog.tsx:117
  evidence: `candidates-card.tsx:96` menyembunyikan Detail bagi pengguna tanpa read key, sehingga alasan akses baca tidak terjangkau dari daftar. Jika dialog masih terbuka saat izin baca hilang, dialog tetap meminta data supplier. Respons 403 masuk ke pesan “Gagal memuat data supplier” karena alasan akses hanya dirender pada cabang dengan data supplier. Tes tanpa read key di `rm-supplier-compare-dialog.test.tsx:128` dan `:137` memberi respons supplier sukses, padahal `api.md:249` mensyaratkan read key.
  fix: Tampilkan satu alasan akses baca pada titik pengguna menemui pembatasan. Lewati GET supplier tanpa read key. Uji jalur tanpa data supplier dan pastikan GET supplier serta POST add-to-draft tidak terkirim.

- id: P2-R1-F7
  severity: low
  rule: FF01, FF02
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:40
  evidence: Form mendefinisikan tipe `reason` sendiri. Validasi wajib, trim, dan batas 500 karakter tersebar di handler dan atribut textarea, terpisah dari `RequestPurchaseOrderDeleteSchema`.
  fix: Turunkan skema form dari skema delete bersama. Gunakan resolver dan converter bertipe DTO bersama, dengan syarat alasan sesuai `has_recommendation_lines`.

- id: P2-R1-F8
  severity: low
  rule: FF08, DS-M07, DS-W04
  path: apps/web/src/features/purchase/po/components/po-delete-draft-dialog.tsx:128
  evidence: Konfirmasi penghapusan memakai `Dialog` langsung. Judul dan deskripsinya bukan pertanyaan, tombolnya berlabel “Ya, Hapus Draf”, dan peringatan status tidak pasti muncul di bawah textarea.
  fix: Gunakan konfirmasi destruktif dengan pertanyaan “Hapus Draf PO ini?” dan tombol “Hapus Draf” serta “Batal”. Tempatkan peringatan status tidak pasti di awal isi dialog.

- id: P2-R1-F9
  severity: low
  rule: DS-N02, FU01, FU07
  path: apps/web/src/features/purchase/po/components/po-lines-table.tsx:35
  evidence: Perubahan menambahkan sel native ke tabel yang tercatat di Known Deviations `docs/DESIGN.md:926`. Label Priority juga didefinisikan di komponen tanpa tipe enum bersama yang memeriksa kelengkapan pemetaan.
  fix: Gunakan primitive `Table*` yang tersedia. Tempatkan pemetaan label di file label dengan tipe enum Priority bersama.

- id: P2-R1-F10
  severity: low
  rule: FQ08
  path: apps/web/src/test/purchase/po/components/po-delete-draft-dialog.test.tsx:224
  evidence: Tes mengklaim penghapusan berikutnya memakai versi terbaru, tetapi GET mock, PO awal, dan pembaruan props semuanya memakai versi 3. Tes hanya memeriksa callback sukses, sehingga tetap lulus jika versi hasil GET diabaikan.
  fix: Buat GET mengembalikan versi berbeda. Periksa body DELETE berikutnya tanpa menyuntikkan versi baru lewat `rerender`.

- id: P2-R1-F11
  severity: low
  rule: FQ04, T65
  path: apps/web/src/test/purchase/po/recommendation-approval/purchase-permission-matrix.test.ts:103
  evidence: Tes mengklaim akses detail mengikuti read key kategori PO, tetapi hanya memanggil `beforeLoad` yang memeriksa read key kategori mana pun. Tes render di `po-detail-permission-matrix.test.tsx:100` memasang detail langsung dan hanya menguji Sumber untuk pengguna yang diizinkan. Kombinasi izin baca kategori lain dan penolakan Sumber belum diuji pada guard detail yang sebenarnya.
  fix: Uji halaman detail dengan PO Lokal dan token yang hanya memegang read key Impor. Pastikan guard menolak akses dan Sumber tidak dirender.

- id: P2-R1-F12
  severity: low
  rule: FQ02, T65
  path: apps/web/src/test/purchase/po/recommendation-approval/po-detail-permission-matrix.test.tsx:108
  evidence: Tes yang menyebut alasan opsional hanya memeriksa menu Hapus Draf dan ketiadaan Sumber. Tes tidak membuka dialog atau memeriksa field Alasan pada draf dengan `has_recommendation_lines: false`.
  fix: Buka dialog dari detail dan periksa field Alasan yang opsional. Periksa bahwa submit kosong hanya mengirim `expected_version`.

Coverage: T63 dan T65 pada slice P2. Saya memeriksa kontrak DELETE dan detail PO, snapshot per slug baris, versi dan alasan, pengiriman ulang dan 404, izin Tambah ke PO, matriks, States, tes detail, catatan plan N7/N14/N18, dan bukti keamanan T66. Fallback Draf untuk token read-only dan perlakuan field opsional `work_order_flow` sebagai legacy sesuai dengan guard dan kompatibilitas yang dicatat. Invalidasi root `purchase-po` sesuai untuk penyegaran lintas tampilan. Penghapusan notifikasi teks biasa sesuai dengan syarat read key untuk Tambah ke PO.

Limitations: Review statis memakai diff yang disediakan dan pembacaan sumber. Tes, gate, browser, serta endpoint backend lintas track tidak dijalankan. Saya sempat menjalankan `bun run team:whoami`, yang memanggil Git secara internal dan gagal karena `origin/staging` tidak tersedia. Tidak ada file yang diubah.

## Dispositions (orchestrator, ARC)

All findings are accepted. The fix owner is the fe-purchase track. Lows are fixed on this branch too.

Scope extension (orchestrator, recorded in the ledger): for P1-R1-F1 the fix may edit `apps/web/src/features/auth/auth.cross-tab.ts` (add the candidates and approvers caches to the reset on an identity change) and any shared session hook it needs; the change must be additive for the other caches.

- P1-R1-F1 (high): accepted. On a session or act-as identity change, remove the candidates and approvers caches (or key them by the session identity). `CandidatesUnits` renders only with the PO read key. Test an account switch on the same category and period: no row of the earlier account shows.
- P1-R1-F2 (medium): accepted. A tab switch keeps the category only when the target tab allows it; otherwise it drops the parameter so the guard picks the first allowed category. A direct URL with a forbidden category still answers with the refusal.
- P1-R1-F3 (medium): accepted. When the category read answers 403, close the detail selection and hide the old actions. Test from an open sheet: 409 on the mutation, 403 on the reread.
- P1-R1-F4 (medium): accepted. "Tambah ke PO" handles a lost answer through `use-command-outcome` (uncertain state, "Kirim Ulang" with the same key and payload until the outcome is known). Test a lost answer after the last allocation closes the unit.
- P1-R1-F5, P2-R1-F6 (medium, one defect): accepted. Show the read-access reason where the user meets the restriction (the legacy action of the page); skip the supplier GET without the read key; tests send no supplier GET and no POST without the key, with contract-true responses.
- P1-R1-F6 (medium): accepted. The single and bulk WO approve refuse act-as in the UI (`forbidActAs`, api.md:252), with tests.
- P2-R1-F1 (medium): accepted. Classify the DELETE outcome with `classifyMutationOutcome`; keep the body while the outcome is unknown; end the uncertain state only on a proving answer (a 404 PO not found included); a 429 on the resend keeps the body.
- P2-R1-F2 (medium): accepted. "Periksa Data" uses the newest detail (status and version) before a new confirmation opens; a submit waits for a running reload.
- P2-R1-F3 (medium): accepted. Keep the delete attempt in the page detail from the first send, so a 404 refetch after a lost answer keeps the status and the check path.
- P2-R1-F4 (medium): accepted. Every way to close the `gone` phase navigates to the list; evict the deleted draft detail after the page unmounts.
- P2-R1-F5 (medium): accepted. Bind the delete attempt to the identity of the confirmation; check it in `mutationFn` before the first DELETE and before each resend.
- P1-R1-F7 to P1-R1-F10, P2-R1-F7 to P2-R1-F12 (low): accepted as their fix lines say.
