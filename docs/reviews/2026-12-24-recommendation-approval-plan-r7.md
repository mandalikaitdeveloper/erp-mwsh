# PLAN review r7 — Recommendation approval

- Reviewed commit: 282b2e4afb (delta 89d2c14712..282b2e4afb)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
  (P1 contract, basis, fork, merges, integration, QA; P2 be-core; P3 be-approve and be-cancel; P4 be-legacy and FE)
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-opus-5-5), Orca worker ctx_abf03df84cad (dispatch ctx_81c269b2d787)
- Verdict: REVISE (P1, P2, P3, P4); 1 high, 21 medium, 2 low
- Round: 7; the user lifted the cap at r5 ("fixed review hingga approve")
- Review checkout: detached scratch checkout at 282b2e4afb; `git status --short` empty before and after

## Slice P1

Verdict: REVISE
Summary: **[Certain]** Graf 89 task dan 138 dependensi valid. Tidak ada dependensi antarbasis paralel atau antarenam track setelah fork. Typecheck kontrak belum dapat memverifikasi FE saat build API gagal, dan beberapa bukti integrasi masih melewatkan klausul penerimaan.

Round 6 findings now in this slice:
- P1-R6-F1, P2-R6-F1: fixed — T78 memakai item B tanpa preferred supplier aktif, lalu menambahkan satu preferred supplier melalui item save tanpa memindahkan planning group.
- P1-R6-F2, P4-R6-F1: fixed — T14 membandingkan alokasi per item, satuan baris, dan WO, serta menguji kenaikan pada satu baris saat total WO tetap.
- P1-R6-F3: fixed — T19 menguji restore WO positif dan memeriksa perubahan `CONFIRMED_EMPTY` ke `DRAFT` serta hitungan Sheet.
- P1-R6-F4: fixed — T77 menyimpan waktu awal dan memeriksa tepat satu event pembuatan dan satu event penghapusan dengan alasan.
- P1-R6-F5: fixed — T68 dan N19 mengikat approval ke commit kode terakhir dan mengizinkan commit yang hanya menambah ledger atau review record.
- P3-R6-F3: fixed — T15 mengalokasikan segmen E2, dan T38 serta T39 mencantumkan file segmen dan menjalankan tes arsitektur.
- P3-R6-F4: fixed — T36 dan tabel Shared files memberikan `createDraft` kepada be-approve, dengan seam T14 tetap dipakai.
- P4-R6-F2: fixed — T18 memberikan kepemilikan key per pembukaan kepada dialog dan menguji koreksi grouping, resend, serta pembukaan ulang.
- P4-R6-F6: fixed — T53 menetapkan pemetaan kategori, dan T80 membedakan FP_IMPORT dari Projection dan DISCONTINUE melalui router.
- P4-R6-F7: partly fixed — Matriks mencatat tiga bukti UI yang diminta, tetapi Verification T53 masih melewatkan beberapa nilai baris AC57.
- P4-R6-F8: fixed — T79 menyamakan supplier, mata uang, dan bulan, lalu menjalankan supplier comparison sebelum Add-to-draft membuat draft baru.
- PS: partly fixed — Graf dependensi valid. Pemetaan bukti lintas track dan daftar file Verification masih memiliki celah.

Findings:
- id: P1-R7-F1
  severity: high
  rule: L024, L247, PE1
  path: docs/plans/2026-12-24-recommendation-approval.md:96
  evidence: Outside delta. T6 sengaja meninggalkan error tipe di source API untuk T10. `turbo.json:4` membuat typecheck web menunggu build API, sehingga kegagalan build menghentikan verifikasi FE. T18 mulai dari SHA yang masih membawa error tersebut, sementara `worktree-env.md:45–50` mensyaratkan deklarasi RPC untuk typecheck web di worktree baru.
  fix: Tetapkan cara menghasilkan deklarasi RPC dari Contract SHA dan jalankan typecheck FE secara independen. Catat error API yang diizinkan, buktikan FE benar-benar diperiksa, lalu jalankan verifikasi gabungan setelah basis merge.

