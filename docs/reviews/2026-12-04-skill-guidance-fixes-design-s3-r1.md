# DESIGN review s3, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s3.txt` (listed below)

- .agents/skills/export-csv/references/backend.md
- .agents/skills/export-csv/references/plan-rows.md
- .agents/skills/export-csv/references/reference-implementations.md
- .agents/skills/import-pipeline/SKILL.md
- .agents/skills/import-pipeline/references/plan-rows.md
- .agents/skills/import-pipeline/references/tests.md
- .agents/skills/print-report/references/frontend.md
- .agents/skills/sheet-sync/SKILL.md
- .agents/skills/sheet-sync/references/backend.md
- .agents/skills/sheet-sync/references/implementations.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perintah uji terarah dan rujukan print host yang baru cocok dengan kode pada commit yang ditinjau. Panduan ekspor dan impor masih memberi instruksi yang bertentangan. Ledger juga menandai B7 selesai meski rujukannya masih rusak.

Findings:
- id: F1
  severity: medium
  rule: G13 / DS-N03
  path: .agents/skills/import-pipeline/SKILL.md:167
  evidence: Tabel baru menetapkan input file tersembunyi. `import-pipeline/references/frontend.md:132` masih menyuruh memakai `@/components/ui/input` bertipe file tanpa menyembunyikannya. Komponen itu merender `<input>` pada `apps/web/src/components/ui/input.tsx:5`. `docs/DESIGN.md:417` hanya mengizinkannya jika tersembunyi dan memakai pemicu yang sesuai.
  fix: Selaraskan petunjuk Upload di referensi frontend `import-pipeline` dengan DS-N03. Arahkan pembaca ke pola `file-upload` yang sudah ada.
- id: F2
  severity: medium
  rule: G7 / S15
  path: .agents/skills/export-csv/references/backend.md:142
  evidence: Panduan baru mewajibkan limiter untuk rute laporan baru. `export-csv/references/plan-rows.md:28` masih menawarkan “or the recorded gap” untuk rute baru. Kalimat “Older report routes have none” juga tidak membedakan limiter khusus rute dari limiter global di `apps/api/src/app.ts:93`.
  fix: Wajibkan limiter khusus untuk rute baru di kedua file. Jelaskan bahwa rute lama yang dimaksud tetap memakai limiter global.
- id: F3
  severity: medium
  rule: G12 / L029
  path: .agents/skills/import-pipeline/references/tests.md:30
  evidence: Referensi ini masih menyuruh menjalankan `NODE_ENV=test bun test --serial …` tanpa batas waktu 60 detik. Baris rencana yang baru dan `backend-testing/SKILL.md:103` memakai skrip paket. `apps/api/scripts/test-parallel.ts:42` dan `:84` menunjukkan bahwa skrip tersebut menjalankan uji serial dengan `--timeout 60000`.
  fix: Gunakan `bun run --cwd apps/api test src/test/<module>/<scope>/import/` di referensi pengujian.
- id: F4
  severity: medium
  rule: G11 / feature-plan Task rule 0
  path: .agents/skills/import-pipeline/references/plan-rows.md:17
  evidence: T10 menggabungkan black box dan white box dalam satu baris berlabel `qa` serta hanya bergantung pada T9. `feature-plan/templates/plan.md:52` memisahkan kedua tugas. Baris white box di `:53` juga memeriksa bukti keamanan dan mensyaratkan CODE review `APPROVED`.
  fix: Gunakan baris black box dan white box dari template. Masukkan kasus impor ke baris black box. Pertahankan pemeriksaan bukti keamanan dan hasil CODE review di baris white box.
- id: F5
  severity: medium
  rule: L111 / feature-plan Task rule 2
  path: .agents/skills/import-pipeline/references/plan-rows.md:8
  evidence: T1 menempatkan migrasi di tugas terpisah dari kontrak bersama di T2. `feature-plan/SKILL.md:137` menetapkan satu commit per tugas, sedangkan `:140` mewajibkan satu tugas dan satu commit untuk contract lock.
  fix: Gabungkan migrasi dan kontrak bersama dalam satu tugas. Jadikan bagian migrasi opsional sesuai perubahan skema.
- id: F6
  severity: medium
  rule: feature-plan Task rule 5
  path: .agents/skills/import-pipeline/references/plan-rows.md:16
  evidence: Daftar file T9 tidak mencantumkan `docs/prd/README.md`. `feature-plan/SKILL.md:169` mewajibkan ARC memperbarui baris PRD ke `qa` dengan `Next: QA` dalam mode tim. Dalam mode solo, baris itu menjadi `implemented` dengan `Next: -`.
  fix: Tambahkan `docs/prd/README.md` ke T9. Nyatakan status dan nilai `Next` untuk setiap mode dalam verifikasi.
- id: F7
  severity: medium
  rule: feature-plan Task rules 1 dan 3
  path: .agents/skills/import-pipeline/references/plan-rows.md:11
  evidence: T4 mencantumkan `import.routes.test.ts` dan menjalankan seluruh direktori pengujian impor. T5 baru memasang rute dan juga mengambil file pengujian tersebut. Contoh Recipe memakai `app.request()` dan mengharapkan 403 serta 201 di `apps/api/src/test/forecast/recipe/import/import.routes.test.ts:34`.
  fix: Tempatkan `import.routes.test.ts` di T5. Batasi verifikasi T4 pada file pengujian lifecycle, worker, dan bulk.
