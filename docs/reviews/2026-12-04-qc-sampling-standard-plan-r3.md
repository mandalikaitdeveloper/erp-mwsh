# PLAN review r3 — QC sampling standard

- Reviewed commit: `eb0da94b3` (branch `feature/qc-aql-engine`)
- Stage: PLAN, round 3 (delta `86c933edb..eb0da94b3`)
- Reviewer: Codex CLI through Orca (dispatch `ctx_aeaa56db8739`, detached review worktree, no write)
- Model: `gpt-6.2-sol` · Effort: high
- Author: claude:fable (the session of Kujangga, position `ARC`)
- Verdict: REVISE (12 findings: 1 high, 8 medium, 3 low)
- `git status --short` in the review worktree after the review: clean, HEAD `eb0da94b3`
- Dispositions: 12 accepted, 0 rejected. No fix changes a BR, AC, or AB row. `flow.md` says what
  "one read" is, and `ui.md` → States changes two lines (README → Clarifications → PLAN review
  r3).
- Structure of the fix: task numbers stay. New tasks: T39 (first track merge) and T40 (session
  scope of the Incoming detail key). New cases: T20.12, T21.13, T22.16, T40.1–T40.3. New note:
  N16.

## Reviewer reply (verbatim) with dispositions

Verdict: REVISE
Summary: [Certain] Ronde 3 menutup skenario lock lot dan replay paralel dari ronde 2. Rencana masih memungkinkan data Incoming dari identitas lama tampil saat pembacaan identitas baru tertunda. Urutan hand-off serta beberapa kasus log, batching, dan pemulihan juga perlu diperbaiki sebelum start bundle.

Findings:
- id: F1
  severity: high
  rule: FS01, FS12, S05, AB4
  path: docs/plans/2026-12-04-qc-sampling-standard.md:263
  evidence: R2 F1 masih terbuka pada pergantian identitas. N10 mengikat tiga bagian recovery ke account id dan slug. Key query detail hanya memakai slug (apps/web/src/features/qc/incoming/incoming.queries.ts:10–22), dan cache cleanup auth tidak mencakup Incoming (auth.cross-tab.ts:26–36). Setelah identitas berganti, cache sukses dari akun lama masih bisa dirender sebelum GET identitas baru selesai. T24.22 baru memeriksa tampilan setelah GET gagal. Tracking, yang dirujuk N10, menyertakan akun, generasi act-as, dan grant dalam scope key (tracking.queries.ts:12–20, auth-scope.ts:8–16).
  fix: Ikat detail dan pemulihan ke scope sesi yang berwenang melalui primitive auth yang ada. Tandai query dan caller yang terdampak di T24. Tahan data lama sejak pergantian scope, sebelum respons baru. Uji pergantian akun atau act-as dan perubahan grant pada slug yang sama, dengan respons baru sengaja ditahan. Periksa ketiadaan detail dan payload lama pada setiap render.
  disposition: Accepted. New task T40 puts the session scope of `authScope` into the Incoming detail key, as the Tracking keys have it (note N16, with every caller and test). A new scope has no cache entry, so the page shows its loading state. The recovery identity is that scope with the slug (N10). Cases T40.1–T40.3, and T24.22 with three variants and the new read held open. `ui.md` → States has the line. Lesson L461 extended.

- id: F2
  severity: medium
  rule: docs/team.md §Hand-offs, docs/prd/README.md §Status values, flow §6.3
  path: docs/plans/2026-12-04-qc-sampling-standard.md:125
  evidence: R2 F6 masih terbuka pada hand-off pertama. T35 bergantung pada T17 dan T26, dan T8 menahan ARC sampai kedua hand-off. Baris Commit attribution mencadangkan kedua commit T35 untuk ARC PR 2 bersama records (:70). Akibatnya Next untuk track tersisa baru dapat mencapai branch integrasi setelah kedua track selesai dan records ikut masuk.
  fix: Jalankan bagian pertama T35 saat track pertama siap. Masukkan ledger dan Next untuk track tersisa ke branch integrasi saat itu melalui PR ARC tersendiri atau signature terverifikasi. Jadikan merge terakhir syarat untuk built dan records. Selaraskan T8, T35, T29, dan daftar PR ARC.
  disposition: Accepted. New task T39 runs at the first track hand-off: the ledger row and `Next` go through ARC PR 2, which merges at once. T35 is the last merge with `built`, in ARC PR 3 with the records. T8, T17, T26, T29, Gate order, Commit attribution, and `Execution Context` agree. Lesson L460 extended.

