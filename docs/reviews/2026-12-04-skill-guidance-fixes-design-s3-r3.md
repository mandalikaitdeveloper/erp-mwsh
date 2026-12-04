# DESIGN review s3, round 3 (delta)

Reviewed commit: 180bee3074fdeae161ecf851e02f747402de494d · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rujukan QA ke T10, cakupan per AC, urutan CODE review, dan pemisahan petunjuk UI sudah sesuai. Delta masih menyisakan aturan migrasi yang bertentangan dan daftar file T8 yang melewatkan `data.md`.

Findings:

- id: F1
  severity: medium
  rule: D01 / L111 / feature-plan Task rule 2
  path: .agents/skills/import-pipeline/references/plan-rows.md:4
  evidence: T1 memasukkan migrasi saat skema Prisma berubah. `import-pipeline/SKILL.md:80` masih membatasi perubahan Prisma pada impor yang menulis tabel atau kolom baru. Penambahan indeks pada kolom yang sudah ada memenuhi kondisi T1 tetapi gagal memenuhi kondisi di SKILL.md. Instruksi untuk membuang migrasi saat skema Prisma tetap juga mengabaikan migrasi SQL seperti `CHECK` atau backfill pada `backend-dev-flow/references/rules/data.md:10`.
  fix: Selaraskan kedua bagian agar T1 mencakup semua perubahan yang memerlukan migrasi. Buang langkah migrasi hanya jika perubahan memang tidak memerlukan migrasi. Catat model yang diperiksa.

- id: F2
  severity: medium
  rule: feature-plan Task rules 5 / module-documentation
  path: .agents/skills/import-pipeline/references/plan-rows.md:16
  evidence: Daftar `Files` T8 kini memuat README tetapi melewatkan `data.md` saat T1 memuat migrasi. `module-documentation/SKILL.md:130` mewajibkan pembaruan `data.md` untuk migrasi Prisma. `feature-execute/SKILL.md:126` menghentikan pekerjaan di luar `Files`.
  fix: Tambahkan `docs/modules/<module>/data.md` ke T8 ketika T1 memuat migrasi Prisma.

- id: F3
  severity: low
  rule: flow §6.2 step 4
  path: .agents/skills/import-pipeline/references/plan-rows.md:9
  evidence: Urutan baru menetapkan `apps/api` untuk perintah migrasi. Langkah berikutnya memakai `cd packages/shared` tanpa menyebut kembali ke root. `docs/ai-development-flow.md:331` menetapkan root untuk gate kontrak, termasuk `check:parity` yang didefinisikan di `package.json:40`.
  fix: Sebutkan direktori kerja untuk setiap kelompok perintah. Jalankan gate kontrak dari root dan batasi perubahan direktori untuk tes shared.

- id: F4
  severity: low
  rule: feature-plan Task rule 0
  path: .agents/skills/import-pipeline/references/plan-rows.md:17
  evidence: T9 sudah menyediakan hand-off ARC ke QA. Baris 21 masih menyuruh menambahkan hand-off setiap kelompok dari template, sehingga instruksi salin menghasilkan dua hand-off untuk kelompok records. Template kanonis hanya memuat satu pada `.agents/skills/feature-plan/templates/plan.md:51`.
  fix: Nyatakan bahwa T9 sudah memenuhi hand-off untuk kelompok records. Tambahkan hanya baris administratif yang belum tercantum.

- id: F5
  severity: low
  rule: Writing standard §8
  path: .agents/skills/import-pipeline/references/plan-rows.md:4
  evidence: Kalimat baru menggabungkan dua instruksi. Planner harus membuang langkah migrasi dan mencatat model yang diperiksa. `docs/conventions/writing-standard.md:49` meminta satu instruksi per kalimat jika tindakannya tidak dilakukan bersamaan.
  fix: Pisahkan instruksi untuk langkah migrasi dan pencatatan model saat memperbaiki kondisi T1.

- id: F6
  severity: low
  rule: G7 / S15
  path: .agents/skills/export-csv/references/backend.md:144
  evidence: Delta mengizinkan satu limiter untuk CSV dan print. Kalimat pembuka masih meminta setiap rute baru memiliki “its own limiter”. Contoh `sales-analytics.route.ts:15` dan `:19`–`:20` memasang satu `limitReports` pada kedua rute.
  fix: Minta setiap rute laporan baru memasang limiter laporan modulnya.

Coverage: Lima file delta pada `180bee3074fdeae161ecf851e02f747402de494d`, enam disposisi putaran 2, catatan putaran 1, dan plan mini. Saya memeriksa rute laporan, limiter global, komponen UI dan wizard Recipe, sumber Prisma dan kontrak shared, skrip paket, template plan dan QA, serta aturan migrasi, records, dan hand-off. Saya menelusuri frasa terkait di `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Review statis dan baca saja. Tes dan gate tidak dijalankan sesuai instruksi. `origin/main` tidak terjangkau untuk pemeriksaan posisi. Commit dan bukti delta tersedia secara lokal.
## Dispositions

F1: accepted — `import-pipeline/SKILL.md` contract-lock step 1 and `references/plan-rows.md` T1 now share one condition: any Prisma schema change (table, column, index, constraint).
F2: accepted — `plan-rows.md` T8 lists `docs/modules/<module>/data.md` when T1 has a migration (`module-documentation`).
F3: accepted — T1 Verification names the working directory per command group: `apps/api`, `packages/shared`, then the repo root for the contract gates.
F4: accepted — the note under the table says T9 is the hand-off of the `ARC` records group; do not add a second one.
F5: accepted — the T1 intro is split: one sentence drops the migration part without a schema change, one records the inspected model.
F6: accepted — `export-csv/references/backend.md` asks for the module report limiter on every new report route; one limiter may cover CSV and print.