- id: P1-R7-F2
  severity: medium
  rule: AC23, AC23d, BR16, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:166
  evidence: T76 merinci AC23 dan AC23d sebagai “revise, submit, approve”. AC23 membutuhkan penyimpanan kuantitas WO dari 100 ke 80 kg melalui writer T24 dan satu baris Draft PO baru sebesar 20 kg. AC23d membutuhkan snapshot persetujuan baru dan nol baris baru. Urutan tiga endpoint saja dapat lulus ketika salah satu hasil itu salah.
  fix: Tulis dua skenario terpisah dengan asersi kuantitas, snapshot, dan jumlah baris. Jalankan penyimpanan 80 kg melalui endpoint nyata pada AC23 dan buktikan tes gagal jika approve memakai kuantitas penuh.

- id: P1-R7-F3
  severity: medium
  rule: AC23g, BR29, R30
  path: docs/plans/2026-12-24-recommendation-approval.md:167
  evidence: T77 mengharuskan delete setelah migration C menulis audit. Perintah scoped memakai database yang sudah dimigrasi dan mengecualikan suite migration, sesuai `apps/api/scripts/test-parallel.ts:5–8,42`. T44 menghasilkan audit pada fixture pre-migration yang terpisah. T77 belum menetapkan cara menyediakan draft, alokasi, dan audit yang saling cocok.
  fix: Siapkan fixture pascamigrasi dengan ID audit yang cocok, lalu panggil delete dan periksa bahwa alokasi hilang serta audit yang sama tetap ada. Pertahankan T44 sebagai bukti SQL C menghasilkan audit tersebut.

- id: P1-R7-F4
  severity: medium
  rule: AC3, BR21, BR24, N17, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:170
  evidence: Pemetaan yang ditambahkan di `ui.md:117` mencakup enam varian. T53 menguji FFO, Projection, dan DISCONTINUE pada URL. T80 menguji FP_IMPORT, Projection, dan DISCONTINUE melalui router. FP_LOCAL yang salah diarahkan ke `import` atau TESTER yang mengirim kategori eksplisit masih dapat lulus. Matriks AC3 juga belum menunjuk T80.
  fix: Uji keenam varian melalui router dengan asersi kategori atau fallback, `wo_month`, dan `wo_year`. Pilih kondisi fallback yang dapat membedakan kategori eksplisit dari kategori default. Tambahkan T80 ke matriks AC3.

- id: P1-R7-F5
  severity: medium
  rule: AC57, L217, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:354
  evidence: Matriks sekarang menunjuk T53, tetapi Verification T53 pada baris 143 belum memeriksa `work_order_id` atau URL yang memakai `po_slug` setiap baris. Tes dapat lulus walau dua baris memiliki tautan ke PO yang sama.
  fix: Gunakan dua baris dengan ID WO, slug PO, dan kategori berbeda. Periksa nilai yang tampil dan `href` masing-masing baris dengan token yang hanya dapat membaca satu kategori.

- id: P1-R7-F6
  severity: low
  rule: N14, PS
  path: docs/plans/2026-12-24-recommendation-approval.md:164
  evidence: Verification T74 menyebut `item.service.ts` dan `item-supplier.service.ts`. Verification T79 menyebut `suppliers.service.ts`. Kolom Files hanya mencantumkan file tes baru, padahal N14 mewajibkan pencatatan file sumber yang disebut dalam Verification.
  fix: Cantumkan path sumber tersebut sebagai baca-saja di Files dan di baris Ownership integrasi.

Coverage: Seluruh rencana, delta, disposisi putaran 1–6, dan bagian modul yang dirujuk dibaca. Pemeriksaan mendalam mencakup T1–T23 dan T68–T89, ownership, urutan merge, launch group, checkpoint, review, ledger, slot tes, rehearsal, records, dan QA.