- id: F3
  severity: medium
  rule: S03, T02, AB9
  path: docs/plans/2026-12-04-qc-sampling-standard.md:675
  evidence: R2 F15 masih terbuka pada T13.9. Sebuah 422 domain dari payload yang valid memenuhi kasus tersebut, misalnya publish yang tidak lengkap. Middleware sudah punya c.req.valid('json') untuk respons itu, sehingga cabang raw-body tetap belum terbukti walaupun Content-Length ada (request.logger.ts:35–47). Bagian lot_max, PUT, dan perumusan risiko di README sudah diperbaiki.
  fix: Pada setiap baris 422, kirim JSON yang dapat dibaca, kecil, dan gagal schema validation. Tegaskan 422 VALIDATION_ERROR. Pertahankan asersi satu log, status, dan tidak adanya body.
  disposition: Accepted. T13.9: each refused request is readable JSON that fails the schema and answers 422 `VALIDATION_ERROR`, so the raw-body branch runs. The three assertions stay. Lesson L454 extended.

- id: F4
  severity: medium
  rule: D09, T09, flow.md §Main flow — plan of a lot
  path: docs/plans/2026-12-04-qc-sampling-standard.md:707
  evidence: R2 F18 masih terbuka pada T14.11. Dua trace dengan masing-masing satu SELECT per tabel standar, range, dan cell memenuhi hitungan tertulis. Flow.md:95–98 meminta versi dan matriks dalam satu query serta rencana tersimpan dibaca bersama keputusan. Input kecil juga belum menetapkan snapshot unit kosong atau satu keputusan tersimpan. Implementasi yang melewatkan query untuk bagian kosong dapat gagal pada perbandingan total meski batching benar.
  fix: Buat input kecil menempuh cabang yang sama, dengan snapshot unit kosong dan satu keputusan yang punya rencana. Pada kedua trace, buktikan satu pembacaan versi/range/cell dan pembacaan batch rencana bersama keputusan. Pertahankan hitungan replay T15.17.
  disposition: Accepted. T14.11: the small input has an empty unit snapshot and one stored decision with a plan. Both traces show exactly one statement per table of the version, one statement on the stored plans, and one read of the units. `flow.md` now says what "one read" is. T15.17 keeps the replay count. Lesson L456 extended.

- id: F5
  severity: medium
  rule: D11, T01, L445
  path: docs/plans/2026-12-04-qc-sampling-standard.md:772
  evidence: R2 F20 masih terbuka pada T15.18. Cleanup pertama menghapus lot, sehingga pengujian kedua perlu fixture baru. Seed Tracking memakai unit KG secara default (receipt.fixtures.ts:146–150, tracking.fixture.ts:139–144). T15.18 juga menyalin urutan dua helper tanpa langkah 39–44 di incoming.coverage.fixture.ts. Langkah itu menghapus receipt item, stock movement, dan saldo serta membersihkan gudang QC setelah cleanupTracking.
  fix: Pakai dua fixture sepadan dengan unit PCS dan lot terhitung. Pada varian aktif, buktikan bahwa cleanupTracking langsung gagal pada FK plan. Lalu jalankan cleanupCoverage utuh dan periksa bahwa fixture terhapus. Pertahankan pengujian rollback T9.15 dan kontrol T9.16.
  disposition: Accepted. T15.18 uses two equal coverage fixtures with a counted `PCS` lot. Variant one runs the whole `cleanupCoverage()`. Variant two proves that a direct `cleanupTracking()` fails on the plan foreign key, then runs the whole `cleanupCoverage()` and checks that the fixture is gone. T9.15 and T9.16 stay; T9.16 says that its rows are fixture rows without a receipt. Lesson L445 extended.

