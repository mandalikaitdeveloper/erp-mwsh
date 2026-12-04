# DESIGN review — back-merge main #730 into staging, slice z, closing round (scope-limited)

Reviewer: codex:gpt-6.2-sol, effort high, `codex exec -s read-only` (user choice, 2026-12-04)
Reviewed commit: 474a4470e (plan delta 45b5393e2..474a4470e); review-loop step 7, after the cap of 5
Prompt: /tmp/skills-compaction/bm-prompt-z-r6.txt

## Reviewer output

Verdict: REVISE
Summary: [Certain] F2 dan F3 putaran 5 sudah diperbaiki di `474a4470e`. F1 dan F4 masih perlu perbaikan. `team:whoami` memanggil `git fetch` yang gagal menjangkau `origin/staging`, sehingga tinjauan memakai artefak lokal.

Findings:
- id: F1
  severity: medium
  rule: Flow §7
  location: docs/plans/2026-12-04-backmerge-main-730.md:58
  problem: Kolom `Evidence` masih memakai elipsis yang melewatkan catatan r1 untuk slice b, c, dan d. Pada baris 58–60, `Exit` mencatat `0 open` setelah disposisi. Flow §7 baris 518–520 meminta jumlah temuan terbuka pada SHA yang menerima verdict.
  fix: Cantumkan kelima path catatan r1. Catat 0 high serta 27, 5, dan 2 medium yang terbuka saat verdict r1, r2, dan r3. Pindahkan status setelah disposisi ke `Evidence`.
- id: F2
  severity: low
  rule: Writing standard §5
  location: docs/plans/2026-12-04-backmerge-main-730.md:73
  problem: `The r1 findings were rules that the merge did not port` mencakup 43 temuan di luar lingkup. Temuan r1 yang diterima juga mencakup perbaikan struktur tabel, sesuai `docs/reviews/2026-12-04-backmerge-main-730-design-e-r1.md:77`.
  fix: Nyatakan bahwa r1 memperbaiki 12 temuan yang diterima, termasuk aturan yang hilang dan struktur dokumen.
- id: F3
  severity: low
  rule: L421
  location: docs/plans/2026-12-04-backmerge-main-730.md:75
  problem: Ringkasan L421 berlaku untuk setiap back-merge yang mengubah `AGENTS.md`. Aturan di `docs/lessons/L421-back-merge-runs-check-workflow.md:16` menetapkan dua syarat yang hilang dari ringkasan, yaitu perubahan pada kedua cabang dan pemeriksaan sebelum push.
  fix: Tulis bahwa L421 mewajibkan `bun run check:workflow` sebelum push jika `AGENTS.md` berubah pada kedua cabang.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | fixed: all five r1 record paths; `Exit` holds the open high/medium count at the verdict; the post-disposition state moved to `Evidence` |
| F2 | fixed: the Lessons line names the 12 accepted r1 findings, rules and document structure |
| F3 | fixed: the L421 summary keeps both conditions (both branches, before the push) |

The cap is reached. The fixes touch only this plan's ledger rows and `## Record`. The user decides
whether this fix commit needs another review round (prompt-review rule 5).