Limitations: Review statis berdasarkan checkout dan delta yang diberikan. SHA tidak diverifikasi lewat Git. Tidak ada perubahan file, tes, gate, atau rehearsal yang dijalankan.
## Slice P2

Verdict: REVISE  
Summary: **[Certain]** Graf 89 task dan 138 dependensi sesuai pembagian trek. Dua skenario race be-core belum dapat mencapai urutan yang diminta karena lock `SUPPLIER_CATEGORY`, dan beberapa verifikasi masih melewatkan perilaku yang diwajibkan.

Round 6 findings now in this slice:
- P1-R6-F1, P2-R6-F1: fixed — T78 memakai item tanpa supplier preferred aktif, lalu menambahkan satu supplier yang mempertahankan planning group.
- P2-R6-F2: fixed — T25 memakai koneksi kedua untuk mengubah `source` supplier saat item masih di Trash, lalu mengharapkan 409 `RECOMMENDATION_LOCK_SET_CHANGED`.
- P2-R6-F3: partly fixed — T26 menambah kasus `REVISION_REQUIRED` dan race pada bulan yang sama. Lock domain mencegah writer pilihan mengubah grup pada titik yang ditentukan.
- P2-R6-F4: fixed — T31 bergantung pada T28 dan membaca `GET unit/history` setelah reject untuk memeriksa sign-off yang berakhir beserta alasannya.
- PS: partly fixed — Seluruh dependensi valid dan tidak ada edge antartrek paralel. Bukti gabungan AC8b dan hitungan import E8 di T26 masih perlu dicantumkan.

Findings:
- id: P2-R7-F1
  severity: medium
  rule: PH2, AC40g, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:116
  evidence: T26 meminta perubahan `source` lewat supplier service setelah pembacaan awal import. Import sudah memegang lock domain pada titik itu. `supplier.service.ts:154` meminta lock eksklusif pada domain yang sama, sehingga perubahan baru bisa commit setelah transaksi import selesai.
  fix: Gunakan perubahan fixture dari koneksi kedua untuk membuktikan pembacaan ulang identitas setelah lock item. Assert 409 `RECOMMENDATION_LOCK_SET_CHANGED`, rollback batch, dan item tetap di Trash.

- id: P2-R7-F2
  severity: medium
  rule: AC40f, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:120
  evidence: T30 meminta submit Maret selesai setelah supplier writer membaca unit terdampak. Supplier writer sudah memegang `SUPPLIER_CATEGORY` eksklusif pada `supplier.service.ts:154`. Submit meminta lock bersama lebih dulu menurut `flow.md:218–233`, sehingga submit menunggu sampai supplier writer selesai.
  fix: Pertahankan tes T26 yang menyisipkan WO Maret untuk membuktikan pembacaan ulang bulan. Di T30, buktikan submit menunggu lock domain dan membaca keadaan setelah supplier writer selesai. Gunakan fixture sign-off jika perlu menguji keadaan Maret yang sudah diajukan sebelum pembacaan ulang.

- id: P2-R7-F3
  severity: medium
  rule: AC40e, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:116
  evidence: T26 meminta kasus perpindahan grup AC40e untuk `update` di kedua supplier service. Perubahan `source` pada supplier Fragrance aktif tetap menghasilkan FFO. `fragrance.service.ts:154–169` mewajibkan `is_fragrance`, dan `rm-planning.utils.ts:69–73` memilih FFO sebelum membaca `source`.
  fix: Uji perubahan `source` Fragrance sebagai kasus tanpa perpindahan pada unit terkunci. Untuk delete dan restore Fragrance, gunakan item dengan fallback FP_IMPORT agar perpindahan dari atau ke FFO benar-benar terjadi.

- id: P2-R7-F4
  severity: medium
  rule: A02, N1, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:116
  evidence: T26 menambahkan pemakaian helper sign-off pada item import setelah T25 menetapkan hitungan E8. T26 hanya menyebut hitungan E9. N1 pada baris 193–196 juga mewajibkan pembaruan hitungan saat import baru memakai edge yang sudah ada.
  fix: Cantumkan perubahan hitungan E8 dan E9 pada Files dan Verification T26. Verifikasi keduanya lewat tes arsitektur pada commit yang menambah import.

