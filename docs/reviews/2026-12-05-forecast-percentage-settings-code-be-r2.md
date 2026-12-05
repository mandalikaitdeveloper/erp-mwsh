# CODE review be r2 — forecast-percentage-settings

- Reviewed commit: cc05cf3a4 (delta c2e55f03b..cc05cf3a4: fix dispatches 1 and 2)
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290, model gpt-6.2-sol, effort high, five parallel slices
- Slices: A ctx_4c209e59dc95, B ctx_0645997cb36a, C ctx_55ad47a02662, D ctx_8416539e56b6, E ctx_9f0564195aed; `git status --short` empty before and after
- Builder: Claude Code (claude-sonnet-5-5), position BE

Verdict: REVISE (A, C, D, E: APPROVED; B: REVISE); 1 medium (B5), 12 low

Some replies are in Indonesian; they are kept as written.

## Slice A

Verdict: APPROVED
Summary: [Certain] Perbaikan A1–A3 sesuai disposisi, dan penolakan D1 didukung oleh kode pada base serta anggaran di flow.md. Dua temuan low tersisa pada kualitas tes. Tidak ada temuan high atau medium yang terbuka di Slice A.

Findings:
- id: A4
  severity: low
  rule: L235, BR6, AC11
  path: apps/api/src/test/forecast/forecast.mapper.test.ts:454
  evidence: Subkasus baru mengklaim menguji MODEL di dalam n, tetapi resolver FG Others memasok applicationMonths 0 dan tambahan 0. Jika filter model pada forecast.mapper.utils.ts:137 dihapus, kedua asersi withModel tetap lulus. Tes AC27 pada forecast.mapper.test.ts:502 dan forecast.safety-addition.test.ts:699 sudah membuktikan filter MODEL dengan tambahan 280.
  fix: Batasi judul dan fixture AC11 ini pada FG Others dengan baris PERCENTAGE. Rujuk AC27 untuk subkasus MODEL, atau gunakan FG reguler dengan n positif dan asertakan tambahan positif pada bulan PERCENTAGE pembanding.
- id: A5
  severity: low
  rule: T06
  path: apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts:216
  evidence: Pembuatan channel, issuance, dan baris M1 berjalan sebelum try pada baris 220. Jika seedM1Row gagal setelah channel dibuat, finally dilewati dan afterAll baris 50–57 tidak menghapus channel OSS-CH.
  fix: Mulai try sebelum perubahan fixture. Lacak id channel yang berhasil dibuat agar finally dapat menghapus fixture yang sempat tersimpan.

