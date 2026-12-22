# Item S12f — CODE review be r2

- Reviewed SHA: `a53bcde4f` (branch `feature/item-s12f-full-history-be`), delta `0994cb609..a53bcde4f` (3 files, 81 diff lines).
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only (`codex exec -s read-only`, `CODEX_HOME=$HOME/.codex`), run in the be worktree. Roster answer of the run (Execution Context; hand-off H3).
- Round: 2. Earlier findings: `docs/reviews/2026-12-21-item-s12f-be-code-r1.md`.
- Fixes in this round:
  - Bta3: `loadHistoryFractional` did not read transfer lines. A LEGACY transfer line of a paired RM with qty 2.5 became an FG line without a blocker; `stock_transfer_items` has no whole-number CHECK on its counters. The loader now reads every counter (requested, prepared, sent, received, returned, lost, pending). New test in `history-blockers.test.ts`: red first (dry run exit 0, no blocker), then 15 pass, 0 fail.
  - L107: each test broken and restored with `git apply -R`. AC54: `plan.service.ts` reads `''::text AS name` → 0 pass, 1 fail. AC65: `transfer.shared.ts` `name: ""` → 0 pass, 1 fail. Condition-document fractional test: `snapshot-history.ts` CONDITION branch `WHERE false` → 0 pass, 1 fail. Each restored run: 1 pass, 0 fail.
- Author verification: `bun run --cwd apps/api test src/test/scripts/item-migration/`: 295 pass, 0 fail.
- Result: **APPROVED**.

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Delta menambahkan blocker transfer fractional dan tes yang memicunya. Ketujuh kuantitas yang disalin pada baris transfer tercakup; query memakai tagged template dan pola set-based.

Findings:
- Tidak ada.

Coverage: Delta `/tmp/item-s12f/review-a53bcde4f`; `snapshot-history.ts` baris 1–110; `blockers.ts` baris 20–30 dan 155–175; tes blocker baris 95–130; model `StockTransferItem`; konversi transfer di `stage-history.ts`; aturan raw SQL serta D09; catatan review putaran pertama untuk Bta3 dan bukti break-restore AC54, AC65, dan condition-document.

Limitations: [Certain] H2 pada plan, tabel blocker S12f, serta `origin/feature/item-s12f-full-history` tidak diperiksa. Konteks tersebut tidak diperlukan untuk menilai delta kode yang diminta. Tidak menjalankan test atau gate.