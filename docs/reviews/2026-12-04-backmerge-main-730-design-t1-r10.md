# DESIGN review — back-merge main #730 into staging, slice t1, round 10

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 0fa60ce7c (delta f085ac01e..0fa60ce7c) · Fix commit: 3d1d7adbe
Prompt: /tmp/skills-compaction/r10-prompt-t1.txt · Files: /tmp/skills-compaction/r10-t1.txt

## Reviewer output

Verdict: REVISE  
Summary: [Certain] Perbaikan ronde 9 di slice t1 menangani kasus yang dilaporkan. Delta `0fa60ce7c` menghapus validasi tipe commit pada `--require`. Saya membaca kode dan tes tanpa menjalankan tes.

Findings:
- id: F1
  severity: medium
  rule: Flow §2.0.1 butir 5, L434
  location: scripts/base-branch.ts:116
  problem: `--require` sebelumnya memeriksa `^{commit}`. Sekarang `exactRefSha` menerima ID objek dari `git show-ref --verify --hash` tanpa memeriksa tipenya. Jika `refs/remotes/origin/staging` menunjuk ke objek tree, CLI keluar dengan kode 0, tetapi `git merge-base` menolak hasilnya.
  fix: Pertahankan pencarian ref secara persis. Validasi hasilnya dengan `git rev-parse --verify -q '<sha>^{commit}'`. Tambahkan tes yang memastikan `--require` keluar dengan kode 1 dan stdout kosong saat ref menunjuk ke objek tree.

- id: F2
  severity: low
  rule: Writing standard §9
  location: .agents/skills/frontend-verify/scripts/verify-greps.ts:10
  problem: Komentar baru “The ref is resolved exactly” memakai bentuk pasif meski perintah yang melakukan pencarian sudah disebut.
  fix: Gunakan kalimat aktif “`git show-ref --verify` resolves the default ref by its exact name.”

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 3d1d7adbe |
| F2 | fixed in 3d1d7adbe |

Candidate lessons: t1 F1 extends L434 (the exact ref must point to a commit); no new lesson.