- id: F6
  severity: medium
  rule: FS12, FQ08, DS-M07, AB8
  path: docs/plans/2026-12-04-qc-sampling-standard.md:318
  evidence: N15 dan ui.md:214–217 memerintahkan Kirim Ulang pada setiap load state. Shared outcome menandai resend 401 atau 403 sebagai blocked dan menetapkan canResend false (use-command-outcome.ts:246–252, :326–341). T19.5 cukup lulus bila status tetap uncertain, walaupun Alert menawarkan aksi yang selalu buntu. Kalimat ui.md yang menyatakan hasil hanya berakhir melalui jawaban API juga perlu mencakup perilaku batas identitas yang ditentukan FS12.
  fix: Tampilkan Kirim Ulang hanya saat outcome mengizinkannya. Pada blok akses, tampilkan Periksa Akses dan simpan status uncertain sesuai kontrak. Uji 401 atau 403 setelah resend melalui page, dengan key tetap dan panggilan tambahan nol. Dokumentasikan batas identitas di States.
  disposition: Accepted. Note N15 and `ui.md` → States: "Kirim Ulang" shows only while `canResend` holds; a resend answered 401 or 403 shows "Periksa Akses" and keeps the uncertain status and the key; a session change drops the key and the payload. Cases T20.12, T21.13, T22.16, and one sentence in T24.14. Lesson L455 extended.

- id: F7
  severity: medium
  rule: FQ08, DS-M07
  path: docs/plans/2026-12-04-qc-sampling-standard.md:872
  evidence: R2 F23 masih terbuka pada hand-off aksi setelah dialog create ditutup dan recovery Simpan. T20.8 hanya menuntut Kirim Ulang di page setelah close, meski N15 juga mewajibkan Periksa Data di sana. T22.11 memakai background load dan dapat lulus saat Periksa Data hilang atau tidak memicu GET. T22.14 belum membuktikan mode edit berakhir setelah commit saat refresh gagal.
  fix: Pada page create setelah close dan pada page Simpan yang uncertain, klik Periksa Data. Buktikan GET berjalan dan state serta key bertahan. Di T22.14 periksa mode display sebelum Muat Ulang dan tanpa toast galat refresh. Di T21.12 periksa juga tanpa toast galat refresh.
  disposition: Accepted. T20.8 clicks "Periksa Data" on the page after the close and asserts the two reads and the kept state and key. T22.11 clicks "Periksa Data" in place of a background load. T22.14 asserts display mode before "Muat Ulang" and no refresh error toast. T21.12 asserts no refresh error toast. Lesson L455 extended.

- id: F8
  severity: medium
  rule: T09, D09, flow §6.4
  path: docs/plans/2026-12-04-qc-sampling-standard.md:293
  evidence: T16 dan N11 meminta EXPLAIN ANALYZE untuk setiap query baru atau berubah di database dev. Scope itu mencakup INSERT keputusan dan plan serta UPDATE lot. EXPLAIN ANALYZE mengeksekusi statement. Menjalankan pemeriksaan tertulis dapat memposting perubahan di database dev.
  fix: Batasi EXPLAIN ANALYZE T16 ke query baca yang tunduk pada T09. Jika analisis statement write diperlukan, gunakan fixture _test dengan rollback.
  disposition: Accepted. Note N11 and T16: `EXPLAIN ANALYZE` only for the read queries under T09. A write statement runs only on the track test database in a transaction that rolls back. Lesson L467.

