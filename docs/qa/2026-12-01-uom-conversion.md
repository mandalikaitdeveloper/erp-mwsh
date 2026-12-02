# QA: unit conversion

Date: 2026-12-02 · Branch: `feature/uom-conversion` · Plan: [2026-12-01-uom-conversion](../plans/2026-12-01-uom-conversion.md)
Modules: [master/unit-conversion](../modules/master/unit-conversion/README.md), [master/unit](../modules/master/unit/README.md), [item](../modules/item/README.md)
Head commit: `e4f3c6356` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael, 2026-12-02

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

## Environment

- API: `http://localhost:3110` (worktree `feature-UOM`, own worker) · Web: `http://localhost:3111` (`vite dev --strictPort`, `VITE_API_URL` = the API) · Database: `flamboyan_uom_contract` (seeded QA clone, never production) · Redis: test server 6380, index 12 (empty at start)
- Accounts per role (created by `.design-board/qa/uom-conversion/setup.ts`; one QA position per role; password kept out of the report):
  `qa-unit-editor` → `master:unit:read`, `create`, `update`, `delete`; `qa-unit-reader` → `master:unit:read`; `qa-item-editor` → `item:rm:read`, `item:rm:write`, `item:fg:read`, `item:fg:write`; `qa-no-key` → no key.
- Tools: API harness `.design-board/qa/uom-conversion/bb-api.ts` (fetch; result file `bb-api-mx51gkeb.json`), Orca embedded browser (split pane), `psql` read-only for the activity log. Screenshots: `.design-board/qa/uom-conversion/shots/`.

## Black box

