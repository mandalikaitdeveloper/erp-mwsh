# Item S12f — DESIGN+PLAN review r4 (scope change Q66)

- Reviewed SHA: `4c1d502b7`; delta `1425db521..4c1d502b7` (177 lines); one slice.
- Reviewer: `codex:gpt-6-luna`, effort medium, `cli` row read-only, `CODEX_HOME=~/.codex`; `git status --short` empty.

Verdict: REVISE  
Summary: Delta narrows T4, T7, T13, and AC66 to `pj` as intended. README still has old S12f scope claims, and AC58 requires broad repository search without spelling out the scope or product-code paths.

Findings:
- id: R41
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:74
  evidence: Says the port “keeps `sj_*` and `pj_account_id`,” while Q66 says the port renames QC `sj` identifiers. The stale S12f finding at lines 205–209 and Q59 answer at lines 591–592 also present `sj` rename as S12f scope.
  fix: Update these statements to distinguish historical findings from current S12f scope, and state that the port owns the `sj` rename.
- id: R42
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:355
  evidence: AC58 requires `rg -e "sj_number" -e "SURAT_JALAN"` to find no product code, but does not define search paths or exclude docs/history. The requested `rg` only covers three documents; those documents themselves contain many matches, including this row and data.md §10.
  fix: Specify product-code search paths and a bounded catalog check. Keep historical docs and the moved-to-port inventory out of the product-code absence condition.

Coverage: Full saved diff; README, data.md, and plan hits for `sj_`, `SURAT_JALAN`, `delivery_note`; plan QC/purchase tracking path search.  
Limitations: Could not inspect Prisma schema or stock-opname paths; requested command for `pj_account_id`, `pj-options`, and `StockOpnamePj` was not run. Could not verify BR/AC-to-Verification mapping across all rows beyond changes visible in diff.

## Dispositions

- R41 (medium): accepted. README Dependency now says the port renames the QC `sj` identifiers; the S12f finding counts and the Q59 answer name Q66.
- R42 (medium): accepted. AC58 and plan N0 name the catalog scope (schema `public` on the contract test database) and the product-code paths of the `rg`, with a positive control; docs, review records, and migration history are out of the check.
