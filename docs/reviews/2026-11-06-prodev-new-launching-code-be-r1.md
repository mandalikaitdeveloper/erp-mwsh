# CODE review r1, track be — Prodev New Launching

- Reviewed commit: ecfe1626 (feature/prodev-new-launching-be; diff d495e1df..ecfe1626, 96 files in 4 slices)
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6-luna`, effort high (user choice 2026-11-06), `codex exec -s read-only`
- Builder: claude:sonnet workers
- Slices: b1 (28 files, Prodev module), b2 (19, lib/planning and tests), b3 (29, forecast), b4 (20, purchase, inventory, recipe, contract)

## Slice b1

Verdict: REVISE  
Summary: [Certain] Ada satu finding medium: validasi referensi hanya memeriksa status FG, bukan keanggotaannya pada `reference_group_id`. Saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: BR2
  path: apps/api/src/modules/application/prodev/projection/projection.service.ts:266
  evidence: Query `references` memeriksa `REFERENCE_FG_WHERE` dan slug saja. Karena itu, permintaan dapat menetapkan grup referensi A tetapi memetakan anggota ke FG dari grup B atau FG tanpa grup; Proyeksi lalu menyalin sales dari referensi yang tidak sesuai.
  fix: Ambil `forecast_group_id` tiap FG referensi dan tolak permintaan jika FG bukan anggota `data.reference_group_id`. Tambahkan tes untuk create dan edit dengan grup yang tidak cocok.

Coverage: Saya membuka `AGENTS.md`, `docs/product-context.md`, README/data/flow/API Prodev, baris plan T3–T15 dan catatan N1–N11, security evidence, checklist backend, katalog aturan OWASP, serta seluruh diff slice dalam potongan maksimal 150 baris. Saya juga membuka tes Prodev untuk options, routes, projection, forecast, recommendation, work order, dan finish.

### Coverage (owasp.md)
- Idempotency: found; upsert menyimpan scope, key, hash, dan hasil dalam transaksi. Tes mencakup replay, konflik payload, aktor berbeda, serta permintaan paralel.
- Race conditions: found; Projection dan Work Order dikunci, perubahan memakai versi, dan tes mencakup konflik versi serta race finish/upsert.
- N+1: not found; tinjauan manual pada query options, projection, dan recommendation menemukan query batch dengan jumlah tetap.
- A01 Access control / API1 / API5 / API7: found; route Prodev memakai `requirePerm`, dan tes route menguji 401/403. S21 n/a; slice ini tidak menambah outbound request. S09 n/a; ERP tidak memiliki tenant.
- A02 Misconfiguration / API8: not found; route baru dimount di `app.routes`, dan operasi dengan body besar memakai `bodyLimit`.
- A03 Supply chain: n/a; slice ini tidak mengubah dependensi.
- A04 Cryptography: n/a; slice ini tidak mengubah autentikasi, token, atau secret.
- A05 Injection: not found; SQL mentah memakai tagged template dan parameter terikat. Tidak ada endpoint export atau outbound log/header baru.
- A06 Insecure design / API6: found; F1 memungkinkan referensi FG di luar grup referensi yang dinyatakan. Endpoint tetap dibatasi permission dan input batch.
- A07 Authentication / API2: n/a; slice ini tidak mengubah autentikasi atau sesi.
- A08 Data integrity: not found; mutation handler Prodev menulis activity log, dan Work Order menyimpan riwayat perubahan.
- A09 Logging and alerting: not found; deskripsi log memakai ID/nilai domain. Aturan proyek tidak menetapkan pemeriksaan alerting.
- A10 Exceptional conditions: not found; jalur yang ditinjau memakai `AppError` turunan dan pemeriksaan versi.
- API3 Object properties: found; service memvalidasi status referensi, tetapi melewatkan kecocokan grup pada F1.
- API4 Resource consumption: not found; query dipaginasi dan schema membatasi batch serta ukuran teks. Batas statement database tetap merupakan batasan sistem yang ada.
- API9 Inventory: n/a; slice ini tidak menambah route publik atau integration API.
- API10 Third-party APIs: n/a; slice ini tidak memanggil API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan karena instruksi review melarangnya. Bukti eksekusi yang tercantum dalam security evidence dibaca, tetapi tidak diverifikasi ulang. Fixtures dan helper seed tidak ditinjau mendalam.
## Slice b2

Verdict: REVISE  
Summary: [Certain] Satu temuan medium: helper khusus Prodev berada di `src/lib`, bertentangan dengan A08. Saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: A08
  path: apps/api/src/lib/planning/prodev-open-members.ts:14
  evidence: `findOpenProdevMemberFgIds` menerima `Prisma.TransactionClient` dan meng-query tabel khusus `prodev_projection_members` serta status `OPEN`. Pesan dan kode error Prodev juga ditetapkan di file ini (baris 5–7). A08 mensyaratkan helper `src/lib` bebas pengetahuan fitur dan menggunakan nilai biasa.
  fix: Pindahkan kebijakan dan query ke batas yang tidak melanggar A02, atau desain ulang primitive `src/lib` agar generik dan tidak memuat tabel, status, pesan, maupun kode khusus Prodev.

Coverage: File yang dibuka: `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/{README.md,data.md,flow.md,api.md}`, baris T3–T15 di `docs/plans/2026-11-05-prodev-new-launching.md`, `docs/conventions/testing-policy.md`, security evidence, skill `backend-code-review` dan `backend-security-review`, serta rule index dan detail architecture, data, API, security, testing, TypeScript, dan OWASP.

File slice b2 yang dibuka: `apps/api/prisma/seed-data/forecast-groups.ts`; `apps/api/src/lib/planning/{forecast.engine.ts,forecast.formula.utils.ts,forecast.stock-allocation.utils.ts,prodev-open-members.ts,recipe-bom.utils.ts,settings.bootstrap.engine.ts}`; `apps/api/src/test/forecast/{forecast.engine.test.ts,forecast.formula.utils.test.ts,forecast.stock-allocation.test.ts}`; `apps/api/src/test/prodev/{forecast/forecast.service.test.ts,options/options.service.test.ts,prodev.fixtures.ts,prodev.routes.test.ts,prodev.seed.ts,projection/finish.service.test.ts,projection/projection.service.test.ts,recommendation/recommendation.service.test.ts,work-order/work-order.service.test.ts}`.

Konteks tambahan yang dibuka: `options.service.ts`, `recommendation.service.ts`, `rm-open-po.shared.ts`, dan bagian N3 dari `prodev-supply.test.ts`.

### Coverage (owasp.md)
- Idempotency: found — test Work Order mencakup replay, konflik payload, scope per aktor, dan request paralel.
- Race conditions: found — test mencakup create Projection, finish, upsert Work Order, koreksi, dan adjustment forecast secara paralel. Urutan lock N2 diimplementasikan di luar slice b2 dan tidak diaudit ulang.
- N+1: not found — pemeriksaan manual pada lookup options, Recommendation, dan query supply menunjukkan pembacaan batch tanpa query per baris.
- A01 Access control / API1 / API5 / API7: not found — matriks route test mencakup 401/403; security evidence mencatat gate dan scope. Slice ini tidak mengubah registrasi route. Tidak ada outbound URL baru. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found — tidak ada konfigurasi route atau CORS yang berubah dalam slice. Test route mencakup batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan autentikasi, token, atau kredensial.
- A05 Injection: not found — SQL yang dibuka memakai tagged template dan parameter terikat.
- A06 Insecure design / API6: not found — skenario abuse yang relevan memiliki test; N3 menguji alokasi gabungan, partial receipt, pembatalan, dan batas supply.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi atau sesi.
- A08 Data integrity: found — F1: helper `src/lib` memuat kebijakan dan query khusus Prodev.
- A09 Logging and alerting: not found — test route memeriksa activity log; tidak ada perubahan log produksi. Alerting tidak memiliki rule.
- A10 Exceptional conditions: not found — helper yang dibuka memakai `AppError` turunan; tidak ditemukan kebocoran pesan internal.
- API3 Object properties: not found — test menggunakan schema bersama dan menguji penolakan field yang tidak dikenal.
- API4 Resource consumption: not found — lookup dibatasi pagination dan query batch. Kekurangan `statement_timeout` yang sudah ada tercatat di security evidence.
- API9 Inventory: n/a — slice ini tidak menambah registrasi route. Security evidence mencatat pembaruan katalog dan Postman berada pada T23.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga baru.

Limitations: Saya tidak membuka registrasi route dan implementasi layanan di luar scope b2, kecuali file konteks yang disebutkan. Tes dan gate tidak dijalankan sesuai instruksi; hasilnya tidak dapat dikonfirmasi dalam review ini.
## Slice b3

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan pada slice b3. Pemeriksaan mencakup perubahan impor Forecast, lookup Work Order General, guard self-approval, formula supply Prodev, hide group, seed forecast, dan tes terkait.

Findings:
- Tidak ada.

Coverage: Dibuka: `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/{README.md,data.md,flow.md,api.md}`, plan T3–T15, `docs/reviews/2026-11-06-prodev-new-launching-be-security.md`, checklist backend dan OWASP. File slice: `forecast.percentage.engine.ts`, `forecast.mapper.utils.ts`, `forecast.mutation.shared.ts`, `forecast.run.shared.ts`, `recipe/import/bulk/bulk.upsert.ts`, `recipe/import/import.service.ts`, `recipe/materials/materials.service.ts`, `recipe/recipe-bom.shared.ts`, `recipe/recipe.service.ts`, `rm/anchor-group/anchor-group.calc.utils.ts`, `rm/internal/rm-forecast.mutation.shared.ts`, `rm/internal/rm-forecast.read.shared.ts`, `rm/internal/rm-forecast.reset.shared.ts`, `rm/internal/rm-forecast.run.shared.ts`, `rm/internal/rm-open-po.shared.ts`, `rm/internal/rm-planning.read.shared.ts`, `rm/internal/rm-planning.scope.shared.ts`, `rm/internal/rm-planning.source.shared.ts`, `rm/internal/rm-planning.utils.ts`, `rm/internal/rm-work-order.shared.ts`, `rm/rm-forecast.service.ts`, serta tes `prodev-seed.test.ts`, `rm/prodev-supply.test.ts`, `rm/rm-forecast.read.shared.test.ts`, `rm/rm-forecast.run.shared.test.ts`, `rm/work-order-source.test.ts`, `settings/prodev-group.test.ts`, dan `settings/settings.bootstrap.test.ts`. Saya juga memeriksa route Forecast RM untuk gate permission.

### Coverage OWASP

- Idempotency: n/a; slice ini tidak menambah endpoint POST stok, uang, atau dokumen.
- Race conditions: ditemukan dan tertangani; approval mengunci Work Order berdasarkan id dan RM, dengan tes race approve/upsert.
- N+1: tidak ditemukan; supply dibaca dalam satu query per halaman, dan tes memeriksa jumlah query.
- A01 Access control / API1 / API5 / API7: tidak ditemukan; route Forecast RM yang diperiksa memakai `requirePerm` atau `requireAnyPerm`; tidak ada URL eksternal atau batas tenant baru.
- A02 Misconfiguration / API8: tidak ditemukan; slice ini tidak mengubah konfigurasi atau menambah route.
- A03 Supply chain: n/a; tidak ada dependensi baru.
- A04 Cryptography: n/a; tidak ada perubahan autentikasi, rahasia, atau kriptografi.
- A05 Injection: tidak ditemukan; SQL memakai tagged template dan input terikat.
- A06 Insecure design / API6: tidak ditemukan; skenario atribusi N3, penerimaan, pembatalan, dan horizon tercakup dalam tes.
- A07 Authentication / API2: n/a; tidak ada perubahan autentikasi atau sesi.
- A08 Data integrity: tidak ditemukan; slice tidak menambah handler mutasi baru, dan perubahan Work Order memakai lock serta pemeriksaan versi.
- A09 Logging and alerting: tidak ditemukan; tidak ada perubahan logging atau data rahasia.
- A10 Exceptional conditions: tidak ditemukan; konflik dan akses ditolak memakai error domain yang sesuai.
- API3 Object properties: tidak ditemukan; tidak ada perubahan body request atau DTO pada slice.
- API4 Resource consumption: tidak ditemukan; query baru dibatasi oleh halaman dan rentang periode tetap. Batas `statement_timeout` tetap merupakan gap proyek yang sudah ada.
- API9 Inventory: n/a; slice ini tidak menambah route atau permukaan API.
- API10 Third-party APIs: n/a; tidak ada panggilan pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Temuan runtime, typecheck, dan hasil aktual tes tidak diverifikasi secara independen.
## Slice b4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice B4. Guard FG, approval bulk, dan endpoint sumber Prodev sesuai kontrak yang diperiksa.

Findings:
- id: F1
  severity: low
  rule: T07
  path: apps/api/src/test/forecast/recipe/prodev-guard.test.ts:101
  evidence: Polling lock dapat habis tanpa menemukan waiter, lalu tes tetap melepas lock dan memeriksa hasil. Tes tidak memastikan skenario held-lock benar-benar terjadi.
  fix: Gagal-kan tes jika waiter tidak terdeteksi sebelum lock dilepas. Terapkan pemeriksaan yang sama pada tes lock di `apps/api/src/test/inventory/fg/prodev-guard.test.ts:215`.

Coverage:  
Berkas yang dibuka: `AGENTS.md`, `docs/product-context.md`, `docs/modules/prodev/{README.md,data.md,flow.md,api.md}`, `docs/plans/2026-11-05-prodev-new-launching.md`, aturan backend dan OWASP, skill backend review/security, diff B4 beserta seluruh berkasnya, serta konteks route dan service terkait.

### Coverage (owasp.md)
- Idempotency: not found; perubahan ini tidak menambah POST stok, uang, atau dokumen.
- Race conditions: found; F1 mencatat tes held-lock yang tidak memastikan waiter terdeteksi. Guard memakai lock FG sebelum membaca membership.
- N+1: not found; pemeriksaan kode menemukan query batch untuk membership, label kandidat, dan sumber PO.
- A01 Access control / API1 / API5 / API7: not found; route baru memakai `requireAnyPerm`, kategori yang tak terbaca difilter, dan tidak ada URL outbound. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found; tidak ada perubahan CORS, header keamanan, atau konfigurasi. Batas input endpoint baru diperiksa.
- A03 Supply chain: n/a; tidak ada dependensi berubah.
- A04 Cryptography: n/a; tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: not found; SQL baru memakai `Prisma.sql` dan `Prisma.join`.
- A06 Insecure design / API6: not found; self-approval ditolak untuk creator dan updater. Alur sensitif tidak menambah endpoint tanpa guard.
- A07 Authentication / API2: n/a; autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found; handler bulk approval mencatat aktivitas; tabel riwayat tidak mendapat jalur update/delete.
- A09 Logging and alerting: not found; tidak ada nilai rahasia baru di log. Aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found; error bisnis memakai error terstruktur; impor FG mengembalikan baris terlindungi sebagai skip.
- API3 Object properties: not found; request melewati validasi dan respons memakai DTO bersama.
- API4 Resource consumption: not found; daftar slug dibatasi 100 dan tiap slug 255 karakter. Batas `statement_timeout` tetap merupakan gap yang sudah ada.
- API9 Inventory: found, low; Postman dan dokumentasi produk dijadwalkan pada T23 setelah penggabungan, sesuai plan.
- API10 Third-party APIs: n/a; perubahan ini tidak memanggil API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini berbasis pembacaan kode dan bukti yang tersedia; hasil runtime dan EXPLAIN tidak diverifikasi secara independen.
## Dispositions (orchestrator)

- b1 F1 (medium, BR2) — accepted. Every member reference FG, also for an added FG, must be a member of the chosen reference group; else 400.
- b2 F1 (medium, A08) — accepted. Remove `src/lib/planning/prodev-open-members.ts`; one `prodev-member.shared.ts` per top-level feature (forecast/internal, inventory/shared) reads `prodev_projection_members` through Prisma (A02 forbids a cross-feature import; a small per-feature query is the accepted cost).
- b4 F1 (low, T07) — accepted. The held-lock tests fail when the waiter is not detected.
- b3 — approved, no finding.
