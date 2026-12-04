# DESIGN review c5, round 5 (delta)

Reviewed commit: fa367975827df8b7ec9a51cb9636786ddb228ca9 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Dua temuan ronde 4 masih terbuka. Verifikasi migrasi inline belum lengkap di T1, dan rujukan QA masih mengarah ke template yang meminta bukti dari tugas yang dihapus.

Findings:

- id: F1
  severity: medium
  rule: C21
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: T1 kini membedakan migrasi worker dan inline. `orchestrator/SKILL.md:124` mempertahankan penerapan migrasi pada database uji dan `bun run test:migration`. Rujukan inline di `backend-database/SKILL.md:38` hanya memeriksa status migrasi database uji dan menyebut tes migrasi khusus untuk migrasi data dengan kontrak. Kewajiban pada verifikasi akhir di `AGENTS.md:341` tetap ada, tetapi verifikasi inline di T1 kehilangan kedua langkah tersebut. Bagian lain dari temuan ronde 4 juga masih terbuka. `sheet-sync/SKILL.md:120` masih mengarahkan semua migrasi ke T1 impor yang memakai dua fase worker.
  fix: Tetapkan verifikasi T1 untuk jalur worker dan inline dalam satu rujukan bersama. Pertahankan penerapan migrasi pada database uji dan `bun run test:migration` di kedua jalur. Gunakan rujukan itu dari `file-upload` dan `sheet-sync`.

- id: F2
  severity: medium
  rule: C13
  path: .agents/skills/import-pipeline/references/cross-track-common.md:31
  evidence: Bagian Plan rows tetap meminta planner menyalin baris `self-review` dan `hand-off` dari template. Aturan 0 di `feature-plan/SKILL.md:128` hanya menentukan baris yang dipertahankan saat `QA report: n/a`. Baris T18 di `feature-plan/templates/plan.md:54` masih bergantung pada tugas black box dan white box yang dihapus. Baris T19 masih meminta file laporan dan tanda tangan QA.
  fix: Tetapkan `Files`, `Verification`, dan `Depends` untuk kedua baris QA tanpa laporan di `feature-plan` → Task rules, aturan 0. Gunakan rujukan itu untuk kasus `QA report: n/a`.

Coverage: Dua file dalam delta c5 dan kedua disposisi ronde 4. Pemeriksaan mencakup `AGENTS.md`, Writing Standard, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Rujukan yang diperiksa mencakup T1 impor dan sheet sync, flow §6.2, O4, D01, verifikasi migrasi, aturan dan template `feature-plan`, serta ketentuan laporan QA. Kalimat baru dan kutipan ID diperiksa pada delta.

Limitations: `origin/main` tidak terjangkau untuk pemeriksaan posisi. Bukti lokal untuk review tersedia. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `file-upload` and `sheet-sync` T1: both migration paths end with the migration applied to the track test database and `bun run test:migration` (orchestrator O4).
F2: accepted — `feature-plan` Task rules rule 0 now sets the two QA rows kept with `QA report: n/a`: the self-review row has no Files, depends on the ARC records hand-off, and checks the n/a reason; the hand-off row depends on it. `cross-track-common.md` already points there.
