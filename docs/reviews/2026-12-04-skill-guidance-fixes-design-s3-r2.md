# DESIGN review s3, round 2 (delta)

Reviewed commit: d3037ba247839c78b5e010c8337750a818744605 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] T1 sudah menyatukan contract lock, tetapi masih mengabaikan migrasi untuk perubahan pada tabel yang ada. Tugas QA sudah dipisah, tetapi barisnya belum mempertahankan cakupan per AC dan dependensi hand-off.

Findings:
- id: F1
  severity: medium
  rule: L111 / feature-plan Task rule 2
  path: .agents/skills/import-pipeline/references/plan-rows.md:9
  evidence: T1 membatasi migrasi ke “only for new tables”. Penambahan kolom pada tabel yang ada tetap memerlukan migrasi menurut `import-pipeline/SKILL.md:80`. T1 hanya mencantumkan `migrate status`, sedangkan `docs/ai-development-flow.md:315` dan `:331` mewajibkan penerapan migrasi, `prisma generate`, dan pemeriksaan parity. Template kanonis juga mencantumkan `test:migration` pada `.agents/skills/feature-plan/templates/plan.md:40`.
  fix: Pertahankan satu commit contract lock. Sertakan migrasi setiap kali skema Prisma berubah. Gunakan langkah verifikasi dari template kanonis.

- id: F2
  severity: medium
  rule: G11 / feature-plan Task rule 0
  path: .agents/skills/import-pipeline/references/plan-rows.md:17
  evidence: Verifikasi T9 hanya menyebut delapan kasus minimum impor. `docs/qa/README.md:23` mewajibkan cakupan setiap AC. AC tentang batas ukuran unggahan, misalnya, bisa terlewat meski semua kasus dalam daftar lulus.
  fix: Wajibkan kasus black box untuk setiap AC. Pertahankan daftar kasus impor sebagai cakupan minimum.

- id: F3
  severity: medium
  rule: feature-plan Task rule 0
  path: .agents/skills/import-pipeline/references/plan-rows.md:18
  evidence: T9 dan T10 bergantung langsung pada T8. Template kanonis di `.agents/skills/feature-plan/templates/plan.md:50`–`:53` menempatkan hand-off ARC sebelum kedua tugas QA. `docs/team.md:300` juga menempatkan CODE review sebelum laporan QA.
  fix: Buat kedua tugas QA bergantung pada hand-off setelah T8. Jalankan tugas laporan QA setelah CODE review cabang mendapat `APPROVED`.

- id: F4
  severity: low
  rule: G7 / S15
  path: .agents/skills/export-csv/references/backend.md:144
  evidence: “Older report routes have only the global limiter” masih terlalu luas. Laporan Discontinue material memiliki limiter khusus sejak `ad045eec5`, sebelum contoh Sales Analytics. Contoh Sales Analytics juga memakai satu `limitReports` untuk CSV dan print di `sales-analytics.route.ts:19`–`:20`.
  fix: Nyatakan bahwa rute lama tanpa limiter khusus memakai limiter global. Minta setiap endpoint baru memasang limiter laporan modulnya.

- id: F5
  severity: low
  rule: feature-plan Task rule 5
  path: .agents/skills/import-pipeline/references/plan-rows.md:16
  evidence: T8 meminta status dokumen modul menjadi `implemented`, tetapi daftar `Files` melewatkan `docs/modules/<module>/README.md`. Template README modul menetapkan field `Status` pada `.agents/skills/module-documentation/templates/README.md:3`.
  fix: Tambahkan README modul ke daftar `Files` T8.

- id: F6
  severity: low
  rule: Writing standard §7
  path: .agents/skills/import-pipeline/references/frontend.md:135
  evidence: Kalimat Preview melampaui batas 25 kata setelah opsi `RadioGroup` ditambahkan.
  fix: Pisahkan pilihan mode dari petunjuk untuk menampilkan jumlah dan baris bermasalah.

Coverage: Tujuh file dalam delta s3 pada `d3037ba247839c78b5e010c8337750a818744605`, seluruh 11 disposisi ronde 1, plan mini, audit §A, dan Writing standard. Saya memeriksa rute laporan, runner API, wizard dan worker impor Recipe, komponen upload, helper Sheets, serta aturan contract lock dan QA. Semua disposisi ronde 1 berstatus diterima.

Limitations: Pemeriksaan statis dan baca saja. Tes dan gate tidak dijalankan sesuai instruksi. `origin/main` tidak terjangkau saat pemeriksaan posisi, tetapi commit dan bukti untuk delta tersedia secara lokal.
## Dispositions

F1: accepted — `import-pipeline/references/plan-rows.md` T1 now copies the canonical contract-lock row of `feature-plan/templates/plan.md` T4: migration files "only when the Prisma schema changes", the two-phase migration, `migrate deploy` on dev and test, `migrate status`, `prisma generate`, `test:migration`, shared gate, `check:parity`, and the app typecheck. The intro now says to drop the migration only when the schema does not change and to record the inspected model (flow §6.2 step 1).
F2: accepted — T10 (black box) Verification is the template text "one BB case per AC, with negative, boundary, and permission cases"; the import cases of `references/tests.md` are the minimum.
F3: accepted — added T9 (ARC hand-off, as template T15) after T8. The QA rows are now T10 and T11 and depend on T9. T9 states that the QA rows run after the CODE branch review is APPROVED (flow §7). References to "plan row T9" in `import-pipeline/SKILL.md` and `references/tests.md` now say T10.
F4: accepted — `export-csv/references/backend.md` Rate limit: one limiter can cover the CSV and print routes of one module; an older report route without its own limiter has only the global limiter of `src/app.ts`.
F5: accepted — T8 Files now lists `docs/modules/<module>/README.md`.
F6: accepted — `import-pipeline/references/frontend.md` splits Preview (counts, error rows) and Mode choice into two bullets with short sentences.
