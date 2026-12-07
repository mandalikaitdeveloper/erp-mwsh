# QA: item FG Builder recipe (Foundation F2, S3a-2)

Date: 2026-12-07 · Branch: `feature/item-fg-builder-recipe` · Plan: [2026-12-07-item-fg-builder-recipe](../plans/2026-12-07-item-fg-builder-recipe.md)
Modules: [production/recipe](../modules/production/recipe/README.md), [item](../modules/item/README.md)
Head commit: `0b8e879da` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA), 2026-12-07

## Environment

- API: `localhost:3121` (this worktree, `bun src/server.ts`) · Web: `localhost:3122` (Vite, `VITE_API_URL=http://localhost:3121`) · Database: `flamboyan_ifbr_be` (seeded development copy, never production)
- Accounts per role: developer account (all keys) for the live run; the limited-key cases (AC72, AC111, AB17, AB24) run as route tests with tokens of exact key sets
- Tools: Orca browser tab (split pane, Haiku subagent, screenshots checked by the QA holder), Python `urllib` black-box script `/tmp/item-fg-builder-recipe/qa-bb.py`, `bun test`, Vitest

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC108 | main | Open `/item/fg?panel=create` with `production:recipe:write` | Stepper Identitas, Detail, Resep, Pembelian, Tinjau | "IDENTITAS", "DETAIL", "RESEP", "PEMBELIAN", "TINJAU" | PASS | live C1 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/6aa14743-b0ea-4982-a899-9ddade32c59c-screenshot.png` |
| BB2 | AC108 | permission | Builder without `production:recipe:write` | Four steps, no Resep | four steps | PASS | `apps/web/src/test/item/fg/builder/fg-builder-form.test.tsx` → stepper per key |
| BB3 | AC114 | main | Step Resep, KA-0.6MM, quantity 1, unit PCS KTP | "= 0,001437 KG" | "= 0,001437 KG" | PASS | live C2 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/ac8afeff-faf2-4013-89f7-fd33674e97aa-screenshot.png` |
| BB4 | AC113 | main | "Tambah Bahan Baru" row BTL-NEW, Satuan PCS | Pill "Baru"; unit as text PCS | "BARU"; "PCS" text | PASS | live C3 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/b3e10db7-186a-44fb-9c7f-31f466bfdab3-screenshot.png` |
| BB5 | AC113 | negative | API create with `unit_id` on a new line | 422 | 422 | PASS | `qa-bb.out` |
| BB6 | AC118 | main | Tinjau after BB3 and BB4 | Section Resep with lines, preview, "Baru", "Ubah" | as expected | PASS | live C4 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/b1cbffcd-e454-4759-be40-71fde376e9d4-screenshot.png` |
| BB7 | AC54 | main | "Tambah" | FG item, new RM item, recipe together; toast | "Produk QA-FG-1 ditambahkan. 1 bahan baru dibuat."; recipe "2 bahan" | PASS | live C5 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/52651dcf-80c7-4a35-8411-5d1f1d47f1a3-screenshot.png`, `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/5b6b41bc-13b4-4f08-84f0-22188caa9385-screenshot.png` |
| BB8 | AC45, AC71 | main | Edit GOR-30, add FO-ALK 0,70 with Size-Calc, Simpan | Stored lines load; three lines with FO-ALK twice | "3 bahan", FO-ALK 10,85 and 0,7 × ukuran FG | PASS | live C6 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/6ef3aa9c-0eb1-4d65-838f-dd69974ceff4-screenshot.png` |
| BB9 | AC110 | negative | Edit, remove every line, Lanjut | "Resep minimal punya 1 bahan baku", stays on step | as expected | PASS | live C7 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/f9ce4684-e4d3-46fb-8a52-8c4b349921dd-screenshot.png` |
| BB10 | AC110 | negative | API edit with `recipe.items: []` | 422, recipe unchanged | 422 | PASS | `qa-bb.out` |
| BB11 | AC119 | negative | Create with status New Launching, open Resep | Locked text, no "Tambah Bahan" | "Resep bisa diisi setelah status Active atau Discontinue" | PASS | live C8 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/45fff9ac-e355-44f9-83f1-46992c79b70f-screenshot.png` |
| BB12 | AC119 | negative | API create with `recipe` and NEW_LAUNCHING | 422, no FG item | 422, item absent | PASS | `qa-bb.out` |
| BB13 | AC55 | negative | New RM SKU FO-AAA (exists), Tambah | Refused, back to Resep, error at the row SKU | "SKU sudah dipakai item lain" at FO-AAA | PASS | live C9 `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/4263ec59-c640-4a1b-b447-beb09e020d72-screenshot.png` |
| BB14 | AC112 | negative | API create with two new lines SKU BB-NEW | 422 at `recipe.items.1.new_item.sku` | as expected | PASS | `qa-bb.out` |
| BB15 | AC117 | boundary | API edit name + recipe at version 3 | version 4, one bump | 3 → 4 | PASS | `qa-bb.out` |
| BB16 | AC75 | negative | API edit again with version 3 | 409 STALE_VERSION | 409 STALE_VERSION | PASS | `qa-bb.out` |
| BB17 | AC115 | negative | KEM-GIF-QA holds KTB-GOR-QA; edit KTB-GOR-QA adds KEM-GIF-QA and a name | 400 RECIPE_LOOP, name unchanged | "Resep berputar: KTB-GOR-QA → KEM-GIF-QA → KTB-GOR-QA", name unchanged | PASS | `qa-bb.out` |
| BB18 | AC72 | permission | Recipe step without `production:recipe:write` | 403, nothing saved; save without step succeeds | as expected | PASS | `apps/api/src/test/item/fg/builder-recipe.test.ts` → "AC72: …" (2 tests) |
| BB19 | AC111 | permission | New line without `item:rm:write` | Option hidden; API 403, nothing saved | as expected | PASS | route test "AC111: …"; UI test AC111 in `fg-builder-step-resep.test.tsx` |
| BB20 | AC109 | main | Create with an empty step | FG item, no recipe | as expected | PASS | route test "AC109: …"; UI test AC109 in `fg-builder-form.test.tsx` |
| BB21 | AC116 | negative | Line with an Others component | 400 INVALID_RECIPE_COMPONENT, FG absent | as expected | PASS | route tests "AC116: …" (create, edit) |
| BB22 | AC45 (edit load) | main | Edit GOR-30 after QA-2 fix | Stored quantities load with a comma | "10,85 \| 1 \| 0,7" | PASS | `/var/folders/b2/jb6kg_2x4hx5cdj5vnv_768w0000gn/T/orca-browser-screenshots/41fa7b8e-7640-4696-bea0-c90070f49e92-screenshot.png` |
| BB23 | load failure, 403 text | error states | Recipe load fails; save answers 403 | Alert "Resep tidak dapat dimuat"; text "Anda tidak punya izin menyimpan resep atau bahan baru." | as expected | PASS | `fg-builder-form.test.tsx`, `fg-builder-step-resep.test.tsx` (fe security findings 1, 2) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR27 | `apps/api/src/modules/application/item/shared/item.shared.ts:525`, `:608` | one transaction; graph lock first only with `recipe` | `builder-recipe.race.test.ts` → "the graph lock comes before the item row lock…", "an edit without `recipe` takes no graph lock…" | PASS | |
| WB2 | BR27, AB13 | `item.shared.ts:569`, `:672` | P2002 rolls back; `skuTakenOf` names each path | `builder-recipe.test.ts` → "AC55: a taken FG SKU and a taken new RM SKU answer one issue per taken SKU…" | PASS | |
| WB3 | BR49 | `apps/web/src/features/item/fg/builder/builder.utils.ts:13` | with and without `production:recipe:write` | `fg-builder-form.test.tsx` → stepper per key (AC108) | PASS | |
| WB4 | BR50 | `apps/web/src/features/item/fg/builder/builder-recipe.ts:48`, `:73` | unchanged edit sends no `recipe`; changed sends the set | `builder-recipe.test.ts` (web) → `isRecipeChanged`, `toFgBuilderRecipeBody` cases; API "AC45: an edit without the step keeps the recipe" | PASS | |
| WB5 | BR51 | `apps/api/src/modules/application/item/fg/fg.controller.ts:52`, `:55`; `packages/shared/src/item/item.schema.ts:126` | 403 before any write; strict new line; repeats 422 | API "AC111: …", "AB24: …", "AB25: …", "AC112: …" | PASS | |
| WB6 | BR52 | `item.shared.ts:483`, `:487` | component refusals, units, loop, replace | API "AB13: …", "AC116: …", "a unit outside the conversion…", "AC115: …" | PASS | |
| WB7 | BR53 | `item.shared.ts:655` | one version bump; stale 409 | API "AC117: …", "AC75: …"; race "AB27: …" (3 tests) | PASS | |
| WB8 | BR54 | `apps/web/src/features/item/fg/builder/components/fg-builder-step-review.tsx:97-112` | form lines vs stored lines; "Tanpa resep"; "Resep tidak diubah" | `fg-builder-form.test.tsx` Tinjau cases (AC118, fe security finding 1) | PASS | |
| WB9 | BR55 | `packages/shared/src/item/item.schema.ts:131`; `fg-builder-step-resep.tsx:13` | NEW_LAUNCHING with `recipe` → 422; step locked | API "AC119: …" (3 tests); UI AC119 | PASS | |
| WB10 | BR35 (QA-1) | `apps/web/src/features/production/recipe/components/recipe-item-row.tsx:78` | key by line id | `recipe-item-row.test.tsx` two lines of one component | PASS | |
| WB11 | FF04 (QA-2) | `apps/web/src/features/production/recipe/recipe-form.ts:19` | comma text of a stored quantity | `recipe-form.test.ts` → `recipeQuantityText` cases | PASS | |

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
