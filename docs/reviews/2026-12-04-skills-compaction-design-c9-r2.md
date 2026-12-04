# DESIGN review c9, round 2 (delta)

Reviewed commit: ae2a8a740eb151cce0ae3f8265bdab60a6f3e8f0 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Indeks L135 masih meminta parity ketat sebelum merge, dan ringkasan L115 mengabaikan pembagian tugas dalam mode tim. Rujukan Fast yang baru juga kehilangan pengecualian pemeriksaan untuk pekerjaan `chore` dengan reviewer.

Findings:

- id: F1
  severity: medium
  rule: L135
  path: docs/lessons/README.md:165
  evidence: Baris dengan rujukan baru masih meminta `check-parity --strict` pada tugas `fe`. `plan-checks.md:24–25` menetapkan `bun run check:parity` untuk tugas itu. `orchestrator` O7 menjalankan mode ketat setelah merge.
  fix: Pertahankan aturan penamaan folder. Arahkan pembaca ke pemilik prosedur parity untuk kedua tahap.

- id: F2
  severity: medium
  rule: L115
  path: docs/lessons/README.md:145
  evidence: Ringkasan pada baris dengan rujukan baru selalu menempatkan perbaikan caller web dalam tugas kontrak. Tujuannya, `plan-checks.md:20`, membatasi langkah itu pada mode solo. Dalam mode tim, flow §6.2 langkah 4 menempatkan perbaikan pada tugas pertama track pemilik.
  fix: Selaraskan ringkasan dengan pembagian tugas per mode di file pemilik.

- id: F3
  severity: medium
  rule: W1
  path: docs/ai-development-flow.md:128
  evidence: Kalimat lama mempertahankan pemeriksaan gate dan ledger untuk pekerjaan Fast dengan reviewer. Rujukan barunya hanya mempertahankan catatan review untuk `docs` di `branch-finish/SKILL.md:29–32`. Flow §2.0 aturan 6 juga mewajibkan reviewer untuk `chore` yang mengubah jalur tertentu.
  fix: Perluas pengecualian di `branch-finish` §1 agar mencakup pekerjaan Fast dengan reviewer sesuai flow §2.0.

- id: F4
  severity: low
  rule: L135
  path: .agents/skills/feature-plan/references/plan-checks.md:24
  evidence: Teks baru mengulang perintah parity nonketat dan waktu pemeriksaan ketat. `feature-plan/SKILL.md:150–153` sudah memuat keduanya dan merujuk ke O7.
  fix: Pertahankan penempatan verifikasi pada tugas `fe` terakhir. Rujuk Task rules aturan 2 untuk perintah dan urutannya.

- id: F5
  severity: low
  rule: "-"
  path: .agents/skills/feature-plan/references/plan-checks.md:3
  evidence: Satu kalimat baru meminta pemuatan referensi sebelum langkah 3 dan pemeriksaan ulang pada langkah 6. `feature-plan/SKILL.md:75` juga menggabungkan pemeriksaan checklist dan pemeriksaan ulang. Writing standard aturan 8 menetapkan satu instruksi per kalimat.
  fix: Pisahkan instruksi untuk memuat referensi, memeriksa checklist, dan mengulang pemeriksaan sebelum commit.

- id: F6
  severity: low
  rule: "-"
  path: docs/prd/README.md:30
  evidence: Sel `Set by` menggabungkan aturan derivasi `team:queue` dan izin menulis pada branch berikutnya dalam satu bagian 29 kata. Writing standard aturan 7 membatasi kalimat deskriptif hingga 25 kata.
  fix: Pisahkan aturan derivasi dan izin menulis menjadi dua kalimat pendek.

Coverage: Enam file yang berubah dalam delta c9 putaran 2, seluruh temuan dan disposisi putaran 1, Brief, Design, Decisions, dan Ledger pada plan mini, serta audit §B C1–C30. Pemeriksaan silang mencakup Writing standard, flow §2.0, §2.1, §5, §6.2, dan §7, A04/D1, `branch-finish` §1 dan §3, O4 dan O7, `worktree-env`, verifikasi parity frontend, serta 14 tujuan indeks pelajaran.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti lokal tersedia untuk seluruh delta. Tes dan gate tidak dijalankan sesuai instruksi review.

## Dispositions

F1: accepted — `docs/lessons/README.md` L135 row: "run the parity check per `feature-plan` rule 2" (non-strict in the fe task, strict after the merge).
F2: accepted — L115 row: "fix them per mode (`plan-checks.md`)"; solo puts fixes in the contract-lock task, team in the first task of the owning track.
F3: accepted — `branch-finish` §1 Fast exception now covers any Fast job with a reviewer per flow §2.0 (a `docs` or `chore` job on the listed paths).
F4: accepted — `plan-checks.md` L135 line keeps the placement and points to `feature-plan` Task rules, rule 2, for the command and order.
F5: accepted — `plan-checks.md` intro and `feature-plan` step 6 split into one instruction per sentence.
F6: accepted — `docs/prd/README.md` `implemented` "Set by" cell split into two short sentences.
