# DESIGN review — back-merge main #730 into staging, slice z1, round 16

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: cc2e64cac (delta c2b54ffe5..cc2e64cac) · Fix commit: d9351ef87
Prompt: /tmp/skills-compaction/r16-prompt-z1.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `cc2e64cac`, urutan tugas kini memakai syarat yang benar, Fork SHA tetap berlaku, dan kedua butir checklist berbentuk perintah. Cakupan pembuatan contract lock masih terlalu luas, dan dua kalimat dalam delta perlu disesuaikan dengan Writing standard.

Findings:

- id: F1
  severity: medium
  rule: Flow §2, §3 fase 4
  location: .agents/skills/feature-plan/SKILL.md:159
  problem: Frasa `When the change touches the contract` masih mewajibkan contract lock untuk plan Full yang hanya memiliki track backend. Flow fase 4 juga mensyaratkan track frontend. `docs/team.md:93` membedakan contract commit untuk hand-off dari contract lock fase 4.
  fix: Batasi instruksi contract lock pada plan Full dengan track frontend dan tugas kontrak. Pertahankan contract commit untuk hand-off tim sesuai `docs/team.md:93`.

- id: F2
  severity: low
  rule: Writing standard §Sentences 6–8, §Procedures 13
  location: .agents/skills/feature-plan/SKILL.md:166
  problem: Kalimat dari `On Full` sampai rujukan `step 1` berisi 34 kata. Kalimat itu menyatakan urutan secara deskriptif dan menyisipkan perintah `else record` untuk kondisi lain.
  fix: Gunakan satu kalimat perintah untuk menempatkan tugas `contract` di awal. Pisahkan instruksi migrasi dan pencatatan model sesuai kondisi schema.

- id: F3
  severity: low
  rule: Writing standard §Sentences 9
  location: .agents/skills/feature-plan/SKILL.md:250
  problem: Perintah `start` sudah aktif, tetapi syarat `the contract SHA is recorded` masih pasif. Flow §6.2 menentukan pemilik kontrak dan mewajibkan pencatatan SHA di plan.
  fix: Gunakan `On Full with a frontend track and contract tasks, start fe only after the contract owner records the SHA.`

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in d9351ef87 |
| F2 | fixed in d9351ef87 |
| F3 | fixed in d9351ef87 |

Candidate lessons: none new.
