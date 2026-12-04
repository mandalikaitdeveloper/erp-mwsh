# DESIGN review c5, round 4 (delta)

Reviewed commit: 06bfcea923eccd8c351bbd83d38de6b89dfe56c8 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rujukan migrasi inline masih mengarah ke prosedur worker. Baris QA yang dipakai saat `QA report: n/a` masih meminta bukti dari tugas yang dihapus.

Findings:
- id: F1
  severity: medium
  rule: C21
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: T1 merujuk semua migrasi ke `import-pipeline/references/plan-rows.md:10`, yang selalu menetapkan dua fase O4. Kalimat berikutnya mengarahkan migrasi inline ke `backend-database`. Kedua rujukan berlaku sekaligus, padahal flow §6.2 langkah 1 menetapkan dua fase untuk migrasi worker. Masalah yang sama ada di `.agents/skills/sheet-sync/SKILL.md:120`.
  fix: Tetapkan prosedur worker dan inline dalam satu bagian rujukan bersama. Sebutkan verifikasi yang berlaku untuk tiap jalur, termasuk penerapan migrasi pada database uji dan `bun run test:migration`.

- id: F2
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:33
  evidence: Petunjuk baru mengecualikan baris black box dan white box, tetapi tetap mengarahkan planner untuk menyalin baris `self-review` dan `hand-off`. `feature-plan/templates/plan.md:54` masih mewajibkan bukti black box per AC dan white box per BR. `feature-plan/SKILL.md:129` hanya menentukan baris yang tersisa saat `QA report: n/a`.
  fix: Tetapkan `Verification` dan `Depends` kedua baris QA tanpa laporan di `feature-plan` → Task rules, aturan 0. Rujuk aturan itu dari bagian `Plan rows`.

Coverage: Tiga file dalam delta c5 pada `06bfcea923eccd8c351bbd83d38de6b89dfe56c8` dan seluruh disposisi putaran 3. Pemeriksaan mencakup `AGENTS.md` dan Writing standard, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Rujukan yang diperiksa mencakup T1 impor, flow §6.2, `orchestrator` O4, alur migrasi D01, aturan dan template `feature-plan`, serta ketentuan laporan QA.

Limitations: `origin/main` tidak terjangkau untuk pemeriksaan posisi. Bukti lokal untuk delta tersedia. Tidak ada tes atau gate yang dijalankan.

## Dispositions

F1: accepted — `file-upload/SKILL.md` T1 no longer points to the import T1 steps. It names one path per case: a worker-owned migration follows `orchestrator` O4 (two phases); an inline one follows `backend-database` → Migration workflow (D01).
F2: accepted — `cross-track-common.md` Plan rows no longer restates the QA rows for `QA report: n/a`; it points to `feature-plan` → Task rules, rule 0, and keeps only "do not copy the black box and white box rows".
