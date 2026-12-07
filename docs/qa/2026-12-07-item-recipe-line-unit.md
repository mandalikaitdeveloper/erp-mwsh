# QA: item recipe line unit (Foundation F1)

Date: 2026-12-07 · Branch: `feature/item-recipe-line-unit` · Plan: [2026-12-07-item-recipe-line-unit](../plans/2026-12-07-item-recipe-line-unit.md)
Modules: [production recipe](../modules/production/recipe/README.md), [master unit conversion](../modules/master/unit-conversion/README.md), [item](../modules/item/api.md)
Head commit: `86bb21868` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA, session claude:opus-5-5), 2026-12-07

## Environment

- API: `http://localhost:3110` (worktree build at `86bb21868`, worker on) · Web: `http://localhost:3112` (Vite dev) · Database: `flamboyan_irlu_contract` (track development database with the repo seed; never the production database). Test Redis 6380 index 15.
- Accounts per role: developer role (seed developer account) for every write and read case. The 401 and 403 cases are covered by the route tests (WB rows), not by a second live account.
- Tools: API black box with a Python urllib script (`/tmp/item-recipe-line-unit/qa-bb.py`, outside the repo); live browser in the Orca embedded browser (Haiku subagent, screenshots checked by the QA session).
- QA data (outside the repo, `/tmp/item-recipe-line-unit/qa-seed.py`): the fixtures of README AC86–AC106: conversions "Absorb 0.6MM" (`5000 KG = 150 PACK`, `1 PACK = 100 LEMBAR`, `1 LEMBAR = 232 PCS KTP / 256 PCS KTL / 580 PCS KTP-PEL`), "Absorb 0.4MM" (`5000 KG = 200 PACK`, `1 PACK = 100 LEMBAR`, `1 LEMBAR = 144 PCS KTB`), "Shrink A" (`1 ROLL = 500 PCS`); RM items KA-0.6MM, KA-0.4MM (KG), SHR-A (ROLL), SHR-B and BTL-30 (PCS); FG items KTP-GOR, KTL-GOR, GOR-30.

