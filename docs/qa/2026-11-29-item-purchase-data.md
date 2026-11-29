# QA: item purchase data (S2)

Date: 2026-11-29 · Branch: `feature/item-fg-purchase` · Plan: [2026-11-29-item-purchase-data](../plans/2026-11-29-item-purchase-data.md)
Modules: [item → purchase](../modules/item/purchase/README.md)
Head commit: `ff528cca8` (the last code commit; the QA tests ran on it). The report commit `7f6540955` and later commits change only `docs/qa/`, `docs/reviews/`, and the plan ledger (`git diff --stat ff528cca8..HEAD -- apps packages` is empty) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA, agent-run under the QA position), 2026-11-29 — the user signs at the end stop

## Environment

- API: `localhost:3000` · Web: `localhost:3001` (both from the worktree `item-fg-purchase`) · Database: `flamboyan_itemfgp_contract` (local, seeded; never production)
- Automated suites: test database `flamboyan_itemfgp_contract_test` (and track databases), Redis 6380 index 11–15
- Accounts per role: Developer (system position) for the live run; route tests use tokens per permission set (no item key, item:fg:read only, item:*:write with and without supplier:fragrance:read)
- Tools: Orca built-in browser (Chromium) in a split pane; `bun test`; Vitest; codex cli reviewer

## Black box

