# DESIGN review r1 — activity log bounded list count (#441)

- Reviewed commit: `6be2cb763`
- Reviewer: Codex CLI under Orca (dispatch `ctx_b46ec2e99e66`), model `gpt-6-luna`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Note: the reviewer put backticks inside a double-quoted `--body` (L263), so the shell removed every
  code span from the delivered body. Verdict, summary, F1, and part of F2 come from the reviewer
  transcript; the rest is the delivered body with the code spans missing.

## Reply (as received)

Verdict: BLOCKED
Summary: [Certain] Dokumen menetapkan total capped dan perubahan footer. Saya menemukan celah verifikasi flag capped dan bukti rencana indeks. Pemeriksaan  terblokir karena jalur generated Prisma client yang diminta tidak tersedia.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/activity-log/README.md:90-91; docs/modules/activity-log/ui.md:40
  evidence: AC21 hanya menguji , sedangkan  membuat  bernilai false (, ). Field  harus menjadi sinyal otoritatif; desain hanya menyebut flag opsional tanpa menjelaskan prioritasnya atau menguji nilai  pembagi 10,000, termasuk 25 dan 500.
  fix: Nyatakan bahwa  mengendalikan teks capped, lalu tambahkan acceptance coverage untuk nilai take pembagi dan bukan pembagi 10,000.
- id: F2
  severity: medium
  rule: D02
  path: docs/modules/activity-log/README.md:125; docs/modules/activity-log/data.md:32; docs/plans/2026-11-25-activity-log-bounded-count.md:109
  evidence: Keputusan no-index mengklaim Incremental Sort untuk  dan , tetapi AC20 hanya membatasi baris count. Benchmark saat ini menguji daftar tanpa filter,  deskripsi, dan  email; tidak ada pemeriksaan rencana untuk filter  dan tanggal atau kombinasi filter. Dengan trigram/bitmap filter, sumber baris dapat tidak berurutan menurut , sehingga klaim Incremental Sort tidak dijamin oleh bukti yang ditentukan.
  fix: Tambahkan verifikasi EXPLAIN untuk setiap kelompok filter dan tegaskan perilaku jika rencana memakai full Sort; sesuaikan keputusan indeks setelah hasil tersedia.
- id: F3
  severity: low
  rule: -
  path: docs/plans/2026-11-25-activity-log-bounded-count.md:49-52
  evidence: Codebase finding merujuk , tetapi file sumber berakhir sebelum baris 131; perilaku pagination ada di .
  fix: Ganti referensi baris dengan rentang yang benar.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; module README/ui/api/data/flow; Discovery plan dan seluruh delta docs; rule catalogs backend/frontend, docs/DESIGN.md; service, shared schema/boundary, pagination/table components, activity-log consumer, Prisma model, benchmark, ADR 0013. Saya memeriksa AC12–AC22 secara hitung dan skenario, serta permission matrix dan SOP decisions.
Limitations:  tidak ada, dan  juga tidak tersedia. Karena itu saya tidak dapat memverifikasi dukungan  pada ; saya tidak menjalankan tes atau gate.
F1 evidence from the transcript: "AC21 hanya menguji `take=20`, sedangkan `total=10,000` membuat
`isListWindowCapped(10000, 20)` bernilai false (`ceil=500`, `maxListPage=500`). Field `total_capped`
harus menjadi sinyal otoritatif ... menguji nilai `take` pembagi 10,000, termasuk 25 dan 500."

## Dispositions

- Verdict BLOCKED: cause on the author side. The spec named a Prisma client path under
  `node_modules/.bun/` that exists only in the feature worktree; the review worktree has no
  `node_modules`. Fix: round 2 gets the excerpt of `LoggingActivityCountArgs` in
  `/tmp/activity-log-bounded-count/prisma-count-args.txt`. Round 2 reviews the whole target again.
- F1 (medium): **accepted**. Checked: `isListWindowCapped(10000, 20)` is false
  (`packages/shared/src/lib/boundary.ts:124-126`, `maxListPage(20) = 500`). Fix: README BR10 says
  `total_capped` decides the capped display for every `take`; new AC24 (`take=30`, last page 333) and
  AC25 (`take=500`, last page 20); `ui.md` names the divisor case; plan T10 and T11 test `take` 20, 25,
  30, and 500.
- F2 (medium): **accepted**. Checked: the benchmark flows measure only no filter, `search`, and
  `email` (`apps/api/scripts/benchmark/flows.ts:63-66`). Fix: `data.md` → List read rules lists the
  expected plan per filter group as [Likely] and adds a plan check for six filter groups with the old
  and new order; README SOP D02 stops the plan on a new full Sort over more than 10,000 rows; plan T14
  runs the check.
- F3 (low): **rejected**. `apps/web/src/components/ui/table/data-table-pagination.tsx` has 138 lines at
  `6be2cb763`; line 133 holds the info text "Hanya … data pertama yang bisa dibuka". The delivered
  body lost the file names, so round 2 asks the reviewer to restate F3 if it meant another file.

## Candidate lessons

- An Orca review spec must not name a path under `node_modules/` or another gitignored path: a fresh
  review worktree has none. Quote the needed excerpt into `/tmp/<topic>/` instead.