Baseline on `86bb21868` (full, all exit 0): `bun run --cwd apps/api test` 12353 pass 0 fail; `test:migration` 757 pass; `packages/shared gate` 3085 pass; `check-parity --strict` 0 error 0 warn; `apps/web gate` 6053 pass; `apps/web test:ui` 4927 pass; `check:security` PASS (81 changed files, 2 scopes). Logs: `/tmp/item-recipe-line-unit/o7/`.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC86 | main | PUT recipe KTP-GOR: KA-0.6MM 1 PCS KTP | 200; `unit` PCS KTP; `quantity_in_item_unit` 0.001437 | 200, PCS KTP, 0.001437 | PASS | qa-bb.py |
| BB2 | AC86, AC43 | main (UI) | Expand KTP-GOR in the list | "1 PCS KTP" and "= 0,001437 KG" | as expected | PASS | qa-shots/b1-row.png |
| BB3 | AC87 | main | KA-0.6MM 1 PCS KTL and 1 PCS KTP-PEL | 0.001302 and 0.000575 | 0.001302, 0.000575 | PASS | qa-bb.py |
| BB4 | AC88 | main | KA-0.4MM 1 PCS KTB | 0.001736 | 0.001736 | PASS | qa-bb.py |
| BB5 | AC89 | boundary | KA-0.6MM 1000 PCS KTP | 1.436782, not 1.437 | 1.436782 | PASS | qa-bb.py |
| BB6 | AC90 | negative | Line unit ML, then PCS KTB, for KA-0.6MM | 400 `INVALID_RECIPE_UNIT`, no change | 400 twice | PASS | qa-bb.py |
| BB7 | AC91 | main + negative | BTL-30 with PCS, without a unit, with ROLL | 200, 200 (PCS), 400 | 200, 200 (PCS), 400 | PASS | qa-bb.py |
| BB8 | AC92 | main | SHR-A 2 PCS and SHR-B 2 (default) | SHR-A 0.004 ROLL; SHR-B unit PCS, `unit_id` null | as expected | PASS | qa-bb.py |
| BB9 | AC92 | main (UI) | Expand GOR-30 | "2 PCS = 0,004 ROLL"; "2 PCS" without a second value | as expected | PASS | qa-shots/b4-shrink.png |
| BB10 | AC95 | main | Edit "Absorb 0.6MM" 150 → 140 PACK, read KTP-GOR | 0.001539 KG, line keeps 1 PCS KTP | edit 200, read 0.001539 (factor restored to 150 after the case) | PASS | qa-bb.py |
| BB11 | AC96 | boundary | Quantity 0.000001 and 0.0000001 PCS KTP | 200; 422 | 200; 422 | PASS | qa-bb.py |
| BB12 | AC97 | main | KA-0.6MM 1 PCS KTP and 0.002 default | two lines, 0.001437 and 0.002 | as expected | PASS | qa-bb.py |
| BB13 | AC98 | main (UI) | Edit sheet, KA-0.6MM unit select | KG (satuan item), PACK, LEMBAR, PCS KTP, PCS KTL, PCS KTP-PEL | same order | PASS | qa-shots/b2-options.png |
| BB14 | AC98 | main (UI) | PCS KTP, quantity 1, then 1000 | "= 0,001437 KG", "= 1,436782 KG" | as expected | PASS | qa-shots/b2-preview.png |
| BB15 | AC98 | main (UI) | Change the component to BTL-30 | unit text PCS, no select, no preview | as expected | PASS | qa-shots/b3-btl.png |
| BB16 | AC99 | main | CSV of KTP-GOR with the default columns | headers with UNIT and QUANTITY RM UNIT; PCS KTP; 0.001437 | as expected | PASS | qa-bb.py (CSV excerpt) |
| BB17 | AC100, AC101 | main + negative (UI) | Import preview of a file with UNIT `PCS KTL`, `LUSIN`, empty | Unit column; LUSIN row error "Satuan 'LUSIN' tidak ada di konversi BTL-30", group skipped; empty cell "satuan item" | as expected (execute not pressed) | PASS | qa-shots/b5-import.png |
| BB18 | AC103 | negative | Save "Absorb 0.6MM" without PCS KTP | 409 `UNIT_IN_RECIPE_LINE` naming KTP-GOR | 409, "Satuan PCS KTP masih dipakai di resep: KTP-GOR. Ubah baris resep itu dulu." | PASS | qa-bb.py |
| BB19 | AC105 | negative (API) | Clear the conversion of KA-0.6MM | 409 `UNIT_IN_RECIPE_LINE` | 409 naming KTL-GOR, KTP-GOR | PASS | qa-bb.py |
| BB20 | AC105 | negative (UI) | RM form KA-0.6MM, Konversi "Tanpa konversi", Simpan | form stays open with the server message, not a generic failure | as expected | PASS | qa-shots/b6-rm-409.png |
| BB21 | AB20 | negative | Save body with `quantity_in_item_unit` | 422 | 422 | PASS | qa-bb.py |
| BB22 | AC94 | main | GOR-30 line BTL-30 1 (default); edit BTL-30 unit PCS → BOX | line reads 1 BOX | 1 BOX | PASS | qa-bb2.py |
| BB23 | AC106 | main + negative | KA-0.6MM to a conversion without PCS KTP, then to "Absorb 0.6MM B" (has PCS KTP); read KTP-GOR | 409; 200; value from B 0.001437 | 409 `UNIT_IN_RECIPE_LINE`; 200; 0.001437 | PASS | qa-bb2.py |
| BB24 | AC104 | negative | Move KTP-GOR to Trash (recipe kept), then remove PCS KTP from its conversion | 409 naming KTP-GOR | 200 Trash; 409 "Satuan PCS KTP masih dipakai di resep: KTP-GOR. …" | PASS | qa-bb2.py |
| BB25 | AC93 | automated | Need = demand 100 × 2 PCS at 1/500 ROLL × size 30 | 12 ROLL | 12 | PASS | `packages/shared/src/lib/unit-ratio.test.ts` (AC93), shared gate 3085 pass |
| BB26 | AC102 | automated | Preview with PCS KTP, clear the conversion before execute | the worker marks the row and skips the group | as expected | PASS | `import.worker.test.ts` (AC102), api suite 12353 pass |
| BB27 | AC107 | automated | 3 recipes, 5 lines, run the migration | 5 lines, same quantities, `unit_id` null | as expected | PASS | `production-recipe-line-unit.migration.test.ts`, test:migration 757 pass |