Coverage: Membuka forecast.mapper.utils.ts, forecast.mapper.test.ts, dan safety-stock.service.test.ts. Memeriksa delta c2e55f03b..cc05cf3a4, T7–T12, catatan F1, disposisi Fix 1 dan Fix 2, serta README BR1–BR14 dan AC1–AC29 dan bagian terkait pada API, flow, Elements, Copy, dan matriks izin. A1 mengunci Toko 2 dengan file Oktober yang berbeda, service level 80, dan Gudang 100/140/140 pada N 1/3/12. A2 menandai subkasus AC5 dan AC11, menguji rank 4/7, serta mengasertakan empat angka nol eksplisit. A3 memakai satu objek bernama dan seluruh pemanggil produksi memakai bentuk tersebut. Bukti D1 ada di rm-planning.scope.shared.ts:351–365 pada 8bf6b5621. Sort RM sudah memuat seluruh kandidat sebelum paging. recipe-bom.shared.ts:114 dan BR3 menunjukkan empat bulan untuk mode FORECAST pada W 1. W 12 tetap dapat menambah hasil agregasi hingga tiga kali lipat, sesuai anggaran yang disetujui di flow.md.
- Idempotency: n/a. Mengulang GET Forecast FG tidak memposting stok, uang, atau dokumen.
- Race conditions: tidak ditemukan pada delta produksi. Dua baca simultan menjalankan resolver tanpa mutasi atau check-then-act. GET list memakai satu snapshot RepeatableRead untuk pembacaan DB.
- N+1: tidak ditemukan. Resolver mencari nilai di Map dan menghitung dari array di memori. Sebanyak 1.001 kode outlet unik memakai dua query batch, tanpa query tambahan per FG.
- A01 Access control / API1 / API5 / API7: tidak ditemukan. List, detail, dan ekspor Forecast FG memakai forecast:read. Helper tidak menerima pemilik atau URL. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a. Delta tidak menyentuh CORS, header, atau body limit.
- A03 Supply chain: n/a. Tidak ada perubahan dependensi.
- A04 Cryptography: n/a. Tidak ada perubahan operasi kriptografi atau kredensial.
- A05 Injection: tidak ditemukan. Resolver tidak menyusun SQL, log, atau header.
- A06 Insecure design / API6: tidak ditemukan. Scope dan tambahan berasal dari pembacaan serta perhitungan server.
- A07 Authentication / API2: n/a. Delta tidak mengubah identitas atau token.
- A08 Data integrity: tidak ditemukan. Produksi menghitung tambahan saat baca tanpa mengubah baris input.
- A09 Logging and alerting: n/a. Delta tidak menambah logging atau alert.
- A10 Exceptional conditions: tidak ditemukan pada delta produksi. Resolver tidak menambah jalur I/O atau galat. Lihat A5 untuk setup tes.
- API3 Object properties: tidak ditemukan. Objek parameter bersifat internal. Mapper memakai kontrak ResponseForecastDTO dan tidak mendefinisikan skema wire lokal.
- API4 Resource consumption: tidak ditemukan pada delta slice. Bentuk parameter tidak menambah query. Bukti serta sisa risiko D1 dicatat di atas.
- API9 Inventory: n/a. Delta tidak menambah rute.
- API10 Third-party APIs: n/a. Outlet Sales dibaca dari file lokal.

Limitations: Review statis pada cc05cf3a4. Tes, gate, dan pengukuran beban tidak dijalankan sesuai instruksi. Referensi lintas slice hanya diperiksa untuk pemanggil langsung, bukti F1, dan disposisi D1.

## Slice B

Verdict: REVISE
Summary: [Certain] B1, B3, dan B4 sudah ditangani. B2 kini menguji Toko dan Gudang secara terpisah dan mencakup AC24 lewat HTTP. Transaksi list yang baru masih bisa memegang koneksi setelah batas waktu HTTP, dan fixture AC17 maju masih lebih pendek daripada AC8.

Findings:
- id: B5
  severity: medium
  rule: S22
  path: apps/api/src/modules/application/forecast/forecast.service.ts:93
  evidence: `maxWait: 10_000` dan `timeout: 55_000` berlaku berurutan. Contoh: pool baru memberi koneksi pada detik ke-9 dan callback selesai 53 detik kemudian. Hono sudah mengirim 504 pada detik ke-60 (apps/api/src/app.ts:91), sementara transaksi list masih memegang koneksi. Komentar pada baris 84 hanya menghitung durasi callback.
  fix: Sesuaikan anggaran perolehan koneksi dan eksekusi agar keduanya muat dalam batas HTTP dengan ruang untuk middleware dan respons. Terapkan batas pernyataan PostgreSQL lokal agar SQL yang masih berjalan juga dibatasi.

- id: B2
  severity: low
  rule: L235, BR6, BR13
  path: apps/api/src/test/forecast/forecast.safety-addition.test.ts:752
  evidence: AC17 maju meminta FG AC8 dalam periode FINALIZED. List dan detail memakai horizon 2 dengan gross tersimpan [1000, 900]. Keduanya dapat lulus bila pembacaan setelah pindah ke Others keliru memberi tambahan pada M4 di luar n=3.
  fix: Gunakan empat baris PERCENTAGE dari AC8 untuk kasus maju. Periksa tambahan [280, 280, 280, 0] pada list dan detail setelah reklasifikasi.

