# DESIGN review r1 — QC sampling standard

- Reviewed commit: `066b4b9f3` (branch `feature/qc-aql-engine`)
- Stage: DESIGN, round 1 (whole target: `docs/modules/qc/sampling-standard/`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_e05ce8589491`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, positions `SA` and `ARC`)
- Verdict: REVISE (23 findings: 5 high, 13 medium, 5 low)
- `git status --short` in the review worktree after the review: clean, HEAD `066b4b9f3`
- Dispositions: 23 accepted, 0 rejected. F4, F5, F9, and F15 change an approved rule; the user
  answered them on 2026-12-04 (L022). Fix commit: see the plan ledger row `review-DESIGN r1`.

## Reviewer reply (verbatim) with dispositions

DESIGN r1 REVISE: QC sampling standard
Verdict: REVISE
Summary: [Certain] Saya meninjau kelima dokumen DESIGN pada 066b4b9f3 dan mencocokkan angka AC dengan fixture IQC serta BR7–BR10. Angka contoh cocok, tetapi desain dapat menyimpan rencana yang berbeda dari rencana yang dipakai QC dan menyatakan operasi berhasil tanpa bukti. Resolusi temuan berikut diperlukan sebelum contract lock.

Findings:
- id: F1
  severity: high
  rule: DS-M07, D12, FS12, T08, L363
  path: docs/modules/qc/sampling-standard/flow.md:69
  evidence: Pengaman status membatasi perubahan pada satu status, tetapi tidak mengidentifikasi percobaan pertama. Contoh: respons create A hilang sesudah commit, B menerbitkan draf itu, lalu Kirim Ulang A membuat draf baru. Jika save A tidak pernah tiba dan B menyimpan versi baru, STALE_VERSION pada retry A juga salah dibaca sebagai sukses. Hal serupa berlaku pada publish oleh B, draf milik percobaan lain, dan 404 setelah delete B. use-command-outcome.ts:246–259 dan :305–323 memakai postReplayCodes untuk penolakan, bukan bukti commit.
  fix: Simpan identitas dan hasil percobaan dalam transaksi yang sama, atau tetapkan prosedur verifikasi yang tidak mengklaim keberhasilan tanpa bukti. Uji respons hilang, perubahan oleh sesi lain, dan retry setelah draf pertama berpindah status.
  disposition: Accepted. `apps/web/src/hooks/use-command-outcome.ts:246` records a listed post-replay code as a confirmed failure. It is not proof of a commit, so the resend rule of `flow.md:69` was wrong. Fix: each of the four writes takes an `idempotency_key`. The new table `qc_sampling_standard_events` stores scope, key, request hash, and the first result in the transaction of the write. A replay returns the first result (`api.md`, `data.md`, `flow.md`, `ui.md`). New AC29 and AB8. Rules touched: none changed; SOP row S11 now applies.

- id: F2
  severity: high
  rule: D13, D14, T07
  path: docs/modules/qc/sampling-standard/data.md:102
  evidence: Trigger anak memeriksa status induk, tetapi desain hanya mengunci induk pada jalur service. Jika transaksi A mengunci draf dan membaca matriks saat publish, transaksi B yang mengubah nilai sebuah sel langsung dapat masih membaca DRAFT melalui MVCC. A dapat menerbitkan hasil validasi sebelum perubahan B terlihat. IQC docs/modules/sampling/data.md:157–170 menyelesaikan skenario ini dengan lock induk pada jalur mutasi matriks. Trigger Item yang dirujuk hanya memeriksa perubahan pada barisnya sendiri.
  fix: Tetapkan protokol lock yang sama untuk setiap mutasi versi, rentang, dan sel. Cek induk asal dan tujuan jika relasi bisa berubah. Tambahkan uji dua koneksi dengan lock yang ditahan, termasuk kasus mutasi sel menunggu publish.
  disposition: Accepted. The triggers on ranges and cells lock the parent row `FOR SHARE` before they read its status, and they refuse a change of `standard_id` or `range_id` (`data.md` → Data rules, lock protocol). `flow.md` states the lock order. New AB10 with a held-lock test.

- id: F3
  severity: high
  rule: BR5, D13, S12, T11
  path: docs/modules/qc/sampling-standard/data.md:105
  evidence: CHECK induk menerima PUBLISHED dengan nomor, tanggal publish, kode, dan revisi. Guard melindungi baris yang sudah PUBLISHED. INSERT PUBLISHED atau UPDATE langsung dari DRAFT dapat meloloskan versi tanpa rentang, dengan rentang tumpang tindih, atau dengan level hilang karena validasi matriks hanya berjalan di service. Versi aktif seperti itu membuat lookup tidak menemukan sel. Guard publikasi IQC mencakup kedua jalur di docs/modules/sampling/data.md:151–170.
  fix: Jadikan transisi resmi satu-satunya jalur publikasi, dengan guard basis data yang memvalidasi matriks di bawah lock. Wajibkan sedikitnya satu rentang dan gunakan transisi yang sama pada seed. Uji constraint secara langsung selain menguji penolakan API.
  disposition: Accepted. An insert guard refuses a row that is not `DRAFT`. A publish guard runs the range policy of BR5 in the database when a row moves to `PUBLISHED`, under the row lock. The seed uses the same transition (`data.md`). New AB10 tests the direct writes.

- id: F4
  severity: high
  rule: BR11, BR12, D12, S10, T07
  path: docs/modules/qc/sampling-standard/ui.md:132
  evidence: QC dapat memeriksa lot 10.000 menurut tampilan versi 1 dengan 315 pcs. Sebelum submit, versi 2 dengan 200 pcs bisa terbit untuk hari itu atau mulai berlaku pada tengah malam. flow.md:51–52 menghitung ulang dengan versi aktif dan menyimpan versi 2. Guard incoming.service.ts:1488–1489 dan :907–915 hanya membandingkan versi Incoming dan lot, sehingga keputusan dapat lolos tanpa menyadari perubahan. Riwayat kemudian memberi kesan bahwa rencana 200 pcs yang dipakai.
  fix: Kunci dengan pemilik proses apakah snapshot harus sesuai dengan rencana yang dikonfirmasi operator. Jika iya, cek identitas rencana yang dilihat terhadap perhitungan server dan minta konfirmasi ulang bila berubah. Simpan nilai yang dihitung server. Tambahkan AC pergantian versi dengan dialog terbuka.
  disposition: Accepted. The rule belongs to the user (BR12). User answer 2026-12-04: refuse the decision and ask the operator to check again. Fix: the decision request gets the optional field `sampling_standard_slug`; a difference from the active version answers 409 `SAMPLING_STANDARD_CHANGED` and stores nothing (`api.md`, `flow.md`, `ui.md`). BR12 changed with the user's approval. New AC35 and AB13.

- id: F5
  severity: medium
  rule: BR5, BR9, BR10, D13
  path: docs/modules/qc/sampling-standard/README.md:123
  evidence: Aturan menerima sel dengan n 3, Ac 10, Re 11. BR10 juga bisa mengecilkan n efektif di bawah Ac walaupun sel awal lolos pembandingan Ac dengan n. Contohnya rentang pertama dengan n 3 dan Ac 2 menghasilkan n 1, Ac 2, Re 3 untuk lot 1. Petunjuk UI menyatakan jumlah cacat yang tidak dapat dicapai. IQC membatasi Ac snapshot terhadap n efektif di docs/modules/sampling/data.md:171–179.
  fix: Tetapkan batas Ac pada ukuran sampel efektif, termasuk fallback rentang pertama dan inspeksi penuh. Putuskan secara eksplisit kapan Ac = n diizinkan. Pilih penolakan konfigurasi atau perlakuan yang disetujui QC dan tambahkan AC.
  disposition: Accepted. The rule belongs to the user (BR5, BR10). User answer 2026-12-04: Ac is below n unit in every cell, and at full inspection Ac is at most n unit − 1. BR5 and BR10 changed with the user's approval; CHECK `ac < sample_size` on cells and on the snapshot (`data.md`). New AC36.

- id: F6
  severity: high
  rule: BR10, BR12, BR13, D03, D13
  path: docs/modules/qc/sampling-standard/data.md:57
  evidence: Snapshot memakai CHECK sel yang membatasi sample_size ke 1.000.000. Desain mengizinkan limit inspeksi penuh nonnegatif tanpa batas atas yang ditetapkan, sehingga lot PCS 1.000.001 dan limit yang sama akan ditampilkan BR10 sebagai sampel 1.000.001. INSERT snapshot gagal dan menggagalkan transaksi keputusan. Selain itu, lot_qty dijanjikan di tabel dan normalisasi, tetapi hilang dari diagram dan tidak memiliki tipe atau CHECK tersendiri untuk menampung rentang 999.999.999.999.
  fix: Tetapkan batas penuh, tipe penyimpanan dan wire untuk lot_qty, serta constraint snapshot yang sesuai dengan hasil BR10. Pastikan seluruh hasil applicable yang dapat ditampilkan dapat disimpan. Tambahkan uji baca dan tulis pada batas.
  disposition: Accepted. `full_inspection_limit` is at most 1,000,000 (CHECK and request schema), so every applicable result fits the snapshot. `lot_qty` has the type of `QCLot.accepted_qty` (`schema.prisma:3227`) with a CHECK: whole, 1 to 999,999,999,999. The diagram shows it. New AC31 reads and stores the plan at the bound.

- id: F7
  severity: medium
  rule: BR12, D11, S13
  path: docs/modules/qc/sampling-standard/data.md:97
  evidence: Snapshot disebut never delete, tetapi FK menghapusnya jika keputusan dihapus. CHECK yang disebutkan juga mengizinkan pembaruan nilai snapshot yang masih berada dalam rentang. Alasan cascade hanya untuk reset tidak diperlukan bila data.md:115 merencanakan truncate snapshot terlebih dahulu. IQC data.md:178 mengunci snapshot lewat guard tersendiri.
  fix: Tegaskan snapshot sebagai append-only, gunakan FK Restrict, dan uji bahwa perubahan atau penghapusan langsung gagal. Bersihkan baris snapshot lebih dulu melalui reset database tes yang sudah terisolasi.
  disposition: Accepted. The snapshot FK to `qc_decisions` is `Restrict`, and a trigger refuses every update and delete of a snapshot row. The test reset truncates the snapshot table first. L290 grep: `apps/api/src/test/setup.ts:45`, `apps/api/src/test/qc/qc.fixture.ts:26`, and `apps/api/src/test/purchase/tracking/tracking.fixture.ts:75` delete `qc_decisions`; the plan gives each an owner. New AB12.

- id: F8
  severity: medium
  rule: D12, T07
  path: docs/modules/qc/sampling-standard/flow.md:24
  evidence: A membuka konfirmasi hapus pada versi baris 4. B menyimpan versi 5. DELETE A masih cocok pada status DRAFT dan menghapus perubahan B. AB2 dan AB7 menguji publish serta save, tetapi melewatkan delete yang balapan dengan save.
  fix: Bawa versi baris yang telah dikonfirmasi ke DELETE. Cocokkan slug, status, dan versi dalam operasi yang sama. Uji save dan delete paralel serta tampilkan konflik tanpa menghilangkan data baru.
  disposition: Accepted. `DELETE` carries `expected_version` and matches slug, status, and row version in one conditional delete; a stale version answers 409 `STALE_VERSION` (`api.md`, `flow.md`, `ui.md`). New AB11.

- id: F9
  severity: medium
  rule: H02, S10, T11
  path: docs/modules/qc/sampling-standard/README.md:161
  evidence: AC20 dan AB5 mengharapkan keputusan tetap tersimpan dengan hasil server ketika klien mengirim nilai rencana. API menyatakan kontrak request tetap. incoming.route.ts:57–60 memakai objek strict dari incoming.schema.ts:113–126, sehingga field asing pada body atau decision_items menghasilkan 422 dari validator.ts:7–16 sebelum pencatatan.
  fix: Ubah AC20 dan AB5 agar menuntut 422, tanpa keputusan, posting stok, atau snapshot. Uji secara terpisah bahwa request valid menyimpan perhitungan server.
  disposition: Accepted. Verified: `packages/shared/src/qc/incoming/incoming.schema.ts:113` is a `z.strictObject`. User answer 2026-12-04: 422, nothing stored. AC20 and AB5 changed with the user's approval. AC19 keeps the proof that a valid request stores the server calculation.

- id: F10
  severity: medium
  rule: DS-M07, FS10, FS12, FQ08
  path: docs/modules/qc/sampling-standard/ui.md:132
  evidence: Desain menyentuh dialog Keputusan Kualitas, tetapi tidak memetakan delta outcome terhadap jalur yang berjalan. incoming-decision-dialog.tsx:111–118 menampilkan kegagalan melalui showQCApiError. use.incoming.ts:20–25 dan :87–94 mengubah identitas sesi saat dialog dibuka lagi. Jika keputusan pertama commit dan jawabannya hilang, operator dapat membuka dialog baru dan mengirim sisa HOLD dengan key baru tanpa mengetahui hasil percobaan sebelumnya.
  fix: Pertahankan key, payload, dan identitas percobaan pada page slot selama hasil belum pasti. Definisikan Periksa Data, Kirim Ulang, dan kegagalan refresh setelah commit. Uji lost answer dengan HOLD tersisa, penutupan, dan pembukaan ulang dialog.
  disposition: Accepted. `docs/DESIGN.md:931` says to adopt DS-M07 and FS12 when such a dialog is touched, and this change touches `incoming-decision-dialog.tsx`. `ui.md` now defines the outcome states of "Keputusan Kualitas": the page slot keeps the key and the payload while the outcome is uncertain. Scope: the decision dialog only; the count dialog stays in the backlog of `docs/plans/2026-11-25-mutation-outcome-states.md`. New AC34.

- id: F11
  severity: medium
  rule: BR7, BR8, BR13, G12
  path: docs/modules/qc/sampling-standard/api.md:37
  evidence: Lot PCS yang dihitung menjadi 0 sah menurut incoming.schema.ts:100–108. incoming.service.ts:1020–1028 dan :1118–1124 kemudian menyimpan accepted_qty dan HOLD 0. Aturan tanpa HOLD menampilkan snapshot dari keputusan terakhir, yang belum pernah ada. Jika aturan BR9–BR10 diterapkan langsung, hasilnya n 0. Unit juga dapat null dari incoming.service.ts:337, sedangkan normalizeUom IQC menerima string dan langsung memanggil trim. Batas maksimum hanya menjadi asumsi dan alasan tambahan di API, bukan bagian BR13. UI tidak membedakan lot nol, penerimaan yang dikoreksi, atau riwayat lama tanpa snapshot.
  fix: Definisikan urutan kondisi untuk provisional, HOLD, lot nol, penerimaan dikoreksi, unit kosong, versi belum aktif, dan riwayat. Selaraskan BR13 dengan union API dan tambahkan AC untuk hasil ketika beberapa alasan berlaku.
  disposition: Accepted. `api.md` now gives the fixed order of the conditions: lot without HOLD, unit, whole quantity, limit, active version. An empty unit counts as a unit that is not `PCS` (BR7). BR13 now names the limit reason; it was an ASSUMPTION row that the user accepted at the Ready stop. New AC32.

- id: F12
  severity: medium
  rule: BR7, BR12, D09
  path: docs/modules/qc/sampling-standard/flow.md:47
  evidence: Pembacaan memakai uom_snapshot dengan fallback ke nama unit master. Jalur keputusan hanya menyebut accepted_qty dan versi aktif, sedangkan lockLots yang dipakai keputusan tidak membawa relasi incoming_item atau unit (qc.shared.ts:272–280). Lot yang muncul sebagai Pcs lewat fallback di GET bisa tersimpan tanpa snapshot bila POST memakai snapshot null saja, atau memicu query satu per lot bila fallback dimuat di perulangan.
  fix: Tetapkan satu resolver unit efektif bagi kedua jalur. Muat sumber unit secara batch bersama lot yang dikunci dan gunakan satu pembacaan standar per keputusan batch. Uji snapshot null dan beberapa lot sekaligus.
  disposition: Accepted. One resolver gives the effective unit (`uom_snapshot`, then the RM unit name) for the read and for the decision write. The decision write loads the unit source of all locked lots in one query and reads the active version once (`flow.md`). The plan names a test with a null snapshot and several lots.

- id: F13
  severity: medium
  rule: D10, FD04, H01, S22
  path: docs/modules/qc/sampling-standard/api.md:30
  evidence: Daftar menetapkan page minimal 1 dan take maksimum 100, tetapi tidak memasang jendela wajib page × take ≤ 10.000 dari boundary.ts:68–105. AC24 memakai tiga baris pada ukuran halaman 20, sehingga implementasi tanpa paginasi dapat lulus.
  fix: Cantumkan withListWindow serta kontrak paged kanonis. Uji perpindahan halaman, reset halaman saat filter berubah, dan penolakan 422 di luar jendela.
  disposition: Accepted. The list query uses `withListWindow` (`packages/shared/src/lib/boundary.ts:74`) and the canonical paged response (`api.md` → List query). New AC27 tests a second page and a request outside the window; `ui.md` resets the page when the filter changes.

- id: F14
  severity: medium
  rule: S06, S22, C01, H05
  path: docs/modules/qc/sampling-standard/api.md:17
  evidence: PUT membaca seluruh matriks beserta teks bebas. Dokumen membatasi jumlah rentang, tetapi tidak menetapkan batas byte sebelum JSON diparsing, batas array cells per rentang, atau panjang teks. S06 menyatakan aplikasi tidak memiliki body limit global. AB6 hanya mencakup rentang dan angka lot. app.ts:77–84 dan request.logger.ts:35–58 juga dapat menyalin body yang diterima ke metadata, termasuk Catatan.
  fix: Tetapkan bodyLimit sebelum validasi, kontrak 413, batas maksimal tujuh sel unik di setiap rentang, dan batas string. Putuskan cakupan log untuk Catatan. Uji body terlalu besar dan array atau teks di batas schema.
  disposition: Accepted. `POST` create, `PUT`, and publish set `bodyLimit` 64 KiB before validation and answer 413 `PAYLOAD_TOO_LARGE`. Each range holds exactly seven cells with unique levels. Every text field has a maximum (`api.md` → Request bounds). The request log keeps the validated body as for every route (`apps/api/src/middleware/request.logger.ts:38`); "Catatan" is a note about the standard and holds no personal data, so no new log rule. New AB9.

- id: F15
  severity: medium
  rule: S01, S05, S14, FS01
  path: docs/modules/qc/sampling-standard/data.md:96
  evidence: Data menyebut draf hanya bisa dibaca editor. API dan UI mengizinkan semua qc:incoming:read membaca list dan detail, termasuk filter DRAFT serta draf di urutan pertama. SOP README.md:213 juga menyebut publish memiliki key sendiri, tetapi empat operasi berbagi satu key sesuai BR14 dan jawaban pengguna. AC23 tidak menentukan apakah reader boleh membuka draf dengan slug langsung.
  fix: Tetapkan akses baca draf yang sama untuk list, filter, dan detail. Uji reader biasa pada ketiganya. Catat keputusan pengguna tentang satu key terpisah dari izin Incoming sebagai keputusan S14 yang eksplisit.
  disposition: Accepted. User answer 2026-12-04: every reader of Incoming sees the draft, read-only. `data.md:96` was wrong and is fixed. BR14 now says it. New AC28 tests the list, the filter, and the slug. The SOP row S14 now records one dedicated key for the four writes (user 2026-12-04).

- id: F16
  severity: medium
  rule: H01, FD01, module-documentation rule 2
  path: docs/modules/qc/sampling-standard/ui.md:100
  evidence: Halaman versi memerlukan tanda Aktif, tetapi api.md:14 hanya menjanjikannya untuk baris list. Detail di api.md:16 belum memberi fakta yang sama. Status dan tanggal versi tunggal tidak cukup karena BR6 mengizinkan tanggal sama. UI juga memerlukan created_at dan label pembuat/penerbit, sedangkan sumber data baru tidak menamai created_at atau bentuk label identitasnya.
  fix: Tetapkan tanda aktif server pada detail dan daftar, serta sumber waktu dan label aktor untuk Info Umum. Gunakan DTO publik yang sama-sama dipahami API dan UI. Periksa cakupan data aktor sebelum mengklaim tidak ada data pribadi.
  disposition: Accepted. The list row and the detail both carry `is_active` from the server. The detail carries `created_at`, `created_by`, `published_at`, and `published_by`; the actor fields are text, as `created_by` in `packages/shared/src/qc/incoming/incoming.schema.ts:227` (`api.md` → Version response).

- id: F17
  severity: medium
  rule: BR2, D12, H02, DS-M01
  path: docs/modules/qc/sampling-standard/ui.md:170
  evidence: Forms mengatakan publish tidak memiliki field, sedangkan api.md:18 dan flow.md:23 mewajibkan expected_version dari versi yang dikonfirmasi. ui.md:180 juga mengarahkan draf yang sudah diterbitkan sesi lain ke not-found, walau perubahan status terjadi pada baris dan slug yang sama lalu slug terbit tetap dibuka.
  fix: Petakan nilai hidden expected_version dari detail ke submit Terbitkan. Jika slug masih ada dan sudah PUBLISHED, tampilkan versi terbit dan hilangkan kontrol draf. Gunakan not-found hanya jika slug sudah tidak ada. Uji kedua hasil lintas sesi.
  disposition: Accepted. `ui.md` → Forms: "Terbitkan" sends the row version of the loaded draft as `expected_version`. A draft that another session published stays open as a published version without draft controls. The not-found state shows only when the slug is gone. New AC33.

- id: F18
  severity: low
  rule: H05, H06
  path: docs/modules/qc/sampling-standard/flow.md:44
  evidence: Sequence diagram menunjukkan 200 untuk POST keputusan pertama. incoming.controller.ts:79–85 mengembalikan 201 untuk pencatatan baru dan 200 untuk replay. api.md:21 mempertahankan status lama.
  fix: Tulis 201 untuk pencatatan pertama dan 200 untuk replay pada diagram dan tabel API.
  disposition: Accepted. `apps/api/src/modules/application/qc/incoming/incoming.controller.ts:79-85` answers 201 for the first record and 200 for a replay. `flow.md` and `api.md` now say so.

- id: F19
  severity: low
  rule: BR5, DS-O04
  path: docs/modules/qc/sampling-standard/ui.md:107
  evidence: Keluarkan Rentang menjelaskan cara menggabungkan ke baris di bawah. Jika operator menghapus baris terakhir dari dua baris, tidak ada baris di bawah dan rentang tersisa masih tertutup, walau UI menjanjikan rentang terakhir terbuka.
  fix: Tentukan bahwa baris baru yang terakhir menjadi terbuka. Jelaskan hasil penghapusan baris pertama, tengah, dan terakhir, lalu uji kasus tersebut pada form.
  disposition: Accepted. `ui.md` → Range editing defines the removal of the first, a middle, and the last row; the row above the removed last row becomes open. New AC30.

- id: F20
  severity: medium
  rule: BR2, BR15, D03, D13
  path: docs/modules/qc/sampling-standard/data.md:109
  evidence: Seed wajib mengisi versi 1 pada development dan staging tanpa mengubah PUBLISHED, tetapi desain belum menentukan hasil rerun atau database yang sudah menerbitkan versi 1 berbeda. INSERT ulang berbenturan dengan nomor unik, sedangkan upsert yang memperbarui versi lama berbenturan dengan guard. seed-guard.ts:7–26 memeriksa kecocokan nama database, tanpa membedakan production dari staging.
  fix: Tetapkan cara memilih target seed, aturan bootstrap bila versi sudah ada, dan satu transaksi untuk pembuatan matriks serta publish. Uji database kosong, seed ulang, dan database dengan versi 1 yang sudah dikelola. Pertahankan publikasi manual untuk production.
  disposition: Accepted. `data.md` → Data rules: the seed creates version 1 only when no published version exists, in one transaction through the publish transition, and never changes an existing version. It is the development seed (`apps/api/prisma/seed.ts` also writes a developer account); production publishes by hand (BR15).

- id: F21
  severity: low
  rule: A09, BR11, L244, FA10
  path: docs/modules/qc/sampling-standard/README.md:62
  evidence: Codebase findings merekomendasikan calculateSampling, integerSqrt, dan formatter IQC, sementara box sampling di luar scope. sampling.calc.ts:240–261 mewajibkan jumlah box, rumus, dan shuffle. integerSqrt dipakai oleh rumus box. Untuk Langkah Hitung, ui.md:131 menampilkan hasil dan rentang tetapi tidak membawa ukuran nominal atau pemicu inspeksi penuh. Pada AC17 n efektif 18 menutupi alasan bahwa sel awal meminta 20. ui.md:102 juga meminta browser menghitung Re saat display, sedangkan README.md:187–188 menempatkan perhitungan di server.
  fix: Batasi port ke normalisasi, parsing lot, lookup, dan aturan sampel unit. Cantumkan sumber nilai nominal serta pemicu inspeksi penuh untuk langkah hitung. Berikan Re dari API pada display dan tandai perhitungan di input edit sebagai pratinjau.
  disposition: Accepted. The README limits the copy to the unit normalization, the whole-quantity check, the lookup, and the unit sample rule. No box formula and no `integerSqrt`. The applicable plan now carries the cell values (`cell_sample_size`, `cell_ac`) and the cause of a full inspection. The API sends Re; the edit form shows Re as a preview.

- id: F22
  severity: low
  rule: T13, DS-A02, module-documentation checklist
  path: docs/modules/qc/sampling-standard/README.md:140
  evidence: Tabel pengujian hanya menamai calculation test untuk fungsi inti. Tidak ada persyaratan fixture emas berisi nilai yang dihitung dari BR dan disetujui pemilik bisnis. AC9 hanya menyebut shared schema test, walau menjanjikan error di sel. ui.md:49 menyebut row click sebagai satu-satunya cara membuka versi, tanpa kontrol keyboard yang dinamai.
  fix: Rekam T13 untuk fixture emas beserta persetujuan dan pengujian snapshot. Tambah bukti UI untuk pemetaan error per sel dan nyatakan identifier sebagai tautan yang bisa difokuskan dari keyboard.
  disposition: Accepted. The plan adds a golden fixture set for the plan calculation (T13, ADR 0019); its cases are the AC rows, approved by the user in the start bundle. AC9 now needs a UI test of the error on the cell. The version label in the list is a link (keyboard focus).

- id: F23
  severity: low
  rule: module-documentation rules 7, 10, discovery §5
  path: docs/modules/qc/sampling-standard/README.md:38
  evidence: Referensi status tidak menyebut CANCELLED yang ada di schema.prisma:2996–3002. Klaim bahwa IQC tidak menyediakan route tulis merujuk schema, padahal buktinya sampling.route.ts:7–11 di apps/qc-api. README.md:234 dan :269 menjanjikan penambahan istilah desain ke product-context.md, tetapi tabel di product-context.md:22–63 belum memuatnya pada commit review.
  fix: Sebutkan pembatalan atau labeli diagram teks sebagai jalur sukses. Ganti rujukan route dan masukkan istilah yang sudah disetujui ke sumber kosakata, atau tandai persetujuan yang masih terbuka.
  disposition: Accepted. The README names `CANCELLED` beside the success path, cites `apps/qc-api/src/modules/sampling/sampling.route.ts` for the missing write route, and says that a plan task adds the terms to `docs/product-context.md` (L366).


Coverage: Kelima berkas README.md, ui.md, api.md, data.md, dan flow.md dibaca penuh. Saya memeriksa BR1–BR16, AC1–AC26, AB1–AB7, keputusan SOP, lifecycle, model, rancangan kontrak dan UI, serta sumber ERP dan IQC yang relevan. Semua delapan endpoint memiliki consumer di Elements. Semua sel permission matrix terisi. Semua AC memiliki layar atau penanda non-UI. Aturan DS-F/G/O/B/M/W, aturan backend/frontend, dan kebijakan tes diperiksa pada tingkat desain.
Pemeriksaan angka: 15 × 7 = 105 untuk AC1/3. Level III memberi 315/21/22 untuk 10.000 dan 600.000, 50/5/6 untuk 152, 32/3/4 untuk 150, serta 3/0/1 untuk 10. Kuantitas 1 dan 3 memakai rentang pertama dengan inspeksi penuh. AC5 mengganti sel 281–500 dari 80/7/8 ke 50/5/6. AC17 mengganti n 13 menjadi 20, sehingga lot 18 menjadi inspeksi penuh dengan 18/1/2. AC19 membekukan versi 1 walaupun contoh versi 2 memakai 200/14/15. Perubahan rentang, n nol, Ac negatif, pecahan 100,50, urutan tanggal dan nomor, tiga baris daftar, serta seed Level III dengan limit 3 ditelusuri ke BR dan fixture yang berlaku. Klaim praktik dicocokkan dengan [SAP Help](https://help.sap.com/docs/SAP_ERP/90f562dc43f84f5f8ab7e082e47f9a6c/0056b853dcfcb44ce10000000a174cb4.html), [Microsoft Learn](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/quality-acceptance-sampling), dan [ISO](https://www.iso.org/cms/live/live/en/sites/isoorg/contents/data/standard/08/54/85464.html).

### Coverage (owasp.md)
- Idempotency: found: F1 dan F10. Backend keputusan yang ada menyimpan hasil pertama, memeriksa replay lebih awal, dan melakukan cek kategori ulang.
- Race conditions: found: F2, F3, F4, F8, dan F20. Indeks parsial mencakup dua create simultan pada satu keadaan draf, tetapi tidak mengidentifikasi retry.
- N+1: not found: rancangan detail memuat standar dan histori secara batch tanpa request per lot. F12 menutup titik muat unit pada write. Pembuktian statement count/manual review dan exact apiFetch calls masih pada tahap CODE.
- A01 Access control / API1 / API5 / API7: found: F15 untuk visibilitas draf dan dokumentasi izin publish. LOT di luar Incoming sudah 404 dari lockIncomingLots. Kategori PO memakai 403 yang ada. SSRF n/a karena tidak ada outbound URL. Tenant n/a sesuai S09.
- A02 Misconfiguration / API8: found: F14. CORS, secure headers, dan kelompok route aplikasi tetap memakai jalur yang ada.
- A03 Supply chain: n/a: tidak ada perubahan dependensi. Rujukan IQC adalah kode lokal yang akan diadaptasi.
- A04 Cryptography: n/a: desain tidak mengubah secret, PASETO, TLS, atau cookie.
- A05 Injection: not found: urutan daftar tetap tanpa sort input dan desain tidak menambah CSV, print, HTML mentah, atau SQL dinamis yang berasal dari klien. Validasi implementasi menunggu CODE.
- A06 Insecure design / API6: found: F1–F8, F14, F15, dan F20. Route administrasi memerlukan key. Rate limiter global sudah ada. Tidak ada flow eksternal baru.
- A07 Authentication / API2: not found: desain memakai bearer dan penjagaan route aplikasi yang ada. Tidak ada jalur login atau refresh baru.
- A08 Data integrity: found: F1–F9 dan F20. Flow menamai log tiap perubahan. Incoming sudah menulis audit dan hasil idempotensi dalam transaksi. Tidak ada callback atau perubahan outbox.
- A09 Logging and alerting: found: F14 untuk cakupan metadata Catatan. Flow menamai activity log pada empat mutasi dan middleware menyimpan request ID. Tidak ada alert baru yang dirancang.
- A10 Exceptional conditions: found: F1, F6, F9–F11, F14, F17, F18. Kasus utama harus selaras dengan envelope dan status yang berlaku.
- API3 Object properties: found: F9 dan F16. Hasil dan aktor harus dipetakan dari server. Dua objek response Incoming yang ada dapat menerima perluasan opsional.
- API4 Resource consumption: found: F12–F14. Pembacaan detail dirancang batch, take dan rentang punya batas. Jendela list, byte JSON, dan pemuatan sumber unit perlu dinyatakan.
- API9 Inventory: not found: semua endpoint direncanakan di /api/app/qc dan punya consumer UI. Postman dan bukti route baru menunggu tahap implementasi.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga saat runtime.

Limitations: Saya tidak mengakses salinan database produksi, sehingga jumlah unit dan baris produksi tetap di luar verifikasi. Pada DESIGN belum ada plan, review record awal, atau implementasi baru. Saya tidak menjalankan tes, build, atau gate dan tidak mengubah file. Halaman SAP lama tidak dapat dibuka, jadi klaim praktiknya diperiksa lewat halaman resmi Sampling Scheme. ISO edition dan skip-lot dikonfirmasi dari ringkasan resmi. Isi penuh dan perubahan angka tabel ISO 2026 belum diverifikasi.