Evidence paths are outside the repo: `/tmp/item-recipe-line-unit/qa-shots/`, `/tmp/item-recipe-line-unit/qa-bb.py`, and `qa-bb2.py`. BB25–BB27 run as automated tests, because a live session cannot hold their set-up (a timed change between preview and execute, a migration on old rows, a documented formula without a screen). Every AC86–AC107 row has a case.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR37 | `apps/api/src/modules/application/production/recipe/recipe-write.shared.ts:185` (`normalizeLineUnits`) | item unit stored as null; other unit kept | `recipe.save.test.ts` (AC86, AC91, BR37 null) | PASS | |
| WB2 | BR38 | `recipe-write.shared.ts:177` (`invalidUnitError`), `:185` | unit outside the options → 400 | `recipe.routes.test.ts` (AC90, AC91, AB20) | PASS | |
| WB3 | BR39 | `packages/shared/src/lib/unit-ratio.ts:61-70` and `recipe-write.shared.ts:121` (`lineUnitFields`) | exact fraction, rounding only at the end | `packages/shared/src/lib/unit-ratio.test.ts` (AC89, AC93), `recipe.save.test.ts` (AC89) | PASS | |
| WB4 | BR40 | `recipe-read.shared.ts:98` (levels read at each read) | factor edit changes the next read | `recipe.read.test.ts` (AC95) | PASS | |
| WB5 | BR41 | `packages/shared/src/production/recipe/recipe.schema.ts` (line quantity) | bounds on the line unit quantity | `recipe.schema.test.ts` (AC96), `recipe.routes.test.ts` | PASS | |
| WB6 | BR42 | `recipe-write.shared.ts:225` (`replaceRecipe`) | repeated component with two units | `recipe.save.test.ts` (AC97) | PASS | |
| WB7 | BR43 | `apps/web/src/features/production/recipe/components/recipe-sheet-lines.tsx`, `recipe-item-row.tsx`, `recipe-unit.ts` | select, preview, reset, row value | `recipe-sheet.test.tsx` (AC98), `recipe-item-row.test.tsx` (AC86, AC92), `recipe-unit.test.ts` | PASS | |
| WB8 | BR44 | `recipe-report.shared.ts:26-35`, `:149` | UNIT and QUANTITY RM UNIT cells; a line unit outside its conversion fails the report (500) | `recipe.report.test.ts` (AC99, AB23, corrupted line) | PASS | |
| WB9 | BR45 | `import/import-classify.shared.ts:101-106` (`resolveUnit`, 60-character echo), `import/import.service.ts:76` (fingerprint tuple), `import/bulk/bulk.upsert.ts:134` (`checkUnits`) | cell match, row error, hash with `unit_id`, worker re-check under the locks | `import.preview.test.ts`, `import.worker.test.ts` (AC102, D14 wait), `import.roundtrip.test.ts` (AC99) | PASS | |
| WB10 | BR46 | `apps/api/src/lib/recipe-usage.ts:85` (`findLineUnitUsage`), `:123`; `master/unit-conversion/unit-conversion.service.ts:309-310` | unit removed while used → 409; Trash recipes count | `unit-conversion.routes.test.ts` (AC103, AC104), `recipe-usage.test.ts` | PASS | |
| WB11 | BR47 | `item/shared/item.shared.ts:174` (`lockConversionUnits`), `:187-196` (`assertLineUnitsKept`) | clear or change of the conversion → 409; target conversion `FOR SHARE` | `item-unit-conversion.test.ts` (AC105, AC106), `recipe.race.test.ts` (AB22a, AB22b, AB22c) | PASS | |
| WB12 | BR48 | `apps/api/prisma/migrations/20261207120000_production_recipe_line_unit/migration.sql` | ADD COLUMN, index, FK only; no backfill | `apps/api/src/test/migration/production-recipe-line-unit.migration.test.ts` (AC107) | PASS | |
| WB13 | AB21 | `recipe-write.shared.ts:52` (`lockConversionsInOrder`) | save vs conversion edit, both orders | `recipe.race.test.ts` (AB21a, AB21b; mutation check) | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-07-item-recipe-line-unit-be-security.md` | 0 (F1 medium fixed in T10) | PASS |
| fe | `docs/reviews/2026-12-07-item-recipe-line-unit-fe-security.md` | 0 | PASS |

`bun run check:security` on `86bb21868`: PASS.

CODE review (another model family): `codex:gpt-6-luna` medium. Track fe round 1 APPROVED (`docs/reviews/2026-12-07-item-recipe-line-unit-code-fe.md`); track be round 2 APPROVED after one medium fix (`docs/reviews/2026-12-07-item-recipe-line-unit-code-be.md`); whole branch at `86bb21868` APPROVED, no finding (integration of contract, backend, and frontend; routes keep `validate` and `requirePerm`; the web preview and the server value use one shared helper; records).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | QA set-up | `POST /api/app/master/unit` creates a second unit with an existing name (slug `kg-2`), while the item form resolves the unit by its slug. A user can then pick a conversion whose base unit is a different "KG" and get 422 "Satuan item harus sama dengan satuan dasar konversi". Behavior from before F1 (unit master), not a change of this branch | ARC | open, outside F1: follow-up issue #796 (candidate for F3, master data guards) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA), 2026-12-07.
