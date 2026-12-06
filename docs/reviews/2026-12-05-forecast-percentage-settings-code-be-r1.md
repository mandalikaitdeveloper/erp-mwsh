# CODE review be r1 — forecast-percentage-settings

- Reviewed commit: c2e55f03b (be track head; diff 8bf6b5621..c2e55f03b)
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290, model gpt-6.2-sol, effort high, five parallel slices. A first AGY run (gemini-4-neon-high) of the same five tasks stopped at the AGY usage limit with no verdict; the user restarted Codex and the tasks were retried (L-candidate).
- Slices: A formula, mapper, Toko loader (ctx_5663ae58ff76); B safety context, FG read, reports (ctx_9bd72386e5f8); C BOM, anchor (ctx_1ed5dfae7f41); D RM reads (ctx_f5fc24401629); E settings write, migration test (ctx_10fad70655b5)
- `git status --short` empty in every review worktree before and after.
- Builder: Claude Code (claude-sonnet-5-5), position BE

Verdict: REVISE (A, B, C, D, E: REVISE); 7 medium, 17 low

Some replies are in Indonesian; they are kept as written.

## Slice A

Verdict: REVISE
Summary: [Certain] Slice A memerlukan penguatan tes AC16. Fixture saat ini membiarkan regresi yang memasukkan Outlet Sales dari bulan lebih lama lolos. Pemeriksaan statis tidak menemukan cacat runtime pada aritmetika atau proyeksi bulan di slice ini.

Findings:
- id: A1
  severity: medium
  rule: T01, T06, BR5, AC16
  path: apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts:197
  evidence: Tes mengubah N dari 1 ke 3 dan 12, lalu hanya memeriksa Toko = 2. Saat tes dijalankan, fixture FG hanya memiliki file Outlet Sales November (baris 17–35). File Oktober sementara sudah dihapus di baris 146. Regresi yang membaca semua file yang tersedia dari M−N hingga M−1 dan melewati bulan tanpa file tetap akan memakai November saja dan lolos. Tes juga tidak memeriksa apakah perubahan N benar-benar dipakai oleh pembaca.
  fix: Tambahkan file Outlet Sales Oktober dengan sebaran mingguan yang akan mengubah Toko jika ikut dihitung. Siapkan issuance yang menghasilkan Gudang berbeda untuk N 1 dan N 3. Tetapkan service level 80 di fixture dan pulihkan setelah tes. Periksa kedua nilai Gudang dan Toko = 2 pada tiap pembacaan.
- id: A2
  severity: low
  rule: L235
  path: apps/api/src/test/forecast/forecast.mapper.test.ts:471
  evidence: Tes berlabel AC5 langsung memasok applicationMonths 6. Tes tidak menyiapkan rank 4 atau 7 dan tidak memeriksa hasil fallback Lainnya seperti README baris 115. Tes berlabel AC11 di baris 444 membandingkan keluaran resolver dengan konstanta produksi yang sama, tanpa membangun bulan PERCENTAGE untuk FG Others atau bulan MODEL di dalam n seperti README baris 121.
  fix: Beri label subkasus unit pada kedua tes agar jejak AC menunjukkan cakupan masing-masing. Periksa angka nol eksplisit untuk hasil resolver pada kasus FG Others.
- id: A3
  severity: low
  rule: G11
  path: apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:82
  evidence: Helper pengganti resolveScopedSafetyAddition memiliki lima argumen posisi. Pemanggil harus mengetahui urutan gate, scope, kode FG, riwayat Sales, dan peta Toko.
  fix: Gunakan objek parameter dengan nama field pada pemanggil.

Coverage: Lima file Slice A dibaca penuh dan dibandingkan dengan diff 8bf6b5621..c2e55f03b. Saya memeriksa T7–T12, bukti security PASS dan tindak lanjut F1, serta bagian relevan README BR1–BR14 dan AC1–AC29, API, flow, dan UI termasuk matriks izin. Pemeriksaan mencakup pembulatan half up dengan satu pembulatan, nol pada bulan tanpa Sales, batas N dan n, baris MODEL dan baris kosong, kontrak ResponseForecastDTO, klasifikasi FINALIZED, dan loader Toko. Saya membaca deklarasi izin untuk pembaca Forecast FG dan referensi langsung pemanggil untuk memeriksa batas slice.

