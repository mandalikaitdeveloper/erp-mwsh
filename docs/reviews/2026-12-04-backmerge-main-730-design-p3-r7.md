# DESIGN review — back-merge main #730 into staging, slice p3, round 7

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 5b947d506 (delta 474a4470e..5b947d506) · Fix commit: e633a725a
Prompt: /tmp/skills-compaction/t4-prompt-p3-r7.txt · Files: /tmp/skills-compaction/t4-p3.txt

## Reviewer output

Verdict: REVISE
Summary: **[Certain]** Pada `5b947d506`, slice p3 masih dapat mengizinkan rename branch Orca dari basis yang salah. Aturan executor dan Plan stop masih bertentangan antar dokumen, dan plan T4 belum mengikat verifikasi serta review akhir ke commit perbaikan. Pemeriksaan dilakukan secara baca saja tanpa menjalankan tes.

Findings:
- id: F1
  severity: medium
  rule: Flow §5 → Executor rule
  location: .agents/skills/feature-execute/SKILL.md:28
  problem: Baris 28 masih meminta pertanyaan Step 4 untuk setiap field `PENDING`. Baris 29–34 membatasi pemeriksaan ke fase aktif, tetapi `docs/ai-development-flow.md:331` masih memblokir semua task selama ada executor `PENDING`. `docs/team.md:215–229` membatasi blokir ke track terkait dan mempertahankan roster awal lengkap untuk pekerjaan dengan satu holder.
  fix: Selaraskan gate di kedua file dengan aturan per track. Pertahankan roster lengkap untuk satu holder. Biarkan field fase berikutnya `PENDING` hingga holder terkait memberi jawaban.
- id: F2
  severity: medium
  rule: Flow §6.1
  location: .agents/skills/start-feature/SKILL.md:244
  problem: Skill mempertahankan transport `inline` untuk plan mini dua track. Baris `docs/ai-development-flow.md:377` memasukkan plan mini ke aturan yang menyuruh orchestrator menggabungkan kedua track. Template plan mini pada baris 28–29 melarang penggunaan orchestrator.
  fix: Pisahkan kasus Standard dan Full dari kasus Fast dan Bug pada tabel §6.1. Untuk plan mini, pertahankan Plan stop, transport `inline`, dan worktree per track saat berjalan paralel.
- id: F3
  severity: medium
  rule: Flow §2.0.1
  location: .agents/skills/start-feature/SKILL.md:135
  problem: `git merge-base --is-ancestor HEAD origin/<base>` juga lulus ketika `HEAD` berasal dari `main` dan commit itu sudah menjadi leluhur `origin/staging`. Syarat tanpa commit baru tetap terpenuhi pada worktree yang baru dibuat dari `main`. Rename tidak memindahkan titik awal branch.
  fix: Untuk jalur rename, verifikasi bahwa `HEAD` sama dengan ref basis yang benar setelah fetch berhasil. Gunakan Step 2B jika pemeriksaan gagal.
- id: F4
  severity: low
  rule: docs/team.md → Boundary question
  location: .agents/skills/start-feature/SKILL.md:226
  problem: Paragraf baru membatasi pertanyaan ke holder posisi berikutnya. Step 0 pada baris 71–73 masih meminta pertanyaan pada akhir setiap fase untuk siapa pun yang memegang beberapa posisi.
  fix: Rujuk aturan `docs/team.md:150–154` dari kedua lokasi. Minta pertanyaan hanya pada Standard dan Full saat sesi juga memegang posisi berikutnya.
- id: F5
  severity: low
  rule: Flow §5 → Executor rule
  location: .agents/skills/feature-plan/SKILL.md:39
  problem: Step 6 sudah meminta executor terpisah untuk plan mini dua track. Ringkasan Plan stop yang dirujuk di `docs/ai-development-flow.md:290–292` masih menyebut `Main executor` untuk semua plan mini.
  fix: Perbarui ringkasan §5 agar merujuk aturan satu pilihan executor per track. Pertahankan `Main executor` untuk plan mini satu track.
