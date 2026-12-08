# CODE review be + contract r1 — item S8 Forecast FG on items

Reviewed commit: 0f67d1517 (be track; fork 0942b7d90; the contract arrived by merge)
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only` (L343). Review worktree `git status` clean before and after.
Author: Claude Code (claude sonnet workers)

## Slice b1

Verdict: APPROVED

Summary: [Certain] Tidak ada temuan high atau medium pada slice b1. Implementasi run dan stock memakai kunci item, dan reader item yang diperiksa mengecualikan baris lama; test yang tersedia mencakup batas tersebut serta lock periode.

Findings: Tidak ada.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; seluruh README, `api.md`, `data.md`, dan `flow.md` target; ADR 0029; plan, termasuk tasks, N1–N5, dan ledger; security evidence; aturan backend, testing policy, serta checklist `backend-code-review`, `backend-security-review`, dan `backend-auth`.

Berkas diff yang dibaca: seluruh perubahan pada `forecast.db`, `mapper`, `mutation`, `outlet-safety-stock`, `period-lock`, `period.utils`, `read`, `reset`, `run`, `safety-scope`, `stock`, `types`, queue, worker, controller, route, service, arch test, fixture, dan test forecast run, stock, serta prodev.

### Coverage (owasp.md)

- Idempotency: n/a — run bukan posting stok, uang, atau dokumen; global run memakai Redis lock dan job ID tetap.
- Race conditions: not found — diperiksa lock periode, row lock, penulisan bersyarat, dan test yang menahan advisory lock selama run.
- N+1: not found — stock dan issuance dibaca dalam query batch; test issuance memeriksa satu pemanggilan untuk banyak item.
- A01 Access control / API1 / API5 / API7: not found — route run memakai `requirePerm`; target dibatasi ke FG, dan test route mencakup 403 serta target tak dikenal. Tidak ada fetch URL dari input.
- A02 Misconfiguration / API8: n/a — slice tidak mengubah CORS, header keamanan, atau konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, kunci, atau hashing.
- A05 Injection: not found — SQL memakai tagged template; input item dan daftar ID diikat sebagai parameter.
- A06 Insecure design / API6: not found — kasus run serentak dilindungi lock global dan lock periode.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — query forecast, safety, dan stock memakai `item_id`; test membuktikan baris FG lama tidak berubah.
- A09 Logging and alerting: not found — controller mencatat permintaan run; test memeriksa satu activity log untuk enqueue.
- A10 Exceptional conditions: not found — job memvalidasi payload dan melepas global lock pada jalur sukses maupun kegagalan final.
- API3 Object properties: not found — hasil run memetakan SKU; tidak ada field sensitif baru.
- API4 Resource consumption: not found — proses memakai chunk; query issuance dan stock dibatasi ke daftar item.
- API9 Inventory: n/a — tidak ada route publik atau route integrasi baru dalam slice.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya juga tidak menjalankan `git`; penilaian berdasarkan diff yang diberikan dan berkas yang dibaca. Test dan security evidence yang tercatat mendukung review, tetapi hasilnya tidak saya verifikasi ulang.

## Slice b2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice b2. Satu stub 404 tidak memasang `requirePerm`; stub itu tidak membaca atau mengubah data, jadi dampaknya terbatas.

Findings:
- id: F1
  severity: low
  rule: S01 (BSEC001)
  path: apps/api/src/modules/application/forecast/forecast.route.ts:40
  evidence: `forecastRoute.all("/recipe", (c) => c.notFound())` mendaftarkan route aplikasi tanpa `requirePerm`. Route hanya mengembalikan 404 dan tidak mengekspos data.
  fix: Tambahkan `requirePerm("forecast:read")` sebelum handler 404 agar semua route aplikasi memenuhi aturan gate eksplisit.

Coverage:  
Diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, docs forecast FG items (`README.md`, `api.md`, `data.md`, `flow.md`), ADR 0029, plan S8 termasuk N1–N5 dan ledger yang terbaca, aturan backend, testing policy, checklist backend-code-review, backend-security-review, backend-auth, security evidence PASS, serta perubahan yang relevan pada forecast read/route/controller/service, legacy BOM helper, queue/worker, dan laporan tes. Pencarian referensi antrean lama tidak menemukan penggunaan aktif `RECIPE_IMPORT`; referensi hasil pencarian yang tersisa mengarah ke antrean Production Recipe atau artefak lama.

### Coverage (owasp.md)
- Idempotency: n/a — slice ini mengubah pembacaan forecast dan penghentian recipe lama; tidak menambah POST stok, uang, atau dokumen.
- Race conditions: not found — perubahan T10 hanya membaca; jalur mutasi yang disentuh memakai mekanisme lock/version sebagaimana dicatat di security evidence.
- N+1: not found — pembacaan kandidat memakai query terkelompok dan pemrosesan stok/penjualan per batch; tidak terlihat query per item.
- A01 Access control / API1 / API5 / API7: found — F1, stub `/recipe` tidak memiliki gate eksplisit; tidak membaca data. Route forecast lain yang diperiksa memasang permission.
- A02 Misconfiguration / API8: not found — tidak tampak perubahan CORS, header, atau konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi pada diff slice.
- A04 Cryptography: n/a — tidak ada perubahan token, kunci, atau hashing.
- A05 Injection: not found — SQL yang diperiksa menggunakan tagged template atau `Prisma.sql`; tidak ditemukan raw unsafe SQL.
- A06 Insecure design / API6: not found — tidak tampak alur bisnis sensitif baru pada slice.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — filter item pada pembacaan yang diperiksa mengecualikan baris lama; helper BOM lama tetap membatasi diri ke `item_id: null`.
- A09 Logging and alerting: not found — handler mutasi forecast yang diperiksa menulis activity log setelah service sukses.
- A10 Exceptional conditions: not found — tidak tampak error baru yang membocorkan detail internal.
- API3 Object properties: not found — identitas respons forecast memakai DTO item; perubahan kolom CSV sesuai identitas item.
- API4 Resource consumption: not found — batas laporan dan pemrosesan batch tetap terlihat pada kode yang diperiksa.
- API9 Inventory: not found — recipe route lama sengaja ditutup; pencarian tidak menemukan producer atau worker aktif untuk queue lama.
- API10 Third-party APIs: n/a — slice tidak menambah panggilan pihak ketiga.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Review ini tidak membuktikan hasil eksekusi tes, migrasi, atau seluruh cakupan baris file dan OWASP di luar kode yang dibaca; temuan terbatas pada diff b2.

## Slice b2t

Verdict: REVISE

Summary: **[Certain]** Dua temuan medium masih terbuka: race test belum membuktikan operasi benar-benar menunggu lock, dan migration menetapkan perilaku hapus parameter yang berbeda dari schema serta keputusan tercatat. **[Certain]** Tes AC7, AC12, AC15 tab Others, AC19d, dan filter baris lama pada operasi yang diperiksa memiliki assertion perilaku yang bermakna.

Findings:

- id: F1
  severity: medium
  rule: L381, T07
  path: [forecast.finalized-freeze.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s8-forecast-fg-review/apps/api/src/test/forecast/forecast.finalized-freeze.test.ts:303)
  evidence: Tes memulai run, menunggu `Bun.sleep(300)`, lalu melepas advisory lock. Tes tidak memeriksa bahwa run sudah menunggu lock. Jika run belum mencapai lock saat jeda berakhir, hasil yang sama masih dapat lolos tanpa menguji race.
  fix: Gunakan pola held-lock yang mengamati waiter sampai run terbukti tertahan, lalu lepaskan lock dan periksa hasilnya.

- id: F2
  severity: medium
  rule: D13, contract consistency
  path: [migration.sql](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s8-forecast-fg-review/apps/api/prisma/migrations/20261208120000_forecast_item_key/migration.sql:45)
  evidence: Migration memberi FK `finish_good_forecast_params_item_id_item_type_fkey` perilaku `ON DELETE RESTRICT`. Schema Prisma di [schema.prisma](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s8-forecast-fg-review/apps/api/prisma/schema.prisma:548) menetapkan `onDelete: Cascade`; data docs juga menyebut Cascade sebagai keputusan yang diperbaiki. Database hasil migration akan menolak penghapusan item yang memiliki parameter, bertentangan dengan schema dan kontrak yang dicatat.
  fix: Samakan migration dengan schema dan keputusan kontrak, lalu pastikan migration test memeriksa aksi FK tersebut.

Coverage: Berkas yang diperiksa mencakup `AGENTS.md`, `CLAUDE.md`, konteks produk, README BR/AC/abuse cases, `api.md`, `data.md`, `flow.md`, ADR 0029, bagian T10/N1–N5 dan ledger plan, aturan security/testing, security evidence, file tes pada diff, helper stok, route, integration service, schema, dan migration. Tidak menjalankan tes atau gate sesuai instruksi.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan yang ditinjau berfokus pada tes baca, route, dan forecast; tidak menambahkan alur stok, uang, atau dokumen.
- Race conditions: found — race freeze memakai jeda tetap tanpa observasi waiter; lihat F1.
- N+1: not found — helper stok yang diperiksa memakai satu tagged SQL untuk semua item; review ini tidak menjalankan pemeriksaan kueri.
- A01 Access control / API1 / API5 / API7: not found — tes auth route mencakup 401/403; AC19d menguji ID tidak dikenal, Trash, RM, dan FG lama menghasilkan 404; tidak ada URL outbound baru yang diperiksa.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi atau header dalam slice yang ditinjau.
- A03 Supply chain: n/a — tidak ada perubahan dependensi yang ditinjau.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi yang ditinjau.
- A05 Injection: not found — query stok yang diperiksa menggunakan tagged template; tidak ada SQL unsafe di query tersebut.
- A06 Insecure design / API6: not found — tes menguji filter baris lama dan permission run; tidak ada alur sensitif baru dalam slice.
- A07 Authentication / API2: not found — matriks tes route memeriksa token kosong dan izin yang tidak tepat.
- A08 Data integrity: found — aksi FK migration tidak cocok dengan schema dan keputusan data; lihat F2.
- A09 Logging and alerting: not found — tes reset memeriksa activity log; tidak meninjau seluruh handler mutasi.
- A10 Exceptional conditions: not found — tes reset mencakup respons 404 untuk ID yang tidak valid atau di luar cakupan.
- API3 Object properties: not found — tes mem-parsing DTO bersama; review ini tidak memeriksa semua response mapper.
- API4 Resource consumption: not found — tidak ada perubahan batas resource pada slice tes yang diperiksa.
- API9 Inventory: n/a — slice ini tidak menambahkan endpoint publik atau integration route.
- API10 Third-party APIs: n/a — tidak ada outbound API baru yang diperiksa.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Pemeriksaan deviasi CSV header, report `forecast_group`, metode bulk edit tes, dan keseluruhan perubahan route dilakukan sebatas bukti yang tampak pada berkas yang dibaca; review ini tidak mencakup semua implementasi T10 di luar daftar berkas slice.

## Slice b3

Verdict: APPROVED  
Summary: **[Likely]** Tidak ada temuan CODE berseverity high atau medium pada slice b3. Perubahan Settings dan Sales Analytics sesuai kontrak item, menjaga baris FG lama tetap di luar hitungan, dan memiliki cakupan tes yang relevan. Saya tidak menjalankan tes atau gate sesuai instruksi.

Findings: Tidak ada.

Coverage: AGENTS.md, CLAUDE.md, product context, module docs `README.md`/`api.md`/`data.md`/`flow.md`, ADR 0029, plan dan ledger, seluruh perubahan yang tercantum di diff b3, security evidence, rules index, testing policy, serta checklist backend-code-review, backend-security-review, dan backend-auth. **[Certain]** Security evidence mencatat PASS tanpa temuan terbuka. Deviasi Cascade pada parameter dinilai sesuai alasan penghapusan item dan pembatasan riwayat pada forecast/safety rows; seed tetap menargetkan master FG lama. CSV Sales Analytics memakai label SKU/Nama dan pemilihan `item_id` sesuai dokumen.

### Coverage (owasp.md)

- Idempotency: n/a — slice ini tidak menambah posting stok, uang, atau dokumen.
- Race conditions: not found — pemeriksaan statis pada validasi dan update keanggotaan grup; tes yang diubah mencakup race keanggotaan.
- N+1: not found — opsi memuat parameter lewat `include`; Sales Analytics memakai agregasi SQL.
- A01 Access control / API1 / API5 / API7: not found — route Settings memakai permission; tidak ada URL dari input pengguna atau perubahan scope tenant.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi keamanan atau header.
- A03 Supply chain: n/a — tidak ada perubahan dependensi pada slice.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: not found — SQL bertag; pencarian dan ID dibind; pengurutan menggunakan pilihan terbatas.
- A06 Insecure design / API6: not found — batas anggota 500 dan validasi member diterapkan.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — query grup dan Sales Analytics membatasi data item; baris lama tidak masuk hitungan.
- A09 Logging and alerting: not found — tidak ada mutation handler baru dalam slice ini.
- A10 Exceptional conditions: not found — jalur validasi menggunakan error domain; tes mencakup ID tidak valid dan konflik.
- API3 Object properties: not found — respons dipetakan ke DTO item dan snapshot lama tetap dapat dibaca.
- API4 Resource consumption: not found — daftar memakai paginasi; array anggota dibatasi.
- API9 Inventory: n/a — tidak ada rute publik atau integrasi baru pada slice.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga.

Limitations: **[Certain]** Saya tidak menjalankan tes atau gate, sesuai instruksi. Penilaian ini bersifat statis terhadap diff dan berkas yang ditentukan.

## Slice b4

Verdict: APPROVED

Summary: **[Likely]** Slice b4 meets the reviewed requirements for removing Forecast fields from the old FG master. The import and Builder tests check that old parameter rows are not created or changed; I found no open high or medium findings.

Findings:
- id: F1
  severity: low
  rule: D13
  path: docs/architecture/0029-item-key-on-legacy-tables.md:15
  evidence: ADR 0029 says the item FK uses `onDelete: Restrict`. The reviewed data design records a contract fix that changes `finish_good_forecast_params` to `ON DELETE CASCADE`, because this row is configuration and Restrict blocked item deletion.
  fix: Update ADR 0029 to state the parameter-row Cascade exception and its rationale. The reviewed data design and plan ledger already record this deviation.

Coverage: Read AGENTS.md, CLAUDE.md, product context, forecast FG item README, api.md, data.md, flow.md, ui.md, ADR 0029, relevant plan sections and ledger, backend rules, testing policy, backend code-review and backend-auth checklists, OWASP checklist, security evidence, the b4 diff, and focused old FG service, import, Builder, and test files.

### Coverage (owasp.md)

- Idempotency: n/a: this slice removes old FG parameter writes; it adds no stock, money, or document posting.
- Race conditions: not found in the reviewed changes: old FG parameter writes are removed; item Forecast race handling was covered by the security evidence.
- N+1: not found in the reviewed import changes: the old per-batch parameter SQL write is removed.
- A01 Access control / API1 / API5 / API7: not found in reviewed routes: explicit route permissions remain; the new item forecast permission check is documented in security evidence. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a: no header, CORS, or environment changes were reviewed.
- A03 Supply chain: n/a: no dependency change in the reviewed slice.
- A04 Cryptography: n/a: no token, key, or password changes.
- A05 Injection: not found in reviewed changes: raw SQL uses tagged templates; no outbound URL or SQL construction change was observed.
- A06 Insecure design / API6: not found in the reviewed removal: old FG forecast parameter writes are removed.
- A07 Authentication / API2: n/a: no authentication changes.
- A08 Data integrity: not found in reviewed behavior: tests check old FG create/import writes no parameter row and update leaves an existing row unchanged.
- A09 Logging and alerting: not found in reviewed mutation handlers: activity logging remains on FG mutations and Builder creation.
- A10 Exceptional conditions: not found in the reviewed changes: errors continue through the existing AppError handling.
- API3 Object properties: not found in reviewed routes: response mapping no longer includes old FG forecast fields; the body schema strips unknown forecast properties.
- API4 Resource consumption: not found in reviewed changes: no new unbounded request input or query was identified.
- API9 Inventory: n/a: no public or integration route was added.
- API10 Third-party APIs: n/a: no third-party API call was added.

Limitations: I did not run tests or gates, as instructed. This was a focused review of the requested slice; I did not independently open every file named in the diff, so this is not a whole-branch approval.

## Slice b5

Verdict: REVISE

Summary: [Certain] S8 memindahkan pembacaan Prodev ke baris FG lama dengan filter `item_id`, tetapi perubahan itu tidak memiliki tes yang mengunci perilaku saat baris item dan lama bercampur. Ada juga catatan ledger yang belum memenuhi syarat plan untuk mencantumkan setiap file tes yang dihapus.

Findings:
- id: F1
  severity: medium
  rule: T01, T11
  path: [prodev.fg.shared.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s8-forecast-fg-review/apps/api/src/modules/application/prodev/internal/prodev.fg.shared.ts:51)
  evidence: Query `adoptableGroupsQuery` mengecualikan grup dengan anggota item melalui `NOT EXISTS (... ip.item_id IS NOT NULL)`. `options.service.ts` dan `projection.service.ts` juga menambahkan filter `item_id: null` dan menolak anggota tanpa relasi FG. Namun, tes di `apps/api/src/test/prodev/` tidak mencakup baris parameter item atau skenario grup campuran. Tanpa tes, regresi dapat membuat Prodev mengadopsi atau menampilkan anggota item, atau mengubah perilaku pembacaan FG lama.
  fix: Tambahkan tes Prodev dengan parameter FG lama dan parameter item dalam grup yang sama. Pastikan pembacaan referensi tetap hanya memakai FG lama dan grup campuran tidak dapat diadopsi.

- id: F2
  severity: low
  rule: T05 / plan T16
  path: [2026-12-08-item-s8-forecast-fg.md](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-s8-forecast-fg-review/docs/plans/2026-12-08-item-s8-forecast-fg.md:56)
  evidence: T16 meminta setiap file tes yang dihapus dicatat bersama aturan yang sebelumnya dibuktikannya. Ledger mencatat penghapusan tes T14 dan T10, tetapi tidak merinci file tes resep yang dihapus pada slice ini. Daftar diff mencakup tes import, materials, recipe, dan prodev-guard.
  fix: Lengkapi ledger T16 dengan setiap file tes yang dihapus dan cakupan perilaku yang dihentikan atau dipindahkan.

Coverage: Berkas dan bagian yang diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/modules/forecast/fg-items/{README,api,data,flow}.md`, ADR 0029, plan T8/T15 dan ledger, rules index serta testing policy, checklist backend-code-review, backend-security-review, backend-auth, security evidence, seluruh nama berkas dan perubahan pada diff b5, termasuk integrasi, tes, dan OpenAPI.