- id: B6
  severity: low
  rule: T06
  path: apps/api/src/test/forecast/forecast.routes.test.ts:803
  evidence: Fixture membuat Outlet dan menetapkan OUTLET_JSON_STORAGE_DIR sebelum blok try pada baris 828. Jika addProducts atau pembuatan FG gagal, afterEach pada baris 103 tidak memulihkan direktori atau menghapus Outlet itu. Kegagalan pemulihan settings pada baris 890 juga melewati restore fixture.
  fix: Lindungi seluruh setup setelah useOutletSales dengan try/finally. Jalankan restore fixture meski pemulihan settings gagal.

Coverage: Saya membuka forecast.service.ts, forecast.read.shared.ts, forecast.safety-addition.test.ts, forecast.outlet-sales.fixture.ts, forecast.routes.test.ts, dan forecast-reports.service.test.ts. Saya mencocokkan delta c2e55f03b..cc05cf3a4 dengan plan T7–T12, kelanjutan F1, kedua dispatch perbaikan, BR/AC dan matriks izin. B1 memakai RepeatableRead dan operasi edit grup di koneksi kedua. B3 memeriksa M2 mendapat 280 dan M3 mendapat 0 saat M1 tidak ada. B4 membandingkan empat keluarga kueri aktif untuk 1 dan 8 FG. Skenario D09 untuk 1.001 kandidat membagi pembacaan stok dan issuance menjadi dua batch. Pengulangan POST report yang sama hanya menghitung laporan (S11/FS10). Edit grup saat list membaca memakai satu snapshot basis data. Delta tidak menambahkan transisi, invariant tulis, atau check-then-act (D12–D14). List, detail, export, dan report masih meminta forecast:read dan memakai kontrak @erp/shared. Bukti D1 terkonfirmasi. Base 8bf6b5621 sudah memuat semua kandidat RM sebelum paging (rm-planning.scope.shared.ts:355–387). recipe-bom.shared.ts:114 tetap membaca empat bulan pada W=1 dalam mode aktif dan bisa membaca dua belas pada W=12, sesuai anggaran flow.md.

Limitations: Review statis. Saya tidak mengubah file atau menjalankan tes dan gate sesuai dispatch. Verifikasi D1 terbatas pada bukti disposisi.

## Slice C

Verdict: APPROVED
Summary: [Certain] C1, C2, C4, dan C5 sesuai disposisi. C3 memperbaiki pemuatan mandiri BOM, tetapi perubahan jalur materials menambah pemuatan rank dan Toko saat proyeksi tidak memerlukannya. Delta menyisakan tiga temuan low.

Findings:
- id: C6
  severity: low
  rule: S22 / API4
  path: apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts:78
  evidence: Pada c2e55f03b, detail untuk satu FG dengan baris MODEL saja melewati rank dan Toko. Delta memanggil loadForecastSafetyContext untuk setiap detail dengan FG. Panggilan itu menjalankan agregasi rank global dan, jika file tersedia, membaca Outlet Sales serta memeriksa outlet. Konteks yang sudah terisi juga melewati pemeriksaan kandidat baru di recipe-bom.shared.ts:166–176.
  fix: Baca ForecastSafetySettings sekali untuk metadata dan teruskan ke loadBomProjection. Biarkan proyeksi memuat rank dan Toko setelah memeriksa kandidat.

- id: C7
  severity: low
  rule: T01, T09, S22
  path: apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts:577
  evidence: Fixture FINALIZED Others tidak memiliki forecast group dan memasok peta Toko kosong. Menghapus effectiveIsOthers dari pemeriksaan awal tetap menghasilkan nol query rank karena withRanks bernilai false. Resolver masih membuang tambahan, sehingga kedua asersi tetap lulus.
  fix: Pakai FG dengan grup dan snapshot M1 Others sementara flag live regular. Pertahankan asersi nol query rank dan nilai proyeksi tanpa tambahan.

