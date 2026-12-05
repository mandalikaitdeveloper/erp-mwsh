# CODE review — qc sampling standard — be track — round 2

- Stage: CODE (delta: `git diff dd0674750..c8bae5ed2 -- apps/api/`)
- Reviewed commit: c8bae5ed2 (branch feature/qc-aql-engine-be)
- Reviewer: codex:gpt-6.2-sol (effort medium), Orca dispatch ctx_a9e55abf6eb4, detached review worktree (`git status --short` empty before and after)
- Builder: claude:opus; orchestrator claude (ledger rows and the evidence scan line only)
- Previous round: docs/reviews/2026-12-04-qc-sampling-standard-code-be-r1.md
- Result: APPROVED (3 low). Low findings start no new round; the orchestrator added one `disposition:` line under each finding.

The reply follows verbatim (the reviewer wrote in Indonesian).

Verdict: APPROVED
Summary: [Certain] Delta BE pada c8bae5ed2 menutup F1, F2, F5, dan bagian BE dari F7. Tidak ada temuan tinggi atau sedang. Tiga temuan rendah membatasi cakupan atau keandalan tes regresi.

Findings:
- id: R2-F1
  severity: low
  rule: T07, C03
  path: apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts:651
  evidence: Jika bentuk SQL tetap cocok dengan point.before tetapi berubah sehingga tidak cocok dengan point.after, wrapper menahan query pada `answered` yang tidak pernah selesai. `written` sudah terisi, sehingga cek pada baris 673 tidak menangkapnya. Prisma dapat mencapai batas waktu atau Bun dapat menghentikan tes sementara helper masih menunggu. Dalam jalur itu, `finally` pada baris 677 belum tercapai dan spy global dapat bertahan ke tes berikutnya.
  fix: Beri sinkronisasi batas waktu dengan pesan yang menyebut pola yang belum cocok. Selesaikan query tertahan dengan error di jalur gagal, bersihkan timer, dan pulihkan spy di `finally`.
  disposition: accepted. Fix dispatch 2 (test only): a bounded wait that names the unmatched pattern, the held statement rejected on that path, the spy restored in `finally`.

- id: R2-F2
  severity: low
  rule: T07, L389
  path: apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts:725
  evidence: Kasus publish menahan pembacaan active ID dan memakai daftar tanpa filter. Publish mengubah status, tetapi kedua snapshot tetap memiliki total 2. Tes tetap hijau jika hanya `count` dipindahkan keluar transaksi. Implementasi saat ini menjalankan ketiga baca lewat `tx` di sampling-standard.service.ts:318–320.
  fix: Tambah kasus daftar berfilter `DRAFT`. Tahan query count setelah page menjawab, terbitkan draft, lalu minta page dan total sama-sama menunjukkan snapshot lama. Count di luar transaksi akan memberi total 0 untuk page berisi satu draft.
  disposition: accepted. Fix dispatch 2 (test only): a list case with the `DRAFT` filter that holds the count read after the page read, then publishes; page and total come from the old snapshot. Break check: count outside the transaction.

- id: R2-F3
  severity: low
  rule: D09, T09, T15.17
  path: apps/api/src/test/qc/incoming/incoming.sampling-decision.test.ts:502
  evidence: Kedua fixture T15.17 menerbitkan versi aktif. Mengubah kondisi di incoming.service.ts:443 agar memakai `known.active` hanya saat nilainya non-null tetap meloloskan T15.17. T15.2 pada baris 167–177 menghabiskan seluruh HOLD, sehingga kasus itu juga tidak mendeteksi pembacaan kedua untuk hasil null.
  fix: Tambah varian dengan versi efektif di masa depan dan satu lot HOLD yang tidak diputuskan. Assert `NO_ACTIVE_STANDARD` pada lot itu dan tepat satu SELECT terhadap `qc_sampling_standards`.
  disposition: accepted. Fix dispatch 2 (test only): a T15.17 variant with only a future version and one undecided HOLD lot; assert `NO_ACTIVE_STANDARD` and one read of `qc_sampling_standards`. Break check: reuse only a non-null passed version.

