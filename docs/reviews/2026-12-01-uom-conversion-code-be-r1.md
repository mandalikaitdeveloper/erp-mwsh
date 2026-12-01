# CODE review r1 — unit conversion, track be

Reviewed SHA: 4d60cf941 (branch `feature/uom-conversion-be`, diff `971a65c6e..4d60cf941`, 23 files) · Reviewer: codex:gpt-6-luna, effort medium (Orca workers, detached review worktree, 5 slices of at most 5 files) · Builder: claude:sonnet · Date: 2026-12-01

## Slice results

| Slice | Files | Verdict | Findings |
|---|---|---|---|
| 1 | `lib/unit-ratio.ts`, `unit-conversion.schema.ts`, `unit-conversion.service.ts`, `test/lib/unit-ratio.test.ts`, `unit-conversion.service.test.ts` | REVISE | F1-1 medium |
| 2 | `unit-conversion.controller.ts`, `unit-conversion.route.ts`, `master.route.ts`, `unit-conversion.routes.test.ts`, `scripts/check-security-quality.ts` | REVISE | F2-1 medium |
| 3 | `item/shared/item.shared.ts`, `item-unit-conversion.test.ts`, `item/fg/routes.test.ts`, `item-list.test.ts` | APPROVED | none |
| 4 | `bulk.upsert.ts`, `import-classify.shared.ts`, `import.service.ts`, `import.unit-conversion.test.ts` | APPROVED | none |
| 5 | `master/unit/unit.service.ts`, `unit.service.test.ts`, `unit.routes.test.ts`, `scripts/__tests__/check-security-quality.test.ts`, be security evidence | first run BLOCKED (tool output truncated; not a finding); retry (ctx_c4ce63b7c574) REVISE | F5-1 medium |

## Findings (verbatim) and dispositions

- F1-1 — medium, D07, `apps/api/src/lib/unit-ratio.ts:27`. "parseRatio menolak notasi eksponen seperti 1e-7, tetapi pemanggil levelFactor menggunakan Decimal.toFixed() tanpa presisi; hasilnya dapat memakai notasi eksponen untuk nilai Decimal kecil yang sah, sehingga konversi gagal dengan INVALID_UNIT_RATIO." Fix proposed: format Decimal without exponent before parsing.
  **Rejected.** `Prisma.Decimal.toFixed()` without an argument always returns normal notation: a probe on 2026-12-01 printed `0.0000001` for `toFixed()` and `1e-7` only for `toString()` (`unit-conversion.service.ts:77` calls `toFixed()`). The stored value also has at most 6 decimals and is above 0 (column `Decimal(16, 6)`, CHECK `unit_conversion_levels_quantity_check`).
- F2-1 — medium, S01, `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts`. "Tes daftar hanya membuktikan token aktif tanpa permission mendapat 200 … Tidak ada kasus akun nonaktif yang membuktikan middleware active menolak akses." Fix proposed: add a test with an inactive account.
  **Accepted.** `requireActive` is mounted for every application route (`app.routes.ts:24`), but no test proves it on this global lookup read. Fix dispatch to the be owner (ctx_fcb2aa943457).

- F5-1 — medium, D14, `apps/api/src/modules/application/master/unit/unit.service.ts:190`. "bulkRemove memeriksa referensi melalui findMany lalu menjalankan deleteMany; FK error dari deleteMany kemungkinan Prisma P2003 dan dipetakan ke UNIT_IN_USE hanya jika helper mengenal error tersebut. Perlu verifikasi helper." Fix proposed: map P2003 and test a concurrent reference against bulkRemove.
  **Rejected with evidence.** The `bulkRemove` catch calls `mapDeleteError`, which maps `isPrismaForeignKeyError` (P2003 and, by the message text, P2039; `apps/api/src/lib/prisma-errors.ts:36-39`, lesson L389) to 409 `UNIT_IN_USE`. The requested race test exists: `apps/api/src/test/master/unit/unit.service.test.ts:258` "bulkRemove maps the FK error P2003 to 409 when an item insert wins the race (D14)". The retry reviewer also states it could not finish reading the slice.

## Candidate lessons

- Slice 5: a reviewer run with truncated tool output answered BLOCKED. The retry spec asks for 150-line reads (`.agents/prompt-review.md` rule 8 already says so for `cli` reviewers; Orca reviewers hit it too). Decide at close-out whether it needs a lesson.
