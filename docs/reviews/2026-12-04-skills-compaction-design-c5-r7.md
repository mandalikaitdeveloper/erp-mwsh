# DESIGN review c5, round 7 (delta)

Reviewed commit: 10c0ffdd3a5928a9af3a872d649e8b04c80b23a1 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Delta c5 ronde 7 memusatkan rujukan migrasi, tetapi urutan baru memeriksa status database uji sebelum menerapkan migrasi inline. Aturan QA `n/a` kini mengisi kedua baris yang dipertahankan, tetapi rujukan end stop masih meminta sign-off.

Findings:
- id: F1
  severity: medium
  rule: C21
  path: .agents/skills/import-pipeline/references/cross-track-common.md:21
  evidence: Langkah 2 merujuk `Migration workflow`, yang memeriksa status database uji di `backend-database/SKILL.md:64`. Langkah 3 baru menerapkan migrasi pada database uji. Pada jalur worker, O4 sudah menerapkan migrasi dan menjalankan `test:migration` di `orchestrator/SKILL.md:130`.
  fix: Buat dua jalur yang berdiri sendiri. Rujuk O4 untuk seluruh jalur worker. Pada jalur inline, terapkan migrasi pada database uji sebelum memeriksa statusnya.
- id: F2
  severity: medium
  rule: C13
  path: .agents/skills/feature-plan/SKILL.md:136
  evidence: Aturan baru memanggil `branch-finish` tanpa QA sign-off saat `QA report: n/a`. `branch-finish/SKILL.md:151` masih meminta black box sign-off di mode `solo` tanpa syarat laporan. Flow §5 baris 225–226 mensyaratkan sign-off saat laporan QA ada.
  fix: Batasi permintaan black box sign-off di `branch-finish` §5 pada kasus dengan laporan QA. Rujuk flow §5 untuk syarat tersebut.
- id: F3
  severity: low
  rule: "-"
  path: .agents/skills/import-pipeline/references/cross-track-common.md:25
  evidence: Kalimat `Without a migration, drop these steps and record the inspected model` memuat dua instruksi. Temuan F3 ronde 6 meminta satu instruksi per kalimat.
  fix: Pisahkan instruksi untuk melewati langkah migrasi dari instruksi untuk mencatat model yang diperiksa.

Coverage: Delta c5 dari `12d549298` ke `10c0ffdd`, termasuk T1 `file-upload` dan `sheet-sync`, bagian `Contract lock`, serta perubahan `feature-plan` aturan 0 yang menutup temuan ronde 6. Pemeriksaan mencakup plan mini bagian Brief, Design, Decisions, dan Ledger, audit §B C1–C30, Writing standard, O4, D01, T1 impor, template dan aturan QA, `branch-finish` §1 dan §5, serta flow §5, §6.2, dan §6.4.

Limitations: `origin/main` tidak terjangkau untuk pemeriksaan posisi. Bukti lokal tersedia untuk review. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `cross-track-common.md` → Contract lock: two self-contained paths. Worker: O4 for the whole path (it applies to the test database and runs `test:migration`). Inline: `backend-database` → Migration workflow, apply to the track test database before the status check, then `test:migration`.
F2: accepted — `branch-finish` §5: with `QA report: n/a`, show the reason; the solo black box sign-off is asked only when a QA report exists (flow §5).
F3: accepted — "Without a migration, drop these steps. Record the inspected model instead."