- id: C8
  severity: low
  rule: T01, T06
  path: apps/api/src/test/forecast/recipe/materials.service.test.ts:169
  evidence: Kedua tes N5 menerima salah satu safety_source dan setiap safety_window_months positif. Implementasi yang membaca settings sekali lalu selalu mengembalikan FORECAST dan 4 tetap lulus, termasuk saat konfigurasi menyatakan AVG_SALES dan 6.
  fix: Tetapkan mode dan window nondefault, pulihkan pengaturan setelah tes, lalu periksa kedua nilai secara persis untuk detail dengan dan tanpa FG.

Coverage: Saya membuka kelima file Slice C, meninjau c2e55f03b..cc05cf3a4, dan mencocokkan T7–T12/N5, catatan F1, disposisi C1–C5, README BR/AC, UI Elements/Copy/matriks izin, API, dan flow. Diff golden kosong. C1 memisahkan 136 dari 120 dan memastikan empat bulan tampilan. C2 memanggil preview dengan FG anggota dan nonanggota serta menghitung satu pembacaan dalam transaksi nyata. C5 memakai empat bulan AC8 dan mengubah flag setelah snapshot. D1 memiliki bukti untuk disposisinya: fork 8bf6b5621, rm-planning.scope.shared.ts:352–365, sudah memuat seluruh kandidat dan memproyeksikan batch sebelum pagination. Default W=1 di migration 20261205063321 menjaga empat bulan pada mode aktif; W=12 yang disimpan lewat forecast:settings dapat menambah baris issuance hingga tiga kali lipat per batch, sesuai flow.md Budget. Penolakan batas kandidat baru tidak menghapus biaya tambahan itu.

- Idempotency (S11, FS10): n/a. Mengulang GET materials atau preview tidak memposting stok, uang, dokumen, atau settings.
- Race conditions (D12–D14): tidak ditemukan di delta. PUT settings yang commit setelah snapshot dibuka tidak memecah mode dan proyeksi antara dua versi pengaturan; materials dan preview memakai RepeatableRead.
- N+1 (D09, FQ07): tidak ditemukan. Satu atau 20 FG memakai satu findMany forecast dan satu groupBy issuance untuk batch, lalu lookup di memori. C6 mencatat tambahan biaya tetap.
- A01 / API1 / API5 / API7: izin materials dan preview tetap eksplisit sebelum validasi; tes 401/403 ada. Commercial tetap memerlukan inventory:rm:read; tidak ada scope pemilik atau URL baru.
- A02 / API8, A03, A04, A07 / API2: tidak ada perubahan konfigurasi HTTP, dependensi, kriptografi, atau autentikasi.
- A05: rank memakai SQL bertag dengan parameter periode terikat. Delta tidak menerima fragmen kueri atau teks log.
- A06 / API6, A08: scope dan tambahan dihitung server; kedua pembaca tidak menulis state.
- A09, A10: tidak ada jalur log baru; AppError dan penanganan error tetap berlaku.
- API3: materials memakai DTO bersama dan mengeluarkan data commercial sebelum serialisasi untuk pengguna tanpa izin. F1 diperiksa dari bukti security PASS tahap sebelumnya.
- API4: lihat C6 dan verifikasi D1 di atas.
- API9, API10: tidak ada endpoint atau panggilan pihak ketiga baru.

Limitations: Review statis khusus delta Slice C dan referensi langsung. Tes, gate, EXPLAIN, dan pengukuran beban tidak dijalankan. Tidak ada file yang diubah.

## Slice D

Verdict: APPROVED
Summary: [Certain] Saya meninjau delta Slice D di cc05cf3a4 dan memverifikasi dasar penolakan D1. D4 dan D5 tertutup, dan D2 sudah memiliki input serta hitungan AC8 yang diminta. Tiga celah pengujian berderajat rendah masih terbuka.

