# Item S12f — DESIGN review r3

- Reviewed SHA: `013724f71`; previous record: `2026-12-21-item-s12f-design-r2.md`; delta `e37ba648b..013724f71` (98 lines).
- Reviewer: `codex:gpt-6-luna`, effort medium, `cli` row `codex exec -s read-only`, `CODEX_HOME=~/.codex`; two delta
  slices; `git status --short` empty before and after.
- Result: **APPROVED** (both slices). The DESIGN loop closes at `013724f71`.

## Slice d1

Verdict: APPROVED
Summary: [Certain] D1 delta fixes B21 and B22. Transfer-condition blocker matches both migration CHECK bodies; hashes specify row identity and content for each history stage.
Findings:
- None.
Coverage: `review-013724f71.diff` (all 150 lines); `docs/reviews/2026-12-21-item-s12f-design-r2.md` (B21, B22 and dispositions); `apps/api/prisma/migrations/20261205100100_item_stock_s7e_documents/migration.sql` lines 230–231, 246; CHECK definitions.
Limitations: Hash logic itself not executable here; slice defines comparison tuples but does not specify hashing/encoding or uniqueness semantics. No code or database execution requested.
## Slice d2

Verdict: APPROVED  
Summary: [Certain] AC64 clarifies copied versus listed attachments. Flow and A8 close C11/C12 using runbook cutover order. Readers table names missing LEGACY product readers from prior round.  
Findings:
Coverage: `review-013724f71.diff` lines 1–150; `docs/reviews/2026-12-21-item-s12f-design-r2.md` lines 1–150; `docs/modules/item/release/runbook.md` lines 1–120. Verified AC64, A8, flow §6 timing, runbook §4, and documented reader changes.  
Limitations: Could not independently verify every file returned by requested `rg` pipeline or check diff beyond first 150 lines; allowed command limits permit only one file per command and 150 lines at a time.
## Notes

- D1 limitation (hash encoding): the plan task of the script stage names the encoding (sorted tuples as text, md5),
  as the S12a `stock_key_hash` in `apps/api/scripts/item-migration/control-totals.ts`.
- D2 limitation (150 lines): the delta has 98 lines, so the slice read all of it.