### Coverage (owasp.md)
- Idempotency: n/a — slice ini tidak menambah posting stok, uang, atau dokumen.
- Race conditions: not found — query integrasi bersifat baca; Prodev mempertahankan lock dan pemeriksaan transaksi yang ada.
- N+1: not found — query integrasi memakai agregasi dan LATERAL; tidak terlihat query per anggota dalam loop.
- A01 Access control / API1 / API5 / API7: not found — rute integrasi tetap memakai scope; slice tidak menambah rute atau URL outbound.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, kunci, atau hash.
- A05 Injection: not found — SQL yang diperiksa memakai tagged template/`Prisma.sql`; input pencarian di-escape dan diikat sebagai parameter.
- A06 Insecure design / API6: not found — tidak ada alur sensitif baru; grup campuran ditolak Prodev menurut query.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found pada kode yang diperiksa — anggota item dikecualikan dari pembacaan FG lama; tes integrasi mencakup anggota FG lama yang tidak boleh dihitung.
- A09 Logging and alerting: n/a — perubahan slice ini tidak menambah handler mutasi.
- A10 Exceptional conditions: not found — perubahan tidak menambahkan pemetaan error atau penanganan exception baru.
- API3 Object properties: not found — member integrasi tetap berisi `code`, `name`, `role`, `status`; `slug` dihapus sesuai keputusan kontrak.
- API4 Resource consumption: not found — batas halaman dan anggota tetap diterapkan.
- API9 Inventory: n/a — tidak ada rute baru; OpenAPI diperbarui untuk perubahan kontrak.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga.