Findings:
- id: D2
  severity: low
  rule: BR8 / AC8 / T01
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:529
  evidence: Fixture baru membuktikan Toko 120, Gudang 160, M4 tanpa tambahan, total 8.680, dan Recommendation 8.598. Tes list dan detail memanggil helper internal. Jalur publik get dan detail di rm-forecast.service.ts:82 dan :119 memiliki wrapper snapshot sendiri. Tes report dan export di :541–551 memeriksa agregat. Jika mapping forecast-values salah, nilai bulanan yang disebut ui.md masih dapat lolos.
  fix: Panggil rmForecastService.get dan detail untuk fixture AC8. Sertakan forecast-values dalam asersi report dan ekspor tabel untuk keempat bulan.
- id: D3
  severity: low
  rule: BR8 / D09 / T09 / N5
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:655
  evidence: Dua kandidat menghasilkan satu batch sort karena batasnya 1.000 di rm-planning.scope.shared.ts:366. Asersi di :692 membuktikan satu load antara batch pertama dan halaman. Regresi yang mengulang load pada batch kedua tetap lolos. Kedua scope juga memakai parameter sama. Sort yang hanya membawa Toko masih menaruh A di atas B (1.120 > 1.100).
  fix: Uji dua batch kandidat. Gunakan parameter Top 6 dan Lainnya yang berbeda. Pilih nilai B di antara 1.200 dan 1.320 agar hasil sort bergantung pada kedua tambahan.
- id: D6
  severity: low
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:514
  evidence: Fixture menghitung Toko 120 pada service level 80. Setup AC8 di :520 dan D3 di :655 mempertahankan service level yang sudah tersimpan. Pada nilai sah 95, pola September yang sama memberi Toko 235, sehingga asersi 120 dan 1.320 gagal. AC8 juga menulis file sebelum memasuki try di :518. Kegagalan addProducts dapat meninggalkan env dan outlet fixture.
  fix: Simpan nilai sebelumnya, tetapkan outlet_service_level 80, lalu pulihkan pada finally. Masukkan penulisan file dan setup berikutnya ke bagian yang dilindungi finally.

Coverage: Saya membuka forecast.safety-scope.shared.ts, rm-forecast.read.shared.ts, rm-forecast.service.ts, dan rm-planning.read.test.ts. Saya mencocokkan T7–T12, N5, bukti F1, kedua dispatch perbaikan, disposisi ronde 1, dan bagian README, API, flow, serta Elements, Copy, dan matriks izin UI. Saya menerapkan checklist code review, security, dan auth. D1 terverifikasi dari 8bf6b5621, rm-planning.scope.shared.ts:352–388, yang sudah memuat kandidat sebelum paging dalam batch 1.000. Gudang W=1 mempertahankan empat bulan di mode aktif. W=12 bisa memperbesar hasil agregasi hingga tiga kali untuk FG yang sama, dalam batas yang dicatat flow.md. Batas kandidat RM layar tetap menjadi keputusan terpisah. D4 membaca singleton sekali di rm-forecast.service.ts:540 dalam snapshot dan memakai hasilnya untuk proyeksi serta metadata, dengan asersi jumlah baca untuk CSV dan print. D5 mengoreksi label legacy dan memberi label AC11 hanya pada klausa RM_ENGINE.
- Idempotency (S11, FS10): n/a. Dua POST report yang sama hanya mengulang pembacaan dan activity log ekspor. Keduanya tidak memposting stok, uang, atau dokumen.
- Race conditions (D12–D14): tidak ditemukan pada delta. PUT settings yang commit setelah pembacaan singleton tidak mengubah pengaturan maupun snapshot DB yang digunakan report tersebut.
- N+1 (D09, FQ07): tidak ditemukan pada implementasi. Misalnya, 1.001 kandidat memberi dua batch sort dan satu proyeksi halaman. Semua batch menerima promise konteks yang sama. D3 mencatat celah tes.
- A01 / API1 / API5 / API7: tidak ditemukan pada delta. Route RM tetap menggunakan forecast:rm:read sebelum handler. Tidak ada data RM milik akun, URL masukan, atau klaim isolasi tenant.
- A02 / API8: tidak ditemukan pada delta. Kedua POST report tetap memakai bodyLimit dan validasi bersama.
- A03: n/a. Import parser CSV memakai dependensi yang sudah ada.
- A04: n/a. Tidak ada perubahan token, kunci, atau kredensial.
- A05: tidak ditemukan pada delta. Query singleton memakai ID tetap. Filter dan pilihan report tetap melalui Prisma. CSV tetap melakukan escaping formula.
- A06 / API6: tidak ditemukan pada delta. Pengaturan dibaca di server. Tidak ada operasi bisnis yang diposting.
- A07 / API2: n/a. Jalur autentikasi tetap sama.
- A08: tidak ditemukan pada delta. Report memakai transaksi read-only dan memetakan hasil proyeksi.
- A09: tidak ditemukan pada delta. Log report tetap mencatat jenis report, scope, dan jumlah kolom.
- A10: tidak ditemukan pada delta. Pembacaan pengaturan ditunggu. Jalur error yang ada tetap berlaku.
- API3: tidak ditemukan pada delta. ForecastSafetySettings adalah tipe internal. Report tetap memakai skema respons @erp/shared, tanpa menyebarkan baris Prisma.
- API4: gap D1 terverifikasi seperti di atas. Report tetap memiliki cap 50.000 dan timeout transaksi 120 detik yang sudah ada. Tidak ada tambahan query per report.
- API9: n/a. Tidak ada rute baru.
- API10: n/a. Tidak ada panggilan eksternal baru.

