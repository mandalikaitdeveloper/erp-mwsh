# DESIGN review — back-merge main #730 into staging, slice q3, round 8

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 9c2969348 (delta 5b947d506..9c2969348) · Fix commit: b2db98a90
Prompt: /tmp/skills-compaction/r8-prompt-q3.txt · Files: /tmp/skills-compaction/r8-q3.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `9c2969348`, rename Orca masih bisa memakai ref lama. Panduan GitHub tracking masih dapat kehilangan centang tugas dan meminta penutupan milestone yang tidak ada. Review q3 dilakukan tanpa perubahan file atau eksekusi tes.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1
  location: .agents/skills/start-feature/SKILL.md:136
  problem: `git fetch origin <base>` dapat berhasil tanpa memperbarui `origin/<base>` jika konfigurasi fetch hanya melacak branch lain. Jika `HEAD` sama dengan ref lama itu, langkah rename tetap lolos. `backend-verify.test.ts:25–46` mencakup konfigurasi single-branch dengan refspec eksplisit.
  fix: Fetch `<base>` dengan `+refs/heads/<base>:refs/remotes/origin/<base>`. Bandingkan SHA setelah fetch berhasil. Gunakan Step 2B jika fetch atau perbandingan gagal.

- id: F2
  severity: medium
  rule: GitHub tracking → Plan approved
  location: .agents/skills/github-tracking/SKILL.md:47
  problem: Langkah ini mengambil `--milestone <n>` dari `## GitHub`, tetapi template mencatat `Milestone: PENDING` sampai persetujuan (`feature-plan/templates/plan.md:96–101`). Pada eksekusi pertama, nomor yang tersedia berasal dari hand-off SA, sebagaimana dijelaskan pada baris 45.
  fix: Salin nomor milestone dari hand-off SA ke `## GitHub` sebelum membuat track issue pertama. Pakai kembali nomor yang sudah tercatat saat melanjutkan pekerjaan.

- id: F3
  severity: medium
  rule: Flow §6.1, GitHub tracking → Task committed
  location: .agents/skills/feature-execute/SKILL.md:110
  problem: Dua track plan mini boleh berjalan paralel (Flow §6.1:382) dan memakai satu issue (`github-tracking/SKILL.md:46`). `gh.ts:331–346` membaca lalu mengganti seluruh body. Jika kedua track membaca body yang sama, PATCH terakhir dapat menghapus centang track lain.
  fix: Tetapkan satu pemegang tanggung jawab untuk menjalankan `issue tick` secara berurutan pada issue plan mini. Minta tiap track menyerahkan nomor tugas setelah commit.

- id: F4
  severity: medium
  rule: GitHub tracking → PR merged
  location: .agents/skills/github-tracking/SKILL.md:52
  problem: Syarat milestone sudah ditambahkan ke tabel, tetapi `branch-finish/SKILL.md:241–242` masih meminta penutupan milestone setiap kali tracking aktif. Fast dan Bug hanya mencatat nomor issue.
  fix: Terapkan syarat yang sama di `branch-finish` §6. Tutup issue terkait yang masih terbuka. Tutup milestone hanya jika plan mencatat nomornya dan semua issue terkait sudah ditutup.

- id: F5
  severity: medium
  rule: Flow §5, GitHub tracking → Task committed
  location: .agents/skills/feature-execute/SKILL.md:110
  problem: Perbaikan centang hanya berlaku di task loop `feature-execute`. Jalur Bug mandiri menjalankan perbaikan dan commit lewat `bug-fix/SKILL.md:118–125` dan `:146–155`, tanpa memanggil langkah centang tersebut.
  fix: Rujuk aturan `Task committed` dari jalur commit Bug mandiri. Gunakan nomor issue yang disimpan saat Plan stop.

- id: F6
  severity: low
  rule: docs/team.md → Boundary question, Flow §5
  location: .agents/skills/start-feature/SKILL.md:71
  problem: Syarat baru sesuai dengan `docs/team.md:150–154`. Ringkasan Flow §5:344–346 masih meminta pertanyaan pada setiap akhir fase bagi holder yang memegang beberapa posisi.
  fix: Selaraskan ringkasan Flow §5. Minta pertanyaan hanya jika holder sesi juga memegang posisi berikutnya.

- id: F7
  severity: low
  rule: Flow §5 → Plan stop dan Executor rule
  location: .agents/skills/feature-execute/SKILL.md:28
  problem: Instruksi baru mengarahkan setiap pekerjaan dengan satu holder ke Step 4 dan pertanyaan mode ketika ada field `PENDING`. Plan mini dengan satu holder juga tercakup, padahal Flow §5:292–296 menetapkan Plan stop dan mode 1.
  fix: Batasi instruksi Step 4 dan pertanyaan mode pada Standard dan Full. Selesaikan pilihan executor plan mini yang tertunda melalui Plan stop.

- id: F8
  severity: low
  rule: Writing standard §§6, 8
  location: .agents/skills/feature-execute/SKILL.md:110
  problem: Instruksi centang yang baru berisi 22 kata, dengan setiap potongan kode dihitung sebagai satu kata. Instruksi itu juga menyisipkan aturan pemilihan issue plan mini.
  fix: Pisahkan aturan pemilihan issue dari perintah untuk mencentang tugas. Batasi tiap kalimat prosedural hingga 20 kata.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in b2db98a90 |
| F2 | fixed in b2db98a90 |
| F3 | fixed in b2db98a90 |
| F4 | fixed in b2db98a90 |
| F5 | fixed in b2db98a90 |
| F6 | fixed in b2db98a90 |
| F7 | fixed in b2db98a90 |
| F8 | fixed in b2db98a90 |

Candidate lessons: see the plan's Lessons line.