- id: P2-R7-F5
  severity: medium
  rule: S01, T02
  path: docs/plans/2026-12-24-recommendation-approval.md:117
  evidence: T27 dan T30–T32 meminta 403 generik. `api.md:292–296` menetapkan token dengan hak aksi yang berlawanan. Tes dengan token tanpa izin dapat lulus meski `GET units` salah menerima token yang hanya punya `forecast:rm:submit`.
  fix: Uji token submit-only pada `GET units`, reject, dan confirm-empty. Uji token approve-only pada submit dan revise. Assert bahwa write yang ditolak tidak mengubah data.

- id: P2-R7-F6
  severity: medium
  rule: AC8b, PF4, N17
  path: docs/plans/2026-12-24-recommendation-approval.md:324
  evidence: Matriks membagi AC8b ke T11, T31, dan T37. T74 menguji race reject melawan approve, tetapi tidak menguji unit yang sama setelah approve menolak fingerprint lama. Skenario gabungan pada `README.md:189` belum punya task integrasi.
  fix: Tambahkan AC8b ke T77 atau task integrasi yang setara. Pada satu unit dengan fingerprint MAKER lama, kirim fingerprint terkini ke approve dan assert 409 tanpa write. Kirim fingerprint yang sama ke reject dan assert `REVISION_REQUIRED`.

- id: P2-R7-F7
  severity: medium
  rule: BR12, S11, R31
  path: docs/plans/2026-12-24-recommendation-approval.md:121
  evidence: T31 dan N10 menguji replay reject dan confirm-empty, tetapi belum menguji batas WO dari data yang dibaca setelah lock. `flow.md:105–119` menetapkan urutan ini untuk request bertanda tangan yang memuat beberapa unit. Fixture mixed dan all-skipped saat ini dapat lulus meski batas tersebut dilewatkan.
  fix: Tambahkan kasus multi-unit di atas 2.000 WO untuk reject dan confirm-empty. Hitung juga WO berkuantitas 0. Buktikan request baru mendapat 422 tanpa write dan replay yang sudah tersimpan tetap mengembalikan hasil awal.

- id: P2-R7-F8
  severity: medium
  rule: BR15, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:122
  evidence: T32 hanya menentukan `FOR SHARE` pada baris PO untuk revise. `flow.md:218–236` menetapkan lock unit, supplier terkait, PO, lalu WO. Tes race pada lock PO dapat lulus meski tahap lock supplier dilewatkan.
  fix: Tulis urutan lengkap lock revise di T32. Tambahkan asersi bahwa revise menunggu lock supplier sebelum mengunci PO dan membaca ulang kuantitas terbuka.

Coverage: Seluruh rencana T1–T89 diperiksa, dengan pemeriksaan mendalam T24–T34, lima dokumen modul, disposisi terdahulu, delta ronde 7, dan kode sumber terkait. Pemeriksaan mencakup Coverage matrix, ownership fungsi, urutan merge, launch group L215, checkpoint T33, CODE review dan hand-off T34, ledger, slot pengujian, migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis menggunakan checkout dan delta yang diberikan untuk `282b2e4afb`. SHA tidak diverifikasi melalui Git. Tidak ada file yang diubah, serta tidak ada tes, gate, atau rehearsal yang dijalankan.
## Slice P3

Verdict: REVISE
Summary: **[Certain]** Graf 89 task dan 138 dependensi mengikuti urutan fork dan merge tanpa dependensi antartrek paralel. T36 masih mendaftarkan endpoint approve sebelum pemeriksaan wajib tersedia. Fixture amend, replay, dan penempatan bukti AC33 juga perlu diperjelas.

