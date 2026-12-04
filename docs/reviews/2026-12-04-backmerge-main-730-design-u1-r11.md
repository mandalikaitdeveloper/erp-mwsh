# DESIGN review — back-merge main #730 into staging, slice u1, round 11

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 52220aea5 (delta 0fa60ce7c..52220aea5) · Fix commit: 92a3dcca6
Prompt: /tmp/skills-compaction/r11-prompt-u1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] HEAD memulihkan validasi commit pada `--require`, menambahkan tes regresi, dan mencantumkan SHA lengkap kedua parent. Aturan worktree, pencatatan gate, dan format plan masih perlu diperbaiki. Percobaan fetch oleh `team:whoami` gagal, dan tes tidak dijalankan.

Findings:
- id: F1
  severity: medium
  rule: Flow §6.1, docs/team.md → Parallel be and fe
  location: docs/ai-development-flow.md:385
  problem: Baris Full masih mewajibkan contract lock dan contract SHA sebelum mengizinkan Fork SHA. `docs/team.md:196` tetap memblokir `fe` tanpa contract SHA, sedangkan `docs/team.md:381` mengizinkan hand-off dari commit plan tanpa tugas kontrak.
  fix: Pisahkan dua kondisi di kedua dokumen. Gunakan contract SHA untuk kedua track jika lock wajib. Gunakan Fork SHA jika plan tidak memerlukan lock.

- id: F2
  severity: medium
  rule: Flow §2.1
  location: .agents/skills/branch-finish/SKILL.md:105
  problem: Instruksi umum masih memerintahkan tick G2. `.agents/skills/github-tracking/SKILL.md:50` mengulanginya. Template Fast menghapus kotak G2, sehingga `gh.ts:338–344` akan gagal dengan `no checkbox for G2`.
  fix: Batasi tick G2 pada tier yang memerlukan CODE review. Untuk Fast, pertahankan `G2 n/a` tanpa kotak dan lewati perintah tick.

- id: F3
  severity: medium
  rule: Flow §2.1, Flow §7
  location: .agents/skills/branch-finish/SKILL.md:108
  problem: Aturan issue bersama menunggu penutupan G1 dari kedua track. Pada Fast, Flow §2.1 hanya mewajibkan security check untuk track yang mengubah source produksi. Template `issue-track.md:14` tetap membuat kotak G1 meski tidak ada track yang memenuhi syarat.
  fix: Buat kotak G1 hanya jika ada security check yang berlaku. Minta penulis plan mini mencentang G1 setelah seluruh pemeriksaan yang berlaku selesai.

- id: F4
  severity: low
  rule: feature-plan → Task rules
  location: docs/plans/2026-12-04-backmerge-main-730.md:35
  problem: Kolom `Files` T2 menulis `this plan's task rows`. `feature-plan/SKILL.md:131` mewajibkan path file atau folder yang persis.
  fix: Cantumkan `docs/plans/2026-12-04-backmerge-main-730.md` di kolom `Files` T2. Pertahankan batas edit pada baris tugas.

- id: F5
  severity: low
  rule: Writing standard §6, §11
  location: docs/ai-development-flow.md:348
  problem: Kalimat `ask the boundary question only if ...` meletakkan kondisi setelah perintah. Rujukan juga masih berada dalam kalimat, padahal temuan putaran 10 meminta rujukan terpisah.
  fix: Gunakan “On Standard and Full, if this holder also holds the next position, ask the boundary question at phase end.” Letakkan rujukan di luar kalimat.

- id: F6
  severity: low
  rule: L434
  location: scripts/base-branch.ts:68
  problem: Ref yang menunjuk ke tree lolos `show-ref`, lalu gagal pada validasi commit baru. CLI meneruskan hasil itu ke `requiredBaseRef`, yang keliru melaporkan `does not exist` pada baris 43.
  fix: Ubah pesan agar menyatakan bahwa ref tidak dapat diresolusikan ke commit. Periksa pesan itu dalam tes ref yang menunjuk ke tree.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 92a3dcca6 |
| F2 | fixed in 92a3dcca6 |
| F3 | fixed in 92a3dcca6 |
| F4 | fixed in 92a3dcca6 |
| F5 | fixed in 92a3dcca6 |
| F6 | fixed in 92a3dcca6 |

Candidate lessons: none new.