- id: F9
  severity: medium
  rule: L230, DS-G04
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1116
  evidence: Baris coverage Keluarkan Rentang menunjuk T22.1 dan T22.7. T22.7 hanya menghapus baris pertama dan terakhir. Untuk baris tengah, T22.1 mengatakan baris di bawah mulai pada nilai awalnya sendiri (:888–890). Ui.md:55 dan :111 meminta nilai awal baris yang dihapus. Menghapus 9–15 harus membuat baris berikutnya mulai dari 9.
  fix: Nyatakan hasil 2–8 dan 9 dan seterusnya pada kasus tengah T22.1. Tambahkan hasil yang sama ketika menu digunakan di T22.7.
  disposition: Accepted. T22.1 states the middle case with its result: 2–8, 9–15, and 16 open give 2–8 and 9 open. T22.7 removes a middle row by the menu too. Lesson L454 extended.

- id: F10
  severity: low
  rule: L230, FA01
  path: docs/plans/2026-12-04-qc-sampling-standard.md:803
  evidence: Saat dipindah ke T38.4, uji versi kehilangan teks galat dari T21.2. Kasus dapat lulus dengan label Coba lagi yang tidak membaca data. Baris Version: Load (:1109) hanya menunjuk guard dan shell, padahal Elements juga menetapkan GET versi dan data hasilnya (ui.md:104, :186).
  fix: Pulihkan teks Standar sampling tidak dapat dimuat di T38.4. Klik Coba lagi dan buktikan satu pembacaan ulang. Tambahkan T19.1 dan T21.3–T21.5 ke row coverage tersebut.
  disposition: Accepted. T38.4 names the error text again and proves one more version read on "Coba lagi"; T38.3 does the same for the list. The row "Version: Load" cites T19.1 and T21.3–T21.5. No lesson: a one-step slip.

- id: F11
  severity: low
  rule: H06, L227, module-documentation ERP records
  path: docs/plans/2026-12-04-qc-sampling-standard.md:1045
  evidence: R2 F25 menambahkan contoh 201 dan replay 200. Namun probe T28.1 hanya mem-parse ResponseQCIncomingSchema. Field sampling_plan dan replayed bersifat opsional. Probe bisa menerima contoh tanpa snapshot atau tanpa replayed true. Handler membungkus DTO di data (incoming.controller.ts:79–85, api.response.ts:3–4).
  fix: Parse data dari envelope. Tegaskan HTTP 201 dan 200 dengan replayed false dan true. Periksa snapshot pada lot dan keputusan serta ketiadaan plan_key pada keduanya.
  disposition: Accepted. The probe of T28.1 parses `data` of the envelope, asserts 201 with `replayed: false` and 200 with `replayed: true`, and asserts the stored plan without `plan_key` on the lot and on the decision. No lesson: a one-step slip.

- id: F12
  severity: low
  rule: feature-plan step 10, feature-execute item 8, orchestrator O5
  path: docs/plans/2026-12-04-qc-sampling-standard.md:103
  evidence: R2 F5 sudah menempatkan fork di T6 dan fast-forward di T7. T7 juga meminta SHA-nya sendiri ditulis ke Execution Context, yang hanya bisa dilakukan sesudah commit T7 ada. Files T7 hanya mencantumkan setup.ts, dan T8 tidak mencantumkan file. Pengecualian metadata pada feature-execute hanya meliputi ledger.
  fix: Namai pembaruan Execution Context sebagai langkah metadata ARC setelah T7 dan sebelum ARC PR 1 siap. Cantumkan path plan dan commit terpisah untuk kedua SHA.
  disposition: Accepted. T8 has the plan as its file: one metadata commit after T7 writes both SHAs into `Execution Context`, as the last commit of ARC PR 1. T7 no longer writes its own SHA. Lesson L460 extended.

