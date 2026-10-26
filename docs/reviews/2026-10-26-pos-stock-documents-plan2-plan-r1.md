# PLAN review r1 — POS stock documents plan 2 (branch feature/pos-stock-documents-plan2)

Reviewer: Codex CLI `gpt-6.1-sol`, effort high, `codex exec -s read-only` (plan-1 roster, reused). Author: Claude Code (claude-opus-5-5). Reviewed commit: `bfe5ed61`.

Verdict: REVISE
Summary: [Certain] N2 dapat membaca assignment lama setelah menunggu lock, sehingga pembatasan outlet dapat dilewati. Plan juga perlu memperjelas transaksi import, replay adjust, dan beberapa langkah verifikasi.

Findings:
- id: F1
  severity: high
  rule: D14, S05, T07
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:42
  evidence: N2 menggabungkan lock outlet dan pembacaan assignment “in one query”. Skenario: save memegang lock outlet, mengakhiri assignment client A, lalu commit. Query dokumen A sudah dimulai sebelum commit dan menunggu lock tersebut. Setelah mendapat lock, query masih dapat melihat assignment A dari snapshot awal. Dokumen A kemudian lolos meskipun assignment sudah berakhir. PostgreSQL tidak memperbarui snapshot tabel lain setelah penantian lock. [Dokumentasi PostgreSQL](https://www.postgresql.org/docs/16/transaction-iso.html).
  fix: Pisahkan pengambilan lock outlet dan pembacaan assignment menjadi dua statement dalam transaksi yang sama. Pertahankan pembacaan secara batch. Tambahkan tes held-lock yang mengubah assignment sebelum writer melanjutkan. Periksa hasil otorisasi dan saldo, bukan hanya ketiadaan deadlock.

- id: F2
  severity: medium
  rule: D03, D09, D14, T07
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:45
  evidence: N5 meminta pembacaan assignment sekali per chunk. Namun, bulk.upsert.ts:97 membuka transaksi per baris pada baris 100. Pembacaan saldo dan penulisan movement juga berjalan per baris. Plan belum menetapkan perubahan batas transaksi tersebut. Pembacaan sebelum transaksi baris dapat melepas lock sebelum stok ditulis. Assignment dapat berubah di antaranya. Memindahkan loop ke satu transaksi juga memerlukan pengambilan seluruh lock FG secara terurut. Selain itu, optimasi pada baris 94–98 melewati baris nol sebelum pemeriksaan writer.
  fix: Tetapkan transaksi per chunk secara eksplisit. Ambil lock lokasi, baca assignment, lalu ambil seluruh lock FG dalam urutan ID sebelum menulis. Tetapkan operasi batch untuk menghindari query per baris. Tambahkan tes assignment versus import, urutan FG berlawanan, baris nol pada outlet terkelola, serta pemeriksaan bentuk batch.

- id: F3
  severity: medium
  rule: S11, T08, D14
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:31
  evidence: T7 belum menetapkan perlindungan replay adjust saat assignment berubah. stock.service.ts:435 memeriksa replay awal. Pemeriksaan kedua baru terjadi setelah lock FG pada baris 481–483. Guard outlet harus berada sebelum lock FG. Skenario: retry melewati pemeriksaan awal sebelum transaksi pertama commit. Retry kemudian menunggu save assignment. Jika guard dijalankan sebelum pemeriksaan replay kedua, retry mendapat 409 meskipun adjustment pertama sudah berhasil.
  fix: Tetapkan pemeriksaan replay setelah lock outlet diperoleh dan sebelum penolakan assignment. Pertahankan pemeriksaan setelah lock FG untuk request identik paralel. Tambahkan tes deterministik retry versus assignment. Pastikan hasilnya replay dengan satu movement dan satu efek saldo.

- id: F4
  severity: medium
  rule: FQ01, FF02; feature-plan task rule 3
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:36
  evidence: T12 mengubah form schema dan converter, tetapi hanya mencantumkan tes UI baru. Converter toIntegrationClientRequest pada integration-client-form.schema.ts:16–21 saat ini memilih field secara eksplisit dan membuang stock_outlet_slugs. Tes service T11 menerima DTO langsung, sehingga tidak membuktikan bahwa pilihan outlet melewati converter. Tes logic form yang tersedia belum masuk cakupan file T12.
  fix: Tambahkan integration-client.form.test.ts pada Files dan Verification T12. Wajibkan RED untuk converter yang mempertahankan seluruh stock_outlet_slugs, termasuk array kosong. Tambahkan tes submit edit yang mempertahankan outlet awal ketika admin hanya mengubah nama.

- id: F5
  severity: low
  rule: feature-plan — Depends
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:30
  evidence: T6 menguji posting paralel dengan client save yang menghapus outlet, tetapi hanya bergantung pada T3. Writer save beserta lock-nya baru dibuat oleh T4. Graf dependensi mengizinkan tes tersebut berjalan terhadap implementasi update lama.
  fix: Tambahkan T4 pada Depends T6. Tegaskan bahwa tes memanggil save produksi dan memeriksa hasil assignment setelah kedua transaksi selesai.

- id: F6
  severity: low
  rule: feature-plan — Verification; L029
  path: docs/plans/2026-10-26-pos-stock-documents-plan2.md:34
  evidence: T10 mencantumkan bun test src/test/integration/openapi.test.ts tanpa working directory. Dari root repository, path tersebut tidak ada. Perintah sebelumnya menggunakan --cwd, yang tidak mengubah working directory perintah berikutnya.
  fix: Gunakan bun run --cwd apps/api test src/test/integration/openapi.test.ts. Perintah ini juga memakai pengaturan serial, environment test, dan timeout paket.

Coverage: AGENTS.md, CLAUDE.md, product-context.md; kelima dokumen modul; seluruh plan 2 dan plan 1. Katalog backend beserta detail G/C, A/E, D, H, S, J, T, dan OWASP; katalog frontend; DESIGN.md; testing-policy; feature-plan; checklist review dan auth. Pemetaan diperiksa untuk BR4–6, BR9, BR11–12, BR17–18, AC10–18, serta AB4 dan AB9–12. Ownership, kontrak detail/list/options, dependensi, dan REQUIRED SKILL diperiksa.

Jalur kode yang dibuka: integration-client service/controller/route; stock-document service; stock-ledger; FG adjust; reject create/reverse; import bulk dan worker; outlet softDelete/clean; FG clean. Schema Prisma, kontrak client, frontend service/hooks/form/detail, serta tes terkait turut diperiksa.

- Idempotency: found — F3; replay dokumen diperiksa terhadap N4.
- Race conditions: found — F1, F2; urutan client, outlet, FG, dan balance diperiksa.
- N+1: found — F2; service frontend memakai satu panggilan per operasi.
- A01 Access control / API1 / API5 / API7: found — F1; permission options dan scope dokumen diperiksa.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi keamanan yang direncanakan.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi.
- A05 Injection: not found — SQL baru belum tersedia; tidak ada rencana SQL berbasis interpolasi string.
- A06 Insecure design / API6: found — F1–F3; seluruh abuse case plan 2 dipetakan.
- A07 Authentication / API2: not found — identitas user dan API key tetap terpisah.
- A08 Data integrity: found — F1–F3; constraint assignment dan perlindungan clean diperiksa.
- A09 Logging and alerting: not found — BR18 mencakup summary dan rollback; alerting tidak berubah.
- A10 Exceptional conditions: not found — pemetaan 404, 409, dan 422 tersedia.
- API3 Object properties: not found — actor berasal dari server; kontrak berada di shared.
- API4 Resource consumption: found — F2; batas 500 outlet dan take 100 diperiksa.
- API9 Inventory: not found — T10 dan T14 mencakup OpenAPI serta Postman.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal baru.

Limitations: Review statis pada bfe5ed61. Tidak ada file yang diubah. Tes, gate, dan browser tidak dijalankan. Implementasi plan 2 belum tersedia. CodeGraph tidak tersedia; penelusuran menggunakan rg dan pembacaan kode. Skenario konkurensi belum dibuktikan melalui eksekusi.
## Dispositions

- F1 (high): accepted. N2 now takes the outlet lock and reads the assignments in two statements; T3 adds a held-lock test where a save ends the assignment while the writer waits.
- F2 (medium): accepted in part. N5 fixes the transaction boundary: the guard runs inside the existing per-row transaction, before the FG lock, like the existing `QC_INCOMING` guard; no-op zero rows write nothing. T7 adds the held-lock save-versus-import test and the no-op zero row test. Rejected: the chunk transaction. It is a new import design with a lock order over all FG; the per-row guard is correct because the lock and the write share one transaction.
- F3 (medium): accepted. N10 sets the order outlet lock → replay check → 409 → FG lock → second replay check for FG adjust and reject; T7 adds the retry-versus-save test.
- F4 (medium): accepted. T12 lists `integration-client.form.test.ts` with a failing converter test first.
- F5 (low): accepted. T6 depends on T3 and T4; its race test uses the production save and checks the end state.
- F6 (low): accepted. T10 uses `bun run --cwd apps/api test …`.