- id: F6
  severity: low
  rule: GitHub tracking → Rules
  location: .agents/skills/feature-plan/SKILL.md:42
  problem: Step 6 meminta persetujuan plan dan persetujuan tracking dalam satu pesan, lalu memakai syarat `On ya` untuk menjalankan tracking. `github-tracking/SKILL.md:110` melarang pembuatan track issue sebelum plan disetujui. Pengguna dapat menyetujui tracking sambil meminta revisi plan.
  fix: Jalankan langkah tracking hanya setelah pengguna menyetujui plan dan menjawab `ya` pada pertanyaan tracking.
- id: F7
  severity: medium
  rule: feature-plan → Plan mini
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: T4 membuat plan mini memiliki empat task. `feature-plan/SKILL.md:27–30` membatasi plan mini ke tiga task. T3 juga masih bergantung pada T2 saja, sehingga tabel mengizinkan review akhir sebelum T4 selesai.
  fix: Gabungkan verifikasi merge awal ke task merge dan pertahankan riwayatnya di ledger. Jadikan T4 prasyarat T3.
- id: F8
  severity: medium
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Verifikasi T4 menyebut `ids.py lost=0` tanpa argumen ref. `/tmp/skills-compaction/ids.py:3–12` membutuhkan ref dan mengabaikan status gagal `git ls-tree`. Ref yang tidak valid dapat menghasilkan `ids before=0` dan `lost=0`. Ledger juga belum mencatat verifikasi T4 pada `5b947d506`.
  fix: Tulis perintah verifikasi T4 secara lengkap. Validasi kedua ref dan pastikan jumlah ID pada setiap basis lebih dari nol. Catat perintah, exit code, dan hasil verifikasi T4 pada ledger commit yang diperiksa.
- id: F9
  severity: low
  rule: Writing standard §8
  location: docs/plans/2026-12-04-backmerge-main-730.md:40
  problem: Scope change menggabungkan perbaikan, review, push, dan pembukaan PR dalam satu rangkaian instruksi. T4 juga mengizinkan `scripts/`, sementara `## Brief` pada baris 12–13 masih mengecualikan path tersebut.
  fix: Perbarui batas lingkup di `## Brief` agar sesuai dengan persetujuan T4. Tulis setiap tindakan berurutan dalam kalimat terpisah.
- id: F10
  severity: low
  rule: Writing standard §§7, 18
  location: AGENTS.md:194
  problem: Definisi Fast sudah dipisah, tetapi kalimat yang memuat pemicu eskalasi masih berisi 46 kata. Batas deskriptifnya 25 kata.
  fix: Pindahkan pemicu ke daftar ringkas. Pertahankan seluruh kondisi dan batas 32.768 byte.
- id: F11
  severity: low
  rule: Writing standard §§6, 8
  location: .agents/skills/feature-plan/SKILL.md:39
  problem: Instruksi pembuka Plan stop melebihi 20 kata bahkan tanpa kutipan pilihan dan rujukan. Kalimat itu menggabungkan penyampaian path, permintaan persetujuan, dan pilihan executor.
  fix: Pertahankan satu pesan untuk Plan stop. Pisahkan isi pesan menjadi instruksi pendek untuk path, persetujuan, dan pilihan executor.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in e633a725a |
| F2 | fixed in e633a725a |
| F3 | fixed in e633a725a |
| F4 | fixed in e633a725a |
| F5 | fixed in e633a725a |
| F6 | fixed in e633a725a |
| F7 | fixed in e633a725a |
| F8 | fixed in e633a725a |
| F9 | fixed in e633a725a |
| F10 | fixed in e633a725a |
| F11 | fixed in e633a725a |

Candidate lessons: none new; each finding was text or a script gap that this review caught.
