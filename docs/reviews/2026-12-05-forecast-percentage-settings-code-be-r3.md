# CODE review be r3 — forecast-percentage-settings

- Reviewed commit: 1a4ef14e4 (delta cc05cf3a4..1a4ef14e4: fix dispatch 3)
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290, model gpt-6.2-sol, effort high, three parallel slices
- Slices: A ctx_4630ef806a9e, B ctx_ba664b9ed58a, C ctx_900c5b44eb59; `git status --short` empty before and after
- Builder: Claude Code (claude-sonnet-5-5), position BE

Verdict: B and C APPROVED; A REVISE on B5 (medium), rejected with evidence below; 5 low. The be CODE loop closes: no open high or medium finding.

Some replies are in Indonesian; they are kept as written.

## Slice A

Verdict: REVISE
Summary: [Certain] B5 masih terbuka karena batas SQL 50 detik berlaku per pernyataan dan rollback Prisma dapat menunggu kueri aktif setelah HTTP 504. B2, B6, dan A5 tertutup pada skenario yang dilaporkan. Tes A4 sudah dipersempit, tetapi komentar baru keliru mengecualikan kasus MODEL dari AC11.

Findings:
- id: B5
  severity: medium
  rule: S22, API4
  path: apps/api/src/modules/application/forecast/forecast.service.ts:93
  evidence: Koneksi diperoleh pada detik ke-4. Kueri berikutnya mulai pada detik ke-45 dan berjalan 25 detik, sehingga batas per pernyataan 50 detik tidak memotongnya. Saat timeout transaksi tercapai pada detik ke-54, Prisma 7.9.1 mengirim ROLLBACK melalui client pg yang sama. Adapter mengembalikan koneksi setelah perintah itu selesai, sehingga koneksi masih terpakai saat Hono mengirim 504 pada detik ke-60 (app.ts:91). Tes forecast.service.test.ts:4158 hanya memeriksa angka konfigurasi dan nilai SHOW, sehingga tetap lulus pada skenario ini.
  fix: Terapkan satu batas waktu absolut bagi pembacaan DB dengan pembatalan kueri aktif atau batas transaksi di server yang kompatibel dengan versi Postgres deployment. Sisakan waktu untuk rollback dan pelepasan koneksi. Uji koneksi kembali tersedia saat kueri yang mulai mendekati batas masih aktif.
- id: A4
  severity: low
  rule: L235, BR6
  path: apps/api/src/test/forecast/forecast.mapper.test.ts:445
  evidence: Komentar baru berkata "A MODEL month inside n is AC27 ... not AC11". README.md:121 juga menetapkan "A MODEL month inside n gets 0". Tes AC27 pada forecast.mapper.test.ts:499 membuktikan klausa MODEL tersebut dengan tambahan 280 pada M2.
  fix: Nyatakan bahwa tes ini mencakup subkasus FG Others pada AC11 dan tes AC27 mencakup klausa MODEL pada AC11.

Coverage: Saya membuka keenam file Slice A (forecast.service.ts, forecast.service.test.ts, forecast.routes.test.ts, forecast.safety-addition.test.ts, forecast.mapper.test.ts, safety-stock.service.test.ts). Saya mencocokkan delta cc05cf3a4..1a4ef14e4 dengan T7–T12, ledger Fix 3, disposisi putaran kedua, dan README BR/AC serta API, flow, Elements, Copy, dan matriks izin. B2 menguji [280, 280, 280, 0] pada list dan detail setelah klasifikasi master berubah. B6 memulihkan fixture Outlet Sales bila setup sesudah useOutletSales atau pemulihan settings gagal. A5 menyimpan ID channel sebelum seedM1Row, sehingga kegagalan seed masuk ke cleanup. Saya memeriksa bukti keamanan historis dan source Prisma 7.9.1 untuk jalur rollback.
- Idempotency: n/a. Pengulangan GET list hanya membaca proyeksi. POST report mengulang pembuatan laporan tanpa memposting stok, uang, atau dokumen.
- Race conditions: tidak ditemukan pada delta. Edit grup setelah snapshot list dibuka tidak mengubah rank yang terbaca dalam transaksi RepeatableRead. Delta tidak menambahkan transisi, invariant tulis, atau check-then-act.
- N+1: tidak ditemukan. 1.001 kandidat sort memakai dua batch stok dan issuance, serta satu konteks. Perubahan timeout menambah satu pernyataan tetap per list. FQ07 n/a karena tidak ada perubahan frontend.
- A01 / API1 / API5 / API7: tidak ditemukan. Jalur list, detail, dan report memakai forecast:read. Scope diambil di server. Tidak ada URL masukan. Tenant n/a (S09).
- A02 / API8: n/a. Delta tidak mengubah CORS, header, atau body limit.
- A03: n/a. Delta tidak mengubah dependensi.
- A04: n/a. Delta tidak mengubah kriptografi atau kredensial.
- A05: tidak ditemukan. SET LOCAL memakai tagged template dengan SQL konstan.
- A06 / API6: tidak ditemukan. Proyeksi dan scope dihitung server. Delta tidak menambah aksi bisnis.
- A07 / API2: n/a. Delta tidak mengubah autentikasi.
- A08: tidak ditemukan. List memakai transaksi read-only.
- A09: n/a. Delta tidak menambah logging.
- A10: ditemukan. Lihat B5 untuk rollback yang dapat menunggu kueri setelah timeout HTTP.
- API3: tidak ditemukan. List tetap mengembalikan ResponseForecastListDTO. Delta tes memakai skema bersama untuk respons HTTP.
- API4: ditemukan. Lihat B5 untuk koneksi yang masih terpakai setelah 504.
- API9: n/a. Delta tidak menambah endpoint.
- API10: n/a. Delta tidak menambah panggilan pihak ketiga.

