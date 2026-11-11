# CODE review be r2 — forecast discontinue

- scope: fix diff of round 1 (`git diff 687df379..6e89e298`)
- Reviewed commit: `6e89e298`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only`
- Author: Claude Code worker (claude:opus)

## Reply

Verdict: REVISE  
Summary: [Certain] F1, F4, dan F5 tertangani. Namun batas maksimal 6 desimal dari N10 hanya ditegakkan oleh shared schema; CHECK database masih menerima kuantitas berskala 7–8 desimal, sehingga melanggar D13.

Findings:
- id: F6
  severity: medium
  rule: D13
  path: apps/api/prisma/migrations/20261111080000_forecast_discontinue/migration.sql:45
  evidence: CHECK membatasi nilai sampai 999.999.999, tetapi tidak membatasi skala. Tes migrasi bahkan menerima `0.00000001`, sedangkan N10 menetapkan maksimal 6 desimal. Invarian skala karena itu dapat dilanggar melalui penulisan langsung ke database.
  fix: Tambahkan kondisi CHECK yang menolak kuantitas dengan lebih dari 6 desimal, lalu sesuaikan tes migrasi agar membuktikan penolakan nilai berskala 7 atau 8 desimal.

Coverage: Membaca tiga catatan review, plan beserta N10 dan ledger, diff yang ditentukan, semua 12 file yang berubah, aturan D13/H06/H07/T04/T09, dan testing policy. F1 kini menghitung `equivalentFg` dengan presisi penuh dan membulatkannya hanya pada response. F4 memakai baris database nyata untuk melewati batas 50.000 serta memeriksa ekspor SELECTED 50.000 baris. F5 menamai metrik sebagai hitungan panggilan Prisma dan mencatat pemeriksaan D09 manual. Perubahan migration in-place aman sesuai fakta bahwa migration belum digabung atau didorong dan database track dibuat ulang.

Limitations: Tidak menjalankan tes sesuai instruksi. Tidak memeriksa baris di luar diff.
## Dispositions

- be r1 F1, F4, F5 and the backend side of fe r1 F1: confirmed closed.
- F6 (medium, D13): **accepted.** The orchestrator spec caused it (it allowed 8 decimals at the column). Fixed in `b4414561`: CHECK adds `quantity = round(quantity, 6)`; the migration test refuses 7 and 8 decimals. Lesson L116.