Each AC has one case. "live" in Actual means the orchestrator ran it in the browser on this head; every case also has its automated test.
Loading, error, and empty states of the slice 1 screens are unchanged; the new states (read-only supplier Alert, refused-batch Alert, Matikan confirm, 5-row limit) are covered by BB10, BB15, BB19 and the web UI tests.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Given a new FG item `GOR-30` created without the setting, when the editor opens its detail, then "Rencanakan Pembelian" shows "Tidak" | as the AC | live: new FG GOR-30 detail/Tinjau shows Rencanakan Pembelian; list column "Tidak" before the edit | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:130` → "AC1: a new FG item without the setting answers plan_purchase false on its detail" |
| BB2 | AC2 | negative | Given RM item `BTL-30`, when a request sends "Rencanakan Pembelian" = true for it, then the request is refused with a field error and the item does not change | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:484` → "AC2: an RM edit that sends plan_purchase true is refused and the item does not change" |
| BB3 | AC3 | main | Given RM item `BTL-30` without supplier rows, when an editor with `item:rm:write` and `supplier:read` saves one row: PT Kaca Jaya, unit price 2500.5, IDR, MOQ 1000, lead time 14, preferred, then the detail lists that row | as the AC | live: RM BTL-30 saved with MULTI CRAFTINDO 2500.5 IDR, MOQ 1000, 14 days (DB row checked) | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:169` → "AC3: an RM item saves one supplier row and its detail lists the same values" |
| BB4 | AC4 | negative | Given FG item `GOR-30` with the setting off, when an edit sends one supplier row and keeps the setting off, then the edit is refused with a field error on the supplier rows | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:241` → "AC4: an FG edit that sends a row with the setting off is refused on the suppliers field" |
| BB5 | AC5 | main | Given FG item `GOR-30`, when an editor turns the setting on and adds PT Kaca Jaya, unit price 85000, IDR, in one edit, then the detail shows "Rencanakan Pembelian: Ya" and one supplier row | as the AC | live: FG GOR-30 saved with the setting on and HELICONIA 85000 (DB row checked; list "HELICONIA (1)", "Ya") | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:142` → "AC5: one edit turns the setting on and adds PT Kaca Jaya, and the detail shows both" |
| BB6 | AC6 | boundary | Given RM item `BTL-30`, when an edit sends 6 supplier rows, then it is refused with "Maksimal 5 supplier per item" | as the AC | automated test passes on the head | PASS | `apps/web/src/test/item/item-supplier-form.test.ts:157` → "refuses a sixth row with the item limit message (AC6)" |
| BB7 | AC7 | negative | Given RM item `BTL-30`, when an edit sends 2 rows with preferred on, then it is refused with "Hanya satu supplier yang boleh preferred" | as the AC | automated test passes on the head | PASS | `apps/web/src/test/item/item-supplier-form.test.ts:166` → "refuses two preferred rows with the preferred message (AC7)" |
| BB8 | AC8 | negative | Given RM item `BTL-30`, when an edit sends PT Kaca Jaya on 2 rows, then it is refused with a field error on the second row | as the AC | automated test passes on the head | PASS | `apps/web/src/test/item/item-supplier-form.test.ts:173` → "refuses one supplier on two rows with a field error on the second row (AC8)" |
| BB9 | AC9 | boundary | Given RM item `BTL-30`, when a row has unit price 12.34567, then it is refused with "Maksimal 4 angka desimal"; a row with lead time 0, or without a currency, is refused with a field error | as the AC | automated test passes on the head | PASS | `apps/web/src/test/item/fg/builder/builder.schema.test.ts:37` → "refuses a price with 5 decimals with a field error on that price (AC9)" |
| BB10 | AC10 | negative | Given FG item `GOR-30` with the setting on and 1 supplier row, when an edit turns the setting off and keeps the row, then the edit is refused and the item keeps the setting and the row | as the AC | live: "Matikan Rencanakan Pembelian?" opens on uncheck with a row; Batal keeps the setting and the row | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:257` → "AC10: an edit that turns the setting off keeps the row and answers 409 ITEM_HAS_SUPPLIERS" |
| BB11 | AC11 | main | Given FG item `GOR-30` with the setting on and 1 supplier row, when one edit removes the row and turns the setting off, then the item has the setting off and 0 supplier rows | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:273` → "AC11: one edit removes the row and turns the setting off" |
| BB12 | AC12 | main | Given no supplier "CV Botol Baru", when an editor adds a row with a new supplier "CV Botol Baru", Indonesia, LOCAL, IDR, then the supplier exists in the supplier master and the row links to it | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:198` → "AC12: an edit with a new inline supplier creates the supplier and links the row" |
| BB13 | AC13 | negative | Given supplier PT Kaca Jaya in the supplier Trash, when an edit sends it on a row, then the edit is refused with "Supplier sudah dihapus, restore dulu via halaman Supplier" | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:223` → "AC13: an edit that sends a supplier in the Trash is refused and writes no row" |
| BB14 | AC14 | permission | Given RM item `BTL-30` with rows PT Kaca Jaya and Aroma Prima, when an actor with `item:rm:read` and `supplier:read` but without `supplier:fragrance:read` opens the detail, then only the PT Kaca Jaya row shows | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.read.test.ts:131` → "AC14: an actor without supplier:fragrance:read sees only the general row and cannot edit t" |
| BB15 | AC15 | permission | Given the same item and actor with `item:rm:write`, when the actor edits any supplier row of `BTL-30`, then the edit is refused with 403 | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:294` → "AC15: an actor without supplier:fragrance:read cannot change the rows of an item with a fr" |
| BB16 | AC16 | permission | Given RM item `BTL-30` without fragrance rows, when an actor without `supplier:fragrance:read` adds Aroma Prima, then the edit is refused with 403 | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:312` → "AC16: an actor without supplier:fragrance:read cannot add a fragrance supplier" |
| BB17 | AC17 | permission | Given an actor with `item:fg:read` only, when the actor turns the setting on for `GOR-30`, then the request is refused with 403; without a token, it is refused with 401 | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/fg/routes.test.ts:86` → "AC17 answers 403 for item:fg:read only on the bulk plan-purchase route and on the setting " |
| BB18 | AC18 | main | Given 3 live FG items with the setting off, when an editor runs bulk "Rencanakan Pembelian" on for the 3, then all 3 have the setting on | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-plan-purchase.test.ts:131` → "AC18 turns the setting on for 3 live FG items and writes one UPDATE row with the SKUs" |
| BB19 | AC19 | negative | Given `GOR-30` (setting on, 1 supplier row) and 2 other FG items (setting on, 0 rows), when an editor runs bulk off for the 3, then the batch is refused, the reply lists `GOR-30`, and all 3 keep the setting on | as the AC | live: bulk off on GOR-30 shows "Rencanakan Pembelian tidak bisa dimatikan. Produk ini masih punya supplier: GOR-30. Hapus suppliernya dulu."; DB keeps the setting on | PASS | `apps/api/src/test/item/purchase/item-plan-purchase.test.ts:175` → "AC19 refuses the batch, lists GOR-30, and keeps the setting on for all 3" |
| BB20 | AC20 | boundary | Given 501 selected FG items, when bulk runs, then it is refused with a field error | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-plan-purchase.test.ts:160` → "AC20 answers 422 for 501 ids and changes no item" |
| BB21 | AC21 | main | Given `GOR-30` with the setting on and 1 FG item with it off, when the list filter "Rencanakan Pembelian: Ya" applies, then only `GOR-30` shows, with "Ya" in the column | as the AC | live: FG list column "Rencanakan Pembelian" = "Ya" | PASS | `apps/api/src/test/item/purchase/item-supplier.read.test.ts:173` → "AC21: plan_purchase true lists only the FG item with the setting on; false lists the other" |
| BB22 | AC22 | main | Given `BTL-30` with PT Kaca Jaya, when the RM item list filters by PT Kaca Jaya, or searches "kaca", then `BTL-30` shows | as the AC | live: RM list ?supplier_slug of MULTI CRAFTINDO lists BTL-30; HELICONIA lists none; search "multi" lists BTL-30 | PASS | `apps/api/src/test/item/purchase/item-supplier.read.test.ts:192` → "AC22: an RM item with PT Kaca Jaya shows on its supplier filter and on the " |
| BB23 | AC23 | permission | Given `BTL-30` with Aroma Prima only, when an actor without `supplier:fragrance:read` searches "aroma", then `BTL-30` does not show | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.read.test.ts:229` → "AC23: an item with Aroma Prima only does not match " |
| BB24 | AC24 | negative | Given two editors open `GOR-30` at version 3, when both save supplier edits, then the first save succeeds and the second is refused with 409 `STALE_VERSION` | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:418` → "AC24: two editors at version 3, the first save wins and the second answers 409 STALE_VERSI" |
| BB25 | AC25 | main | Given `BTL-30` with 2 supplier rows, when it goes to Trash and is restored, then it still has the 2 rows; when it is deleted permanently, then its rows are gone | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.lifecycle.test.ts:96` → "AC25: Trash and restore keep the 2 supplier rows; a permanent delete removes them" |
| BB26 | AC26 | negative | Given supplier "CV Botol Baru" in the supplier Trash with 1 item supplier row, when Clean Trash runs in the supplier module, then the supplier stays and the row stays | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.lifecycle.test.ts:115` → "AC26: the supplier and its item row stay; the Restrict FK answers 409 CONFLICT" |
| BB27 | AC27 | main | Given `GOR-30` with 1 supplier row, when the unit price changes from 85000 to 87500, then the activity log row holds the row before and after | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts:504` → "AC27: an edit that changes the unit price logs the supplier row before and after" |
| BB28 | AC28 | main | Given FG items with supplier rows, when an editor exports the FG item CSV, then the columns equal the slice 1 columns, and the file imports again without a row error | as the AC | automated test passes on the head | PASS | `apps/api/src/test/item/purchase/item-supplier.lifecycle.test.ts:136` → "AC28: the columns are the slice 1 columns and the file imports again without a row error" |
| BB29 | AC29 | main | Given item supplier rows exist, when the existing suites of RM Recommendation, PO, QC, recipe materials, and supplier run, then they pass without a change | as the AC | full API suite 0 fail (baseline 6e503b12c, /tmp/item-fg-purchase/verify2.log); RM Recommendation, PO, QC, recipe, supplier suites unchanged | PASS | `bun run --cwd apps/api test` (full parallel suite) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/item/item.schema.ts:87; apps/api/prisma/migrations/20261129130000_item_purchase_data/migration.sql (items_plan_purchase_fg_check)` | RM body refuses plan_purchase (.strict); DB CHECK | AB6, AC2 | PASS | |
| WB2 | BR2 | `apps/api/src/modules/application/item/shared/item-supplier.shared.ts:78 (assertPlanPurchaseAllowsRows)` | rows with setting off → refused; RM always allowed | AC3, AC4, AC5 | PASS | |
| WB3 | BR3 | `packages/shared/src/item/item-supplier.schema.ts:15; apps/api/prisma/schema.prisma (ItemSupplier)` | row fields stored and returned | AC3 | PASS | |
| WB4 | BR4 | `packages/shared/src/item/item-supplier.schema.ts:8,28,39; migration unique + partial unique` | 6 rows, 2 preferred, duplicate supplier refused | AC6, AC7, AC8, AB2 | PASS | |
| WB5 | BR5 | `packages/shared/src/suppliers/supplier-link.schema.ts:29-30; migration 20261129180000 upper-bound CHECKs` | 4 decimals, currency required, MOQ and lead time bounds | AC9 | PASS | |
| WB6 | BR6 | `apps/api/src/modules/application/item/shared/item.shared.ts:291-332 (updateItem final-state check under FOR UPDATE)` | off with stored rows → 409; off + [] in one edit → ok | AC10, AC11, AB3 | PASS | |
| WB7 | BR7 | `apps/api/src/modules/application/item/shared/item-supplier.shared.ts:120-191 (readSupplierBySlug, insertInlineSupplier ON CONFLICT, getOrCreateSupplier)` | trashed supplier 400; inline create; parallel inline create | AC12, AC13, CODE r1 B1a-2 race test | PASS | |
| WB8 | BR8 | `apps/api/src/modules/application/item/shared/item-supplier.shared.ts:49-68, 237 (readable kinds, assertFragranceSupplierChange incl. inline F1)` | unreadable rows hidden; fragrance change 403; other fields editable | AC14, AC15, AC16, AB1 | PASS | |
| WB9 | BR9 | `apps/api/src/modules/application/item/fg/fg.route.ts (requirePerm item:fgWrite on plan-purchase, POST, PUT)` | 401 / 403 per route and field | AC17 | PASS | |
| WB10 | BR10 | `apps/api/src/modules/application/item/shared/item-plan-purchase.shared.ts:20-37` | bulk on; bulk off refused with SKUs; 501 ids 422; cross-type id | AC18, AC19, AC20, AB4 | PASS | |
| WB11 | BR11 | `apps/api/src/modules/application/item/shared/item.shared.ts:144-145; apps/web/src/features/item/components/table/columns.tsx, item-filter-row.tsx` | plan_purchase filter true / false; column Ya / Tidak | AC21 | PASS | |
| WB12 | BR12 | `apps/api/src/modules/application/item/shared/item.shared.ts:148-149; item-report.shared.ts (same buildWhere with access)` | supplier filter and search only over readable kinds; report follows | AC22, AC23 | PASS | |
| WB13 | BR13 | `apps/api/src/modules/application/item/shared/item.shared.ts:308 (version under FOR UPDATE); apps/web/src/features/item/fg/builder/components/fg-builder-step-pembelian.tsx` | stale version 409; step Pembelian rows only while on | AC24; web fg-builder.test.tsx | PASS | |
| WB14 | BR14 | `migration FKs item_suppliers (Cascade item, Restrict supplier); apps/api/src/modules/application/suppliers/supplier.service.ts:225-235 (F4 409)` | trash/restore keep rows; purge deletes; supplier purge refused 409 | AC25, AC26 | PASS | |
| WB15 | BR15 | `apps/api/src/modules/application/item/shared/item-log.shared.ts:32-135` | changed rows only, act-as budget, intact count tail | AC27; W-B1a-1 and W2-1 tests | PASS | |
| WB16 | BR16 | `packages/shared/src/item/item.schema.ts (ITEM_*_REPORT_COLUMN_KEYS unchanged); apps/api/src/modules/application/item/shared/item-report.shared.ts` | export columns = slice 1; re-import ok | AC28 | PASS | |
| WB17 | BR17 | `no reader outside apps/api/src/modules/application/item and suppliers/supplier.service.ts cleanTrash` | other modules unchanged | AC29 full suite | PASS | |

Abuse cases: AB1 (fragrance hidden and 403), AB2 (parallel edits, one preferred), AB3 (bulk off vs add row, held lock), AB4 (cross-type id), AB6 (RM setting tamper) have route tests (see `apps/api/src/test/item/purchase/`). AB5 (formula text in a supplier name) belongs to S2B: S2 has no CSV output (README AB5).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-29-item-purchase-be-security.md` | 0 (F1 high, F2 medium fixed; F3, F4, F5 low fixed) | PASS |
| fe | `docs/reviews/2026-11-29-item-purchase-fe-security.md` | 0 (F1 low rejected with evidence; F2 low accepted: existing URL search pattern) | PASS |