Limitations: Review statis pada 1a4ef14e4. Tes, gate, dan pengukuran durasi tidak dijalankan sesuai penugasan.

## Slice B

Verdict: APPROVED
Summary: [Certain] Delta produksi menutup C6 dan E6. Perubahan tes menutup C7, C8, dan E5. Tersisa satu celah low pada tes penghematan kueri materials.

Findings:
- id: B1
  severity: low
  rule: T01, T09, S22
  path: apps/api/src/test/forecast/recipe/materials.service.test.ts:218
  evidence: Fixture MODEL membuat FG tanpa forecast group dan tanpa file Outlet Sales M−1. Asersi Toko di baris 229 hanya menghitung panggilan delegate `outlet`. Pemanggilan Toko yang keliru tetap lolos karena loader berhenti sebelum query outlet bila file tidak tersedia (forecast.outlet-safety-stock.shared.ts:23–30). Jika rank tetap dibatasi ke FG bergroup, fixture juga lolos meski pemeriksaan MODEL hilang dari pemuatan konteks.
  fix: Beri FG MODEL forecast group dan sediakan file M−1 berisi Sales FG tersebut dari outlet valid dengan fixture `useOutletSales`. Pulihkan fixture di `finally` dan pertahankan asersi nol query rank dan outlet.

Coverage: Saya membuka keenam file Slice B dan membandingkan delta cc05cf3a4..1a4ef14e4 dengan disposisi C6–C8 dan E5–E6 serta plan T10/N5 dan T11/N6. Saya memeriksa README BR/AC, API, flow, UI Elements/Copy/matriks izin, serta bukti gate dan keamanan yang tercatat. C6 membaca settings sekali dalam RepeatableRead dan memuat rank/Toko setelah kandidat ditemukan. C7 memakai FG bergroup dengan flag live regular dan snapshot FINALIZED Others. C8 memeriksa AVG_SALES dan window 6 untuk detail dengan dan tanpa FG. E5 menunggu GET dan PUT sebelum cleanup meski asersi waiter gagal. E6 menyatukan INSERT bertag tanpa menggeser FOR UPDATE. Saya memeriksa guard settings dan materials, penghilangan commercial sebelum serialisasi, DTO dari @erp/shared, serta label AC yang terkait. Idempotency S11/FS10 tidak berlaku pada baca materials atau simpan konfigurasi. Dua PUT identik memberi scope sama dan nol tambahan history pada pengulangan (AC21). Untuk D12–D14, dua PUT pada tabel kosong memakai PK yang sama dan mengunci baris sebelum membaca before (AC28). PUT yang commit di tengah detail materials tidak memecah snapshot mode dan proyeksi. Untuk D09/FQ07, satu atau 20 FG tetap memakai satu query forecast dan satu agregasi issuance, serta membaca settings sekali. Pemuatan Toko memakai batch kode outlet, tanpa kueri per FG.

Limitations: Review statis pada commit 1a4ef14e4. Saya tidak mengubah file atau menjalankan tes, gate, maupun pengukuran beban. Hasil gate berasal dari ledger dan bukti yang tercatat.

## Slice C