- Idempotency: n/a. Dua GET berulang menghitung proyeksi tanpa memposting stok, uang, atau dokumen.
- Race conditions: n/a. Dua pembacaan simultan di helper tidak menulis state atau menjalankan check-then-act.
- N+1: not found. Pemeriksaan manual menunjukkan 1.001 kode outlet unik menghasilkan dua query batch, dan 1.001 FG yang memakai peta melakukan lookup di memori. T09 belum memiliki penghitung statement di repo.
- A01 Access control / API1 / API5 / API7: not found. Route baca FG yang diperiksa memakai forecast:read. Tidak ada selector pemilik atau URL input di helper. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a. Tidak ada perubahan CORS, header, body limit, atau debug route.
- A03 Supply chain: n/a. Tidak ada perubahan dependensi di slice.
- A04 Cryptography: n/a. Tidak ada kunci, credential, atau operasi kriptografi di slice.
- A05 Injection: not found. Loader memakai where Prisma dengan daftar kode. Mapper tidak menyusun SQL, log, atau header.
- A06 Insecure design / API6: not found. Scope dan nilai penambahan dihitung server. Pembaca di slice tidak menulis state.
- A07 Authentication / API2: n/a. Tidak ada perubahan token, sesi, atau autentikasi di slice.
- A08 Data integrity: not found. Penambahan diterapkan saat baca dan tes mapper memeriksa nilai baris input tetap sama.
- A09 Logging and alerting: n/a. Tidak ada panggilan log atau alert baru.
- A10 Exceptional conditions: not found. Loader mengembalikan peta kosong saat file M−1 tidak tersedia. Helper tidak mengirim pesan error internal.
- API3 Object properties: not found. Mapper membentuk ResponseForecastDTO secara eksplisit. SafetyScopeSettings adalah tipe internal.
- API4 Resource consumption: not found. Jendela scope dibatasi 12 bulan dan query kode outlet memakai batch 1.000, mengikuti perilaku sebelumnya.
- API9 Inventory: n/a. Tidak ada route baru di slice.
- API10 Third-party APIs: n/a. Loader membaca Outlet Sales lokal dan tidak memanggil API eksternal.

Limitations: Review statis hanya mencakup Slice A dan referensi langsungnya. Tes dan gate tidak dijalankan sesuai instruksi. Tidak ada file yang diubah.

## Slice B

Verdict: REVISE
Summary: [Certain] I reviewed the five Slice B files at c2e55f03b against the plan and module rules. A concurrent group move can make the list order disagree with its returned Need Produce values. The builder still needs to fix that race and close the acceptance-test gaps below.

Findings:
- id: B1
  severity: medium
  rule: BR1, BR8, BR9
  path: apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:465
  evidence: The candidate query reads the live group at line 214 and computes the sort key at line 231. The page query at lines 324–339 joins live groups again, and the mapper reloads the group after pagination. The list entry point passes the global Prisma client (forecast.service.ts:84). For X with gross 950, stock 500 and sales 800, p 20 yields sort key 610. If X moves into a Top 6 group with p 30 after the candidate query and before the page query, both X and an existing sibling Y (650) now sort within that group. Descending returns Y then X, displaying 650 then 690. With take=1, X is missing from the first page. Reports and exports already use RepeatableRead.
  fix: Use one database snapshot for the list's rank, candidate, page and projection reads. Reuse the existing report transaction pattern or carry the same inputs through both phases. Add a deterministic regression with a group edit between candidate and page reads.