`bun run check:security` PASS on the head (fe worker run at f82caf927, orchestrator baseline at 6e503b12c).
CODE review (another model family): `codex:gpt-6-luna` medium. Tracks: be r2, fe r2 APPROVED. Whole branch: r1–r5, r5 APPROVED at `ff528cca8`, record `docs/reviews/2026-11-29-item-purchase-code-branch-r5.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | live QA (BB3) | Supplier price error stayed after a valid price, and the RM save did not run: the supplier pick validated the row with an empty price and the card's error prop overrode the live field state | FE | fixed in `a37b2fdf2` (UI regression test) |
| Q2 | low | live QA (BB21) | FG filter "Rencanakan Pembelian" showed only "Semua"; other filters say "Semua <Label>" (DS-W01) | FE | fixed in `5cf8a55c0`; ui.md updated |
| Q3 | – | live QA | FG Builder "Lanjut" seemed stuck: the dev-only TanStack Devtools trigger covers the bottom-right button, so the automated click hit the overlay. A DOM click works; production builds have no devtools | – | not a defect (automation artifact) |
| Q4 | low | CODE fe r1 F1a-2 | Client-side "≈ Rp" price conversion violated FA10 | FE | fixed in `08d49100e` (hint removed); lesson L353 |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA position, agent-run), 2026-11-29. The user's end-stop sign-off follows the QA final review round.
