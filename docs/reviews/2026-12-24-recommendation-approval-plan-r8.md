# PLAN review r8 — Recommendation approval

- Reviewed commit: 4737c91c28 (delta 282b2e4afb..4737c91c28)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_cc20fdfcaf91)
- Verdict: REVISE (P1, P2, P3, P4); 1 high, 14 medium, 5 low
- Round: 8; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at 4737c91c28; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** T65 akan gagal di worktree fe-purchase karena perubahan kontrak menambah kolom Priority sebelum tes Discontinue diperbarui. Fixture AC16e di T78 juga tertolak saat commit oleh constraint supplier. Graf 90 task dan 139 dependensi tetap asiklik, tanpa dependensi antartrek paralel.

Round 7 findings now in this slice:

- P1-R7-F1: fixed — T90 menempatkan build API dan typecheck gabungan sebelum kedua basis. T18 membangun deklarasi RPC dari Contract SHA.
- P1-R7-F2: fixed — T76 memisahkan AC23 dan AC23d, dengan penyimpanan 80 kg melalui endpoint, baris baru 20 kg, serta snapshot baru tanpa baris tambahan.
- P1-R7-F3: fixed — T77 memakai fixture pascamigrasi dengan ID yang cocok dan memeriksa bahwa penghapusan alokasi mempertahankan baris audit.
- P1-R7-F4, P4-R7-F6: fixed — T53 dan T80 mencakup keenam varian. T80 memeriksa periode, kategori, dan fallback melalui router. Matriks AC3 menunjuk T80.
- P1-R7-F5: fixed — T53 memeriksa dua baris dengan ID WO dan slug berbeda, tautan sesuai kategori yang diizinkan, serta teks biasa untuk kategori lain.
- P1-R7-F6: fixed — T74 dan T79 mencantumkan ketiga file sumber sebagai baca-saja di Files dan Ownership.
- P2-R7-F6: fixed — T77 menguji approve yang menolak fingerprint lama, lalu reject dengan fingerprint terkini pada unit yang sama.
- P3-R7-F1: partly fixed — T36 menjadi langkah internal dan T37 mendaftarkan endpoint bersama pemeriksaannya. N9 masih menempatkan persyaratan tes endpoint pada T36.
- P3-R7-F3: partly fixed — T78 menghilangkan supplier aktif setelah submit, tetapi cara yang ditetapkan melanggar constraint database.
- P4-R7-F1: fixed — T19 mengharapkan unit menjadi DRAFT, `counts.done` turun satu, dan `counts.empty` tetap.
- P4-R7-F2: fixed — T18 menguji hook approve dan revise dengan query Kandidat WO aktif, termasuk bahwa mutasi gagal tidak memicu refetch.
- P4-R7-F3, P4-R7-F5: fixed — PJ2 mempertahankan replay tanpa write. T47 menguji guard pada permintaan baru dan T62 menangani unit selesai tanpa retry otomatis.
- PS: partly fixed — Graf dan referensi matriks lolos pemeriksaan statis. Alokasi tes Discontinue dan pencatatan file baca-saja masih perlu diperbaiki.

Findings:

- id: P1-R8-F1
  severity: high
  rule: L148, N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:158
  evidence: Outside delta. T6 menambah key Priority pada `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`. `discontinue-state.ts:13–16` langsung mengembalikan daftar itu, sedangkan `discontinue-search.test.ts:43–47` mengharapkan daftar lama secara persis. T65 menjalankan seluruh `test:logic` sebelum merge. T52 hanya berjalan di worktree fe-recommendation, dan fe-purchase dilarang mengubah tes Forecast.
  fix: Alokasikan pembaruan asersi persis tersebut ke fe-basis. Sebutkan file dan perintah tesnya, lalu verifikasi sebelum T23 menetapkan Fork SHA.

