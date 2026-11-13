# PLAN review, round 1

Reviewed commit: 9b4de4fa
Reviewer: Claude CLI 2.1.311, opus, effort high

Verdict: REVISE

Summary: **[Certain]** Ada satu temuan medium yang masih terbuka: Verification tidak menyebut langkah untuk menerapkan migration baru ke test database milik worktree ini. Akibatnya bukti A1, A4, dan A6 bisa tidak valid, atau test database bersama `flamboyan_test` ikut berubah. Bagian lain sudah sesuai: arah desain benar, migration tidak mengubah data, daftar writer lengkap, dan regresi upsert tanpa currency sudah tertutup oleh A2.

Findings:
- id: F1
  severity: medium
  rule: flow §6.4, T05, T06, D13
  path: docs/plans/2026-11-13-supplier-currency-guard.md:55
  evidence: Verification T1 hanya berisi "`test:migration`; regenerate Prisma; `typecheck`; `bun run --cwd apps/api test`". Tidak ada `migrate deploy` ke test database. `apps/api/package.json:29` (`test:setup`) selalu memigrasi `flamboyan_test`. Database itu dipakai main checkout (`docs/ai-development-flow.md:273-274`). Ada dua skenario masalah. (1) Migration baru tidak diterapkan, sehingga trigger masih ada di test database. Fixture raw SQL yang tidak mengirim currency tetap lulus, jadi A6 tampak hijau padahal belum terbukti. Tes A1 dan A4 pada database yang sudah dimigrasi penuh juga gagal karena alasan yang salah. (2) Executor memakai `test:setup`. Trigger lalu hilang dari `flamboyan_test`. Tes historis di main checkout (`supplier-material-currency.migration.test.ts:107-142`, `:160-173`) dan fixture yang tidak mengirim currency menjadi gagal untuk sesi lain.
  fix: Tambahkan urutan eksplisit di Verification T1. (a) Jalankan tes A1–A4 sebagai RED pada test database worktree yang masih punya trigger. (b) Tulis migration. (c) Jalankan `env DATABASE_URL=<test DB worktree> bunx prisma migrate deploy` dari `apps/api`, lalu `migrate status` pada database yang sama. (d) Lanjutkan ke GREEN. Larang `test:setup` di plan. Sebutkan nama test database worktree, misalnya `flamboyan_test_<x>`, sebagai syarat sebelum `Environment per track` diisi. Tetapkan juga apakah development database worktree ikut dimigrasi.
