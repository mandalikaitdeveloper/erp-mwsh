# DESIGN review c5, round 6 (delta)

Reviewed commit: 12d5492984ac79c06749caf3dbd3f60c678c3fb1 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Dua temuan ronde 5 masih terbuka. T1 sheet sync masih merujuk prosedur worker untuk migrasi inline, dan QA `hand-off` masih mewarisi kewajiban laporan saat `QA report: n/a`.

Findings:

- id: F1
  severity: medium
  rule: C21
  path: .agents/skills/sheet-sync/SKILL.md:120
  evidence: Kedua T1 kini mencantumkan penerapan migrasi pada database uji dan `bun run test:migration`. T1 sheet sync masih merujuk semua migrasi ke `import-pipeline/references/plan-rows.md:10`, yang menetapkan dua fase worker. Flow §6.2 langkah 1 menetapkan dua fase untuk migrasi worker. Kalimat verifikasi baru juga disalin ke `file-upload/SKILL.md:106`.
  fix: Tetapkan prosedur worker dan inline di satu bagian rujukan bersama. Cantumkan kedua langkah verifikasi di sana. Ganti petunjuk duplikat pada kedua T1 dengan rujukan tersebut.

- id: F2
  severity: medium
  rule: C13
  path: .agents/skills/feature-plan/SKILL.md:133
  evidence: Aturan 0 kini melengkapi `self-review`, tetapi hanya menetapkan `Depends` untuk `hand-off`. `import-pipeline/references/cross-track-common.md:28` masih mengarahkan planner ke template. T19 di `feature-plan/templates/plan.md:55` tetap meminta file laporan dan QA sign-off.
  fix: Isi `Files` dengan `–` untuk `hand-off` saat `QA report: n/a`. Tetapkan `Verification` ke `branch-finish` dan end stop. Pertahankan dependensi pada QA `self-review`.

- id: F3
  severity: low
  rule: "-"
  path: .agents/skills/file-upload/SKILL.md:106
  evidence: Kalimat baru di kedua T1 menggabungkan dua tindakan berurutan, yaitu menerapkan migrasi dan menjalankan tes. Kalimat baru di `feature-plan/SKILL.md:132` juga menggabungkan tiga ketentuan untuk kolom berbeda. Writing standard menetapkan satu instruksi per kalimat.
  fix: Tulis tiap langkah migrasi sebagai kalimat perintah. Pisahkan ketentuan `Files`, `Depends`, dan `Verification` menjadi kalimat tersendiri.

Coverage: Dua hunk delta c5 dan perubahan owner `feature-plan` pada commit `12d5492984ac79c06749caf3dbd3f60c678c3fb1`. Pemeriksaan mencakup review ronde 4 dan 5, plan mini bagian Brief, Design, Decisions, dan Ledger, serta audit §B C1–C30. Rujukan yang diperiksa mencakup T1 impor, O4, D01, flow §6.2 dan §6.4, aturan dan template QA, serta Writing standard.

Limitations: `origin/main` tidak terjangkau untuk pemeriksaan posisi. Bukti lokal untuk review tersedia. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — `cross-track-common.md` → Contract lock now owns the migration path (worker: O4 two phases; inline: `backend-database` → Migration workflow; then apply to the track test database and run `bun run test:migration`; without one, record the inspected model). The `file-upload` and `sheet-sync` T1 rows point there.
F2: accepted — `feature-plan` rule 0 sets `Files` `–` for both kept QA rows, and the hand-off Verification is `branch-finish` and the end stop, with no QA sign-off.
F3: accepted — the new steps are one instruction per sentence in `cross-track-common.md` and `feature-plan` rule 0.