Limitations: Saya tidak menjalankan tes, gate, atau pemindaian keamanan sesuai instruksi. Saya mengandalkan berkas bukti keamanan PASS yang disediakan; pemeriksaan manual tidak membuktikan hasil runtime.

## Slice c

Verdict: BLOCKED  
Summary: **[Certain]** Saya belum dapat menyatakan review ini lengkap. Diff yang tersedia terlalu besar untuk diperiksa seluruhnya dalam batas baca yang diberikan, dan berkas wajib serta checklist OWASP belum sempat ditelaah.

Findings:
- id: F1
  severity: medium
  rule: -
  path: -
  evidence: Diff berisi banyak berkas kontrak dan tes. Output pembacaan diff terpotong, sehingga saya belum memeriksa setiap berkas yang disebutkan, seluruh cakupan dokumen wajib, maupun setiap baris checklist OWASP.
  fix: Lanjutkan review dengan membaca seluruh berkas dan checklist yang diwajibkan, lalu laporkan temuan beserta bukti.

Coverage: Membaca `AGENTS.md` (output terpotong), diff slice c (output terpotong), serta `docs/modules/forecast/fg-items/data.md`. Belum diperiksa: `CLAUDE.md`, `docs/product-context.md`, dokumen modul lainnya, ADR 0029, plan, seluruh berkas dalam diff, aturan backend dan checklist skill, kebijakan tes, serta blok cakupan OWASP (belum dinilai).

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Review belum lengkap; tidak ada temuan kode yang dapat dinyatakan valid berdasarkan pemeriksaan parsial ini.