- id: P1-R8-F2
  severity: medium
  rule: AC16e, BR5, PI2, PJ4
  path: docs/plans/2026-12-24-recommendation-approval.md:171
  evidence: Setelah submit B, T78 mengubah satu-satunya link preferred menjadi `is_preferred = false` sambil mempertahankan link tersebut. `20261129200000_item_supplier_one_preferred/migration.sql:30–47` menolak commit ketika item masih punya link supplier tanpa satu link preferred. Tes berhenti sebelum approve pertama menghasilkan `SUPPLIER_MISSING`.
  fix: Buat B hanya memiliki satu link supplier dan hapus link itu setelah submit. Pertahankan planning group lewat fallback yang sama, lalu pulihkan supplier lewat item save dan uji kedua hasil replay.

- id: P1-R8-F3
  severity: medium
  rule: Flow §7, O6
  path: docs/plans/2026-12-24-recommendation-approval.md:183
  evidence: T90 mengubah dua file produksi API dan menjadi Contract SHA. T16 dan T17 memakai rentang `contract SHA..HEAD`, sehingga kedua perubahan berada di luar checkpoint keamanan dan CODE review sebelum fork. T84 dan T85 baru mencakupnya setelah integrasi.
  fix: Sertakan delta T90 dalam checkpoint keamanan dan CODE review be-basis. Catat batas diff dan SHA yang ditinjau sebelum T23.

- id: P1-R8-F4
  severity: low
  rule: N9, PJ5
  path: docs/plans/2026-12-24-recommendation-approval.md:245
  evidence: N9 masih mencantumkan T36 sebagai task endpoint yang menguji 503 dan respons normal. T36 kini hanya menguji transaksi internal, sedangkan T37 mendaftarkan route approve dan menguji guard.
  fix: Tetapkan cakupan endpoint di N9 pada T35 untuk preview dan T37 untuk approve.

- id: P1-R8-F5
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:171
  evidence: Verification T78 merujuk `20261129130000_item_purchase_data/migration.sql` dan `rm-planning.item-scope.shared.ts`. Kedua file absen dari Files T78 dan daftar baca-saja pada Ownership integrasi.
  fix: Catat sumber yang dipakai fixture AC16e sebagai baca-saja pada Files T78 dan Ownership integrasi.

Coverage: Seluruh rencana dan disposisi putaran 7 diperiksa. Pemeriksaan mendalam mencakup T1–T23, T68–T90, kontrak, basis, ownership fungsi, urutan merge, launch group, slot tes, bukti AC/AB/BR, mutasi integrasi, rehearsal, records, dan QA.

Limitations: Review statis berdasarkan checkout dan delta yang diberikan. SHA tidak diverifikasi lewat Git. Tidak ada file yang diubah dan tidak ada tes, gate, atau rehearsal yang dijalankan.
## Slice P2

Verdict: REVISE
Summary: **[Certain]** Graf 90 tugas dan 139 dependensi valid, tanpa dependensi antartrek paralel. Verifikasi batas WO di T31 masih bisa lulus dengan pembacaan sebelum lock. Verifikasi CSV di T90 dan fixture supplier di T78 juga perlu diperbaiki.

Round 7 findings now in this slice:

- P2-R7-F1: fixed — T26 memakai perubahan `source` langsung dari koneksi kedua dan memeriksa 409, rollback batch, serta item tetap di Trash.
- P2-R7-F2: fixed — T26 menguji pembacaan ulang bulan setelah WO baru masuk, dan T30 menguji submit menunggu lock `SUPPLIER_CATEGORY`.
- P2-R7-F3: fixed — T26 memakai supplier non-Fragrance untuk perpindahan karena `source`, serta fallback `FP_IMPORT` untuk delete dan restore Fragrance.
- P2-R7-F4: fixed — T26 mencantumkan perubahan hitungan E8 dan E9 di Files dan menjalankan tes arsitektur dalam commit yang sama.
- P2-R7-F5: fixed — T27 dan T30–T32 memakai token dengan izin aksi lawan. Tes mutasi memeriksa bahwa penolakan tidak mengubah data.
- P2-R7-F6: fixed — T77 menguji satu unit dengan fingerprint MAKER lama. Approve menolak fingerprint terkini, lalu reject dengan fingerprint yang sama berhasil.
- P2-R7-F7: partly fixed — T31 menambah kasus 2.001 WO dan replay untuk kedua endpoint, tetapi fixture belum membuktikan kapan hitungan dibaca.
- P2-R7-F8: fixed — T32 menetapkan urutan unit → supplier → PO → WO dan menguji tunggu pada supplier serta pembacaan ulang kuantitas.
- P1-R7-F1: partly fixed — T90 memasang build API dan typecheck gabungan sebelum basis, tetapi perubahan header saja membuat dua asersi CSV tetap gagal.
- P3-R7-F3: partly fixed — T78 menempatkan kehilangan supplier sesudah submit, tetapi cara menghapus status preferred ditolak saat commit.
- PS: partly fixed — Graf dependensi valid. Beberapa referensi Files, Ownership, dan Notes masih tertinggal.