Round 6 findings now in this slice:
- P3-R6-F1: partly fixed — T37 kini menempatkan bukti AC8, AC8b, dan AB3 bersama pemeriksaannya. T36 masih mendaftarkan endpoint yang menulis sebelum pemeriksaan itu tersedia.
- P3-R6-F2: partly fixed — T40 memilih PO `ORDERED` lintas bulan tanpa receipt atau Incoming. Fixture belum memastikan PO pembanding memenuhi filter BR26.
- P3-R6-F3: fixed — T38 dan T39 mencantumkan `s1-edges.be-approve.ts` serta menjalankan tes arsitektur.
- P3-R6-F4: fixed — T36 dan tabel Shared files memberi be-approve kepemilikan `createDraft`. Pemanggil biasa mempertahankan input gate T14, pemeriksaan izin, dan candidate hooks.
- P3-R6-F5: fixed — T36 memeriksa ID snapshot pada WO dan `after` dari change row `APPROVED`, beserta nilai dan tanggal kurs Draft PO.
- P3-R6-F6: fixed — T40 menguji penambahan alokasi legacy pada baris manual yang sudah ada, respons 409, dan baris serta alokasi yang tetap sama.
- P1-R6-F2 / P4-R6-F1: fixed — T14 mencocokkan alokasi per item, satuan baris, dan WO. Tes mencakup baris tambahan serta kenaikan pada satu baris dengan total WO tetap.
- P1-R6-F1 / P2-R6-F1: partly fixed — T78 menghapus fixture yang melanggar indeks unik. Kondisi awal B yang sudah `WAITING_APPROVAL` sebelum kehilangan supplier belum ditetapkan.
- P1-R6-F4: fixed — T77 memeriksa tepat satu event pembuatan dengan waktu asli dan satu event penghapusan dengan alasan yang dikirim.
- P1-R6-F5: fixed — T68–T70 dan N19 mengikat persetujuan CODE ke commit kode terakhir. Commit yang hanya menambah ledger atau catatan review boleh menyusul.
- P4-R6-F8: fixed — T79 menyamakan supplier, mata uang, dan bulan. Supplier comparison berjalan sebelum Add-to-draft, dan keduanya diuji dengan mutasi filter.
- PS: partly fixed — Graf dependensi valid. Matriks masih memetakan BR7 ke T36 saja dan menempatkan bukti AC33 setelah task yang menyediakan perilakunya.

Findings:
- id: P3-R7-F1
  severity: medium
  rule: PI5, BR7, S11
  path: docs/plans/2026-12-24-recommendation-approval.md:126
  evidence: T36 mendaftarkan `POST approve` dan menyimpan sign-off, WO, serta Draft PO. Pemeriksaan key, stage, sign-off ID, dan fingerprint baru masuk T37 pada launch berikutnya. Fixture valid T36 tidak dapat membuktikan request usang ditolak sebelum penulisan. Matriks baris 375 juga masih menunjuk T36 saja untuk BR7.
  fix: Jadikan T36 task internal untuk menyiapkan draft core dan transaksi. Daftarkan endpoint di T37 bersama pemeriksaan wajib dan tes rutenya. Perbarui matriks serta dependensi task yang memanggil endpoint.

- id: P3-R7-F2
  severity: medium
  rule: BR26, AC34b, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:130
  evidence: T40 menyebut PO pembanding sebagai “active ordinary PO”. Query di `po.service.ts:1349–1356` mengabaikan PO dengan `source = MANUAL`. Jika fixture memakai sumber itu, replace dan amend dapat lulus dengan pemeriksaan lama.
  fix: Tetapkan PO pembanding dengan status reservasi, `source` selain `MANUAL`, dan baris item X pada bulan tujuan. Pastikan tes replace dan amend gagal ketika pengecualian BR26 dihapus.