- id: F2
  severity: low
  rule: D13, L085, L067
  path: docs/plans/2026-11-13-supplier-currency-guard.md:55
  evidence: Plan tidak menjelaskan cara membuat migration. `migrate dev` menolak sesi non-interaktif (L085), dan `DROP TRIGGER` tidak dihasilkan oleh Prisma diff. Plan juga tidak meminta `prisma validate`, `migrate diff` yang harus kosong setelah `@default(dbgenerated())` dihapus, atau `migrate status` (`.agents/skills/backend-database/SKILL.md:49`, `:70`). Perintah `typecheck` tidak memakai `NODE_OPTIONS=--max-old-space-size=8192` (L067).
  fix: Tulis bahwa `migration.sql` ditulis manual. Tambahkan perintah `env DATABASE_URL=<dev DB worktree> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, dengan hasil yang diharapkan kosong, ditambah `prisma validate`. Pakai opsi heap pada `typecheck`.
- id: F3
  severity: low
  rule: T04
  path: docs/plans/2026-11-13-supplier-currency-guard.md:55
  evidence: Plan menulis "`bun run --cwd apps/api test` for A5–A6". Namun A5 adalah tes migration historis. Script `test` mengecualikan `**/migration/**` (`apps/api/package.json:27`), dan plan sendiri menyebut hal ini di baris 61. Untuk A6, `typecheck` yang lulus tidak membuktikan bahwa input Prisma mewajibkan `currency`.
  fix: Petakan A5 ke `test:migration`. Untuk A6, catat error typecheck dari fixture yang belum diperbaiki sebagai bukti RED. Pilihan lain: tambahkan satu assertion tipe `// @ts-expect-error` pada `prisma.supplierMaterial.create` tanpa `currency`.
- id: F4
  severity: low
  rule: T04
  path: apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts:47
  evidence: Tes ini menjalankan `prisma/seed.ts` pada `_test` DB (baris 13-29). Ini satu-satunya bukti otomatis untuk seed di A6. Namun snapshot `supplierLinks` tidak memuat `currency`, dan tes ini tidak tercantum di plan. Jika seed memakai hard-code `IDR` dan bukan currency supplier, tes tetap lulus. Hal ini bertentangan dengan plan baris 19: "Preserve its previous supplier-default meaning".
  fix: Sebutkan tes ini di inventory dan di Verification A6. Tambahkan `currency` ke snapshot dan bandingkan dengan currency supplier.
- id: F5
  severity: low
  rule: D13 (migration safety)
  path: docs/plans/2026-11-13-supplier-currency-guard.md:20
  evidence: **[Likely]** `DROP TRIGGER` mengambil lock `ACCESS EXCLUSIVE` pada `supplier_materials`. Plan baris 24 mengizinkan instance yang sudah mengirim currency tetap berjalan saat deploy. Satu transaksi panjang, misalnya import RM, membuat `DROP TRIGGER` menunggu, lalu semua read link ikut antre. Plan dan README Rollout tidak menyebut risiko ini.
  fix: Tambahkan `SET lock_timeout` di awal migration. Pilihan lain: tulis catatan Rollout bahwa deploy dilakukan saat tidak ada import atau sheet sync yang berjalan. Pemilihan teknik deploy tetap milik user.
- id: F6
  severity: low
  rule: discovery.md §1, §5
  path: docs/plans/2026-11-13-supplier-currency-guard.md:35
  evidence: Klaim "import bulk SQL and PO supplier sync must remain compatible" tidak punya `path:line`. Klaim di baris 36 menyebut index CodeGraph tidak ada, tetapi tidak menyebut bahwa `codegraph init` ditolak (`docs/conventions/discovery.md:65`, `:68-69`). Klaim di baris 101 ("raw table references") juga tidak lengkap. Beberapa file merujuk tabel ini tetapi tidak masuk inventory: `rm-forecast.run.shared.ts`, `rm-forecast.read.shared.ts`, `rm-forecast.db.shared.ts`, `discontinue.read.shared.ts`, `test/setup.ts`, `supplier-category-lock.test.ts`, `sheet.service*.test.ts`, `rm.service.sheet-hook.test.ts`, `builder.*.test.ts`, `paired-rm.service.test.ts`, dan `rm-forecast.read.shared.test.ts`. Saya sudah memeriksa semuanya: hanya read atau delete, jadi tidak ada writer yang terlewat.
  fix: Tambahkan `bulk.upsert.ts:324-336` (subquery currency supplier) dan `rm-write.shared.ts:134-147`. Ubah kalimat di baris 101 menjadi "writers", atau lengkapi daftarnya. Catat alasan `codegraph init` tidak dijalankan.
- id: F7
  severity: low
  rule: D13 (docs current)
  path: apps/api/prisma/schema.prisma:1399
  evidence: Komentar "NOT NULL without a database default: a trigger fills a missing value from the supplier" menjadi salah setelah T1. Plan hanya menyebut penghapusan `@default(dbgenerated())`. Baris `Plans:` di README modul (`README.md:6`) juga belum ditugaskan untuk menautkan plan baru.
  fix: Tambahkan ke T1: ganti komentar di `schema.prisma`. Tambahkan ke T2: tautkan plan baru di header README.
- id: F8
  severity: low
  rule: flow §2.0
  path: docs/plans/2026-11-13-supplier-currency-guard.md:6
  evidence: Menurut `docs/ai-development-flow.md:68`, `chore` adalah "Dependency, toolchain, config, CI, or script change". Perubahan ini adalah migration dan perubahan integritas data. Aturan "branch prefix wins" (baris 73) tetap berlaku, dan plan sudah memakai tier Standard dengan reviewer, jadi dampaknya kecil.
  fix: Tambahkan satu kalimat di Change brief: job tetap `chore` karena prefix branch, dan tier naik ke Standard karena ada trigger Prisma migration.

Coverage:
- Plan dibaca lengkap (baris 1-175): Change brief, Design note, Codebase findings, A1–A7, Tasks, Ownership, Execution Context, Gates, inventory, dan Ledger.
- Aturan dan konteks: `AGENTS.md`, `CLAUDE.md`, `.agents/prompt-review.md`, `docs/ai-development-flow.md` §2.0, tier, dan §6.4, `feature-execute` §2, `backend-database` SKILL.md baris 40-99, serta `docs/conventions/discovery.md` §1.
- Dokumen modul: `README.md` (D01, AC13, Rollout, SOP decisions) dan `data.md`.
- Kode dan database: migration asli; `SupplierMaterial` di `schema.prisma:1392-1416` dan relasi `:709`, `:858`; writer seed di `seed.ts:212-260`; `extract-production.ts` (read-only); seluruh tes migration historis; `apps/api/package.json`; `tsconfig.json` (tanpa `include`, jadi tes dan seed ikut di-typecheck); `bulk.upsert.ts:300-343`; `rm-write.shared.ts`; temuan keamanan F1 di `2026-11-11-rm-supplier-currency-contract-security.md`.
- Inventory: saya membandingkannya dengan Grep untuk `supplierMaterial.(create|createMany|upsert)`, nested `supplier_materials: {`, dan `INSERT INTO supplier_materials` (tidak peka huruf besar) di `apps/api` dan `scripts/`. Hasilnya, semua writer tercakup.
- Regresi upsert tanpa currency: A2 benar. **[Likely]** PostgreSQL memeriksa `NOT NULL` sebelum memeriksa konflik `ON CONFLICT`, jadi upsert tanpa currency gagal dengan 23502 dan baris yang ada tidak berubah.
- Isolasi tes historis: `restorePreMigrationTable` memakai `IF EXISTS`, dan migration asli memakai `CREATE FUNCTION` tanpa `OR REPLACE`. Jadi menerapkan ulang migration asli di dalam rollback tetap aman setelah guard diterapkan.
- Ownership: satu owner per file, T2 bergantung pada T1, dan migration asli dilarang diubah.
- Execution mode masih `PENDING`, sesuai instruksi.
- Integritas: idempotency n/a (master data, bukan posting). Race condition: tidak ada check-then-act baru, karena guard ada di constraint database. N+1: tidak ada query baru.

Limitations:
- Saya tidak menjalankan tes, gate, `git`, atau Prisma, sesuai instruksi read-only. Urutan pemeriksaan `NOT NULL` versus `ON CONFLICT` dan jenis lock `DROP TRIGGER` berasal dari pengetahuan PostgreSQL, bukan dari tes. Keduanya berlabel **[Likely]**.
- Saya tidak membaca `flow.md`, `api.md`, dan `ui.md` modul. Grep tidak menemukan rujukan trigger atau AC13 di ketiga file itu.
- Saya tidak dapat memverifikasi konfirmasi rollout di setiap deployment. Saya menerima pernyataan user di plan baris 12.


## Author dispositions

- F1–F5, F7–F8: accepted. Updated deployment order, seed coverage, migration checks, lock timeout, comments, and job explanation.
- F6: accepted for precise writer references and inventory wording. Index creation was unavailable under MCP instructions; it was not attempted or denied.
