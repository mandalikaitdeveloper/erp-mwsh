# DESIGN review — back-merge main #730 into staging, slice v1, round 12

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: ac583f5f7 (delta 52220aea5..ac583f5f7) · Fix commit: 532aca6b3
Prompt: /tmp/skills-compaction/r12-prompt-v1.txt

## Reviewer output

Verdict: REVISE  
Summary: [Certain] HEAD memperbaiki pencatatan G2 untuk Fast, path T2, urutan kondisi pada pertanyaan batas posisi, dan pesan `--require`. Aturan contract lock dan G1 masih bertentangan dengan ketentuan tiap tier. Tes tidak dijalankan.

Findings:

- id: F1
  severity: medium
  rule: Flow §3, §6.1, §6.2
  location: docs/ai-development-flow.md:385
  problem: Baris ini mengizinkan kedua track Full mulai dari Fork SHA tanpa tugas kontrak. Fase 4 di baris 236 masih mewajibkan contract SHA untuk setiap Full dengan track frontend. `docs/team.md:162` juga masih mensyaratkan contract lock sebelum menanyakan pilihan paralel kepada pemegang BE dan FE.
  fix: Batasi fase 4 pada plan dengan tugas kontrak. Ajukan pilihan paralel pada hand-off ARC dengan contract SHA atau Fork SHA, sesuai isi plan.

- id: F2
  severity: medium
  rule: Flow §2.1, §7
  location: .agents/skills/github-tracking/templates/issue-track.md:18
  problem: Template menyamakan ketiadaan perubahan source produksi dengan ketiadaan security check untuk semua tier. `bug-fix/SKILL.md:145–152` tetap mewajibkan security review pada track Bug dan memakai syarat source produksi hanya untuk bukti CI.
  fix: Batasi `G1 n/a (no production source)` pada Fast tanpa perubahan source produksi di track yang dicakup issue. Pertahankan kotak G1 jika tier mewajibkan security review.

- id: F3
  severity: low
  rule: Writing standard §6, §8, §11
  location: .agents/skills/branch-finish/SKILL.md:105
  problem: Kalimat prosedural pertama berisi 24 kata. Kalimat berikutnya menggabungkan dua pemanggilan `issue tick` yang harus dijalankan berurutan pada issue bersama. Baris `Gates closed` di `.agents/skills/github-tracking/SKILL.md:50` juga menaruh syarat kotak setelah instruksi.
  fix: Pisahkan penjelasan status kotak dari instruksi. Tulis satu perintah per gate dengan syarat sebelum perintah. Rujuk instruksi itu dari baris `Gates closed`.

- id: F4
  severity: low
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:77
  problem: Baris verifikasi mencatat exit 0 untuk seluruh rangkaian T2. Kolom bukti tidak mencatat hasil `check-protected-branch` atau nilai `before` yang diwajibkan T2 untuk kedua pemeriksaan ID.
  fix: Tambahkan status keluar `check-protected-branch` dan nilai `before` untuk kedua parent dari verifikasi `92a3dcca6`. Jika ada pemeriksaan yang belum dijalankan, catat statusnya.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 532aca6b3 |
| F2 | fixed in 532aca6b3 |
| F3 | fixed in 532aca6b3 |
| F4 | fixed in 532aca6b3 |

Candidate lessons: none new.
