# DESIGN review — back-merge main #730 into staging, slice y1, round 15

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: c2b54ffe5 (delta 6e9247f25..c2b54ffe5) · Fix commit: 7cda4e506
Prompt: /tmp/skills-compaction/r15-prompt-y1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Temuan F2 dan F4 ronde 14 sudah diperbaiki pada `c2b54ffe5`. Aturan tugas masih perlu membatasi contract lock, dan dua butir checklist masih perlu memakai bentuk perintah.

Findings:
- id: F1
  severity: medium
  rule: Flow §3 phase 4, §6.1
  location: .agents/skills/feature-plan/SKILL.md:165
  problem: Baris 165 memakai syarat `a contract change`, sedangkan fase 4 dan checklist memakai keberadaan tugas kontrak. Baris 159 juga masih memerintahkan pembuatan tugas contract lock tanpa syarat. Ini menyisakan instruksi yang bertentangan untuk plan Full dengan track frontend tanpa tugas kontrak.
  fix: Batasi instruksi pembuatan tugas contract lock pada plan yang memerlukannya. Untuk urutan tugas, gunakan syarat `frontend track and contract tasks`. Pertahankan Fork SHA untuk plan tanpa tugas kontrak.

- id: F2
  severity: low
  rule: Writing standard §Procedures rule 13
  location: .agents/skills/feature-plan/SKILL.md:249
  problem: Kedua butir checklist memenuhi batas kata, tetapi masih memakai bentuk deskriptif `no fe task starts` dan `the fe track starts`. Perbaikan F3 ronde 14 meminta dua kalimat perintah.
  fix: Pertahankan kedua syarat Full dengan track frontend. Gunakan `Start fe only after the contract SHA is recorded` dan `Start fe from the Fork SHA` pada butir masing-masing.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in 7cda4e506 |
| F2 | fixed in 7cda4e506 |

Candidate lessons: none new.