- id: B2
  severity: medium
  rule: L235, T01, BR6, BR13
  path: apps/api/src/test/forecast/forecast.safety-addition.test.ts:609
  evidence: README AC4–AC9 use Toko 120 and Gudang 160. The scope suite explicitly sets Toko to zero (line 545) and substitutes sales 1,400 at p 20 for the 280 total. The substitution carries into AC10, AC17, AC18 and the AC24 fixture at forecast-reports.service.test.ts:433. Thus AC10 still passes if the candidate sort drops Toko, and AC17's reverse case still passes if detail mistakenly admits Toko while suppressing Gudang. AC24 checks report numbers through services, while the HTTP test at forecast.routes.test.ts:822 uses a different fixture. Its endpoint checks do not establish the full AC24 case.
  fix: Seed the documented nonzero Toko fixture. Assert Toko 120 and Gudang 160 separately where applicable. Use the combined fixture for the AC10 ordering threshold, AC17 reclassification, and AC24 HTTP assertions. Label Gudang-only variants separately.
- id: B3
  severity: low
  rule: BR6, T01
  path: apps/api/src/test/forecast/forecast.safety-addition.test.ts:683
  evidence: The n=2 test covers a MODEL M1 but always creates an M1 row. The flow also requires the unfiltered list to resolve a regular FG with no M1 row and count that gap toward n. The slice has no test for that branch.
  fix: Add an unfiltered list case with no M1 and PERCENTAGE M2–M3 at n=2. Assert addition only on M2.
- id: B4
  severity: low
  rule: D09, T09
  path: apps/api/src/test/forecast/forecast.safety-addition.test.ts:908
  evidence: The test says it compares the number of queries for one and eight FGs. It counts only raw queries and issuance groupBy calls. A regression that reads forecastSetting.findUnique or outlet.findMany once per FG leaves the counter unchanged.
  fix: Name the two measured query families explicitly. Count and assert settings and Outlet lookups separately if the test is meant to protect the whole safety context.

Coverage: Reviewed forecast.safety-scope.shared.ts, forecast.read.shared.ts, forecast.safety-addition.test.ts, forecast.routes.test.ts and forecast-reports.service.test.ts against T7–T12, the F1 security continuation, module docs, shared DTOs and read route permissions. Checked scope rank, month boundaries, snapshots, sorting, report modes, visible history and acceptance-test assertions.
- Idempotency: n/a. Repeating a list or POST report request computes figures and posts no stock, money or document.
- Race conditions: found B1. A concurrent group move can invalidate the list sort key. There is no changed write in this slice.
- N+1: not found in production paths. Eight FGs fit in one batch of 1,000 and share a context. B4 covers the limits of the query-count assertion.
- A01 Access control / API1 / API5 / API7: not found. List, detail, report and export require forecast:read. Selected reports check membership and count. No outbound URL. Tenant isolation n/a under S09.
- A02 Misconfiguration / API8: not found. Report routes retain the existing body limit and the slice has no header or CORS change.
- A03 Supply chain: n/a. No dependency change in the slice.
- A04 Cryptography: n/a. No credential or cryptographic change.
- A05 Injection: not found. SQL uses bound parameters and sort fragments from code. The report CSV path uses csvEscape.
- A06 Insecure design / API6: found B1 for sorted list consistency. Scope inputs come from the server and no new mutating flow is present.
- A07 Authentication / API2: not found. Existing application authentication and endpoint permission checks remain in the request path.
- A08 Data integrity: found B1 for read consistency. The safety calculation writes no forecast row.
- A09 Logging and alerting: n/a. The slice adds no logging or mutation.
- A10 Exceptional conditions: not found. Existing size and missing-row checks use AppError subclasses.
- API3 Object properties: not found. The slice maps forecast rows to shared DTOs and adds no wire schema. Settings F1 is outside the slice's source.
- API4 Resource consumption: not found in static review. The sort retains the cap and batches. The wider issuance read is bounded by the 12-month maximum.
- API9 Inventory: n/a. No route is added.
- API10 Third-party APIs: n/a. Outlet Sales is read from the existing file source.

Limitations: Static review only. Per dispatch, I made no edits and ran no tests or gates. I did not independently review settings, BOM or RM implementation outside Slice B.

## Slice C