Findings:

- id: P2-R8-F1
  severity: medium
  rule: BR12, R31, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:124
  evidence: Kasus baru sudah berisi 2.001 WO sebelum request. Replay juga sudah melewati 2.000 WO sebelum request ulang. Kedua tes dapat lulus jika endpoint membaca hitungan sebelum unit lock atau melewatkan pemeriksaan key kedua. `flow.md:105–116` mewajibkan kedua pemeriksaan tersebut setelah lock.
  fix: Untuk reject dan confirm-empty, tahan unit lock saat request mulai pada 1.999 WO. Sisipkan dua WO berkuantitas 0 sebelum melepas lock, lalu periksa 422 tanpa penulisan. Uji juga key yang baru tersimpan saat request menunggu. Request tersebut harus mengembalikan hasil pertama meski hitungan sudah melewati batas.

- id: P2-R8-F2
  severity: medium
  rule: PJ1, T02, L174
  path: docs/plans/2026-12-24-recommendation-approval.md:183
  evidence: T90 menambah kolom default `Priority` dan hanya menetapkan pembaruan asersi header. `material.service.ts:432–435` memakai daftar kolom yang sama untuk header dan semua baris. Asersi baris di `material-report.service.test.ts:70–71` tetap mengharapkan jumlah sel lama, sehingga verifikasi T90 gagal sebelum kedua basis dapat mulai.
  fix: Perbarui asersi header dan kedua baris CSV di T90. Di T29, uji nilai Priority dari WO dan sel kosong untuk baris tanpa WO.

- id: P2-R8-F3
  severity: medium
  rule: PJ4, AC16e, D13
  path: docs/plans/2026-12-24-recommendation-approval.md:171
  evidence: T78 mengosongkan `is_preferred` pada link supplier terakhir sesudah submit. Trigger deferred di `apps/api/prisma/migrations/20261129200000_item_supplier_one_preferred/migration.sql:30–46` menolak commit selama item masih punya link dan tidak punya satu pun link preferred. Approve pertama tidak mencapai `SUPPLIER_MISSING`.
  fix: Setelah submit, hapus semua link supplier item B dalam satu transaksi fixture. Pertahankan fallback `FP_IMPORT`, pulihkan link melalui item save T26, lalu periksa replay key lama dan keberhasilan key baru.

- id: P2-R8-F4
  severity: low
  rule: PS, N14, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:269
  evidence: T26 merujuk `rm-planning.item-scope.shared.ts` dan `rm-planning.utils.ts`, sementara T30 merujuk `supplier.service.ts`. Files masing-masing belum mencantumkan sumber baca tersebut. N9 masih menempatkan registrasi approve di T36, dan daftar T77 di N17 belum menyebut AC8b.
  fix: Cantumkan sumber baca di Files dan Ownership. Selaraskan N9 dengan registrasi route di T37 dan tambahkan bukti gabungan AC8b ke daftar T77 di N17.

