# Merge review r1 — data-retention (origin/main #428, lesson L279 collision)

Reviewed commit: 5a5f1f775+8a4c59df0 · Reviewer: Codex CLI, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE
Summary: [Certain] Referensi L279, L280, dan L281 sudah konsisten; index berurutan dan cocok dengan Rule masing-masing. Satu guard L280 melebihi batas 20 kata.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/branch-finish/SKILL.md:116
  evidence: Guard berisi 21 kata jika `(L280)` dihitung: “Before merging main, compare new ADR and lesson numbers with origin/main; renumber this branch's file and citations on a collision (L280).”
  fix: Persingkat menjadi: “Before merging main, compare ADR and lesson numbers with origin/main; renumber this branch's files and citations on collision (L280).”

Coverage: Memeriksa diff merge dan commit 8a4c59df0; sitasi L279–L281; urutan, keunikan, dan kecocokan index dengan lesson; format template; guard dan aturan terkait; serta file yang berubah saat merge. Perubahan merge terbatas pada lesson, guard, dan catatan ledger; perubahan backend-testing berasal dari main dan mempertahankan sitasi L279.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Teks historis di `docs/reviews/` dikecualikan sesuai konteks.
## Dispositions

- F1 accepted: guard shortened to 20 words in 89e76e621.
