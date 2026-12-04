# DESIGN review — back-merge main #730 into staging, slice x1, round 14

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: 6e9247f25 (delta 31569bef8..6e9247f25) · Fix commit: 2cebcefca
Prompt: /tmp/skills-compaction/r14-prompt-x1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `6e9247f25`, perbaikan hand-off ARC dari ronde 13 sudah berlaku untuk kedua jenis SHA dan hanya untuk plan dengan kedua track. Perbaikan contract lock masih menyisakan dua pertentangan aturan.

Findings:
- id: F1
  severity: medium
  rule: Flow §3, §6.1
  location: .agents/skills/feature-plan/SKILL.md:248
  problem: Checklist mengizinkan Fork SHA saat plan Full dengan track frontend tidak punya tugas kontrak. Task rule 2 di baris 165 tetap mewajibkan tugas `contract`, dan baris 178–179 mewajibkan setiap tugas `fe` bergantung padanya.
  fix: Batasi aturan urutan dan dependensi di Task rule 2 pada plan yang memiliki tugas kontrak. Gunakan Fork SHA sebagai syarat mulai `fe` untuk plan tanpa tugas kontrak.

- id: F2
  severity: medium
  rule: Flow §2, §3
  location: docs/ai-development-flow.md:186
  problem: Tabel tier mewajibkan contract lock pada setiap plan Full yang memiliki tugas kontrak. Fase 4 di baris 236 juga mensyaratkan track frontend, sehingga kedua aturan berbeda untuk plan Full backend-only dengan tugas kontrak.
  fix: Cantumkan kedua syarat di tabel tier dan rujuk langsung ke fase 4.

- id: F3
  severity: low
  rule: Writing standard §Sentences, rules 6–7
  location: .agents/skills/feature-plan/SKILL.md:248
  problem: Kalimat baru di checklist berisi 27 kata, melebihi batas prosedural 20 kata dan batas deskriptif 25 kata.
  fix: Tulis syarat contract SHA dan Fork SHA dalam dua kalimat perintah. Pertahankan cakupan Full dengan track frontend.

- id: F4
  severity: low
  rule: Writing standard §Sentences rule 6, §Procedures rule 13
  location: docs/team.md:162
  problem: Instruksi untuk mengajukan pertanyaan hand-off berisi 25 kata dan memakai bentuk deskriptif `the agent asks this question`.
  fix: Gunakan kalimat perintah di bawah 20 kata, misalnya `When ARC hands off both tracks to you as BE and FE, ask this question.`

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 2cebcefca |
| F2 | fixed in 2cebcefca |
| F3 | fixed in 2cebcefca |
| F4 | fixed in 2cebcefca |

Candidate lessons: none new.