Verdict: REVISE
Summary: [Certain] Proyeksi BOM memakai pengaturan per scope, klasifikasi periode, dan pengecualian anchor yang ditetapkan BR8 dan BR13. Cakupan tes BOM belum membedakan rata-rata Gudang dari Sales M−1 dan belum menguji pemuatan riwayat melebihi empat bulan.

Findings:
- id: C1
  severity: medium
  rule: T01, BR4, BR8
  path: apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts:482
  evidence: [Certain] AC8 memakai empat bulan bernilai 800. Tes scope di baris 500 memakai N=1 di kedua scope, sementara tes AC23 di baris 540 hanya memeriksa safety line AVG_SALES. Proyeksi yang memakai Sales M−1 saja atau membatasi riwayat Gudang pada empat bulan masih lolos dari asersi ini.
  fix: Tambah kasus BOM dengan N=5 dan penjualan 1.000, 600, 600, 600, 600. Pada p=20 dan Toko=0, asertakan Gudang 136 lewat proyeksi serta riwayat tampilan empat bulan. Mutasi Sales M−1 saja atau pengambilan empat bulan sama-sama menghasilkan 120.

- id: C2
  severity: low
  rule: T09, T10/N5
  path: apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts:482
  evidence: [Certain] Tes memanggil loadRmPlanningSource langsung. Ia tidak melewati dua panggilan BOM di anchor-group.service.ts:174–191. Tes preview memeriksa nilai, izin, dan snapshot, tetapi belum mengunci anggaran satu pembacaan settings saat kedua panggilan BOM berjalan.
  fix: Tambah tes preview melalui entry point normal dengan anggota FG dan FG nonanggota. Hitung pembacaan settings pada transaksi nyata dan asertakan satu pembacaan serta permintaan anggota tanpa tambahan.

- id: C3
  severity: low
  rule: S22
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:164
  evidence: [Certain] needsAddition hanya memeriksa grossFgIds dan keberadaan baris PERCENTAGE. Batch yang seluruhnya FG Others dengan baris PERCENTAGE tetap menjalankan ranking global, lalu baris 193 menolak seluruh tambahan berdasarkan klasifikasi efektif. Ini menambah kerja walau angka hasilnya sama.
  fix: Pakai klasifikasi efektif M1 pada pemeriksaan awal. Lewati ranking saat kandidat tambahan yang tersisa semuanya tanpa grup.

- id: C4
  severity: low
  rule: flow.md § One safety context per request and period
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:58
  evidence: [Certain] Detail BOM Materials dengan minimal satu FG memanggil loadBomProjection lalu loadBomSafetyMode di materials/materials.service.ts:75–76. Pembacaan di recipe-bom.shared.ts:111 dan :59 mengambil singleton yang sama dua kali. RepeatableRead menjaga konsistensi, tetapi desain meminta satu pembacaan settings per permintaan dan periode.
  fix: Teruskan satu settings atau safety context pada pembacaan proyeksi dan turunkan mode dari nilai yang sama. Pertahankan metadata mode ketika detail tidak memiliki FG.

- id: C5
  severity: low
  rule: L235
  path: apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts:514
  evidence: [Certain] Judul AC17 mencakup proyeksi final setelah reklasifikasi. README:131 merujuk fixture AC8 dengan empat baris PERCENTAGE dan n=3. Tes memakai dua baris PERCENTAGE dan pinSetting menetapkan n=12. Angka M1 sesuai, tetapi kombinasi snapshot dan batas bulan pada fixture AC8 belum diuji.
  fix: Gunakan fixture AC8 sebagai titik awal dan ubah flag master setelah snapshot FINALIZED. Asertakan proyeksi empat bulan. Beri awalan nama modul pada label historis yang bentrok, termasuk fg-safety-stock AC28 pada tes anchor.