## Slice c1

Verdict: REVISE

Summary: **[Certain]** Migrasi menjaga baris lama dan menerapkan batasan pemilik, tipe, serta keunikan yang tercatat. Ada satu konflik kontrak: ADR 0029 masih menetapkan `Restrict` untuk semua FK item dan menyatakan item dengan baris di tabel tersebut tidak bisa dihapus.

Findings:
- id: F1
  severity: medium
  rule: -
  path: [docs/architecture/0029-item-key-on-legacy-tables.md:20](docs/architecture/0029-item-key-on-legacy-tables.md)
  evidence: ADR menyebut FK komposit memakai `onDelete: Restrict` dan “An item with rows in these tables cannot be deleted permanently (Restrict).” Namun migrasi kedua mengubah FK `finish_good_forecast_params` menjadi `ON DELETE CASCADE`; [data.md:49,87](docs/modules/forecast/fg-items/data.md) juga menetapkan Cascade untuk parameter. Ini membuat ADR bertentangan dengan kontrak dan schema yang berlaku.
  fix: Perbarui ADR 0029 agar menyebut parameter sebagai pengecualian Cascade, sementara `forecasts` dan `fg_safety_stocks` tetap Restrict.

Coverage: AGENTS.md, CLAUDE.md, product context, README/API/data/flow module docs, ADR 0029, plan beserta notes N1–N5 dan ledger; seluruh diff c1 dibaca per potongan ≤150 baris; berkas migrasi, schema, serta kedua berkas tes dibuka langsung. Bukti keamanan backend berstatus PASS. Tidak menjalankan tes atau gate sesuai instruksi.

