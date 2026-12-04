# DESIGN review — back-merge main #730 into staging, slice t2, round 10

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 0fa60ce7c (delta f085ac01e..0fa60ce7c) · Fix commit: 3d1d7adbe
Prompt: /tmp/skills-compaction/r10-prompt-t2.txt · Files: /tmp/skills-compaction/r10-t2.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Delta t2 pada `0fa60ce7c` masih memuat lima temuan pada aturan worktree, pencatatan gate, dan verifikasi plan. Perintah awal `team:whoami` mencoba mengambil `origin/staging` dan gagal. Pemeriksaan dilakukan tanpa menjalankan tes.

Findings:
- id: F1
  severity: medium
  rule: Flow §6.1, docs/team.md → Worktrees
  location: docs/ai-development-flow.md:386
  problem: Baris Full mewajibkan contract lock pada kalimat pertama, lalu mengizinkan Fork SHA tanpa lock pada kalimat berikutnya. `docs/team.md:196` juga menyuruh FE berhenti ketika contract SHA tidak ada, sedangkan `docs/team.md:430` mengizinkan Fork SHA.
  fix: Bedakan plan yang tidak memerlukan lock dari plan yang masih menunggu lock wajib. Gunakan Fork SHA untuk kasus pertama. Batasi merge inline melalui `feature-execute` pada mode solo dan pertahankan merge track PR oleh ARC dalam mode team.
- id: F2
  severity: medium
  rule: Flow §2.1, Flow §7
  location: .agents/skills/branch-finish/SKILL.md:107
  problem: Aturan baru menunggu kedua track menutup setiap gate pada issue bersama. Fast tidak memiliki G2 menurut `docs/ai-development-flow.md:216`. Untuk Bug, `branch-finish/SKILL.md:33–36` menutup G2 dari hasil review final atau keputusan pengguna, sehingga dua penutupan per track tidak diperlukan. `github-tracking/SKILL.md:50` mengulang syarat tersebut.
  fix: Pertahankan penulis plan mini sebagai satu-satunya pelaksana tick. Tentukan status setiap kotak dari bukti yang berlaku untuk tier tersebut. Tandai gate yang tidak berlaku saat membuat issue.
- id: F3
  severity: medium
  rule: L434
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: `e3df68786` dan `b8ad4bde6` cocok dengan kedua parent di HEAD, tetapi keduanya masih singkatan SHA. Git dapat menafsirkan singkatan sebagai ref lokal bernama sama. `ids.py:11–15` memakai argumen asli untuk validasi dan pembacaan, sehingga pemeriksaan dapat membandingkan commit lain.
  fix: Gunakan SHA lengkap kedua parent pada perintah `ids.py` di T1. Pertahankan rujukan T2 ke kedua perintah tersebut.
- id: F4
  severity: low
  rule: feature-plan → Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: Kolom `Files` T2 belum mencantumkan file plan. Commit `a54dba91e` mengubah kolom `Verification` T1 dan `Files` T2 di file itu. Pengecualian pada `feature-execute/SKILL.md:108–111` hanya mencakup ledger.
  fix: Tambahkan path file plan ke `Files` T2 untuk perubahan atas baris tugas.
- id: F5
  severity: low
  rule: Writing standard §6
  location: docs/ai-development-flow.md:348
  problem: Kalimat baru memakai perintah `ask` dan memuat 21 kata sebelum rujukan. Batas kalimat prosedural adalah 20 kata.
  fix: Gunakan “At phase end on Standard and Full, ask the boundary question only if this holder holds the next position.” Letakkan rujukan di luar kalimat.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 3d1d7adbe |
| F2 | fixed in 3d1d7adbe |
| F3 | fixed in 3d1d7adbe |
| F4 | fixed in 3d1d7adbe |
| F5 | fixed in 3d1d7adbe |

Candidate lessons: t1 F1 extends L434 (the exact ref must point to a commit); no new lesson.