Coverage: T24–T34, bagian terkait dari lima dokumen modul, disposisi putaran 7, matriks AC/AB/BR P2, dan bukti integrasi yang memakai keluaran P2. Pemeriksaan split mencakup graf, ownership fungsi, urutan merge, launch group L215, checkpoint T33, Codex CODE review dan hand-off T34, ledger, slot tes, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis berdasarkan checkout dan delta yang diberikan. Git, tes, gate, dan rehearsal tidak dijalankan. Tidak ada berkas yang diubah.
## Slice P3

Verdict: REVISE  
Summary: **[Certain]** Graf 90 tugas dan 139 dependensi mengikuti urutan fork dan merge yang disetujui. Fixture T78 ditolak oleh constraint database sebelum mencapai `SUPPLIER_MISSING`. Bukti AC34 dan prasyarat revise di T76 juga perlu diperjelas.

Round 7 findings now in this slice:

- P3-R7-F1: fixed — T36 menyiapkan transaksi internal. T37 mendaftarkan rute approve bersama pemeriksaan key, stage, sign-off ID, dan fingerprint.
- P3-R7-F2: fixed — T40 menetapkan PO pembanding dengan status reservasi, sumber selain `MANUAL`, dan item yang sama pada bulan tujuan.
- P3-R7-F3: partly fixed — T78 menghilangkan supplier preferred setelah submit B. Perubahan fixture itu ditolak saat commit oleh constraint `item_suppliers_one_preferred_check`.
- P3-R7-F4: fixed — T36 membuktikan AC33 saat jalur penulisan approve tersedia. Tes memeriksa baris baru dan PO pembanding yang tetap sama.
- P1-R7-F2: fixed — T76 memisahkan skenario 100 → 80 kg dengan satu baris 20 kg dari skenario snapshot baru tanpa baris tambahan.
- P1-R7-F3: fixed — T77 memakai fixture pascamigrasi dengan ID yang cocok. T44 membuktikan SQL C menghasilkan audit tersebut.
- P1-R7-F6: fixed — T74 dan T79 mencantumkan file sumber yang dirujuk sebagai baca-saja di Files dan Ownership.
- P2-R7-F6: fixed — T77 memakai unit dan fingerprint yang sama untuk membuktikan approve menolak, lalu reject mengubah stage ke `REVISION_REQUIRED`.
- PS: partly fixed — Graf lolos pemeriksaan. Referensi rute approve di N9 dan pemetaan BR19 masih menunjuk T36.

Findings:

- id: P3-R8-F1  
  severity: medium  
  rule: AC16e, BR5, D13, PJ4  
  path: docs/plans/2026-12-24-recommendation-approval.md:171  
  evidence: T78 mengubah `is_preferred` menjadi `false` sambil mempertahankan baris supplier. `apps/api/prisma/migrations/20261129200000_item_supplier_one_preferred/migration.sql:30–47` menolak commit jika item masih punya baris supplier dan semuanya bukan preferred. Approve pertama tidak dapat membaca kondisi yang direncanakan.  
  fix: Setelah submit B, hapus satu-satunya baris `item_suppliers` lewat fixture. Pertahankan fallback planning group yang sama. Pulihkan link melalui item save dan pertahankan asersi replay K serta approve dengan K2.

- id: P3-R8-F2  
  severity: medium  
  rule: AC34, BR26, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:133  
  evidence: Fixture replace dan amend T40 membuktikan pengecualian pada sisi PO Recommendation yang sedang disimpan. `README.md:255` juga meminta bukti dari sisi sebaliknya. PO biasa harus bisa disimpan saat pembandingnya Recommendation, lalu mendapat 422 saat pembandingnya PO biasa. Implementasi yang hanya melewati pemeriksaan pada sisi PO yang sedang disimpan masih bisa lulus dengan fixture yang dirinci.  
  fix: Tambahkan dua kasus AC34 dengan payload simpan yang sama dan sumber PO selain `MANUAL`. Ubah hanya jenis alokasi PO pembanding. Assert sukses untuk pembanding Recommendation dan 422 untuk pembanding biasa.