### Coverage (owasp.md)
- Idempotency: n/a — tidak ada endpoint posting stok, uang, atau dokumen dalam slice.
- Race conditions: not found — keunikan dan kepemilikan ditegakkan oleh constraint DB; tidak ada transisi status atau check-then-act di slice.
- N+1: n/a — tidak ada query aplikasi baru.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada route, scope, atau outbound request yang berubah.
- A02 Misconfiguration / API8: n/a — tidak ada konfigurasi aplikasi berubah.
- A03 Supply chain: n/a — tidak ada dependensi berubah.
- A04 Cryptography: n/a — tidak ada token, secret, atau hash berubah.
- A05 Injection: not found — migrasi memakai SQL tetap tanpa input pengguna.
- A06 Insecure design / API6: found — konflik aturan penghapusan F1.
- A07 Authentication / API2: n/a — tidak ada autentikasi berubah.
- A08 Data integrity: found — constraint pemilik, pasangan ID/tipe, tipe FG, serta keunikan diuji; konflik dokumentasi F1 masih terbuka.
- A09 Logging and alerting: n/a — tidak ada mutation handler atau logging berubah.
- A10 Exceptional conditions: n/a — tidak ada jalur error aplikasi berubah.
- API3 Object properties: n/a — tidak ada kontrak request/response berubah.
- API4 Resource consumption: n/a — tidak ada endpoint atau query aplikasi berubah.
- API9 Inventory: n/a — tidak ada route atau permukaan API berubah.
- API10 Third-party APIs: n/a — tidak ada pemanggilan API pihak ketiga.