- id: P3-R7-F3
  severity: medium
  rule: BR5, AC16e, PI2
  path: docs/plans/2026-12-24-recommendation-approval.md:168
  evidence: T78 memakai submit nyata pada siklus integrasi dan menjelaskan B sudah tanpa preferred supplier aktif. Jika kondisi B dipasang sebelum submit, BR5 mengembalikan 422. B tidak mencapai keadaan `WAITING_APPROVAL` yang diperlukan agar approve menghasilkan `SUPPLIER_MISSING`.
  fix: Tetapkan urutan fixture. Submit B dengan satu preferred supplier aktif, lalu hilangkan status preferred tanpa mengubah grup sebelum approve pertama. Setelah itu, pulihkan supplier lewat item save dan pertahankan kedua asersi replay.

- id: P3-R7-F4
  severity: medium
  rule: AC33, L009, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:362
  evidence: T40 menuntut AC33 gagal terlebih dahulu. AC33 menguji approve ketika PO biasa untuk item yang sama sudah aktif. `README.md:171` mengecualikan approve dari pemeriksaan tersebut, dan T36–T37 sudah menyediakan approve sebelum T40 mengubah create, replace, dan amend.
  fix: Pindahkan bukti AC33 ke task yang pertama menyediakan jalur approve lengkap. Uji bahwa approve membuat Draft PO baru dan PO pembanding tetap sama.

Coverage: Seluruh plan dan delta R7, dengan pemeriksaan mendalam T35–T46, seam T14–T15, ownership fungsi, bukti integrasi terkait, dan matriks AC, AB, serta BR. Kedua trek memiliki checkpoint keamanan, review CODE Codex, ledger, hand-off, dan slot tes. Setiap launch memuat paling banyak satu task backend besar. Saya juga memeriksa alokasi migrasi dua fase, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan untuk `282b2e4afb`. SHA tidak diverifikasi lewat Git. Tidak ada berkas yang diubah, dan tes, gate, serta rehearsal tidak dijalankan.
## Slice P4

Verdict: REVISE
Summary: **[Certain]** Graf 89 tugas dan 138 dependensi mengikuti urutan yang disetujui, tanpa dependensi antarenam track paralel. Verifikasi masih perlu diperbaiki pada hitungan Sheet setelah restore, refetch Kandidat WO, dan penanganan replay legacy.

Round 6 findings now in this slice:
- P1-R6-F2 / P4-R6-F1: fixed — T14 membandingkan alokasi per baris dan WO, serta menguji baris baru dan perpindahan kuantitas dengan total tetap.
- P1-R6-F3: partly fixed — T19 menguji restore ke `CONFIRMED_EMPTY` dan refetch Sheet, tetapi mengharapkan perubahan hitungan `EMPTY` yang keliru.
- P1-R6-F4: fixed — T77 menguji satu event pembuatan dengan waktu asli dan satu event penghapusan dengan alasan yang dikirim.
- P1-R6-F5: fixed — N19 mengikat review ke commit kode terakhir dan mengizinkan commit metadata sesudahnya.
- P4-R6-F2: fixed — T18 memberi dialog kepemilikan key dan menguji koreksi grouping, resend dengan payload asli, serta pembukaan dialog baru.
- P4-R6-F3: partly fixed — T47 menguji replay yang ditolak setelah unit selesai, tetapi belum menetapkan unit lock pada jalur replay.
- P4-R6-F4: fixed — T49 mencakup MAKER yang dicabut, WO yang tetap APPROVED, dan backfill ulang setelah unit baru disetujui.
- P4-R6-F5: fixed — T57 memeriksa filter, bulan, cursor, dan payload pada scope semua unit, serta ketiadaan pembacaan ulang pada scope pilihan.
- P4-R6-F6: fixed — T53 menetapkan pemetaan kategori, dan T80 menguji router untuk FP_IMPORT, Projection, serta DISCONTINUE.
- P4-R6-F7: partly fixed — T52 membuktikan payload bulk dan T53 membuktikan isi baris serta izin link. Token pada kasus Alert T62 belum memiliki key baca kategori.
- P4-R6-F8: fixed — T79 menyamakan supplier, mata uang, dan bulan PO, menjalankan perbandingan supplier lebih dulu, serta memutasi filter Recommendation.
- PS: partly fixed — Graf dependensi valid. Coverage AC53 masih belum mengikat pengujian ke hook approve dan revise yang sebenarnya.

