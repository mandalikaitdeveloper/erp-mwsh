# Review: lessons fold 2026-11-29 — DESIGN round 1

Reviewed commit: a3959a097 · Base: origin/staging · Stage: DESIGN (workflow docs, lessons fold)
Reviewer: Codex CLI · Model: gpt-6-luna · Effort: high · Mode: `codex exec -s read-only`
Reviewer choice: the user approved the fold plan that named a Codex DESIGN review; model and effort
reuse the same day's answer for `docs/schema-rule-revision`.

## Reviewer reply

Verdict: REVISE
Summary: Satu temuan medium: aturan L347 meminta commit setelah plan disetujui, tetapi langkahnya menempatkan commit sebelum permintaan persetujuan. Perbaiki urutan agar versi plan yang sudah disetujui di-commit sebelum commit kode pertama.

Findings:
- id: F1
  severity: medium
  rule: L347
  path: .agents/skills/feature-plan/SKILL.md:38
  evidence: Langkah 5 memerintahkan “Commit the approved plan mini alone” sebelum langkah 6 meminta persetujuan dan mencatat jawabannya di `## Execution Context`.
  fix: Pindahkan instruksi commit plan yang disetujui ke setelah langkah 6, lalu pastikan commit itu terjadi sebelum commit kode pertama.

Coverage: Diff dan baris README L321–L347; seluruh baris owner yang ditambahkan; sitasi owner yang sudah ada untuk L323, L328, L332, L333, L334, dan L343; keberadaan file permission yang dirujuk.
Limitations: Tidak membuka file lesson yang dihapus, sesuai instruksi. Tidak menjalankan tes, gate, atau perintah Git.
## Dispositions

- F1 (medium, L347): accepted. The approved-plan commit line sat in step 5, before the Plan stop
  of step 6. It now follows "Record both answers" in step 6, before "Then start in mode 1".

Candidate lessons: none — a one-step placement fix of a folded line.