API cases ran on head `2913d79c6` (no backend change after it); browser cases ran on `2913d79c6` and, for Q1, again on `e4f3c6356`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Unit editor POSTs "Absorb 0.6MM" (base KG, 5 levels with branches) | 201; detail shows `5000 KG = 150 PACK` as entered | 201; first level 5000 KG = 150 PACK, 5 levels | PASS | bb-api BB1 |
| BB2 | AC2 | negative | Same name, lower case | 409 on `name` | 409 "Nama konversi sudah dipakai" on `name` | PASS | bb-api BB2 |
| BB3 | AC3 | negative | LEMBAR twice; KG under PACK | 422 each | 422 "Satuan sudah ada di konversi ini" `levels.2.child_unit_id`; 422 "Satuan dasar tidak boleh menjadi satuan anak" | PASS | bb-api BB3, BB3b |
| BB4 | AC4 | main | Cek hitung 1 PCS KTP → KG; 1 PACK → KG (API); same in the side panel (browser) | `0.001437`; `33.333333`; UI "0,001437 KG" | `0.001437`; `33.333333`; UI "Hasil: 0,001437 KG" | PASS | bb-api BB4, BB4b; shots/ui6-cek-hitung.png |
| BB5 | AC5 | boundary | 562500 PCS KTL → LEMBAR and → KG | `2197.265625`; `732.421875` | `2197.265625`; `732.421875` | PASS | bb-api BB5 |
| BB6 | AC6 | main | 1 PCS KTL → PCS KTP | `0.90625` | `0.90625` | PASS | bb-api BB6 |
| BB7 | AC7 | negative | Convert from ML (not in the conversion) | 422 "Satuan tidak ada di konversi ini" | 422 on `from_unit_id` with the message | PASS | bb-api BB7 |
| BB8 | AC8 | main | Item editor creates RM item KA-0.6MM, unit KG, with the conversion; opens the RM side panel | 201; lines `1 PACK = 33,333333 KG`, `1 LEMBAR = 0,333333 KG`, `1 PCS KTP = 0,001437 KG` | 201 with `unit_conversion`; panel lines as expected (account without `master:unit:*`, A6) | PASS | bb-api BB8; shots/ui8-item-panel.png |
| BB9 | AC9 | negative | RM item unit PCS with a KG-base conversion | 422 on `unit_conversion_id` | 422 "Satuan item harus sama dengan satuan dasar konversi" | PASS | bb-api BB9 |
| BB10 | AC10 | main | FG item unit PCS with a PCS-base conversion | 201 | 201 with the conversion | PASS | bb-api BB10 |
| BB11 | AC11 | main | Item without a conversion | 201, `unit_conversion` null | 201, null | PASS | bb-api BB11 |
| BB12 | AC12 | main | Change `5000 KG = 150 PACK` to 140 (API); then in the browser rename and change 150 → 140 on conversion #67 | 200; next read `1 LEMBAR = 0.357143 KG`; log holds old and new | API 200, `0.357143`; log "levels [5000 KG = 150 PACK …] -> [5000 KG = 140 PACK …]"; browser save (after Q1) version 3, log "150 PACK UI -> 140 PACK UI" | PASS | bb-api BB12; `logging_activities` rows; shots/ui10-q1-retest-saved.png |
| BB12b | AC12 | negative | PUT with the old version | 409 `STALE_VERSION` | 409 `STALE_VERSION` | PASS | bb-api BB12b |
| BB13 | AC13 | negative | Remove the LEMBAR level, keep its children (API); side panel row with children (browser) | 422 on the orphan rows; remove control disabled with a reason | 422 on `levels.1.parent_unit_id`; "Hapus tingkat 1/2" disabled and "Hapus tingkat anak terlebih dahulu." shown | PASS | bb-api BB13; shots/ui4-edit-panel.png |
| BB14 | AC14 | negative | Change the base unit while an item uses the conversion | 409 on `base_unit_id` | 409 "Satuan dasar tidak bisa diubah selama item memakai konversi ini" | PASS | bb-api BB14 |
| BB15 | AC15 | negative + main | Delete while used; clear the item conversion; delete again | 409 "Konversi masih digunakan oleh 1 item"; then 200 | 409 with the message; clear 200; delete 200 | PASS | bb-api BB15, BB15b |
| BB16 | AC16 | negative | Delete unit KG (used by items) and PACK (level unit only) | 409, never 500 | 409 and 409 | PASS | bb-api BB16 |
| BB17 | AC17 | negative | Change the item unit to PCS while its conversion base is KG | 422 on `unit` | 422 "Satuan harus sama dengan satuan dasar konversi. Hapus konversi dulu" | PASS | bb-api BB17 |
| BB18 | AC18 | main | 60+ conversions: API pages; browser tab Konversi scroll; search "absorb" | pages of 20; scroll loads the rest; search shows only matches | API page 1 and 3 hold 20 of 60; browser "Menampilkan 64 dari 64" after scroll; URL `conversion_search=absorb`, "Menampilkan 1 dari 1" | PASS | bb-api BB18; shots/ui1-conversion-tab.png, ui2-scrolled-64.png, ui3-search-absorb.png |
| BB18b | AC18 | boundary | Search of 101 characters (API) | 422 | 422 | PASS | bb-api BB18b |
| BB19 | AC19 | boundary | Levels 0, -1, 1000000001, 0.0000001; and 1000000000 with 0.000001 | 422 each; the bounds accepted | 422 ×4; 201 | PASS | bb-api BB19 |
| BB20 | AB1 | permission | No token on list, detail, create | 401 | 401 ×3 | PASS | bb-api BB20 |
| BB21 | Q14, AB1 | permission | `qa-no-key`: list, detail, convert, create | 200, 403, 403, 403 | 200, 403, 403, 403 | PASS | bb-api BB21 |
| BB22 | A6, AB1 | permission | `qa-item-editor`: detail, convert, create | 200, 403, 403 | 200, 403, 403 | PASS | bb-api BB22 |
| BB23 | AB1 | permission | `qa-unit-reader`: detail, convert 12 PCS → DUS, create, delete | 200, 200 (`1`), 403, 403 | 200, 200 `1`, 403, 403 | PASS | bb-api BB23 |
| BB24 | AB7 | negative | Body with `units` / `value_in_base` | 422 | 422 | PASS | bb-api BB24 |
| BB25 | AB2 | negative | Two parallel creates of one name | one 201, one 409 | 201, 409 | PASS | bb-api BB25 |
| BB26 | D1, D2 (ui.md) | main | Open `/master/unit?tab=conversion` as unit editor | tabs Satuan and Konversi; one primary action "Tambah Konversi"; bold names; counts right-aligned | as expected | PASS | shots/ui1-conversion-tab.png |
| BB27 | ui.md (Buang) | state | Change Nama in the side panel, press Batal | "Buang perubahan?" with Buang; Buang closes the panel and clears `panel`/`id` | as expected | PASS | shots/ui7-discard.png |
| BB28 | AC12 (UI), Q1 | main | Open "Ubah" on a saved KG-base conversion, press Simpan without changes | base and first parent show KG; PUT sent | before fix: both empty, "Satuan wajib diisi" ×2, no PUT (Q1); after `f4f4c545f`: both KG, PUT 200 | PASS (after fix) | shots/ui5-edit-save-blocked.png (fail), ui10-q1-retest-saved.png (pass) |
| BB29 | N3 (plan) | main | Item editor changes the RM item name and saves | the stored conversion stays | DB: name changed, version 2, `unit_conversion_id` 67 kept | PASS | shots/ui9-item-save.png; `items` row |