- id: P3-R8-F3  
  severity: medium  
  rule: AC23d, AC23e, BR15, L471  
  path: docs/plans/2026-12-24-recommendation-approval.md:169  
  evidence: T76 menetapkan `open_qty = 0` untuk AC23 saja. Alokasi penuh pada AC23d masih bisa berada pada PO terbuka. Pada AC23e, baris 100 kg dengan 40 kg dibatalkan dan tanpa penerimaan masih terbuka 60 kg. BR15 menolak revise pada kedua kondisi tersebut.  
  fix: Tetapkan `open_qty = 0` pada semua baris terkait di kedua fixture. Gunakan penerimaan 60 kg pada AC23e dan pertahankan alokasi pada PO non-`CANCELLED`.

- id: P3-R8-F4  
  severity: low  
  rule: N9, BR19, PS  
  path: docs/plans/2026-12-24-recommendation-approval.md:245  
  evidence: N9 masih menyebut endpoint approve berasal dari T36. Matriks BR19 pada baris 381 juga menunjuk T36, sedangkan rute, `forbidActAs`, dan tes 503 berada di T37.  
  fix: Arahkan N9 ke T35 untuk preview dan T37 untuk approve. Ganti T36 dengan T37 pada pemetaan BR19.

Coverage: Seluruh plan dan graf dependensi, dengan pemeriksaan mendalam T35–T46, seam T14–T15, lima dokumen modul, delta ronde 8, disposisi terdahulu, serta bukti integrasi terkait. Kedua track memiliki checkpoint keamanan, review CODE Codex, ledger, hand-off, dan slot tes. Urutan merge dan kelompok peluncuran sesuai pembagian yang disetujui.

Limitations: Review statis memakai checkout dan delta untuk `4737c91c28`. SHA dan posisi sesi tidak diverifikasi karena pemeriksaannya memakai Git. Tidak ada file yang diubah, serta tidak ada tes, gate, atau rehearsal yang dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Graf 90 task dan 139 dependensi mengikuti urutan fork dan merge yang disetujui. Verifikasi masih perlu diperbaiki pada replay legacy, URL Purchase, validasi filter Prodev, dan bukti lintas track untuk pembatalan PO.

Round 7 findings now in this slice:
- P1-R7-F1: fixed — T90 mensyaratkan typecheck dan build API lulus pada Contract SHA sebelum T18 membangun deklarasi RPC di worktree FE.
- P1-R7-F4: partly fixed — T53 dan T80 mencakup enam varian dan periode, tetapi nilai kategori URL T53 berbeda dari enum yang diterima router.
- P1-R7-F5: partly fixed — T53 memeriksa ID kedua WO dan izin tautan, tetapi hanya satu `po_slug` yang diuji sebagai tujuan tautan.
- P1-R7-F6: fixed — T74 dan T79 mencantumkan berkas sumber yang dirujuk di Files dan Ownership integrasi sebagai baca-saja.
- P4-R7-F1: fixed — T19 memeriksa refetch ke `DRAFT`, `counts.done` turun satu, dan `counts.empty` tetap.
- P4-R7-F2: fixed — T18 menguji hook approve dan revise dengan query Kandidat WO aktif. Kedua mutasi yang sukses memicu refetch.
- P4-R7-F3: fixed — Sesuai PJ2, T47 menempatkan guard setelah unit lock pada jalur tulis. Replay dengan key yang sudah tersimpan melewati guard dan tidak menulis.
- P4-R7-F4: fixed — T62 memberi fixture kedua key kategori `local` tanpa key Forecast, lalu memeriksa 403 dan Alert.
- P4-R7-F5: partly fixed — T62 membedakan replay sukses dari 409 untuk request baru. T47 belum membuktikan bahwa respons replay tetap sama setelah isi draf berubah.
- P4-R7-F6: partly fixed — T53 dan T80 menambahkan FP_LOCAL dan TESTER. FP_LOCAL masih terkena ketidakcocokan nilai kategori URL.
- PS: partly fixed — Graf tidak memiliki edge antartrek paralel. Pemeriksaan Ownership dan bukti lintas track masih menemukan celah.