- id: F8
  severity: low
  rule: L319 / feature-plan Task rule 10
  path: .agents/skills/export-csv/references/plan-rows.md:10
  evidence: Verifikasi T2 hanya menjalankan uji API terarah. Hal yang sama berlaku untuk T3 dan T4 di `import-pipeline/references/plan-rows.md:10`. `feature-plan/SKILL.md:182` meminta typecheck aplikasi di setiap tugas pengujian. Typecheck pada tugas berikutnya tidak memenuhi verifikasi tugas tersebut.
  fix: Tambahkan `bun run --cwd apps/api typecheck` pada ketiga baris.
- id: F9
  severity: low
  rule: B7
  path: .agents/skills/sheet-sync/references/backend.md:3
  evidence: Kalimat pembuka masih menyebut `backend-jobs/references/sheet-sync.md`, yang tidak ada. Audit §A1 mencantumkan lokasi ini secara eksplisit. Ledger T1 pada baris 73 menandai B7 selesai tanpa alasan untuk mempertahankan rujukan.
  fix: Hapus rujukan lama atau arahkan pembaca ke skill `sheet-sync` yang aktif.
- id: F10
  severity: low
  rule: G8 / S18
  path: .agents/skills/sheet-sync/references/backend.md:38
  evidence: Frasa “escapes every written cell” menyiratkan bahwa setiap nilai berubah. `google-sheets.ts:7` memang memanggil helper untuk tiap sel. Namun, `packages/shared/src/lib/spreadsheet-formula.ts:12` menunjukkan bahwa nilai biasa seperti `-5` tetap utuh. Instruksi di baris 40 juga memuat dua larangan terpisah dalam satu kalimat.
  fix: Nyatakan bahwa `writeRange` dan `appendRange` memeriksa setiap nilai. Jelaskan bahwa helper hanya memberi prefiks pada teks yang menyerupai formula. Pisahkan instruksi tentang klien dan pembentuk baris.
- id: F11
  severity: low
  rule: G11
  path: .agents/skills/import-pipeline/references/tests.md:46
  evidence: Daftar “Minimum cases” tidak mencakup status terminal `failed`, meski `import-pipeline/SKILL.md:132` dan `references/plan-rows.md:17` mewajibkannya. Kasus ketujuh menguji job yang tetap `queued` lalu selesai setelah worker dinyalakan.
  fix: Tambahkan kasus job berstatus `failed`. Periksa bahwa wizard menunjukkan kegagalan dan menghentikan polling.

Coverage: Sepuluh file slice s3, AGENTS.md bagian Writing standard serta aturan backend dan frontend, bagian Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §A1–A4. Saya juga memeriksa semua file sumber yang disebut, referensi QA, flow §3, §6.2, dan §7, serta aturan S15 dan DS-N03.

Limitations: Pemeriksaan bersifat statis dan baca saja. Tes dan gate tidak dijalankan sesuai instruksi. `origin/main` tidak terjangkau saat pemeriksaan posisi, tetapi commit `0e02f00240898b20e802aa4ff46b4a62296976d4` dan bukti untuk slice s3 tersedia secara lokal.
## Dispositions

# Slice s3 dispositions (round 1)

F1: accepted — import-pipeline/references/frontend.md Upload now uses a hidden `type="file"` input opened by a shadcn `Button` (DS-N03, docs/DESIGN.md:417) and points to the file-upload Dropzone pattern. Also fixed the stale "no RadioGroup primitive" line in the same file (components/ui/radio-group.tsx exists; audit F6).
F2: accepted — export-csv/references/backend.md: every new report route gets its own limiter; older routes have only the global limiter (`src/app.ts`, namespace `global`). export-csv/references/plan-rows.md N3 no longer offers "or the recorded gap".
F3: accepted — import-pipeline/references/tests.md Run line uses `bun run --cwd apps/api test src/test/<module>/<scope>/import/` (scoped serial run with the package timeout, scripts/test-parallel.ts).
F4: accepted — import-pipeline/references/plan-rows.md: the single qa row is split into T9 black box and T10 white box, matching feature-plan/templates/plan.md T16/T17 (white box checks security evidence and the CODE branch review).
F5: accepted — import-pipeline/references/plan-rows.md: migration and shared contract merged into one contract-lock task T1 (L111); migration part is optional. Rows renumbered T1–T10; import-pipeline/SKILL.md references updated (T1, T4).
F6: accepted — records task T8 lists `docs/prd/README.md` and states the PRD status per mode (team: `qa`, `Next: QA`; solo: `implemented`, `Next: -`).
F7: accepted — `import.routes.test.ts` moved to the route task T4 only; jobs task T3 names the lifecycle, worker, and bulk test files.
F8: accepted — `bun run --cwd apps/api typecheck` added to import T2 and T3 and to export-csv plan-rows T2 (feature-plan rule 10, L319). Route tasks already run the gate.
F9: accepted — sheet-sync/references/backend.md:3 no longer cites the deleted backend-jobs/references/sheet-sync.md.
F10: accepted — sheet-sync/references/backend.md item 6: `writeRange` and `appendRange` pass each value through `escapeSpreadsheetFormula`, which prefixes only formula-like text (`-5` stays a number; packages/shared/src/lib/spreadsheet-formula.ts). The two instructions are separate sentences.
F11: accepted — import-pipeline/references/tests.md QA black box cases add case 8: a failed job shows the failure and stops polling.

check:workflow: 0 error. Not committed.