Coverage:
- Scope: lima berkas dalam diff dd0674750..c8bae5ed2, termasuk dua file tes. Hash diff Git cocok dengan salinan scratch. Saya memeriksa disposisi putaran pertama, README dan SOP decisions, api.md, data.md, flow.md, ui.md, serta plan dan ledger. Fokus pada BR3, BR4, BR6, BR12, BR15, N3, N5, N6, N11, T11, T15.17, T16, dan T37. Pemeriksaan memakai katalog BE, kebijakan tes, dan checklist BE code review, security, serta auth.
- F1, fixed. `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:51` menetapkan RepeatableRead. Baris 307–333 menjalankan SET TRANSACTION READ ONLY sebelum SELECT pertama dan meneruskan tx yang sama ke pembacaan page, count, header, matriks, dan active ID. PostgreSQL menetapkan snapshot pada pernyataan pertama yang bukan kontrol transaksi. SET sendiri tidak menetapkan snapshot. [PostgreSQL 15, Transaction Isolation](https://www.postgresql.org/docs/15/transaction-iso.html)
- F1, guard dan 404, checked, no issue. `docs/modules/qc/sampling-standard/data.md:232` menjelaskan alasan READ COMMITTED bagi penulis. Guard terkait di `apps/api/prisma/migrations/20261205063921_qc_sampling_standard/migration.sql:229`, :300, :354, dan :406 hanya dipicu INSERT, UPDATE, atau DELETE. Jalur SELECT tidak memicunya. Detail melempar domain 404 di service:331 dan Prisma melakukan rollback ketika callback melempar. T11.12 menguji status dan kode di `apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts:486`. [Prisma Client v7, Transactions](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions)
- F1, biaya baca, checked, no issue pada bukti yang tersedia. Prisma memakai default maxWait 2 detik dan timeout 5 detik. List menahan satu koneksi untuk SET, tiga SELECT berurutan, pemetaan paling banyak 500 DTO, dan commit. T11.20 di `apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts:335` termasuk dalam file yang dilaporkan hijau. Bukti T16 memberi 0,199 ms untuk SELECT page pada fixture 500 versi di `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md:99`. Angka itu mengukur SELECT page, sedangkan run T11.20 membuktikan kasus utuh selesai dalam batas efektif di lingkungan tes. [Prisma Client v7, Transaction options](https://www.prisma.io/docs/orm/v7/reference/prisma-client-reference#transactionoptions)
- F1, tes interleaving. `apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts:638` mendukung callback pg-pool dan promise adapter-pg. Kedua bentuk menunggu jawaban query pertama serta commit write sebelum meneruskan query kedua. Tanpa kecocokan point.before, baris 673 melempar. Penolakan write diteruskan dan spy dipulihkan pada penyelesaian atau penolakan biasa. Tidak ada sleep tetap. Ketiga assertion menolak hasil campuran. Ledger mencatat ketiganya merah sebelum perbaikan. R2-F1 dan R2-F2 mencatat dua celah tes yang tersisa.
- F2, fixed untuk versi aktif. `apps/api/src/test/qc/incoming/incoming.sampling-decision.test.ts:504` dan :519 menyisakan HOLD pada masing-masing input. Baris 540–541 memeriksa proyeksi live dan plan_key terhadap hasil sebelum keputusan. Assertion :548 memerlukan satu baca per tabel standar. Tanpa argumen `{ active }` di `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1665`, HOLD memicu pembacaan kedua pada :443. Ledger mencatat break check menghasilkan dua baca. R2-F3 mencatat kasus null.
- F5, fixed, checked, no issue. `apps/api/src/modules/application/qc/internal/sampling-standard.shared.ts:18` dan :44 memakai representasi DATE tengah malam UTC yang sama. Baris 31–38 mempertahankan UUID per rentang dan dua createMany, rentang lalu sel. Create memakai tanggal Jakarta dan matriks sumber atau template pada service:350–356. Save memakai tanggal permintaan dan matriks pengganti pada service:390–397. Seed memakai tanggal historis caller dan matriks template pada `apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts:58` dan :64. Ketiganya meneruskan tx dari transaksi tulis yang sama. Helper mengimpor tipe Prisma, shared DTO, dan tipe internal QC. Seed mengimpor saudara satu fitur. A02 dan A08 terpenuhi.
- F7, fixed untuk BE, checked, no issue. `apps/api/src/test/qc/sampling-standard/sampling-standard.service.test.ts:185` dan :208 membekukan waktu pada 2026-12-05 17.30 UTC dan menuntut 2026-12-06 di Jakarta. T11.2 membedakan tanggal aktif 2026-07-13. T11.3 membedakan tanggal sumber masa depan dan memeriksa pemilihan V-2. Kedua kasus gagal jika hasil memakai tanggal UTC atau tanggal sumber, sesuai break check ledger. Helper mengembalikan jam di `finally`. Follow-up dokumen tetap pada pemilik yang dicatat di putaran pertama.
- Assertion lain. T11.5 memeriksa jumlah query tetap terhadap ukuran input. T15.17 memisahkan replay tanpa write dari first send. Kasus save juga membandingkan DTO utuh, sehingga pemeriksaan tujuh sel tidak bisa lolos secara kosong saat seluruh rentang hilang. Saya memakai tes seed T37 yang sudah ada sebagai bukti tanggal historis, rentang, dan sel.

### Coverage (owasp.md)
- Idempotency: not found. Saya memeriksa write path terdampak. Lock key dan cek replay tetap mendahului operasi draft. Event dan perubahan matriks tetap memakai tx yang sama. T15.17 memeriksa replay tanpa write.
- Race conditions: found R2-F1 dan R2-F2 pada tes. Detail dan list kini memakai satu snapshot. Save, delete, publish, serta seed mempertahankan protokol lock dan guard penulis.
- N+1: found R2-F3 pada tes. List melakukan tiga SELECT untuk satu page dan detail melakukan pembacaan relasi secara batch. Helper matriks memakai dua createMany. T11.5 dan T15.17 membandingkan jumlah statement antarukuran.
- A01 Access control / API1 / API5 / API7: not found. Saya memeriksa requirePerm pada route list/detail dan mutasi, cakupan global standar sesuai BR14, serta scope kategori pada keputusan. Delta tidak menambah input URL. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found pada delta. Body limit 64 KiB dan validasi tetap di route. Delta tidak menyentuh CORS, secureHeaders, atau route debug.
- A03 Supply chain: n/a. Delta tidak menyentuh manifest atau lockfile.
- A04 Cryptography: n/a. Penggunaan UUID untuk rentang tetap sama. Delta tidak mengubah kunci, hash, token, atau TLS.
- A05 Injection: not found. SQL baru berupa SET konstan lewat template bertag. Sort tetap statis. Helper menulis field lewat createMany terparameterisasi.
- A06 Insecure design / API6: not found pada delta. Status, versi, dan plan tetap dihitung server. Urutan lock, guard tulis, dan aturan seed setara.
- A07 Authentication / API2: not found pada delta. Route tetap berada di mount QC terautentikasi. T13.1 dan T13.2 menyediakan pemeriksaan 401 dan 403. Delta tidak mengubah jalur token.
- A08 Data integrity: not found pada produksi. GET memakai snapshot tetap. Mutasi tetap menjalankan event dan matriks dalam satu tx. Guard imutabilitas tetap berlaku. Outbox n/a karena delta tidak menambah job.
- A09 Logging and alerting: not found pada delta. Saya memeriksa pengecualian body log untuk sampling standard dan jalur event mutasi. Delta tidak menambah logging atau alert.
- A10 Exceptional conditions: found R2-F1 pada cleanup harness tes. Jalur produksi 404 tetap berupa error domain yang memicu rollback.
- API3 Object properties: not found. Mapper DTO dan kontrak input tetap sama. Helper memilih empat field untuk sel termasuk range_id dan tiga field bisnis. Server tetap membangun rencana.
- API4 Resource consumption: not found pada bukti beban yang tersedia. Paginasi membatasi take ke 500 dan window ke 10.000. Detail paling banyak 50 rentang dan 350 sel. Operasi bersifat batch. Perilaku pool saat jenuh belum diukur.
- API9 Inventory: n/a. Delta tidak menambah atau mengubah mount, endpoint, atau kontrak.
- API10 Third-party APIs: n/a. Delta tidak menambah integrasi atau respons pihak ketiga.

Limitations: Review statis dan baca-saja pada c8bae5ed2. Saya tidak mengubah berkas, menjalankan tes, build, gate, atau mengakses database. Runtime berdasarkan ledger, bukti T16, 66 tes terfokus yang dilaporkan builder dan direrun koordinator, 1.015 tes QC dan middleware dari builder, serta scan `security-quality: PASS (117 changed files, 1 security scope(s))`. Waktu end-to-end produksi saat pool jenuh tidak diukur. Kontrak milik ARC dan track FE berada di luar scope delta.