Limitations: Review statis pada c2e55f03b..cc05cf3a4. Tes, gate, EXPLAIN, dan pengukuran beban tidak dijalankan sesuai penugasan. Kelanjutan F1 diperiksa lewat bukti yang tercatat.

## Slice E

Verdict: APPROVED
Summary: [Certain] Perbaikan E1–E4 sesuai disposisi dan F1 tetap tertutup. Ada dua temuan rendah pada delta, yaitu pekerjaan tes yang dapat berlanjut setelah gagal dan duplikasi SQL inisialisasi. Bukti D1 mengonfirmasi bahwa sort RM tanpa batas kandidat sudah ada di basis, sedangkan kenaikan biaya hingga 12 bulan tercakup dalam anggaran desain.

Findings:
- id: E5
  severity: low
  rule: T06, T07
  path: apps/api/src/test/forecast/settings/settings.service.test.ts:421
  evidence: Jika hanya satu waiter terdeteksi, assertion melempar sebelum await pending. Blok finally melepas dan menunggu barrier saja. PUT masih dapat commit saat afterEach menghapus riwayat dan memulihkan scope, sehingga nilai 30 atau baris riwayat dapat tersisa.
  fix: Simpan promise hasil GET dan PUT di luar try. Lepas barrier dan tunggu kedua operasi di finally sebelum cleanup test berjalan.
- id: E6
  severity: low
  rule: AGENTS.md Coding guidelines 3
  path: apps/api/src/modules/application/forecast/settings/settings.service.ts:211
  evidence: SQL inisialisasi singleton yang ditambahkan di GET identik dengan SQL PUT pada baris 258. Perubahan default atau kolom wajib di masa depan harus diselaraskan di dua jalur.
  fix: Pakai satu helper privat untuk INSERT, dengan client yang diterima dari tiap pemanggil. Pertahankan FOR UPDATE sebelum pembacaan before pada PUT.

