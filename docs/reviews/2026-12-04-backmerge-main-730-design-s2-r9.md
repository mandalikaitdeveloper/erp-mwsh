# DESIGN review — back-merge main #730 into staging, slice s2, round 9

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04; cap lifted by the user)
Reviewed commit: f085ac01e (delta 9c2969348..f085ac01e) · Fix commit: a54dba91e
Prompt: /tmp/skills-compaction/r9-prompt-s2.txt · Files: /tmp/skills-compaction/r9-s2.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] Pada `f085ac01e`, temuan ronde 8 tentang scan pemulihan backend dan daftar FS01 masih terbuka. Delta juga perlu memperbaiki aturan track Full dan keterangan kode keluar frontend. Fetch `origin/staging` dari `team:whoami` gagal, dan tes tidak dijalankan.

Findings:

- id: F1
  severity: medium
  rule: Flow §2.0.1 butir 5, L147
  location: .agents/skills/backend-verify/SKILL.md:68
  problem: Temuan r8 q1 F1 masih terbuka. `&&` hanya melindungi pengisian `mb`, sedangkan baris 69 menyuruh menjalankan scan terpisah. Jika fetch gagal saat percobaan ulang, `mb` dari percobaan sebelumnya masih dapat dipakai.
  fix: Rangkai fetch, `git merge-base`, dan `bun run check:security -- --base "$mb" --head HEAD` dalam satu perintah dengan `&&`.

- id: F2
  severity: medium
  rule: Flow §6.1, docs/team.md → Worktrees
  location: docs/ai-development-flow.md:386
  problem: Baris Full mewajibkan contract SHA. `docs/team.md:430` dan `orchestrator/SKILL.md:148` memakai Fork SHA dari plan jika tidak ada contract lock. Baris itu juga menunjuk orchestrator untuk semua merge solo, padahal `feature-execute/SKILL.md:201–215` menyediakan jalur subagent tanpa orchestrator.
  fix: Gunakan contract SHA jika tersedia dan Fork SHA dari plan untuk kasus lainnya. Batasi O7 pada pipeline. Rujuk `feature-execute` §5 untuk merge subagent dan pertahankan `ARC` sebagai pemilik merge team.

- id: F3
  severity: low
  rule: FS01, Writing standard §18
  location: .agents/skills/frontend-security-review/SKILL.md:53
  problem: Temuan r8 q1 F9 masih terbuka. Render Markdown di HEAD menghasilkan satu `<li>` dengan tiga tanda hubung literal pada baris 53–55.
  fix: Gunakan indentasi daftar bersarang yang menghasilkan tiga `<li>`. Pindahkan kalimat pengecualian ke paragraf terpisah.

- id: F4
  severity: low
  rule: Flow §2.0.1 butir 5
  location: .agents/skills/frontend-verify/SKILL.md:59
  problem: Catatan langkah 6 menyebut exit `2` saat ref hilang. Dalam perintah di baris 62, `base-branch.ts` keluar dengan kode `1` jika fetch gagal atau ref tetap hilang. `&&` mencegah `verify-greps.ts` berjalan.
  fix: Nyatakan kode keluar `1` untuk rantai langkah 6. Jelaskan bahwa exit `2` berlaku saat `verify-greps.ts` dijalankan langsung dan gagal menghitung merge base.

- id: F5
  severity: low
  rule: Writing standard §7
  location: docs/ai-development-flow.md:348
  problem: Kalimat baru tentang boundary question memuat 27 kata termasuk rujukan, dua kata di atas batas deskriptif.
  fix: Ringkas kalimat sambil mempertahankan tier Standard dan Full, waktu pertanyaan, dan syarat bahwa holder sesi juga memegang posisi berikutnya.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed in a54dba91e |
| F2 | fixed in a54dba91e |
| F3 | fixed in a54dba91e |
| F4 | fixed in a54dba91e |
| F5 | fixed in a54dba91e |

Candidate lessons: s1 F1 extends L434 (exact ref through `show-ref --verify`); no new lesson.