Findings:
- id: P4-R8-F1
  severity: medium
  rule: PJ2, S11, L009
  path: docs/plans/2026-12-24-recommendation-approval.md:140
  evidence: T47 mengklaim replay mengembalikan hasil pertama yang tersimpan. `draft-request.shared.ts:38–54` hanya menyimpan hash dan referensi PO, sedangkan `candidates.service.ts:104–108` membaca detail PO terkini. Fixture mengulang request sebelum ada perubahan pada draf, sehingga pembacaan versi terkini bisa lulus sebagai bukti hasil pertama. Kasus replay ini juga sudah melewati guard pada kode dasar, sehingga klaim “fail first” perlu bukti tersendiri.
  fix: Ubah draf secara sah di antara respons pertama dan replay. Tegaskan hasil yang wajib kembali sesuai PJ2, lalu periksa key, versi, alokasi, dan activity log. Catat mutasi yang membuat replay melewati urutan pemeriksaan yang salah.

- id: P4-R8-F2
  severity: medium
  rule: AC3, FD04, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:146
  evidence: T53 menetapkan `fragrance`, `import`, dan `local` untuk tes URL. `packages/shared/src/enums.ts:91` mendefinisikan `FRAGRANCE`, `IMPORT`, dan `LOCAL`. `po-list.schema.ts:11–19` memakai enum tersebut, dan `list-search.ts:31–42` membuang nilai yang gagal divalidasi. Tautan FP_LOCAL dengan `category=local` dapat jatuh ke kategori default.
  fix: Tetapkan nilai kanonis `FRAGRANCE`, `IMPORT`, dan `LOCAL` pada search param T53 dan T80. Uji tujuan tautan dan kategori yang benar-benar dibuka router.

- id: P4-R8-F3
  severity: medium
  rule: AC57, L217, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:146
  evidence: Fixture T53 hanya membuat baris LOCAL menjadi tautan. Implementasi yang selalu memakai slug baris pertama dapat lulus ketika baris IMPORT selalu tampil sebagai teks.
  fix: Render kedua baris dengan token LOCAL, lalu dengan token IMPORT. Pada tiap render, periksa `href` baris yang diizinkan dan teks biasa pada baris lainnya.

- id: P4-R8-F4
  severity: medium
  rule: PH3, FD04
  path: docs/plans/2026-12-24-recommendation-approval.md:111
  evidence: T18 menguji refinement pada `DetailSearchSchema`, sedangkan `parseProdevDetailSearch` membaca `.shape` dan memvalidasi field satu per satu di `detail-search.schema.ts:32–43`. Refinement seluruh objek tidak berjalan pada jalur tersebut. T52 menguji pengiriman filter dengan periode yang dipilih, tetapi belum menguji URL langsung dengan `priority` tanpa periode lengkap.
  fix: Di T52, uji parser rute dan request untuk URL berisi `priority` dengan periode lengkap, tanpa periode, dan dengan separuh periode. Pastikan request hanya membawa filter Priority saat kedua bagian periode valid.

- id: P4-R8-F5
  severity: medium
  rule: PJ2, AC59, L217
  path: docs/plans/2026-12-24-recommendation-approval.md:155
  evidence: T62 mewajibkan pesan penutupan dan refetch untuk Add-to-draft, approve WO, dan koreksi. Verifikasi logika hanya menyebut `addToDraftErrorMessage`. Approve, simpan koreksi, dan hapus koreksi memakai handler `conflictMessage` tersendiri di `candidate-work-order-panel.tsx:77–107`. Ketiganya bisa tetap menampilkan pesan konflik umum saat tes Add-to-draft lulus. Fixture Alert juga menyebut `/candidates/local`, sedangkan service memanggil `/candidates/general/local`.
  fix: Uji 409 melalui setiap aksi yang disebut T62. Periksa pesan, refetch bacaan yang diizinkan, dan jumlah request. Pakai path yang dikirim service untuk fixture Alert.