Limitations: Review dibatasi pada slice migrasi c1. Tes dan gate tidak dijalankan sesuai permintaan. Penyimpangan lain yang berada di luar scope migrasi—stok SQL, edit tes massal, header CSV, route recipe, laporan FG, dan kontrak integrasi—tidak dinilai di sini.

## Slice c2

Verdict: REVISE

Summary: **[Certain]** Kontrak `@erp/shared` umumnya mengikuti BR18, termasuk identitas `item_id` dan parsing snapshot lama. Satu schema menerima payload bootstrap dengan jumlah anggota tanpa batas, sehingga melewati batas 500 yang berlaku pada penyimpanan grup.

Findings:

- id: F1
  severity: medium
  rule: API4 / S22
  path: [bootstrap.schema.ts:11](packages/shared/src/forecast/settings/bootstrap.schema.ts:11)
  evidence: `RequestForecastBootstrapCandidateSchema` memakai `members: z.array(RequestForecastGroupMemberSchema)` tanpa `.max()`. `RequestForecastBootstrapConfirmSchema` menggunakan candidate schema yang sama. Skenario: pengguna dengan `forecast:settings` mengirim satu kandidat berisi lebih dari 500 anggota; schema menerima payload itu meskipun `RequestForecastGroupSchema` menolak jumlah tersebut.
  fix: Terapkan batas `FORECAST_GROUP_MEMBERS_MAX` pada anggota kandidat bootstrap, dan tambahkan tes batas 500 serta penolakan 501 untuk preview dan confirm.