Coverage: Kelima file slice C dibuka dan dibandingkan pada 8bf6b5621..c2e55f03b. Saya mencocokkan T7–T12 dan N5, bukti keamanan setelah F1, BR1/4/5/6/8/13, bagian Elements, Copy, dan matriks izin, kontrak API, serta skenario AC8/11/17/23. Diff golden kosong. Checklist backend-code-review, backend-security-review, dan backend-auth diterapkan pada jalur slice ini.
- Idempotency: n/a. Ulangi GET preview dan tidak ada stok, dokumen, atau pengaturan yang ditulis.
- Race conditions: not found. Bila PUT settings commit di antara kedua panggilan BOM, preview tetap memakai satu snapshot RepeatableRead dan satu context yang sama.
- N+1: not found. Pemeriksaan manual menunjukkan satu batch query per jenis data dan lookup Map per FG. Untuk 1 vs 20 FG, tidak ada query baru yang dipanggil dari loop per FG. C2–C4 mencatat celah tes dan biaya tetap.
- A01 Access control / API1 / API5 / API7: not found. Preview masih menuntut forecast:read atau forecast:rm:read, dan ID tak dikenal memberi 404. Tidak ada URL dari pengguna. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a. Tidak ada perubahan CORS, header, konfigurasi, atau body limit.
- A03 Supply chain: n/a. Tidak ada dependency baru dalam slice.
- A04 Cryptography: n/a. Tidak ada perubahan token, kunci, atau rahasia.
- A05 Injection: not found. Rank memakai SQL bertag dan parameter periode terikat. Tidak ada interpolasi SQL baru di file slice.
- A06 Insecure design / API6: not found. Scope, window, dan tambahan dihitung di server. Pengecualian anchor tetap diuji.
- A07 Authentication / API2: not found. Route preview tetap di balik autentikasi aplikasi, dengan tes 401/403.
- A08 Data integrity: not found. Jalur yang berubah hanya membaca dan tidak menyimpan tambahan.
- A09 Logging and alerting: n/a. Tidak ada logging atau alert baru pada jalur ini.
- A10 Exceptional conditions: not found. Kesalahan preview tetap lewat AppError dan error handler. Semua pembacaan ditunggu.
- API3 Object properties: not found. Preview memetakan respons lewat schema yang berasal dari shared contract. Context hanya dipakai secara internal.
- API4 Resource consumption: found. C3 dan C4 mencatat query yang bisa dilewati. Jendela Gudang dibatasi 12 bulan dan preview tetap dibatasi transaksi 30 detik.
- API9 Inventory: n/a. Tidak ada penambahan route publik atau integrasi.
- API10 Third-party APIs: n/a. Sumber Toko tetap file Outlet Sales. Tidak ada panggilan eksternal baru.

Limitations: Review statis pada SHA c2e55f03b. Saya tidak menjalankan tes, gate, atau EXPLAIN. Slice lain dan implementasi F1 berada di luar penilaian kode ini.

## Slice D

Verdict: REVISE
Summary: The Forecast RM list and detail share the safety context, and the existing permission checks cover all affected routes. The wider issuance window increases the cost of the uncapped RM sort. The AC8 test does not verify the documented mix of Toko and Gudang or the Recommendation output.

Findings:
- id: D1
  severity: medium
  rule: S22 / API4
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:355
  evidence: With FG Forecast active, a valid request with sortBy=need_produce and take=1 still loads all matching RMs and projects each batch before pagination. validateCount enforces a limit only for reports. The 1,000 limit at line 366 bounds RM IDs per batch, while rm-planning.source.shared.ts:100-128 expands each batch to all linked FG. With a scope window of 12 and populated issuance, the changed BOM query can return three times as many monthly groups as the previous 4-month active-mode query. The number of batches and the FG fan-out have no request cap.
  fix: Cap candidate work before materializing the screen sort and bound the expanded FG work. Return a filter-narrowing error when the budget is exceeded. Keep pagination after the complete sort for accepted requests.