- id: P4-R8-F6
  severity: medium
  rule: N17, AC23i, AC23l, AC62
  path: docs/plans/2026-12-24-recommendation-approval.md:349
  evidence: Matriks memisahkan pembatalan antara T43 di be-cancel dan T64 di fe-purchase. T79 menggabungkan cancel dengan penulisan WO, sedangkan T80 hanya menguji navigasi. Belum ada bukti integrasi yang menghubungkan payload dialog dalam satuan baris dengan penyimpanan dalam satuan item, atau resend dari dialog dengan 409 setelah pembatalan terminal yang benar-benar tersimpan.
  fix: Tambahkan bukti integrasi setelah T73. Kirim payload dari dialog ke route cancel, periksa pasangan kuantitas yang tersimpan, lalu uji replay versi lama dan nilai yang tampil setelah reload. Cantumkan task pada ketiga baris AC.

- id: P4-R8-F7
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:389
  evidence: T18 mencantumkan `candidates.queries.ts` sebagai baca-saja, tetapi Ownership fe-basis belum mencatatnya. T48 juga mencantumkan pembacaan `po.service.ts` tanpa entri baca-saja di Ownership be-legacy.
  fix: Tambahkan dua entri baca-saja pada baris Ownership masing-masing.

Coverage: Seluruh plan dan delta ronde 8, disposisi DESIGN dan PLAN terdahulu, serta bagian dokumen modul yang dirujuk. Pemeriksaan mendalam mencakup T47–T67, keluaran fe-basis, matriks AC/AB/BR, migrasi A/B dan backfill, ownership fungsi, launch group L215, slot tes, checkpoint keamanan, CODE review, ledger, hand-off, rehearsal, dan QA. Hanya T10 dan T18 yang bergantung pada nomor lebih tinggi, sesuai pengecualian T90.

Limitations: Review statis berdasarkan checkout dan delta yang diberikan. SHA tidak diverifikasi melalui Git. Tidak ada perubahan berkas, tes, gate, maupun rehearsal yang dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PK1 Contract callers (P1-R8-F1, P2-R8-F2, P1-R8-F3): T90 also fixes every existing test and caller that the new Priority
  column keys change (`discontinue-state.ts`, `discontinue-search.test.ts`, the row assertions of
  `material-report.service.test.ts`); run a grep of each changed constant and list every hit. The be-basis security check
  and CODE review ranges start at the parent of T90, so its production edits get both gates before the fork.
- PK2 Preferred supplier fixture (P1-R8-F2, P2-R8-F3, P3-R8-F1): the deferred trigger of
  `20261129200000_item_supplier_one_preferred` refuses an item with links and no preferred one. T78 reaches SUPPLIER_MISSING
  by a path the schema accepts (delete the last link, or move the item to a group whose fallback is empty); quote the path.
- PK3 Replay semantics (P4-R8-F1): the stored key keeps the hash and the PO reference; a replay returns the current detail
  of that PO (the existing contract). Write that in T47 and flow.md, and test it with a change between the two requests.
- PK4 Bound read after the lock (P2-R8-F1): the 2001-WO case adds the WOs while the request waits on the held unit lock, so a
  count before the lock passes and the count after the lock refuses.
- PK5 Proof detail (P3-R8-F2, P3-R8-F3, P4-R8-F2, P4-R8-F3, P4-R8-F4, P4-R8-F5, P4-R8-F6, and the low findings): the reverse
  side of README:255 in T40; `open_qty` for AC23d and AC23e in T76; the enum values FRAGRANCE, IMPORT, LOCAL in the URL tests;
  two link rows with two categories in T53; the per-field parse path of `parseProdevDetailSearch` in T18; the approve,
  correction save, and correction delete handlers in T62; one integration proof that the cancel dialog payload in the line
  unit reaches the T43 storage (T79 or T80).
- PS Rerun the sweep with every check of round 3.