Coverage: Saya memeriksa delta 86c933edb..eb0da94b3 pada rencana dan tiga dokumen modul yang berubah. Saya mencocokkan setiap perubahan dengan README, api.md, data.md, flow.md, ui.md, serta kode, fixture, dan aturan yang dirujuk. Dari 25 temuan ronde 2, yang masih terbuka atau parsial adalah F1 (N10/T24.22), F6 (T8/T35), F15 (T13.9), F18 (T14.11), F20 (T15.18), F23 (N15/T20.8/T22.11/T22.14), dan F25 (T28.1, low). F5 tertutup untuk fork dan urutan, dengan celah pencatatan SHA low di F12 laporan ini. Perbaikan lainnya terverifikasi pada rencana: F2 T24.16/T24.19, F3 T15.11/T15.12, F4 T38, F7 T8/T29 dan bukti merge, F8 N14, F9 T36/T32, F10 T6.14, F11 T9.5/T9.24, F12 T9.7–T9.10, F13 T9.17, F14 T6.11, F16 T14.12/T15.16, F17 T11.14/T11.17/T19.6/T21.10, F19 T11.13/T12.4/T14.3, F21 T20.4/T22.15/T23.5/T24.9, F22 T38.1/T20.5/T21.6/T21.9/T22.7/T23.8, dan F24 N8/T10.6. Bagian wire null, risiko 500, dan shape stored plan selaras dengan dokumen modul. Saya memeriksa path ownership ARC/BE/FE/QA, tabel ledger yang terpisah, baseline, sign-off, kontrak API, serta asersi UI dan efek write. Tidak ada temuan baru di luar delta.

### Coverage (owasp.md)
- Idempotency: found: F6, F7, F11. Memeriksa empat write standar, kunci yang bertahan saat dialog menutup, replay keputusan, serta pencatatan contoh respons.
- Race conditions: not found: T11.14 dan T15.11–T15.12 memakai urutan lock yang sesuai. T9.24 menyebut event trigger dan asersi nama guard.
- N+1: found: F4, F8. Memeriksa query versi/matriks/rencana, trace saat replay, panggilan FE T23.8, dan pencatatan T09.
- A01 Access control / API1 / API5 / API7: found: F1, F6. Memeriksa permission keenam endpoint, scope PO pada Incoming, dan cache saat identitas berubah. SSRF n/a karena tidak ada URL dari user. Tenant n/a (S09).
- A02 Misconfiguration / API8: found: F3. Memeriksa bodyLimit pada tiga write, status 413 sebelum validasi, serta jalur raw body. CORS dan header berada di luar delta.
- A03 Supply chain: n/a: delta tidak menambah dependency atau lockfile.
- A04 Cryptography: not found: bentuk digest rencana dan idempotency hash diperiksa. Perubahan kunci atau penyimpanan kredensial n/a.
- A05 Injection: not found: sort tetap, penggunaan tagged SQL, dan bentuk nilai wire diperiksa. Export, print, dan HTML mentah n/a.
- A06 Insecure design / API6: found: F1, F5, F6, F8. Memeriksa batas otorisasi, aturan server-authoritative, cleanup, pagination, dan write.
- A07 Authentication / API2: not found: kasus 401 ada pada route, dan state UI yang terdampak disebut di F1/F6. Login dan token rotation di luar delta.
- A08 Data integrity: found: F2, F5, F8. Memeriksa FK restrict, immutability, trigger isolasi, upgrade scratch, dan metadata hand-off. Callback dan outbox n/a.
- A09 Logging and alerting: found: F3. Memeriksa activity log tiap write dan log request pada jalur valid maupun gagal validasi. Infrastruktur alerting n/a.
- A10 Exceptional conditions: found: F6, F7, F10. Memeriksa error domain, 401–404, kegagalan refresh, retry, dan respons yang hilang.
- API3 Object properties: found: F1, F11. Memeriksa visibilitas properti pada pergantian scope, strict decision item, digest server, dan snapshot.
- API4 Resource consumption: found: F4. Memeriksa batas body, range, cell, lot, dan list window serta klaim query count.
- API9 Inventory: found: F11. Delapan endpoint punya consumer dan T28 menyebut contoh untuk endpoint yang berubah.
- API10 Third-party APIs: n/a: fitur tidak mengonsumsi API pihak ketiga.

Limitations: Review statis pada detached HEAD eb0da94b3. Saya tidak mengubah file dan tidak menjalankan tes, build, gate, migrasi, browser, atau panggilan GitHub. Bukti runtime dan merge aktual menunggu eksekusi.
