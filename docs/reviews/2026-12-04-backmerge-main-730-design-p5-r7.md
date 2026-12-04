# DESIGN review — back-merge main #730 into staging, slice p5, round 7

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 5b947d506 (delta 474a4470e..5b947d506) · Fix commit: e633a725a
Prompt: /tmp/skills-compaction/t4-prompt-p5-r7.txt · Files: /tmp/skills-compaction/t4-p5.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `5b947d506`, dependensi QA dan aturan GitHub tracking masih perlu diperbaiki. Perbaikan target PR hotfix, lokasi file body, pemakaian ulang nomor issue, pergantian SHA Orca, ref HTTPS L371, dan isi worker spec sudah sesuai. Tes tidak dijalankan.

Findings:

- id: F1
  severity: medium
  rule: feature-plan Task rules; docs/team.md Position boundary
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: T3 meminta review commit final, tetapi T3 dan T4 sama-sama hanya bergantung pada T2. Graf mengizinkan QA mulai sebelum perbaikan ARC selesai.
  fix: Ubah `Depends` pada T3 menjadi `T4`. T4 sudah bergantung pada T2.

- id: F2
  severity: medium
  rule: flow §2
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: Penambahan T4 membuat plan mini berisi empat tugas. `docs/ai-development-flow.md:184` mewajibkan eskalasi untuk tugas keempat. Plan masih mencatat tier Fast.
  fix: Sesuaikan tier dan format plan dengan lingkup baru, atau catat pengecualian tier dari pengguna jika memang diberikan.

- id: F3
  severity: medium
  rule: flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:65
  problem: Ledger belum memiliki baris T4. Hasil verifikasi di `## Record` masih merujuk ke `b1ce389eb`, sebelum perubahan T4 di `5b947d506`.
  fix: Tambahkan baris T4 dengan SHA, perintah, kode keluar, dan hasil. Cantumkan hasil verifikasi commit final di `## Record` sebelum hand-off ke QA.

- id: F4
  severity: low
  rule: feature-plan Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:34
  problem: `skill scripts` tidak menentukan path. `script tests of changed scripts` juga tidak menetapkan perintah atau daftar tes yang harus dijalankan.
  fix: Cantumkan path sumber dan tes yang dicakup T4. Tulis perintah verifikasi yang dapat dijalankan langsung.

- id: F5
  severity: low
  rule: flow §5; review-loop step 7
  location: docs/plans/2026-12-04-backmerge-main-730.md:46
  problem: Baris 40–41 mencatat izin untuk melanjutkan review setelah batas, tetapi field `Review cap` masih mencatat `5` tanpa menyebut pengecualian T4.
  fix: Tandai `5` sebagai batas ronde awal. Catat izin pengguna untuk melanjutkan review T4 di field yang sama.

- id: F6
  severity: medium
  rule: -
  location: .agents/skills/github-tracking/SKILL.md:47
  problem: Langkah pembuatan track issue Standard dan Full tidak menyebut `--milestone`. Tanpa flag itu, `gh.ts:171–186` mencari duplikat di luar milestone dan membuat issue tanpa milestone.
  fix: Cantumkan `--milestone <n>` pada langkah pembuatan track issue Standard dan Full. Gunakan nomor milestone yang sudah tercatat di plan.

- id: F7
  severity: medium
  rule: flow §5
  location: .agents/skills/github-tracking/SKILL.md:48
  problem: Fast dan Bug mencatat `ya (issue #<n>)`, tetapi `feature-execute/SKILL.md:110` hanya memicu `issue tick` untuk `yes`. Baris 52 juga masih meminta `milestone close` setelah semua issue tutup, padahal Fast dan Bug tidak memiliki nomor milestone.
  fix: Gunakan nomor issue dari catatan `ya` saat menandai tugas selesai. Jalankan `milestone close` hanya jika plan mencatat milestone dan semua issue terkait sudah ditutup.

- id: F8
  severity: low
  rule: L286, L359
  location: docs/lessons/README.md:389
  problem: Ringkasan L359 masih melarang Git untuk semua reviewer Codex read-only. `transports.md:229–231` mewajibkan pemeriksaan SHA dengan Git untuk reviewer Orca.
  fix: Batasi larangan Git di ringkasan L359 pada reviewer Codex yang memakai transport `cli`.

- id: F9
  severity: low
  rule: STE 6
  location: .agents/skills/github-tracking/SKILL.md:3
  problem: Kalimat prosedural yang dimulai dengan `Use it after a yes` berisi 21 kata. Batasnya 20.
  fix: Tulis kondisi persetujuan Standard dan Full dalam satu kalimat. Tulis kondisi persetujuan Fast dan Bug dalam kalimat lain.

- id: F10
  severity: low
  rule: STE 7
  location: .agents/skills/github-tracking/templates/issue-track.md:19
  problem: Kalimat yang dimulai dengan `The track PR is merged` berisi 26 kata sebelum sitasi. Batas deskriptifnya 25.
  fix: Tulis syarat merge mode split dalam satu kalimat. Tulis syarat merge PR final beserta target normal dan hotfix dalam kalimat berikutnya.

- id: F11
  severity: low
  rule: STE 6, L274
  location: docs/lessons/README.md:304
  problem: Instruksi L274 berisi 24 kata. Batas proseduralnya 20.
  fix: Pisahkan instruksi peluncuran reviewer dari aturan penggunaan satu worktree per SHA. Pertahankan pemisahan worktree review dan build.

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
