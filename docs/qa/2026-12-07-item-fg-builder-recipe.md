# QA: item FG Builder recipe (Foundation F2, S3a-2)

Date: 2026-12-07 · Branch: `feature/item-fg-builder-recipe` · Plan: [2026-12-07-item-fg-builder-recipe](../plans/2026-12-07-item-fg-builder-recipe.md)
Modules: [production/recipe](../modules/production/recipe/README.md), [item](../modules/item/README.md)
Head commit: `0b8e879da` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA), 2026-12-07

## Environment

- API: `localhost:3121` (this worktree, `bun src/server.ts`) · Web: `localhost:3122` (Vite, `VITE_API_URL=http://localhost:3121`) · Database: `flamboyan_ifbr_be` (seeded development copy, never production)
- Accounts per role: developer account (all keys) for the live run; the limited-key cases (AC72, AC111, AB17, AB24) run as route tests with tokens of exact key sets
- Tools: Orca browser tab (split pane, Haiku subagent, screenshots checked by the QA holder), Python `urllib` black-box script `.design-board/qa/item-fg-builder-recipe/qa-bb.py` (data: `.design-board/qa/item-fg-builder-recipe/qa-seed.py`); evidence stays in `.design-board/qa/item-fg-builder-recipe/` (docs/qa/README.md), `bun test`, Vitest

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC108 | main | Open `/item/fg?panel=create` with `production:recipe:write` | Stepper Identitas, Detail, Resep, Pembelian, Tinjau | "IDENTITAS", "DETAIL", "RESEP", "PEMBELIAN", "TINJAU" | PASS | live C1 `.design-board/qa/item-fg-builder-recipe/6aa14743-b0ea-4982-a899-9ddade32c59c-screenshot.png` |
| BB2 | AC108 | permission | Builder without `production:recipe:write` | Four steps, no Resep | four steps | PASS | `apps/web/src/test/item/fg/builder/fg-builder-form.test.tsx` → "shows the four steps of today without the key, and the next step after Detail is Pembelian" |
| BB3 | AC114 | main | Step Resep, KA-0.6MM, quantity 1, unit PCS KTP | "= 0,001437 KG" | "= 0,001437 KG" | PASS | live C2 `.design-board/qa/item-fg-builder-recipe/ac8afeff-faf2-4013-89f7-fd33674e97aa-screenshot.png` |
| BB4 | AC113 | main | "Tambah Bahan Baru" row BTL-NEW, Satuan PCS | Pill "Baru"; unit as text PCS | "BARU"; "PCS" text | PASS | live C3 `.design-board/qa/item-fg-builder-recipe/b3e10db7-186a-44fb-9c7f-31f466bfdab3-screenshot.png` |
| BB5 | AC113 | negative | API create with `unit_id` on a new line | 422 | 422 | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB6 | AC118 | main | Tinjau after BB3 and BB4 | Section Resep with lines, preview, "Baru", "Ubah" | as expected | PASS | live C4 `.design-board/qa/item-fg-builder-recipe/b1cbffcd-e454-4759-be40-71fde376e9d4-screenshot.png` |
| BB7 | AC54 | main | "Tambah" | FG item, new RM item, recipe together; toast | "Produk QA-FG-1 ditambahkan. 1 bahan baru dibuat."; recipe "2 bahan" | PASS | live C5 `.design-board/qa/item-fg-builder-recipe/52651dcf-80c7-4a35-8411-5d1f1d47f1a3-screenshot.png`, `.design-board/qa/item-fg-builder-recipe/5b6b41bc-13b4-4f08-84f0-22188caa9385-screenshot.png` |
| BB8 | AC45, AC71 | main | Edit GOR-30, add FO-ALK 0,70 with Size-Calc, Simpan | Stored lines load; three lines with FO-ALK twice | "3 bahan", FO-ALK 10,85 and 0,7 × ukuran FG | PASS | live C6 `.design-board/qa/item-fg-builder-recipe/6ef3aa9c-0eb1-4d65-838f-dd69974ceff4-screenshot.png` |
| BB9 | AC110 | negative | Edit, remove every line, Lanjut | "Resep minimal punya 1 bahan baku", stays on step | as expected | PASS | live C7 `.design-board/qa/item-fg-builder-recipe/f9ce4684-e4d3-46fb-8a52-8c4b349921dd-screenshot.png` |
| BB10 | AC110 | negative | API edit with `recipe.items: []` | 422, recipe unchanged | 422 | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB11 | AC119 | negative | Create with status New Launching, open Resep | Locked text, no "Tambah Bahan" | "Resep bisa diisi setelah status Active atau Discontinue" | PASS | live C8 `.design-board/qa/item-fg-builder-recipe/45fff9ac-e355-44f9-83f1-46992c79b70f-screenshot.png` |
| BB12 | AC119 | negative | API create with `recipe` and NEW_LAUNCHING | 422, no FG item | 422, item absent | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB13 | AC55 | negative | New RM SKU FO-AAA (exists), Tambah | Refused, back to Resep, error at the row SKU | "SKU sudah dipakai item lain" at FO-AAA | PASS | live C9 `.design-board/qa/item-fg-builder-recipe/4263ec59-c640-4a1b-b447-beb09e020d72-screenshot.png` |
| BB14 | AC112 | negative | API create with two new lines SKU BB-NEW | 422 at `recipe.items.1.new_item.sku` | as expected | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB15 | AC117 | boundary | API edit name + recipe at version 3 | version 4, one bump | 3 → 4 | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB16 | AC75 | negative | API edit again with version 3 | 409 STALE_VERSION | 409 STALE_VERSION | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB17 | AC115 | negative | KEM-GIF-QA holds KTB-GOR-QA; edit KTB-GOR-QA adds KEM-GIF-QA and a name | 400 RECIPE_LOOP, name unchanged | "Resep berputar: KTB-GOR-QA → KEM-GIF-QA → KTB-GOR-QA", name unchanged | PASS | `.design-board/qa/item-fg-builder-recipe/qa-bb.out` |
| BB18 | AC72 | permission | Recipe step without `production:recipe:write` | 403, nothing saved; save without step succeeds | as expected | PASS | `apps/api/src/test/item/fg/builder-recipe.test.ts` → the two tests whose titles start with "AC72:" (create and edit) |
| BB19 | AC111 | permission | New line without `item:rm:write` | Option hidden; API 403, nothing saved | as expected | PASS | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC111: without item:rm:write a new RM item answers 403 and nothing is saved; existing components still save"; `apps/web/src/test/item/fg/builder/fg-builder-step-resep.test.tsx` → "hides Tambah Bahan Baru without the key item:rm:write (AC111)" |
| BB20 | AC109 | main | Create with an empty step | FG item, no recipe | as expected | PASS | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC109: a create without `recipe` saves the FG item and no recipe"; `apps/web/src/test/item/fg/builder/builder-recipe.test.ts` → "sends no recipe for an empty create step, also with a description (BR50)" |
| BB21 | AC116 | negative | Line with an Others component | 400 INVALID_RECIPE_COMPONENT, FG absent | as expected | PASS | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC116: a component with Others on answers 400 INVALID_RECIPE_COMPONENT and the FG item does not exist" and the edit test that starts with "AC116: an edit line" |
| BB22 | AC45 (edit load) | main | Edit GOR-30 after QA-2 fix | Stored quantities load with a comma | "10,85 \| 1 \| 0,7" | PASS | `.design-board/qa/item-fg-builder-recipe/41fa7b8e-7640-4696-bea0-c90070f49e92-screenshot.png` |
| BB23 | load failure, 403 text | error states | Recipe load fails; save answers 403 | Alert "Resep tidak dapat dimuat"; text "Anda tidak punya izin menyimpan resep atau bahan baru." | as expected | PASS | `apps/web/src/test/item/fg/builder/fg-builder-form.test.tsx` → "shows an Alert with Muat Ulang when the recipe cannot load, and the save sends no recipe"; "shows one fixed text for the denied save, keeps the step, and does not blame the fields" |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR27 | `apps/api/src/modules/application/item/shared/item.shared.ts:525`, `apps/api/src/modules/application/item/shared/item.shared.ts:608` | one transaction; the graph lock first, only with `recipe` | `apps/api/src/test/item/fg/builder-recipe.race.test.ts` → "the graph lock comes before the item row lock: a Builder edit that waits on the graph lock holds no row of the FG item"; "an edit without `recipe` takes no graph lock: it saves while another writer holds the graph lock" | PASS | |
| WB2 | BR27, AB13 | `apps/api/src/modules/application/item/shared/item.shared.ts:506`, `apps/api/src/modules/application/item/shared/item.shared.ts:569`, `apps/api/src/modules/application/item/shared/item.shared.ts:672` | P2002 rolls back; `skuTakenOf` names each taken SKU at its path | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC55: a taken FG SKU and a taken new RM SKU answer one issue per taken SKU, each with its path"; "AB13: a line that fails BR6 answers 400 INVALID_RECIPE_COMPONENT and saves nothing, also the new RM item" | PASS | |
| WB3 | BR49 | `apps/web/src/features/item/fg/builder/builder.utils.ts:13` | with and without `production:recipe:write` | `apps/web/src/test/item/fg/builder/builder.utils.test.ts` → "lists Identitas, Detail, Resep, Pembelian, Tinjau in that order"; "drops the step Resep without the recipe key"; `apps/web/src/test/item/fg/builder/fg-builder-form.test.tsx` → "shows Identitas, Detail, Resep, Pembelian, Tinjau with production:recipe:write"; "shows the four steps of today without the key, and the next step after Detail is Pembelian" | PASS | |
| WB4 | BR50 | `apps/web/src/features/item/fg/builder/builder-recipe.ts:48`, `:73` | unchanged edit sends no `recipe`; a changed step sends the full set; an empty create step sends none | `apps/web/src/test/item/fg/builder/builder-recipe.test.ts` → "sends no recipe for an empty create step, also with a description (BR50)"; "sends no recipe for an unchanged edit step (AC45, BR50)"; `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC45: an edit without the step keeps the recipe" | PASS | |
| WB5 | BR51 | `apps/api/src/modules/application/item/fg/fg.controller.ts:52`, `apps/api/src/modules/application/item/fg/fg.controller.ts:55`; `packages/shared/src/item/item.schema.ts:126` | 403 before any write; strict new line; repeats 422 | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC111: without item:rm:write a new RM item answers 403 and nothing is saved; existing components still save"; "AB24: a user with item:fg:write and production:recipe:write only sends a new RM item on edit and gets 403; nothing is saved"; "AB25: a new RM item with suppliers, a conversion, Others, or a status answers 422 and saves nothing"; "AC112: two new RM items with the SKU BTL-NEW answer 422 at the path of the second, and nothing is saved" | PASS | |
| WB6 | BR52 | `apps/api/src/modules/application/item/shared/item.shared.ts:483`, `apps/api/src/modules/application/item/shared/item.shared.ts:487` | component refusals, units, loop, replace | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC116: a component with Others on answers 400 INVALID_RECIPE_COMPONENT and the FG item does not exist"; "a unit outside the conversion of the component answers 400 INVALID_RECIPE_UNIT and saves nothing"; "AC115: lines that close a loop answer 400 RECIPE_LOOP with the chain; the name and the recipe do not change" | PASS | |
| WB7 | BR53 | `apps/api/src/modules/application/item/shared/item.shared.ts:655` | one version bump; stale 409 | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC117: a new name and a changed recipe with version 3 give version 4, the new name, and the new recipe; one bump only (BR53)"; "AC75: the sheet saves with version 3 and gets version 4; the Builder with version 3 answers 409 STALE_VERSION and the recipe stays as the sheet saved it"; `apps/api/src/test/item/fg/builder-recipe.race.test.ts` → "AB27: the sheet holds the row first; the Builder then answers 409 STALE_VERSION, and its name and new RM item roll back" | PASS | |
| WB8 | BR54 | `apps/web/src/features/item/fg/builder/components/fg-builder-step-review.tsx:97`, `:114`, `:126` | form lines or stored lines; "Resep tidak diubah"; keys by line id | `apps/web/src/test/item/fg/builder/fg-builder-form.test.tsx` → "lists each line with its unit, the value in the item unit, and Ubah opens the step Resep"; "sends no recipe when the editor leaves the step unchanged, and Tinjau says so (AC45, AC118)"; `apps/web/src/test/item/fg/builder/fg-builder-step-review-keys.test.tsx` → "lists two stored lines of one component and keeps the second row when the first line leaves" | PASS | |
| WB9 | BR55 | `packages/shared/src/item/item.schema.ts:131`; `apps/web/src/features/item/fg/builder/components/fg-builder-step-resep.tsx:13` | `recipe` with NEW_LAUNCHING → 422; the step locked | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC119: `recipe` with the status NEW_LAUNCHING answers 422 and the FG item does not exist"; `apps/web/src/test/item/fg/builder/fg-builder-step-resep.test.tsx` → "shows the info Alert and no line control while the status is New Launching (BR55, AC119)"; `apps/web/src/test/item/fg/builder/builder-recipe.test.ts` → "sends no recipe for the status NEW_LAUNCHING, even with lines (BR55)" | PASS | |
| WB10 | BR35 (Q1) | `apps/web/src/features/production/recipe/components/recipe-item-row.tsx:78` | key by the line id | `apps/web/src/test/production/recipe/components/recipe-item-row.test.tsx` → "shows both rows of FO-AAA (10,85 and 0,7) and React logs no duplicate-key warning" | PASS | |
| WB11 | FF04 (Q2) | `apps/web/src/features/production/recipe/recipe-form.ts:19` | comma text of a stored quantity | `apps/web/src/test/production/recipe/recipe-form.test.ts` → "round-trips: the loaded text parses back to the stored number" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-07-item-fg-builder-recipe-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-07-item-fg-builder-recipe-fe-security.md` | 0 | PASS |

CODE review (codex gpt-6-luna medium): be r1 APPROVED, fe r1 APPROVED, branch r1 APPROVED, QA-fix delta r1 REVISE (FT08) then r2 APPROVED. Records in `docs/reviews/2026-12-07-item-fg-builder-recipe-code-*.md`. `check:security` PASS in the O7 baseline.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB8 (live) | Expanded recipe rows keyed by component id: two lines of one component (BR35) gave a duplicate React key | FE | fixed in `585cfb3be`; key by line id in `421f0c41a`, `e9e9520f5`, `0b8e879da` (CODE review FT08) |
| Q2 | low | BB8 (live) | Edit loaded a stored quantity with a dot ("10.85") | FE | fixed in `f33b6b899` (BB22) |
| Q3 | info | live | The TanStack Devtools button covers the panel footer in the dev build only | – | not a product defect |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA holder, this session claude:opus-5-5), 2026-12-07.
