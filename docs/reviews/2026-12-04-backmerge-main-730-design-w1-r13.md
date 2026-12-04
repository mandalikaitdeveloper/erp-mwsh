# DESIGN review — back-merge main #730 into staging, slice w1, round 13

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 31569bef8 (delta ac583f5f7..31569bef8) · Fix commit: 2ace4b9c2
Prompt: /tmp/skills-compaction/r13-prompt-w1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Temuan putaran 12 tentang G1, urutan tick, dan bukti T2 sudah diperbaiki. Aturan contract lock dan pertanyaan hand-off masih bertentangan untuk plan Full tanpa tugas kontrak. `team:whoami` gagal menjangkau `origin/staging` dan tes tidak dijalankan.

Findings:
- id: F1
  severity: medium
  rule: Flow §2, §3, §6.1
  location: docs/ai-development-flow.md:236
  problem: Fase 4 kini mengizinkan Full dengan track frontend memakai Fork SHA jika plan tidak memiliki tugas kontrak. Tabel tier di baris 186 masih mencantumkan contract lock tanpa syarat. `.agents/skills/feature-plan/SKILL.md:248` juga melarang FE mulai sebelum ada contract SHA untuk semua plan Full dengan track frontend.
  fix: Selaraskan tabel tier dan checklist plan dengan fase 4. Wajibkan contract SHA jika plan memiliki tugas kontrak. Gunakan Fork SHA jika plan tidak memiliki tugas kontrak.

- id: F2
  severity: medium
  rule: Flow §5, docs/team.md → Position boundary
  location: docs/team.md:162
  problem: Kondisi baru mencakup hand-off dengan Fork SHA, tetapi prompt di baris 166 masih menyatakan `Contract lock selesai`. Kondisi itu juga hanya memeriksa posisi pemegang, sehingga plan Standard dengan satu track dapat memunculkan pilihan menjalankan dua track.
  fix: Ajukan pilihan paralel hanya saat ARC menyerahkan plan yang memiliki kedua track kepada pemegang BE dan FE. Gunakan pembuka `Hand-off ARC selesai (<sha>)` untuk kedua jenis SHA.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 2ace4b9c2 |
| F2 | fixed in 2ace4b9c2 |

`docs/architecture/0021-team-flow-handoff.md:42` keeps the old prompt text: an approved ADR is a historical record.

Candidate lessons: none new.