- id: D2
  severity: medium
  rule: BR8 / AC8 / T01 / L235
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:506
  evidence: README.md:106-107,118 specifies Toko 120 plus Gudang 160 from mean sales 800. The RM test uses Toko 0 plus Gudang 280, with 1,400 in every issuance month. It would still pass if the BOM used only M−1 for the configured 4-month average. The RM assertions at lines 520-523 check source_need only. The effective_need and recommendation_quantity fields named in ui.md are unchecked for this scenario. The separate paired-gross BOM test uses Toko 120, with equal issuance in all four months.
  fix: Seed a real Outlet Sales fixture that gives Toko 120 and unequal monthly issuance that averages 800. Assert effective need and a concrete Recommendation quantity from the public RM read, including M4 beyond n. Use the same case for RM report and export values.
- id: D3
  severity: low
  rule: BR8 / D09 / T09 / N5
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:550
  evidence: The sorted read test seeds one RM and counts only calls on forecastSetting. It would pass if the rank query or Toko load ran once per sort batch and again for the page. The existing order assertion at line 200 overrides both candidates, so it cannot catch a sort that drops scoped safety from the projection.
  fix: Add a sorted RM case where the scoped addition changes which row lands on page one. Assert that rank and Toko loads stay constant across sort batches and the page projection.
- id: D4
  severity: low
  rule: N5 / flow.md Budget
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:315
  evidence: On POST RM report CSV or print, rm-forecast.service.ts:538 calls getForecastRm, which reads the singleton for salesHistoryMonths. Line 541 then reads the same singleton for report metadata. A report without sales_history_view therefore reads forecast_settings twice. The repeatable-read transaction keeps the values consistent, but the documented one-read budget is missed.
  fix: Read settings once inside the report snapshot. Pass them to getForecastRm and reuse them to build the report metadata. Include reports in the settings-read assertion.
- id: D5
  severity: low
  rule: L235
  path: apps/api/src/test/forecast/rm/rm-planning.read.test.ts:404
  evidence: The changed legacy AC16 and AC28 tests at lines 404 and 468 use unqualified IDs. The percentage-settings README defines AC16 as Toko from weekly M−1 Outlet Sales with N=3, and AC28 as parallel PUTs on an empty settings table. The first test checks BOM Gudang with N=1 and no configured Toko fixture. The second checks that RM_ENGINE need ignores a Gudang change.
  fix: Qualify the first title with its source criterion or name the behavior it verifies. Label the RM_ENGINE case as the AC11 clause of percentage-settings and retain any legacy reference with its module name.

Coverage: Opened rm-forecast.read.shared.ts, rm-planning.scope.shared.ts, rm-planning.source.shared.ts, rm-planning.read.test.ts, rm-planning.paired-stock.test.ts, and rm-planning.paired-stock.report.test.ts. Reviewed the T7–T12 rows, the F1 security continuation, N5, module README/API/flow/UI, shared DTO usage, RM route gates and 401/403 tests, and unchanged golden fixtures. The backend rule catalog, security checklist, auth checklist, and OWASP mapping informed the review.
- Idempotency: n/a. Repeating a list, detail, or report read repeats no stock, money, or document write.
- Race conditions: not found. A settings update between sort and page reads leaves both on the same repeatable-read snapshot. The changed helpers perform no check-then-write.
- N+1: not found in the implementation. A list with multiple sort batches shares rank and Toko through one memoized promise, with BOM and overrides queried by batch. See D1 for the work bound and D3 for test coverage.
- A01 Access control / API1 / API5 / API7: not found. A caller without forecast:rm:read is rejected before list, slug detail, export, or report execution. There is no owner-scoped RM object or outbound URL in this slice. Tenant isolation is n/a (S09).
- A02 Misconfiguration / API8: not found. Existing report body limits and route configuration remain in effect.
- A03 Supply chain: n/a. No dependencies changed in the slice.
- A04 Cryptography: n/a. No key, token, credential, or crypto change.
- A05 Injection: not found. Existing SQL binds search and period values and chooses sort expressions in code. The new context adds no request-derived SQL or report text.
- A06 Insecure design / API6: not found beyond D1. Settings determine the additions on the server. The affected routes post no stock or document.
- A07 Authentication / API2: n/a. Existing PASETO route-group checks apply.
- A08 Data integrity: not found. Projection stays read-only and paired gross/net allocation remains separate.
- A09 Logging and alerting: n/a. The slice adds no logging, secret handling, or alerting path.
- A10 Exceptional conditions: not found. Required reads are awaited and existing AppError handling applies.
- API3 Object properties: not found. RM imports the shared DTO and adds no wire schema, mapped field, or caller-set authority.
- API4 Resource consumption: found in D1. Report count caps and chunk sizes exist, while sorted screen work remains uncapped.
- API9 Inventory: n/a. No public, integration, or application route was added.
- API10 Third-party APIs: n/a. No third-party API calls were added.