Findings:

- id: P4-R7-F1
  severity: medium
  rule: FD05, BR14b, AC40g
  path: docs/plans/2026-12-24-recommendation-approval.md:109
  evidence: T19 meminta unit keluar dari hitungan `EMPTY` setelah restore WO positif. `api.md:76` memasukkan `CONFIRMED_EMPTY` ke `DONE`. Setelah restore, unit `DRAFT` dengan WO positif juga berada di luar `EMPTY`. Fixture yang memenuhi kontrak tidak bisa menunjukkan penurunan hitungan `EMPTY`.
  fix: Uji refetch unit dengan hasil `DRAFT`. Uji bahwa `counts.done` turun satu dan `counts.empty` tetap.

- id: P4-R7-F2
  severity: medium
  rule: AC53, FD05, N14
  path: docs/plans/2026-12-24-recommendation-approval.md:152
  evidence: T62 menyebut refetch setelah approve atau revise. T19 menyediakan helper, tetapi daftar refresh hook bertanda tangan di T18 tidak mencantumkan Kandidat WO. Hook itu milik fe-basis. Tes T62 yang memanggil helper langsung bisa lulus walaupun kedua mutation hook tidak memanggilnya.
  fix: Tetapkan pemanggilan helper pada hook approve dan revise di fe-basis. Jalankan kedua hook dengan query Kandidat WO aktif. Assert tiap mutation sukses memicu request ulang.

- id: P4-R7-F3
  severity: medium
  rule: BR27, D14, T07
  path: docs/plans/2026-12-24-recommendation-approval.md:137
  evidence: T47 menempatkan closure guard replay setelah key lock. `candidates.service.ts:476–490` hanya mengambil key dan supplier advisory lock pada jalur itu. `flow.md:421–425` mewajibkan unit lock sebelum guard. Tes replay berurutan tetap lulus jika guard membaca unit tanpa lock.
  fix: Tetapkan transaksi yang mengambil unit lock sebelum closure guard pada replay. Tahan lock yang konflik dari koneksi kedua. Buktikan replay menunggu lalu membaca status unit terbaru.

- id: P4-R7-F4
  severity: medium
  rule: AC28d, R25, L217
  path: docs/plans/2026-12-24-recommendation-approval.md:152
  evidence: Fixture Alert menyebut token yang hanya memegang key kandidat legacy. `ui.md:32` mengharuskan key kandidat dan key baca pada kategori yang sama agar picker menampilkan kategori. Tanpa key baca, UI tidak mencapai `GET candidates/local` yang harus menjawab 403 pada kasus ini.
  fix: Gunakan token dengan `purchase:po:local:candidate-approve` dan `purchase:po:local:read`, tanpa key Forecast. Assert kategori `local` dibuka, request menerima 403, dan Alert “Anda tidak punya akses” tampil.

- id: P4-R7-F5
  severity: medium
  rule: BR27, L217
  path: docs/plans/2026-12-24-recommendation-approval.md:137
  evidence: Jika jawaban pertama “Tambah ke PO” hilang setelah alokasi terakhir tersimpan, resend sekarang menerima `RECOMMENDATION_LEGACY_CLOSED`. `candidates.errors.ts:10–15` menerjemahkannya menjadi “Draf PO berubah oleh proses lain, coba lagi”. `use.candidates.ts:84–89` hanya menyegarkan Kandidat WO pada konflik, sehingga daftar PO bisa tetap usang.
  fix: Alokasikan penanganan `RECOMMENDATION_LEGACY_CLOSED` ke T62. Uji jawaban hilang diikuti replay 409. Tampilkan status unit selesai, perbarui data WO dan PO yang boleh dibaca, dan hentikan percobaan ulang dari dialog.