Coverage: Saya membuka settings.service.ts, settings.routes.test.ts, dan settings.service.test.ts. Saya menilai delta c2e55f03b..cc05cf3a4 terhadap T7–T12, khususnya T11/N6, BR3/BR10/BR14, AC12/20/21/22/28, AB1/AB2/AB4, serta api.md, flow.md, dan bagian Elements, Copy, serta matriks izin UI. E1 menguji singleton kosong dengan GET dan PUT yang menunggu INSERT tertahan. E2 menguji masing-masing izin tulis tunggal dengan token non-system. E3 memeriksa VALIDATION_ERROR dan path setiap nilai yang ditolak. E4 melepas label pada tes service, sementara tes HTTP memakai horizon 6 dan membaca enam nilai tersimpan. F1 tetap tercakup oleh pemetaan eksplisit dan asersi key set tiga respons. Untuk D1, basis 8bf6b5621 memuat kandidat di rm-planning.scope.shared.ts:355 sebelum paginasi di baris 387. recipe-bom.shared.ts:114 memakai max(4, W) pada mode aktif. W default 1 mempertahankan empat bulan, sedangkan W di atas 4 menaikkan biaya sesuai flow.md bagian Budget.

### Coverage (owasp.md)
- Idempotency: n/a untuk S11/FS10. Mengulang PUT dengan payload identik memberi nilai yang sama, tanpa baris riwayat tambahan, dengan satu activity log per panggilan.
- Race conditions: E1 tertutup pada kode produksi. Saat INSERT awal tertahan, GET dan PUT menunggu, lalu keduanya dapat lanjut setelah commit. PUT tetap mengunci baris sebelum membaca before. E5 mencatat cleanup tes.
- N+1: tidak ditemukan. GET memakai dua statement tetap. Riwayat 1 atau 500 baris memakai findMany dan count, lalu memetakan hasil di memori.
- A01 Access control / API1 / API5 / API7: tidak ditemukan. GET menerima izin baca FG atau RM. Kedua PUT memakai izin masing-masing. Jalur ini tanpa ID pemilik atau URL dari body. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: n/a. Delta tanpa perubahan konfigurasi, header, atau CORS.
- A03 Supply chain: n/a. Delta tanpa perubahan dependensi.
- A04 Cryptography: n/a. Delta tanpa perubahan token produksi, kunci, atau rahasia.
- A05 Injection: tidak ditemukan. INSERT baru memakai tagged SQL statis. Actor berasal dari sesi dan jumlah horizon divalidasi.
- A06 Insecure design / API6: tidak ditemukan. Inisialisasi GET hanya membuat default database. Perubahan scope tetap lewat PUT berizin.
- A07 Authentication / API2: tidak ditemukan. Rute aplikasi memakai autentikasi dan token non-system menguji izin minimum.
- A08 Data integrity: tidak ditemukan pada runtime. PK menahan duplikasi singleton, dan transaksi PUT mengikat perubahan serta history.
- A09 Logging and alerting: tidak ditemukan. Kedua PUT mencatat aktivitas setelah sukses. AB1 dan AB2 memeriksa jumlah log tetap.
- A10 Exceptional conditions: tidak ditemukan pada runtime delta. Konflik PK awal ditangani oleh DO NOTHING dan validator memberi kode/path stabil.
- API3 Object properties: tidak ditemukan. Respons dipetakan eksplisit ke DTO shared dan ketiga endpoint memiliki asersi key set.
- API4 Resource consumption: tidak ditemukan pada delta Slice E. Inisialisasi memakai satu PK tetap. Disposisi D1 dibuktikan terpisah di atas.
- API9 Inventory: n/a. Delta tanpa penambahan endpoint.
- API10 Third-party APIs: n/a. Delta tanpa integrasi eksternal.

Limitations: Review statis pada cc05cf3a4. Saya tidak mengubah file atau menjalankan tes dan gate. Hasil PASS keamanan F1 berasal dari bukti ronde sebelumnya. Implementasi T7–T10 di luar Slice E hanya dibaca untuk bukti D1.

## Dispositions

| ID | Disposition |
| --- | --- |
| B5 (medium) | Accepted. Fix 3: maxWait 5 s plus timeout 50 s (55 s under the 60 s HTTP timeout, `apps/api/src/app.ts:91`) and `SET LOCAL statement_timeout = '50s'`; a test locks the budget. |
| A4, A5, B2, B6, E5, E6, C6, C7, C8, D2, D3, D6 (low) | Accepted. Fix 3, as each finding's fix text says. |

Accepted risks: none.