Limitations: This was a static review of c2e55f03b and its callers in slice D. Tests, gates, query plans, and load measurements were not run. The F1 implementation outside this slice was checked through the recorded security evidence.

## Slice E

Verdict: REVISE
Summary: [Certain] F1 sudah tertutup. Kedua PUT pengaturan membentuk rantai riwayat yang benar, tetapi pembacaan pertama masih bisa gagal jika bersamaan dengan pembuatan baris singleton.

Findings:
- id: E1
  severity: medium
  rule: D12, D14
  path: apps/api/src/modules/application/forecast/settings/settings.service.ts:209
  evidence: Saat tabel kosong, GET bisa membaca hasil kosong lewat upsert dengan update {}, lalu kalah INSERT terhadap PUT di baris 259. GET meneruskan P2002 tanpa membaca ulang. Jalur GET ini sudah ada di base. AC28 hanya menguji dua PUT. [Prisma ORM #29789](https://github.com/prisma/orm/issues/29789)
  fix: Gunakan INSERT ON CONFLICT DO NOTHING untuk inisialisasi GET, lalu baca baris. Uji balapan GET dengan PUT saat tabel kosong.
- id: E2
  severity: low
  rule: T02, S01
  path: apps/api/src/test/forecast/settings/settings.routes.test.ts:427
  evidence: Token sukses horizon membawa forecast:read dan forecast:horizon-settings. Token sukses PUT utama di baris 181 juga membawa forecast:read. Tes tetap lulus jika rute keliru mewajibkan izin baca tambahan.
  fix: Gunakan token non-system dengan forecast:horizon-settings saja dan forecast:settings saja untuk masing-masing jalur sukses.
- id: E3
  severity: low
  rule: T11, AB1
  path: apps/api/src/test/forecast/settings/settings.routes.test.ts:553
  evidence: AB1 mensyaratkan 422 VALIDATION_ERROR, tetapi tes hanya memeriksa status 422. Tes migrasi sudah memeriksa kode dan nama CHECK secara terpisah.
  fix: Periksa kode VALIDATION_ERROR dan path field yang ditolak pada respons setiap kasus.
- id: E4
  severity: low
  rule: L235
  path: apps/api/src/test/forecast/settings/settings.service.test.ts:359
  evidence: Tes berlabel AC22 mengirim horizon 7 dan hanya memeriksa respons. README AC22 menetapkan horizon 6 dan meminta verifikasi keenam nilai tersimpan. Tes rute di baris 619 sudah mencakup skenario lengkap.
  fix: Lepas label AC22 dari tes service atau cocokkan inputnya dan baca ulang keenam kolom dari database.

Coverage: Keempat file slice E dan diff 8bf6b5621..c2e55f03b. Saya memeriksa T11–T12, kelanjutan F1, DTO bersama, izin rute, AB1/AB2/AB4, backfill dan enam CHECK, serta kasus AC12/13/20/21/22/28. S11/FS10 tidak berlaku pada PUT konfigurasi. Pengulangan payload identik menghasilkan konfigurasi yang sama, tanpa riwayat tambahan, dengan satu activity log per PUT. Dua PUT dengan 30 dan 40 berebut row lock dan membentuk satu rantai. Untuk N+1, halaman riwayat hingga 500 baris memakai findMany dan count, lalu memetakan snapshot di memori.
Limitations: Review statis. Tes dan gate tidak dijalankan sesuai instruksi. AB3 dan penghapusan kolom lama menunggu T19/T21. T7–T10 dibaca sebagai konteks rencana, dengan implementasi di slice lain.

## Dispositions

| ID | Disposition |
| --- | --- |
| A1 (medium) | Accepted. Fix 2: Outlet Sales October fixture that would change Toko, issuance giving different Gudang for N 1 and N 3, service level 80 pinned and restored; assert Gudang and Toko per read. |
| A2 (low) | Accepted. Fix 2: unit subcase labels; explicit zero for the Others resolver case. |
| A3 (low) | Accepted. Fix 1: `resolveScopedSafetyAddition` takes one named parameter object. |
| B1 (medium) | Accepted. Fix 1: the screen list runs rank, candidate, page, and projection reads in one RepeatableRead snapshot, like reports; deterministic regression with a group edit between the candidate and page reads. |
| B2 (medium) | Accepted. Fix 2: the documented fixture (Toko 120 from an Outlet Sales file, Gudang 160 from average 800) for AC4–AC10, AC17, AC18, AC24 including the HTTP assertions; Gudang-only variants labelled. |
| B3 (low) | Accepted. Fix 2: unfiltered list, no M1 row, PERCENTAGE M2–M3, n 2 → only M2. |
| B4 (low) | Accepted. Fix 2: the D09 test names its query families and counts settings and Outlet lookups too. |
| C1 (medium) | Accepted. Fix 2: BOM case N 5, sales 1,000, 600, 600, 600, 600, p 20, Toko 0 → Gudang 136 through the projection, four display months. |
| C2 (low) | Accepted. Fix 2: preview test through the service entry point counts one settings read. |
| C3 (low) | Accepted. Fix 1: the BOM pre-check uses the effective M1 classification and skips ranks when no candidate has a group. |
| C4 (low) | Accepted. Fix 1: materials detail passes one context and derives the mode from it. |
| C5 (low) | Accepted. Fix 2: AC17 BOM test starts from the AC8 fixture (four PERCENTAGE rows, n 3); legacy labels prefixed with their module. |
| D1 (medium) | **Rejected with evidence.** The RM sort materializes every matching RM before paging at `rm/internal/rm-planning.scope.shared.ts:355` already on the base commit (`git show 8bf6b5621:apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`); this change adds no loop. Issuance months are `max(issuanceMonths, W)` (`recipe/recipe-bom.shared.ts`), so the deploy default W 1 keeps 4 months; 12 months load only when an admin sets W above 4 (flow.md → Budget). A request cap with an error message is a new business rule that needs a user decision (AGENTS.md Coding guidelines 1); it is reported in the session-2 report. |
| D2 (medium) | Accepted. Fix 2: RM test with an Outlet Sales fixture giving Toko 120 and unequal issuance averaging 800; assert `planning.monthly[].effective_need` and `planning.recommendation_quantity` through the public RM read, M4 beyond n, and the RM report and export values. |
| D3 (low) | Accepted. Fix 2: sorted RM case where the scoped addition changes page one; rank and Toko loads constant across batches and the page. |
| D4 (low) | Accepted. Fix 1: the RM report reads settings once inside its snapshot and passes them to `getForecastRm` and the metadata. |
| D5 (low) | Accepted. Fix 2: test titles qualified with their source module or behavior. |
| E1 (medium) | Accepted. Fix 1: the GET initializes with `INSERT … ON CONFLICT DO NOTHING`, then reads; race test GET vs PUT on an empty table. |
| E2 (low) | Accepted. Fix 2: success tokens carry only `forecast:horizon-settings` or only `forecast:settings`. |
| E3 (low) | Accepted. Fix 2: AB1 asserts `VALIDATION_ERROR` and the rejected field path. |
| E4 (low) | Accepted. Fix 2: the service test drops the AC22 label (the route test covers AC22). |

## Candidate lessons

- A fixture that folds Toko into Gudang (Toko 0, Gudang 280) keeps the totals of an AC and hides a reader that drops one of the two; seed each documented input (B2, D2).
- A reviewer quota can stop every parallel slice at once; keep a second non-anthropic account ready before a long pipeline.