Verdict: APPROVED
Summary: [Certain] Saya meninjau delta Slice C pada commit 1a4ef14e4. D2 kini mencakup pembaca RM publik dan nilai bulanan laporan, serta D6 sudah menutup masalah pin dan pemulihan service level. Tiga celah pengujian berderajat rendah masih tersisa, termasuk dua bagian D3.

Findings:
- id: C1
  severity: low
  rule: BR8 / T01
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:673
  evidence: D3 dapat lulus bila sort membawa Toko saja. Saat Gudang hilang hanya dari kunci sort, A tetap di atas B karena 1.120 > 1.100. Asersi 1.320 dan 1.250 membaca proyeksi halaman, sehingga keduanya masih lulus bila proyeksi halaman benar.
  fix: Tambahkan kandidat kontrol dengan kebutuhan tetap 1.200 dan naikkan base B ke 1.150. Assert urutan A 1.320, B 1.300, kontrol 1.200 agar hilangnya Gudang di salah satu scope mengubah urutan.
- id: C2
  severity: low
  rule: D09 / T09 / N5
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:732
  evidence: D3 menghitung satu query override berukuran 1.000. Jika query kandidat menempatkan A dan B di batch pertama lalu sort melewatkan batch kedua yang berisi satu filler tanpa forecast, total tetap 1.001 dan kedua halaman tetap benar. Penghitungan setting, rank, dan Toko juga tetap satu.
  fix: Pisahkan query override sort dari query halaman melalui filter periodenya. Assert kedua batch sort berukuran 1.000 dan 1. Isi kedua batch dengan kandidat PERCENTAGE yang memenuhi syarat agar asersi konteks juga menguji batch kedua.
- id: C3
  severity: low
  rule: BR8 / AC8 / T01
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:549
  evidence: Asersi print memakai key dari respons dan asersi CSV membuang header melalui Object.values. Relabel Januari 2027 sebagai Februari 2027 dengan isi 2.000 yang sama akan tetap lulus. Asersi print lama juga mengunci key total_need dan recommendation.
  fix: Assert enam key dan label print yang diharapkan. Parse kedua CSV dan assert pasangan header serta nilai untuk setiap periode dan agregat.

Coverage: Saya membuka seluruh apps/api/src/test/forecast/rm/rm-planning.read.test.ts, delta ronde 3, disposisi ronde 2, T10/N5, README BR8/AC8, API, flow Budget, serta UI Elements, Copy, dan matriks izin. Saya menerapkan katalog backend, checklist code review dan testing, serta membaca bukti security track. Tes memakai pembaca asli dan proxy yang meneruskan query Prisma. Delta tidak menduplikasi schema wire. Route terkait tetap memakai forecast:rm:read. S11/FS10 tidak berlaku karena pengulangan laporan tidak memposting stok, uang, atau dokumen. D12–D14 tidak menemukan transisi tulis produksi dalam delta. Jika perubahan settings commit setelah snapshot dimulai, pembaca tetap menggunakan settings dari snapshot tersebut. D09/FQ07 memeriksa skenario 1.001 kandidat dengan batch 1.000 dan 1 serta proyeksi halaman. Implementasi meneruskan konteks lazy yang sama. C2 mencatat celah pembuktian di tes.
Limitations: Review statis untuk Slice C. Tes, typecheck, dan gate tidak dijalankan. Perintah boot team:whoami menjalankan fetch internal origin/main sebelum saya mengetahui efek itu. Working tree tetap bersih dan HEAD tetap 1a4ef14e4.

## Dispositions

| ID | Disposition |
| --- | --- |
| B5 (medium, raised again) | **Rejected with evidence.** Round 2 asked to fit the acquisition and execution budgets inside the HTTP limit and to bound running SQL; `645a15c28` does both (maxWait 5 s + timeout 50 s = 55 s < 60 s, `SET LOCAL statement_timeout = '50s'`). The remaining case (a statement that starts late keeps the connection until its own statement timeout and the rollback) needs an absolute server-side transaction limit. That is `transaction_timeout`, which exists only from PostgreSQL 17; AGENTS.md → Local setup supports PostgreSQL 14 or later, and the deployment version is not known here. The repo already accepts report transactions that outlive the HTTP timeout (`forecast.service.ts:123`, `:287`: `timeout: 120_000` under `timeout(60000)` in `app.ts:91`). A screen list page is bounded by its page size and the 50,000-candidate cap. |
| A4, B1, C1, C2, C3 (low) | Accepted. Fixed in the next be batch (T21), as each finding's fix text says. |

Accepted risks: B5 residual (see the rejection).