- id: P4-R7-F6
  severity: low
  rule: L217, L471
  path: docs/plans/2026-12-24-recommendation-approval.md:143
  evidence: T53 menetapkan FP_LOCAL → `local` dan TESTER tanpa kategori. Verifikasi URL T53 dan router T80 tidak menyebut kedua kasus itu. Pemetaan yang salah pada salah satunya masih bisa lulus.
  fix: Tambahkan FP_LOCAL dan TESTER ke tes URL T53. Assert kategori dan periode untuk masing-masing.

Coverage: Rencana T1–T89, dengan pemeriksaan mendalam T47–T67, keluaran basis, dan bukti integrasi terkait. Pemeriksaan mencakup disposisi sebelumnya, pemetaan AC/AB/BR, migrasi A/B, backfill, ownership fungsi, urutan merge, launch group L215, security checkpoint, Codex CODE review, ledger, hand-off, slot pengujian, rehearsal, dan QA.

Limitations: Review statis memakai checkout dan delta yang diberikan. SHA tidak diverifikasi melalui Git sesuai instruksi. Tidak ada file yang diubah atau tes, gate, maupun rehearsal yang dijalankan.
## Dispositions (orchestrator, 2026-12-24)

Rule: every finding is ACCEPTED, the low findings included. Duplicates share one fix.

Directions:
- PJ1 Contract SHA type-clean (P1-R7-F1): the contract lock must leave the API typecheck green. T6 adds the minimal
  type-only adaptations in the API callers that its schema change breaks (no behavior), or the plan moves those edits into
  the contract track. The fe-basis worktree then builds the RPC declarations from the Contract SHA as `worktree-env.md`
  says. Record the check in the Verification of the contract step.
- PJ2 Legacy add-to-draft replay (P4-R6-F3 revisited, P4-R7-F3, P4-R7-F5): a replay with a stored key returns the stored
  result and writes nothing (S11, the existing contract at `candidates.service.ts:104-108`). The closure guard runs on
  every request that writes, under the unit lock, before the write. A replay is not a write, so it does not get
  RECOMMENDATION_LEGACY_CLOSED. Align flow.md (Legacy closing, "on each request" → "on each request that writes") and
  T47. The lost-reply case then returns the first result. T62 handles RECOMMENDATION_LEGACY_CLOSED for a new request:
  unit finished message, refresh of WO and PO reads, no automatic retry.
- PJ3 Lock order and race fixtures (P2-R7-F1, P2-R7-F2, P2-R7-F8): each race test uses a writer that can run while the
  other side holds its locks, in the order of flow.md; when the order makes a case impossible, test the wait (held lock)
  instead of the interleave. T32 covers the supplier lock stage of revise too.
- PJ4 Fixture and token sources (P2-R7-F3, P2-R7-F5, P3-R7-F2, P3-R7-F3, P4-R7-F1, P4-R7-F4): use a case that reaches the
  claimed branch (non-Fragrance supplier for the group move, a non-MANUAL PO for the compare, the preferred supplier removed
  after submit, a DONE and EMPTY count assertion that matches api.md:76, a token with both the candidate key and the read
  key of the category); 403 tests use the token with the opposite action key of api.md:292-296.
- PJ5 Task order and counts (P1-R7-F3, P2-R7-F4, P3-R7-F1, P3-R7-F4, P2-R7-F6, P2-R7-F7, P4-R7-F2): put each proof on the
  task whose dependencies give it the code (approve stale checks with T37 or in one launch with T36; AC33 RED before the
  approve exists, or reword); the delete audit after migration C on the migration suite or a T44 fixture; the E8 count
  update in T26; the AC8b combined scenario and the WO bound read after the lock in the integration or T31; Kandidat WO
  in the T18 refresh list.
- PJ6 Proof detail (P1-R7-F2, P1-R7-F4, P1-R7-F5, P4-R7-F6): spell out AC23 and AC23d steps and values; test all six link
  variants of ui.md:117; assert `work_order_id` and `po_slug` per row in T53.
- PS Rerun the sweep with every check of round 3.