Cases without a browser run, covered by automated UI tests instead: the read-only "Lihat" panel (`unit-conversion-sheet.test.tsx:57`), loading skeleton and lookup error retry (`:261`), and the destructive error Alerts (`unit-conversion-list.test.tsx:129`). The 429 path does not apply (no rate-limited route was added).

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/prisma/migrations/20261201130000_unit_conversions/migration.sql` (`unit_conversions_name_lower_key`); `unit-conversion.service.ts:184-191` (`isNameIndexViolation`, `mapWriteError`) | unique on create and rename; P2002 → 409 | `unit-conversion.service.test.ts:162` AC2, `:372` BR1; `unit-conversion.migration.test.ts:107,115` | PASS | |
| WB2 | BR2 | `unit-conversion.service.ts:121` (`treeIssues`) | parent = base or earlier child; else 422 | `unit-conversion.service.test.ts:184`, `:209` | PASS | |
| WB3 | BR3 | shared `refineUnitConversionLevels`; CHECK `unit_conversion_levels_not_self_check`; unique `(conversion_id, child_unit_id)` | repeat, self, child = base | `unit-conversion.service.test.ts:195`; `unit-conversion.migration.test.ts:93,99`; web `unit-conversion-sheet.test.tsx:201` | PASS | |
| WB4 | BR4 | `unit-conversion.service.ts:82` (`unitValuesInTreeOrder`) | branches, depth first | `unit-conversion.service.test.ts:140` | PASS | |
| WB5 | BR5 | `apps/api/src/lib/unit-ratio.ts:32-60`; `unit-conversion.service.ts:76` (`levelFactor`), `:249` (`convert`) | exact bigint fractions; half-up 6 decimals | `unit-ratio.test.ts:42-107`; `unit-conversion.service.test.ts:252,268,278,282,286` | PASS | no Number arithmetic on a value (D07) |
| WB6 | BR6 | `unit-conversion.service.ts:249` | unit outside the conversion → 422 on the field | `unit-conversion.service.test.ts:296,308`; routes `:240` | PASS | |
| WB7 | BR7 | `item/shared/item.shared.ts:143-150` (conversion field errors), create path `:338`; composite FK `items_unit_conversion_id_unit_id_fkey` | base = item unit; missing id; FK race | `item-unit-conversion.test.ts:87,100,109,118,231,242,287`; migration `:147,154` | PASS | |
| WB8 | BR8 | `item.shared.ts` (null conversion path); `import-classify.shared.ts` | item without a conversion unchanged, also by import | `item-unit-conversion.test.ts:127,138,252`; `import.unit-conversion.test.ts:119` | PASS | |
| WB9 | BR9 | `unit-conversion.service.ts:295` (`update`: conditional version update, levels replaced as a set); controller log | change applies to next read; old and new values logged | `unit-conversion.service.test.ts:327,345,357,411`; routes `:339,358` | PASS | |
| WB10 | BR10 | `treeIssues` (orphan rows); web `unit-conversion-level-rows.tsx` (disabled remove with reason) | remove a parent with children | `unit-conversion.service.test.ts:387,398`; web `unit-conversion-sheet.test.tsx:63,233` | PASS | |
| WB11 | BR11 | `update` base check (`baseUnitUsed`, `:62`); FK `ON UPDATE RESTRICT` fallback | base change while used; race | `unit-conversion.service.test.ts:425,439,472`; migration `:169` | PASS | |
| WB12 | BR12 | `unit-conversion.service.ts:338` (`remove`, `inUse`); FK `ON DELETE RESTRICT` | delete while used; race | `unit-conversion.service.test.ts:484,507`; routes `:417`; migration `:177` | PASS | |
| WB13 | BR13 | `master/unit/unit.service.ts:16` (`UNIT_USAGE_COUNT`), `:31` (`mapDeleteError`) | item, base, level parent and child; FK race P2003/P2039 | `unit.service.test.ts:169,180,190,206,215,244,258` | PASS | L395 |
| WB14 | BR14 | `item.shared.ts:150`; `import-classify.shared.ts:21,35`; `import/bulk/bulk.upsert.ts:45` (`lockedWithConversionBase`), lock statement without a JOIN | edit and import unit change away from the base; held-lock race | `item-unit-conversion.test.ts:195,207,220`; `import.unit-conversion.test.ts:78,97,106,133,153` | PASS | branch r1 B3-F1 fixed |
| WB15 | BR15 | `unit-conversion.route.ts` (`GET /:id/convert`, `master:unit:read`); web `unit-conversion-check.tsx` | saves nothing; Enter runs the check; retry | routes `:224`; web `unit-conversion-sheet.test.tsx:75,81,136,172` | PASS | |
| WB16 | BR16 | `item.shared.ts:67,89` (select and map `unit_conversion`); web `item-unit-conversion-field.tsx` | list and detail carry the conversion; lines in base unit | `item-unit-conversion.test.ts:262`; web `item-unit-conversion-field.test.tsx:18,40,115` | PASS | |
| WB17 | BR17 | `unit-conversion.service.ts:193` (`list`: search, base filter, counts in one batch); web list with `conversion_search` | search, page, infinite | `unit-conversion.service.test.ts:560,583,594` (D09); web `unit-conversion-list.test.tsx:33,92,98,113` | PASS | |
| WB18 | BR18 | shared quantity rules (6 decimals, ≤ 1e9, ≤ 19 levels); CHECK `unit_conversion_levels_quantity_check` | bounds in schema and database | `unit-conversion.service.test.ts:231`; migration `:78,84`; web `unit-conversion-sheet.test.tsx:45,233` | PASS | |
| WB19 | Q1 | `apps/web/src/features/master/unit-conversion/components/unit-conversion-level-rows.tsx:12` (`UnitSelect` ignores `""`) | Radix empty value on reset no longer clears the base | `unit-conversion-sheet.test.tsx:26` (RED before `f4f4c545f`, GREEN after) | PASS | QA finding Q1 |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-01-uom-conversion-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-01-uom-conversion-fe-security.md` | 0 | PASS |

CODE review (another model family): track be `codex:gpt-6-luna` r2 APPROVED (`docs/reviews/2026-12-01-uom-conversion-code-be-r2.md`); track fe `claude:sonnet` r3 APPROVED (`…-code-fe-r3.md`); whole branch `agy gemini-4-neon-high` r3 APPROVED (`…-code-branch-r3.md`); the Q1 fix delta in round 4 (`…-code-branch-r4.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | high | BB28 | Editing a saved conversion in the side panel showed "Satuan dasar" and "Satuan induk 1" empty (hidden select value `""`); Simpan stopped with "Satuan wajib diisi" and sent no PUT. Cause: Radix Select called `onValueChange("")` and `UnitSelect` wrote `Number("") = 0`; the parent cleanup then cleared the first parent | FE | fixed in `f4f4c545f` (merged `e4f3c6356`); browser retest PASS |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA holder), 2026-12-02, at the end stop. Final gates green on `4831c1245` (plan ledger, verify rows).