- id: F2
  severity: low
  rule: -
  path: [0029-item-key-on-legacy-tables.md:20](docs/architecture/0029-item-key-on-legacy-tables.md:20)
  evidence: ADR 0029 menyatakan FK komposit memakai `onDelete: Restrict` dan menyimpulkan item dengan baris di tabel-tabel tersebut tidak bisa dihapus permanen. [Data.md:49](docs/modules/forecast/fg-items/data.md:49) mencatat pengecualian yang diterapkan: FK `finish_good_forecast_params` memakai `Cascade`, dan parameter item ikut terhapus. Rencana mencatat keputusan teknis ini, tetapi ADR belum mencerminkannya.
  fix: Perbarui ADR 0029 untuk menyatakan pengecualian cascade pada parameter, termasuk konsekuensi penghapusannya.

Coverage: Modul `README.md` BR1–BR18, AC, Abuse cases, dan Rollout; `api.md`; `data.md`; `flow.md` bagian Readers and writers dan Legacy helpers; ADR 0029; rencana T4, T7–T19, N1–N5 dan ledger/deviations; security evidence PASS; seluruh 13 file dalam diff, termasuk tes shared. **[Certain]** Saya menilai perubahan CSV header, stok SQL, penghapusan `slug`, kolom laporan, serta keputusan FK dari dokumen dan catatan yang tersedia; perilaku backend di luar slice ini tidak saya uji.

### Coverage (owasp.md)
- Idempotency: n/a — slice ini mengubah kontrak dan skema validasi, bukan endpoint stok, uang, atau dokumen.
- Race conditions: not found — kontrak shared yang ditinjau tidak mengubah operasi bersamaan; security evidence mencatat pengujian lock dan version fence.
- N+1: not found — tidak ada query di slice shared; security evidence mencatat pemeriksaan batch pada pembaca backend.
- A01 Access control / API1 / API5 / API7: not found — slice tidak menambah route atau scope; security evidence mencatat permission dan pemeriksaan scope.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi server atau frontend.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau password.
- A05 Injection: not found — slice ini hanya mengubah Zod dan pemetaan laporan; security evidence mencatat raw SQL bertag dan whitelist sort.
- A06 Insecure design / API6: found — F1; schema bootstrap melewati batas anggota grup.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: not found — kontrak mempertahankan key item dan bentuk snapshot lama; security evidence mencatat filter `item_id` serta constraint database.
- A09 Logging and alerting: n/a — tidak ada handler mutasi atau logging yang berubah di slice ini.
- A10 Exceptional conditions: not found — tidak ada perubahan jalur error; security evidence mencatat pemetaan error aplikasi.
- API3 Object properties: not found — schema respons memakai field identitas item yang ditentukan kontrak; tidak ada properti otorisasi baru.
- API4 Resource consumption: found — F1; anggota bootstrap tidak dibatasi seperti anggota penyimpanan grup.
- API9 Inventory: n/a — slice ini tidak menambah route publik atau integration route.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya hanya meninjau slice kontrak shared dan bukti keamanan yang disertakan; saya tidak memverifikasi implementasi route/service secara langsung.

## Slice c3

Verdict: REVISE

Summary: [Certain] Saya menemukan satu celah pada kontrak respons item dan satu konflik antara ADR dengan keputusan migrasi yang tercatat. Bukti security menyatakan PASS; saya tidak menjalankan tes atau gate.

Findings:

- id: F1
  severity: medium
  rule: H01
  path: packages/shared/src/item/item.schema.ts:207,229
  evidence: `ResponseItemSchema` menerima `type: "RM"` bersama objek `forecast`, karena kedua field tidak memiliki validasi silang. Komentar kontrak menyatakan field tersebut tidak ada pada item RM.
  fix: Tolak `forecast` ketika `type` adalah `RM` melalui schema respons yang membedakan tipe, atau refinement; tambahkan tes respons RM dengan `forecast`.

- id: F2
  severity: medium
  rule: D01
  path: docs/architecture/0029-item-key-on-legacy-tables.md:20,39
  evidence: ADR menetapkan FK item memakai `onDelete: Restrict` dan menyatakan item dengan baris di tabel tersebut tidak dapat dihapus permanen. Namun, `data.md:49,87` menetapkan `Cascade` untuk `finish_good_forecast_params`; catatan T13 menyebut perubahan itu diperlukan agar penghapusan item tidak gagal. Plan N1 di baris 79–83 masih menetapkan `ON DELETE RESTRICT` untuk ketiga FK.
  fix: Perbarui ADR dan N1 agar menyebut pengecualian `Cascade` untuk baris parameter; pertahankan `Restrict` untuk forecast dan safety stock.

Coverage: Berkas yang diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, README/API/data/flow modul, ADR 0029, plan beserta N1–N5 dan ledger, security evidence, seluruh berkas yang disebut diff c3, serta rules dan checklist yang dirujuk. Berkas grouping yang dihapus diperiksa melalui diff. OWASP:

- Idempotency: n/a — slice ini hanya mengubah kontrak bersama; tidak menambah endpoint posting.
- Race conditions: n/a — tidak ada mutasi layanan dalam slice ini. Security evidence mencatat pemeriksaan lock dan tes race.
- N+1: n/a — tidak ada query dalam slice ini. Security evidence mencatat pemeriksaan bentuk query.
- A01 Access control / API1 / API5 / API7: n/a — perubahan terbatas pada schema bersama; security evidence mencatat pemeriksaan rute, scope, dan identitas.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, kunci, atau hash.
- A05 Injection: not found — schema tidak menambah SQL atau sort input; tes formula CSV yang relevan tetap ada.
- A06 Insecure design / API6: found — F1 menunjukkan schema mengizinkan properti forecast pada item RM.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F2 mencatat konflik aturan penghapusan FK pada dokumen.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau mutasi.
- A10 Exceptional conditions: not found — perubahan schema tidak menambah penanganan error.
- API3 Object properties: found — F1 mengizinkan properti yang dilarang oleh kontrak domain RM.
- API4 Resource consumption: not found — kolom impor baru memiliki batas panjang dan aturan angka.
- API9 Inventory: n/a — tidak ada rute baru dalam slice ini.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga.

Limitations: Saya tidak membaca implementasi route/service di luar diff c3, sehingga mengandalkan security evidence untuk cakupan backend tersebut. Saya tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; saya tidak menjalankan perintah Git secara langsung.

## Dispositions

- b2 F1 (low, S01): accepted; fixed 8b0abadbb (`requirePerm("forecast:read")` before the 404; 403 case tested).
- b2t F1 (medium, L381/T07): accepted; fixed df412fc13 (waiter observed in `pg_locks`; RED by releasing early).
- b2t F2 (medium, "params FK still RESTRICT"): rejected with evidence. The second migration
  `20261208150000_forecast_item_param_cascade/migration.sql:10` sets `ON DELETE CASCADE`; the reviewer read only the first one.
- b4 F1, c1 F1, c2 F2, c3 F2 (ADR 0029 and plan N1 say Restrict): accepted; docs fixed in this commit (history tables Restrict, configuration tables Cascade).
- b5 F1 (medium, T01/T11 Prodev mixed groups untested): accepted; fixed 33c6becde (5 tests; 3 fail under mutation).
- b5 F2 (low, T16 removed tests not listed): accepted; ledger row "ledger note T16".
- c (BLOCKED, truncated reads): rerun as c1–c3 with smaller diffs.
- c2 F1 (medium, bootstrap candidate members unbounded): accepted; contract fix 5 2e983148a.
- c3 F1 (medium, RM response may carry `forecast`): accepted; contract fix 5 2e983148a (refinement + test).

Candidate lessons: (1) a contract slice over ~1,000 diff lines truncated the cli reviewer too — split contract reviews by package; (2) a
reviewer that reads one migration of a multi-migration change reports a false finding — name every migration of the change in the slice scope.
