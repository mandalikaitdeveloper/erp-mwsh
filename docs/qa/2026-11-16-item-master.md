# QA: Item master

Date: 2026-11-16 · Branch: `feature/item-master` · Plan: [2026-11-15-item-master](../plans/2026-11-15-item-master.md)
Modules: [inventory/item-master](../modules/inventory/item-master/README.md)
Head commit: `e6578fdec` (the report commit follows it) · Team mode: solo · QA holder: Mikael Aditya N (agent: claude-sonnet-5-5 fills white box)
Result: PASS (white box and automated tests). Black box skipped by user decision on 2026-11-16: "skip dulu saja BLACK BOX cukup dari TDD". The automated test in each BB row is the evidence. · Sign-off: Mikael Aditya N, 2026-11-16 (black box skipped)

## Environment

- API: `http://localhost:3000` · Web: `http://localhost:3001` · Database: a LOCAL restore of the copy of production (`/tmp/item-master/prod-copy.dump`), migrated with `bunx prisma migrate deploy`. Never run these cases on `db.prisma.io` or any hosted database.
- Release steps before the cases: follow the [release runbook](../testing/item-master-release-runbook.md) on the local restore, including the two pre-release app actions (pair `A10M-GOR` and `A10M-HOL`; Trash `KA-0.4MM`) or appendix D.
- Accounts per role (never a password in this file):
  - FG only: `inventory:fg:read`, `inventory:fg:write` (also a variant with `inventory:fg:delete`).
  - RM only: `inventory:rm:read`, `inventory:rm:write` (also a variant with `inventory:rm:delete`).
  - Both: all `inventory:fg:*` and `inventory:rm:*` keys.
  - Purchase staff: `inventory:item:read`, `inventory:item:write`, `inventory:item:delete`, and `purchase:po:local:read`, `purchase:po:local:write`.
  - No keys: an active account with no permission key.
  - `is_system`: the DEV account.
- Tools: browser, the Postman collection folders of the module, `curl`, `psql` for the runbook appendix B SQL.
- Test paths below are under `apps/api/src/test/` unless they start with `apps/web/src/test/`. In `Evidence`, "web:" means `apps/web/src/test/`.

## Black box

Cases from the AC and AB rows (`docs/qa/README.md` → Black box testing). Solo mode: the user runs and signs these cases. The automated test in `Evidence` proves the same behavior through the API or a component. It is supporting evidence, not the black box run. The browser cases U-01..U-22 of [item-master-fe-uit.md](../testing/item-master-fe-uit.md) are also not run yet.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | FG editor with `inventory:rm:write` opens Daftar Produk. Row action "Tambah peran RM" on an FG-only item. Enter Stok minimum. Press Tambah. | Toast "Peran RM ditambahkan.". The row badge reads "FG + RM". Daftar RM shows the same item once. | – | PENDING | `inventory/role/role.routes.test.ts` → AC1; web: `inventory/fg/fg-add-rm-role-dialog.test.tsx`, `inventory/fg/fg-columns.test.tsx` → role badge |
| BB2 | AC1 | main | RM editor with `inventory:fg:write` opens Daftar RM. Row action "Tambah peran FG" on an RM-only item. Enter Ukuran and Gender. | Toast "Peran FG ditambahkan.". Badge "FG + RM" in both lists. | – | PENDING | `inventory/role/role.routes.test.ts` → AC1; web: `inventory/rm/rm-add-fg-role-dialog.test.tsx`, `inventory/rm/rm-columns.test.tsx` |
| BB3 | AC2 | permission | Sign in as a user with `inventory:rm:write` only. Look for "Tambah peran FG". Then call `POST` of the FG role with the same token. | The row action is hidden. The API answers 403. Nothing changes. | – | PENDING | `inventory/role/role.routes.test.ts` → AC2; web: `inventory/rm/rm-row-actions.test.tsx` |
| BB4 | AC15 | boundary | RM-only item with an open QC lot of 10: add the FG role. Repeat with an open lot of 2.5. | Lot 10: role added. Lot 2.5: 409 with the fractional message. | – | PENDING | `inventory/role/role.routes.test.ts` → AC15 |
| BB5 | AC3 | main | Dual-role item, forecast 100, stock 40, mode `FG_BOM`. Open Forecast Recommendation and Planning. | RM need uses 100. Stock reads 40, counted once. The stock line reads "Stok fisik: 40". | – | PENDING | `forecast/rm/rm-planning.item-master.test.ts` → AC3; web: `forecast/rm/stock-line-cells.test.tsx` |
| BB6 | AC4 | main | Dual-role item on a PO with an FG warehouse. Receive in QC Incoming. Decide GOOD. Receive the handover. | The balance moves from the QC warehouse to the FG warehouse on the same item. | – | PENDING | `qc/qc.item-master.test.ts` → AC4; `qc/handover/handover.fg.test.ts` → AC4 |
| BB7 | AC5 | negative | Post a stock entry with `HOLD`, then one with 2.5, on an FG-only item outside a QC warehouse (API). | 422 `STOCK_HOLD_NOT_ALLOWED`, then 422 `STOCK_QTY_NOT_WHOLE`. Nothing is posted. | – | PENDING | `lib/stock-ledger.item-master.test.ts` → AC5 (two tests) |
| BB8 | AC5 | boundary | Same FG-only item, bought through a PO into a QC warehouse. Receive the lot. | The lot is held as `HOLD` in the QC warehouse. | – | PENDING | `lib/stock-ledger.item-master.test.ts` → AC5 (QC_INCOMING); `qc/incoming/incoming.fg.test.ts` |
| BB9 | AC6, AB3 | race | Run a role removal and a `HOLD` posting for one item at the same time (two terminals). | One waits on the item lock. No `HOLD` balance exists on an item without the RM role outside a QC warehouse. | – | PENDING | `lib/stock-ledger.item-master.test.ts` → AC6 / AB3; `inventory/role/role.routes.test.ts` → AB3 |
| BB10 | AC7 | main | Restore the copy of production locally. Run both deploys of the runbook. Run the RC1..RC8 SQL of appendix B. | Every formula holds. The old tables keep their row counts. | – | PENDING | `migration/item-master.migration.test.ts` → AC7; dry run record of the runbook (2026-11-16) |
| BB11 | AC8 | regression | Call each catalog endpoint of the Integration API with a test client key. Compare with the saved baseline. | Shape equals the baseline. Each value equals the baseline or the approved value map. | – | PENDING | `integration/item-master-baseline.test.ts` → AC8 |
| BB12 | AC9 | negative | Mark an item `DISCONTINUE`. Add it to a new PO and save. Open an older PO that holds it. | New PO: 422 `ITEM_DISCONTINUED`. The older open PO is unchanged. | – | PENDING | `purchase/po/po.item-master.test.ts` → AC9 |
| BB13 | AC10 | regression | Take a handover received before the release for an old pair. Reverse it after the release. | The reverse posts the item mapped from the stored `fg_id`. | – | PENDING | `qc/qc.item-master.test.ts` → AC10; `qc/handover/handover.fg.test.ts` → AC10 |
| BB14 | AC11 | main | Remove the FG role of a dual-role item. Clean another FG from Trash. Run an incremental catalog sync from an old watermark. | The client receives a tombstone for each FG. | – | PENDING | `integration/catalog.tombstone.test.ts` → AC11 |
| BB15 | AC12 | negative | On a disposable database: pair F/R with slugs `bar`/`foo` and pair G/S with slugs `foo`/`baz`. Run the backfill. | The backfill stops at BF-P9 and names both items. | – | PENDING | `migration/item-master.migration.test.ts` → AC12 / BF-P9 |
| BB16 | AC13 | main | Open Stok FG for a dual-role item that has a `HOLD` balance. | A "HOLD" column shows the quantity. It is not in REJECT. | – | PENDING | `inventory/fg/stock/stock.item-master.test.ts` → AC13; web: `inventory/fg/stock/stock.service.test.ts` (service only, see Q7) |
| BB17 | AC14 | negative | Trash FG A with SKU X. Create an item with SKU X. Send an offline stock document with `fg_code = X`. | Create: 409. The document posts to A. | – | PENDING | `inventory/fg/fg.item-master.routes.test.ts` → AC14; `inventory/fg/fg.clean.references.test.ts` → AC14 |
| BB18 | AC16 | negative | Clean FG A (SKU X) from Trash. Create SKU X. Send a stock document with `fg_code = X`. Then send an offline sale for a dual-role item whose FG role was removed. | Create: 409. Document: 422 "FG code tidak dikenal". The dual-role sale posts to that item. | – | PENDING | `integration/stock-document/stock-document.item-master.test.ts` → AC16 |
| BB19 | AC17 | main | Queue an RM stock import, then follow runbook step 2 (stop traffic and drain) before the backup. | The old worker drains the job, or the job is discarded. No old job runs on the new build. | – | PENDING | No automated test. Runbook dry run record (2026-11-16) |
| BB20 | AC18 | main | Purchase staff creates a general item in Barang Umum. Add it to a PO. Receive the PO. | The PO line saves. The line is received with no QC Incoming. No `item_stocks` row changes. | – | PENDING | `purchase/general-item/general-item.routes.test.ts` → AC18; `purchase/receipt/general/general-receipt.routes.test.ts` → receives a general line…; web: `purchase/po/components/po-detail.general.test.tsx` |
| BB21 | AC19 | main | Add an FG-only item to a PO with an FG warehouse. Receive in QC Incoming. Decide GOOD. Receive the handover. | QC receives it as `HOLD`. The decision sets `GOOD`. The handover posts it to the FG warehouse in `item_stocks`. | – | PENDING | `purchase/po/po.item-master.test.ts` → AC19; `qc/qc.item-master.test.ts` → AC19 |
| BB22 | AC20 | negative | As an editor, call the FG role add on a general item, then the RM role add. | 409 both times. The item stays general. | – | PENDING | `purchase/general-item/general-item.routes.test.ts` → AC20 |
| BB23 | AC21 | main | Open the FG list, the RM list, FG forecast, RM planning, a recipe picker, Prodev, and the catalog with a general item in the database. | The general item shows in none of them. | – | PENDING | `purchase/general-item/general-item.routes.test.ts` → AC21; `forecast/forecast.service.test.ts` (general item case) |
| BB24 | AC22 | negative | Give a general item a PO line. Trash it. Run Kosongkan Sampah. Restore it. Repeat with an unreferenced item. | Clean refuses the referenced item. Restore works. The cleaned item keeps its SKU in the registry. | – | PENDING | `purchase/general-item/general-item.routes.test.ts` → AC22 (two tests) |
| BB25 | AC23 | main | PO with one RM line and one general line of 10. Receive 3, then 7. | The general line is received in full. The RM line still waits for QC. The PO status counts both lines. | – | PENDING | `purchase/receipt/general/general-receipt.routes.test.ts` → receives 3 then 7 of 10… |
| BB26 | AC23 | negative | Replay a general receipt with the same key. Send a parallel receipt over the remaining quantity. | The replay returns the first result. One parallel request passes, one is refused with 409. | – | PENDING | `purchase/receipt/general/general-receipt.routes.test.ts` → a replay…; a parallel pair… |
| BB27 | AC23 | main | Reverse a general receipt with a reason. Replay it. Reverse it again with a new key. | The first reversal changes no stock. The replay returns the first result. The second reversal answers 409 `PURCHASE_RECEIPT_ALREADY_REVERSED`. | – | PENDING | `purchase/receipt/general/general-receipt.routes.test.ts` → reverses with a reason…; a second reversal… |
| BB28 | AC24 | permission | Editor without fragrance access saves a fragrance supplier on an FG-only item, then on a general item. Reader without supplier access opens the rows. | Save: 403. Reader: price rows filtered as on RM. | – | PENDING | `inventory/fg/supplier/fg-supplier.routes.test.ts` → AC24; `purchase/general-item/general-item.suppliers.routes.test.ts` → AC24 |
| BB29 | AC24 | race | Save a preferred supplier twice in parallel on an FG-only item and on a general item. | One preferred row remains for each item. | – | PENDING | `inventory/fg/supplier/fg-supplier.routes.test.ts` → AC24; `purchase/general-item/general-item.suppliers.routes.test.ts` → AC24 |
| BB30 | AB1 | negative | RM editor sends FG fields in an RM create body. | 422 `VALIDATION_ERROR`. | – | PENDING | `inventory/role/role.routes.test.ts` → AB1 |
| BB31 | AB2 | negative | Send one item create twice, then in parallel. | One item. The second request gets 409 on the SKU. | – | PENDING | `purchase/general-item/general-item.routes.test.ts` → AB2; `inventory/fg/fg.item-master.routes.test.ts` → AB2 |
| BB32 | AB6 | permission | FG import file with a row that holds the SKU of an RM-only item. Actor has no `inventory:fg:write` for that row. | Row error. Other rows continue. The item gets no FG role. | – | PENDING | `inventory/fg/import/import.item-master.test.ts` → AB6; `inventory/rm/import/import.item-master.test.ts` → AB6 |
| BB33 | AB7 | permission | RM editor sets `DISCONTINUE` on a dual-role item. | 403. The status is unchanged. | – | PENDING | `inventory/rm/rm.item-master.test.ts` → AB7; `inventory/fg/fg.item-master.routes.test.ts` → AB7 |
| BB34 | AB8 | negative | FG stock import, then FG issuance import, each with 2.5 for an FG item. | Row error in both previews. | – | PENDING | `inventory/fg/import/import.item-master.test.ts` → AB8; `inventory/issuance/issuance.item-master.test.ts` → AB8; `inventory/rm/stock/stock.item-master.test.ts` → AB8 |
| BB35 | AB9 | race | FG editor changes status while another user adds the RM role. | The status write sees the new role after the lock and answers 403. | – | PENDING | `inventory/fg/fg.item-master.routes.test.ts` → AB9 |
| BB36 | AB10 | permission | RM deleter restores a trashed dual-role item. RM import revives it. | 403, or a row error. The item stays in Trash. | – | PENDING | `inventory/fg/fg.item-master.routes.test.ts` → AB10; `inventory/rm/rm.item-master.test.ts` → AB10; both `import.item-master.test.ts` → AB10 |
| BB37 | AB11 | permission | RM editor trashes, then edits, a Prodev member item. | 409 Prodev guard both times. | – | PENDING | `inventory/fg/fg.item-master.routes.test.ts` → AB11 |
| BB38 | AB12 | permission | FG reader opens the detail and the list of a dual-role item. | No supplier, price, or RM-only field in the response. | – | PENDING | `inventory/fg/fg.item-master.routes.test.ts` → AB12 |
| BB39 | AB13 | permission | Actor with both write keys and no fragrance access renames a fragrance item through FG edit, bulk action, and import. | 403, or a row error. | – | PENDING | `inventory/fg/fg.item-master.routes.test.ts` → AB13; `inventory/rm/import/import.worker.test.ts` → IM19 |
| BB40 | AB14 | permission | Add the RM role to an open Prodev member. | 409 Prodev guard. | – | PENDING | `inventory/role/role.routes.test.ts` → AB14; `prodev/prodev.item-master.test.ts` → AB14 |
| BB41 | AB15 | permission | Actor with FG write, RM write, and RM delete, and no fragrance access, removes the RM role of a fragrance item. | 403 at the removal. | – | PENDING | `inventory/role/role.routes.test.ts` → AB15 |
| BB42 | AB16 | negative | Receive a role item through the general receipt endpoint, as if it were general. | 400 `QC_RECEIPT_REQUIRED`. No receipt. | – | PENDING | `purchase/receipt/general/general-receipt.routes.test.ts` → refuses an RM-role line and an FG-only line; held-lock race; `qc/qc.item-master.test.ts` → AB16 |
| BB43 | AB17 | negative | Call a general endpoint with a role item slug. Call an FG endpoint with a general slug. | 404 both times. No change. | – | PENDING | `purchase/general-item/general-item.routes.test.ts` → AB17; `inventory/fg/supplier/fg-supplier.routes.test.ts` → AB17 |
| BB44 | AB18 | negative | FG import and RM import, each with a row that holds the SKU of a general item. | Row error. The general item keeps no role. | – | PENDING | `inventory/fg/import/import.item-master.test.ts` → AB18; `inventory/rm/import/import.item-master.test.ts` → AB18 |
| BB45 | AC1, AC18 | permission | Call a role endpoint and a general-item endpoint without a session. Then with a token that lacks the key. | 401 without a session. 403 with the wrong keys. | – | PENDING | `inventory/role/role.routes.test.ts` → 401 / 403 tests; `purchase/receipt/general/general-receipt.routes.test.ts` → 401 and 403 tests |
| BB46 | UI | main | Purchase staff opens `/purchase/general-item` at 1440 px and 390 px. Open the sidebar. | Menu entry "Barang Umum" in Purchase. Paged list of 25. No role badge, no stock column. Create dialog has SKU, Nama, Satuan, Kategori, Status. | – | PENDING | web: `purchase/general-item/components/index.test.tsx`, `purchase/general-item/sidebar.test.ts`, `purchase/general-item/components/general-item-form-dialog.test.tsx` |
| BB47 | UI | negative | Create a general item with an SKU in use. | The SKU field shows the 409 message. | – | PENDING | web: `purchase/general-item/components/general-item-form-dialog.test.tsx`; `purchase/general-item/use.general-item.test.tsx` |
| BB48 | UI | main | In Barang Umum change the status, move an item to Sampah, open Sampah. | Status switches Aktif / Discontinue only. Sampah shows Pulihkan and Hapus permanen. A reader sees no write action. | – | PENDING | web: `purchase/general-item/components/index.test.tsx` (writer, delete-only, Trash, reader cases) |
| BB49 | UI | main | Open "Supplier & Harga" on a general item and on an FG-only item. Save a row. | Rows load and save. A token without the key shows the 403 message. | – | PENDING | web: `inventory/fg/supplier/item-suppliers-dialog.test.tsx`; `inventory/fg/supplier/supplier.service.test.ts` |
| BB50 | UI | boundary | Create a PO. Choose a supplier with more than 25 items. Open the line picker. Press "Muat lebih banyak". Type a search. | Role items and general items show as `SKU - Nama`. The button loads page 2 and appends. A search resets to page 1. | – | PENDING | web: `purchase/po/use.po-item-options.test.tsx` (hook only; no component test of the button, see Q8) |
| BB51 | UI | main | Open a PO detail that has a general line. | The line shows "Tanpa QC" and a "Terima" button. The receipt history lists the receipts. | – | PENDING | web: `purchase/po/components/po-lines-table.general.test.tsx`, `po-detail.general.test.tsx`, `po-receipt-history.general.test.tsx` |
| BB52 | UI | main | Receive part of a general line. Press "Batalkan penerimaan". Press the confirm twice. | A reason dialog opens. The reason is required. A repeated press sends the same idempotency key. | – | PENDING | web: `purchase/po/receipt/general-receive-dialog.test.tsx`, `general-reversal-dialog.test.tsx`, `use.general-receipt.test.tsx` |
| BB53 | UI | main | FG deleter with `inventory:rm:delete` removes the RM role of a dual-role item. Repeat on the last role. Repeat on a role still used by a PO. | Confirm text "Hapus peran RM dari {nama}? Barang tetap ada di Daftar Produk.". Last role: 409 "Peran terakhir tidak bisa dihapus. Pindahkan barang ke Sampah.". Role in use: 409 message of ui.md. | – | PENDING | web: `inventory/fg/fg-row-actions.test.tsx`, `inventory/fg/use.fg-rm-role.test.tsx`, `inventory/rm/use.rm-role.test.tsx` |
| BB54 | UI | main | Row action "Ubah status" in Daftar Produk and Daftar RM. Open the status filter. | Three values: Aktif, New Launching, Discontinue. No Pending or Favorit pill. | – | PENDING | web: `inventory/rm/rm-columns.test.tsx` → IM3; `outlet/safety-stock/preferences.test.ts`; `inventory/fg/fg-row-actions.test.tsx` |
| BB55 | UI | main | Move a dual-role item to Sampah from either menu. Restore it. | Confirm text "Barang ini juga ada di Daftar RM. Pindahkan ke Sampah dari kedua menu?". The item leaves both lists, then returns to both. | – | PENDING | web: `inventory/fg/fg-trash-dialog.test.tsx`; `inventory/fg/use.fg-trash.test.tsx` |
| BB56 | UI | boundary | Open both lists, the builder, the import previews, and the stock screens. | The label "SKU" replaces "Kode" and "Barcode" in every column and preview. A user with one read key sees one menu. | – | PENDING | web: `inventory/fg/fg-columns.test.tsx`, `inventory/rm/rm-columns.test.tsx`, `inventory/fg/import/preview-section.test.tsx`, `inventory/fg/fg-form-sku.test.tsx` |

## White box

Rows from the BR rows (IM1–IM27) and the changed functions (`docs/qa/README.md` → White box testing). `Code location` is the function start line unless a line range is given. "BF SQL" is `apps/api/prisma/migrations/20261116050100_item_master_backfill/migration.sql`. Result PASS means the agent found a test that proves the rule. Result GAP means no test proves it.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | IM1 | `apps/api/src/modules/application/inventory/fg/fg.service.ts:287`, `rm/rm.service.ts:232`, `purchase/general-item/general-item.service.ts:150`, `fg/builder/builder.service.ts:102` | Registry insert in the create transaction / PK violation answers 409 | `inventory/fg/fg.item-master.routes.test.ts` → IM1; `inventory/rm/rm.item-master.test.ts` → IM1; `purchase/general-item/general-item.routes.test.ts` → AB2; `master/item-sku-registry.seed.test.ts` | PASS | |
| WB2 | IM1a | `fg.service.ts:395` (`itemSkuLocked`), `rm.service.ts:301` | Item with an FG detail row, active or removed / item that never had the FG role | `inventory/fg/fg.service.test.ts` → IM1a; `inventory/fg/fg.item-master.routes.test.ts` → IM1a; `inventory/rm/rm.item-master.test.ts` → IM1a | PASS | |
| WB3 | IM1b | `packages/shared/src/inventory/` schemas; `inventory/shared/item-import.shared.ts` | Wire field `sku`, import alias headers / Integration API keeps `code` | `inventory/fg/import/import.item-master.test.ts` → IM1b; `inventory/rm/import/import.item-master.test.ts` → IM1b; `integration/item-master-baseline.test.ts`; web: `inventory/fg/fg.schema.test.ts` | PASS | |
| WB4 | IM2 | `inventory/fg/rm-role/rm-role.service.ts:26`, `inventory/rm/fg-role/fg-role.service.ts:29` | Role item gets a role / general item gets 409 | `purchase/general-item/general-item.routes.test.ts` → AC20 / IM2; `inventory/rm/rm.item-master.test.ts` → IM2; `inventory/role/role.routes.test.ts` | PASS | |
| WB5 | IM3 | `fg.service.ts:569`, `rm.service.ts:362`, `general-item.service.ts:201` | Three statuses on role items / `NEW_LAUNCHING` refused on a general item | `inventory/rm/rm.item-master.test.ts` → IM3; `inventory/fg/fg.routes.test.ts` → IM3; `purchase/general-item/general-item.routes.test.ts` → switches between ACTIVE and DISCONTINUE; web: `purchase/general-item/general-item-form.schema.test.ts` | PASS | |
| WB6 | IM4 | `apps/api/src/lib/item-lock.ts:30` (`lockItems`), `inventory/shared/item-role.shared.ts:28` (`lockRoleItem`) | Lock in item id order, then read roles | `lib/item-lock.test.ts`; `arch/frozen-tables.arch.test.ts` → IM4; `inventory/fg/fg.item-master.routes.test.ts` → IM4; `purchase/receipt/general/general-receipt.routes.test.ts` → held-lock race | PASS | |
| WB7 | IM5 | `fg.service.ts:569,599,618,640`, `rm.service.ts:362,407,426,479`, `inventory/shared/item-access.shared.ts:36` | Key of every active role present / one missing | `inventory/fg/fg.item-master.routes.test.ts` → IM5, AB7, AB9, AB10; `inventory/rm/rm.item-master.test.ts` → IM5, AB7, AB10 | PASS | |
| WB8 | IM6 | `rm-role.service.ts:26,55`, `fg-role.service.ts:29,53`, `item-access.shared.ts:36`, `item-role.shared.ts:47` (`lastRoleError`) | Write key to add / delete key to remove / last role refused | `inventory/role/role.routes.test.ts` → IM6, AC2, 401 / 403 tests; `inventory/fg/import/import.role-add-keys.test.ts` | PASS | |
| WB9 | IM7 | `rm-role.service.ts:55`, `fg-role.service.ts:53`, `item-role.shared.ts:107,139` | Soft removal, re-add clears `removed_at` / guards | `inventory/role/role.routes.test.ts` → IM7 | PASS | |
| WB10 | IM8 | `apps/api/src/lib/stock-ledger.ts:272`; unique key of `item_stocks` | One balance for a posting from the FG and the RM view | `lib/stock-ledger.item-master.test.ts` → one item posted from the FG and the RM view shares one balance; `inventory/stock-condition/stock-ledger.test.ts` → IM8 | PASS | |
| WB11 | IM9, AC5 | `stock-ledger.ts:167` (`assertItemRules`); PO and QC quantity writers; `inventory/shared/item-role.shared.ts:173` | Whole quantity for the FG role / fractional on an RM-only item passes | `lib/stock-ledger.item-master.test.ts` → AC5, a whole posting on an FG item…; `inventory/issuance/issuance.item-master.test.ts` → IM9; `purchase/po/po.item-master.test.ts` → IM9; `qc/qc.item-master.test.ts` → IM9 | PASS | |
| WB12 | IM10, AC5, AC6 | `stock-ledger.ts:167-181`, `item-role.shared.ts:107,139` | HOLD with RM role / HOLD in QC_INCOMING / HOLD elsewhere refused / role removal refused with HOLD or open lot | `lib/stock-ledger.item-master.test.ts` → IM10 cases; `inventory/role/role.routes.test.ts` → IM10; `qc/qc.item-master.test.ts` → IM10 | PASS | |
| WB13 | IM11 | `stock-ledger.ts:139-146` | `allow` and GOOD / HOLD or REJECT / no option | `lib/stock-ledger.item-master.test.ts` → IM11 (two tests); `migration/integration-stock-documents.migration.test.ts` → IM11 | PASS | DB CHECK covered by the migration test |
| WB14 | IM12 | `inventory/shared/prodev-member.shared.ts:7`, `item-role.shared.ts:161`, `fg-role.service.ts:59` | Open Prodev member refused on each writer / not a member | `inventory/fg/fg.item-master.routes.test.ts` → IM12, AB11; `inventory/role/role.routes.test.ts` → IM12, AB14; `prodev/prodev.item-master.test.ts` → IM12 | PASS | |
| WB15 | IM13 | `forecast/rm/internal/rm-planning.source.shared.ts:55`, `rm-forecast.read.shared.ts:650` | Own demand and one balance / stock counted once | `forecast/rm/rm-planning.item-master.test.ts` → IM13, AC3; `forecast/forecast.stock.shared.test.ts` → IM13; `forecast/rm/anchor-group/anchor-group.read.test.ts` → IM13 | PASS | |
| WB16 | IM14 | `forecast/recipe/recipe.service.ts:184`, `materials/materials.service.ts:57`, `import/bulk/bulk.upsert.ts:99` | Own FG item refused on edit, materials, import | `forecast/recipe/recipe.item-master.test.ts` → IM14; `forecast/recipe/materials.service.test.ts` → IM14 | PASS | |
| WB17 | IM15, AC9 | `purchase/po/po.service.ts:1098` (`ITEM_DISCONTINUED`); `purchase/items/items.service.ts` | New line refuses `DISCONTINUE` / open PO keeps lines / picker lists it | `purchase/po/po.item-master.test.ts` → IM15, AC9; `purchase/items/items.routes.test.ts` → IM15; `integration/purchase-order.item-master.test.ts` → IM15; `migration/item-master.migration.test.ts` → IM15 | PASS | The picker does not mark `DISCONTINUE` (Q5) |
| WB18 | IM16, AB5 | `arch/frozen-tables.arch.test.ts` | Any write to an old table fails the test | `arch/frozen-tables.arch.test.ts` → IM16 | PASS | The test is the guard; no service code |
| WB19 | IM17 | BF SQL (BF-P1..BF-P12 `RAISE EXCEPTION`) | Precondition fails / holds | `migration/item-master.migration.test.ts` → "preconditions stop the migration" (see WB34–WB45) | PASS | |
| WB20 | IM18, AC10 | `inventory/shared/item-resolve.shared.ts:9-23`, `purchase/po/po.service.ts:1043` | Canonical slug / legacy slug / unknown | `inventory/fg/fg.item-master.routes.test.ts` → IM18; `inventory/rm/rm.item-master.test.ts` → IM18; `qc/qc.item-master.test.ts` → IM18; `purchase/po/po.item-master.test.ts` → IM18 | PASS | |
| WB21 | IM19, AB12, AB13, AB15 | `item-access.shared.ts:63` (`assertFragranceSharedWrite`), `apps/api/src/lib/item-supplier-rows.ts:71` | Fragrance access held / not held, per writer | `inventory/fg/fg.item-master.routes.test.ts` → IM19, AB12, AB13; `inventory/role/role.routes.test.ts` → IM19, AB15; `inventory/rm/rm.item-master.test.ts` → IM19; `lib/item-supplier-rows.lock.test.ts` → IM19; `inventory/rm/import/import.worker.test.ts` → IM19 | PASS | |
| WB22 | IM20 | `inventory/shared/item-sheet.shared.ts:12`, `item-import.shared.ts:183`, `sheet-rekey/sheet-rekey.service.ts`; web hooks | Sheet job per role before and after / both query roots refreshed | `inventory/fg/fg.service.sheet-hook.test.ts`; `inventory/rm/rm.service.sheet-hook.test.ts`; `inventory/fg/sheet/sheet.item-master.test.ts` → IM20; web: `inventory/use.item-roots.test.tsx`, `inventory/fg/use.fg-rm-role.test.tsx`, `lib/rm-cache.test.ts` | PASS | |
| WB23 | IM21 | `apps/api/src/lib/fg-slug.ts:19`, `item-resolve.shared.ts:20` | Canonical slug equals a legacy slug of another item / not | `lib/fg-slug.test.ts` → IM21; `inventory/fg/fg.item-master.routes.test.ts` → IM21; `inventory/rm/rm.item-master.test.ts` → IM21; `forecast/rm/rm-forecast.run.shared.test.ts` → IM21 | PASS | BF-P9 covers the backfill side |
| WB24 | IM22, AC11 | `inventory/shared/item-tombstone.shared.ts:11`, `fg.service.ts:660`, `item-retention/item-retention.service.ts:97` | Tombstone on role removal, clean Trash, retention | `integration/catalog.tombstone.test.ts` → IM22, AC11; `inventory/item-retention/item-retention.service.test.ts` → IM22; `inventory/fg/fg.item-master.routes.test.ts` → IM22 | PASS | |
| WB25 | IM23, AC16 | `modules/integration/stock-document/stock-document.service.ts:119-129` | Ever had the FG role or in Trash / cleaned or never FG | `integration/stock-document/stock-document.item-master.test.ts` → IM23, AC16 | PASS | |
| WB26 | IM24, AC18, AC21 | `purchase/general-item/general-item.service.ts:145,171,210` | Create, edit, Trash with `inventory:item:*` / never in role flows | `purchase/general-item/general-item.routes.test.ts` → IM24, AC18, AC21; `rbac/permission-scopes.test.ts` → IM24; web: `purchase/general-item/general-item.service.test.ts`, `sidebar.test.ts` | PASS | |
| WB27 | IM25, AC18, AC19, AC23 | `purchase/po/receipt/general-receipt.service.ts:106,191`, `receipt.service.ts` | General line without QC and stock / role line keeps QC | `purchase/receipt/general/general-receipt.routes.test.ts` (25 tests); `purchase/po/po.destination-warehouse.test.ts` → IM25; `qc/qc.item-master.test.ts` → IM25; `purchase/items/items.routes.test.ts` → IM25; web: `purchase/po/receipt/general-receipt.service.test.ts` | PASS | |
| WB28 | IM26, AC24 | `lib/item-supplier-rows.ts:7`, `general-item.service.ts:259,266`, `inventory/fg/supplier/` | Supplier rows on a role-less RM form / one preferred row / fragrance guard | `purchase/general-item/general-item.suppliers.routes.test.ts` → IM26; `inventory/fg/supplier/fg-supplier.routes.test.ts` → IM26, AC24; `inventory/rm/rm.service.test.ts` → IM26; `migration/item-master.migration.test.ts` → IM26 | PASS | |
| WB29 | IM27, AB17, AB18 | `general-item.service.ts:114`, `inventory/shared/item-import.shared.ts` | Wrong kind answers 404 / import row on a general SKU refused | `purchase/general-item/general-item.routes.test.ts` → IM27, AB17; `inventory/role/role.routes.test.ts` → IM27; both `import.item-master.test.ts` → AB18 | PASS | |
| WB30 | AC17 | Runbook step 2 and appendix E | Pending job drained or discarded | Dry run record of `docs/testing/item-master-release-runbook.md` (2026-11-16). No automated test | PASS | Run record, not a test (see Q9) |
| WB31 | AC13 (UI) | `apps/web/src/features/inventory/fg/stock/` | HOLD column shows / hidden | No component test found for the HOLD column | GAP | Service test maps `hold_qty` only (Q7) |
| WB32 | IM15 (picker) | `apps/web` PO line picker | Load-more button and "Muat lebih banyak" | `web: purchase/po/use.po-item-options.test.tsx` covers the hook; no component test | GAP | Plan ledger records this (Q8) |
| WB33 | IM2, AB1 | `item-access.shared.ts:24`, route schemas | Strict body schema | `inventory/role/role.routes.test.ts` → AB1 | PASS | |

### Backfill preconditions BF-P1..BF-P12

All rows use `apps/api/src/test/migration/item-master.migration.test.ts` as the test file. The code is in the BF SQL at the line shown. The AC17 dry run on `flamboyan_item_master_rehearsal` stopped at BF-P1 and passed on the second deploy (runbook, Dry run record).

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB34 | BF-P1 | BF SQL `:91-103` | FG code equals an RM barcode, not a pair | test file line 768 → BF-P1 | PASS | Hit in the dry run (A10M-GOR, A10M-HOL) |
| WB35 | BF-P2 | BF SQL `:108-125` | Both balances nonzero: Q3 keys take FG, others sum | line 593 → BF-P2 merges overlapping pair stock keys (two tests) | PASS | A notice, not a stop |
| WB36 | BF-P3 | BF SQL `:131-144` | Nonzero FG and RM issuance at one key | line 777 → BF-P3 | PASS | |
| WB37 | BF-P4 | BF SQL `:149-183`, `:490-514` | `KA-0.4MM` live / extra child row / stock / forecast / recipe lines | lines 788–834 → BF-P4 (six tests); line 671 → BF-P4 removes the dummy recipe and forecast parameter | PASS | Hit in the dry run |
| WB38 | BF-P5 | BF SQL `:188-198` | Blank barcode / blank name with tab and spaces | lines 838, 846 → BF-P5 | PASS | |
| WB39 | BF-P6 | BF SQL `:203-211` | Two separate items share a slug | line 854 → BF-P6 | PASS | |
| WB40 | BF-P7 | BF SQL `:82`, `:216-234` | Movement or document without an FG or RM | line 863 → BF-P7 | PASS | |
| WB41 | BF-P8 | BF SQL `:239-264` | Fractional balance, fractional issuance, HOLD without RM role | lines 874, 884, 894 → BF-P8 | PASS | |
| WB42 | BF-P9, AC12 | BF SQL `:269-278` | Canonical slug equals a legacy slug | line 904 → BF-P9 (AC12) | PASS | |
| WB43 | BF-P10 | BF SQL `:283-294` | Open Prodev member with an active RM role | line 918 → BF-P10 | PASS | |
| WB44 | BF-P11 | BF SQL `:299-368` | Fractional open PO line on an FG-role item | line 928 → BF-P11 | PASS | |
| WB45 | BF-P12 | BF SQL `:397-410` | Category slug collision after the suffix | line 938 → BF-P12 | PASS | |

### Reconciliation RC1..RC8

Code: runbook appendix B SQL. Test: the AC7 block of the same migration test file, lines 264–420.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB46 | RC1 | runbook appendix B | items = FG + RM − pairs − 1 | test line 339 | PASS | Dry run: 91/91 |
| WB47 | RC2 | runbook appendix B | Live items with an active role equal live FG, live RM | test line 349 | PASS | Dry run: FG 42/42, RM 75/75 |
| WB48 | RC3 | runbook appendix B | Σ `item_stocks` per key | test line 359; helper at line 551 | PASS | Dry run: 0 mismatching keys |
| WB49 | RC4 | runbook appendix B | Σ `item_issuances` per channel and month | test line 377 | PASS | Dry run: 0 mismatching keys |
| WB50 | RC5 | runbook appendix B | Legacy refs = FG + RM − 1 | test line 392 | PASS | Dry run: 117/117 |
| WB51 | RC6 | runbook appendix B | No movement or document without an item | test line 395 | PASS | Dry run: 0/0 |
| WB52 | RC7 | runbook appendix B | Every child FK joins its new target | test line 399 | PASS | Dry run: 0 unvalidated FKs (32 item FKs) |
| WB53 | RC8 | runbook appendix B | Old tables keep row counts (K1) | test line 417; `describe` at line 972 (no drop, L014) | PASS | Dry run: counts equal |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-16-item-master-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-16-item-master-fe-security.md` | 0 | PASS |

`check:security` on the final commit and `check:arch` N1 on the final commit are not recorded yet. The backend security worker saw N1 time out under load and pass alone (3/3). A verify run is in progress on this worktree. The user must read its result before the end stop.

CODE review (another model family): `codex:gpt-6-luna` (medium). Round 1 ran in 13 slices of the diff. Round 2 ran in 16 slices (7 APPROVED, 9 CHANGES_REQUESTED). Fix delta review fix2: all r4 fixes correct, residual G2 rejected (Q3). Docs fix-only review (dfix) found two docs defects. They were fixed in a38bc5e5b, and the re-review dfix2 is APPROVED. A final review covers the delta after the last approvals (`docs/reviews/2026-11-16-item-master-code-final.md`). Records: `docs/reviews/2026-11-16-item-master-code-r1.md`, `-code-r2.md`, `-docs-r1.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | CODE review round 2, slice 07 | H2: per-row locked stock import is flagged as slow. Rejected: it is the D14 pattern of `origin/main`. It stays as in fix-r3. | BE | rejected, reason above (ledger row "disposition round 2") |
| Q2 | low | CODE review round 2, slice 09b | J2: the supplier-change clear of an incompatible RM and the 50-row page limit. Rejected after a wrong fix: both are tested behavior on `main` (`listRm` take 50). Fix reverted in `7b139938e`. Lesson L178. | BE | rejected, reason above |
| Q3 | low | CODE fix delta review fix2 | G2 residual: the builder still creates each NEW material in a loop. Rejected: `origin/main` does the same. r4 only batched the per-material queries that this branch added. | BE | rejected, reason above (ledger row "disposition fix2 F1") |
| Q4 | low | Verify run 1 | `bun audit` reports 15 advisories. The count equals `main`. This branch changes no dependency. | USER | open (accepted as equal to `main`; the user decides at the end stop) |
| Q5 | low | WB17, BB12 | The PO line picker lists a `DISCONTINUE` item without a mark. The server refuses the save with 422 `ITEM_DISCONTINUED` (IM15), so no wrong data results. The `fe` commit message does not claim the mark. | FE | open (accepted: a UX gap; the user decides if a follow-up is needed) |
| Q6 | medium | Plan ledger, fix r4 | Six of the 11 r4 fixes have no recorded RED: G1, G4, H1, I2, I3, I4 (written fix-first). The fix-r4 run passed 2,715 tests and no existing expectation changed (L178 check). | BE | open (the passing tests exist; add a mutation check or a RED note if the user asks) |
| Q7 | low | WB31, BB16 | AC13 UI part: no component test renders the HOLD column of Stok FG. The API test and the web service test exist. | FE | open (verify in browser case U-10) |
| Q8 | low | WB32, BB50 | No component test of the picker button "Muat lebih banyak". The hook test covers paging. The ledger notes the same. | FE | open (verify in browser case U-19) |
| Q9 | low | WB30 | AC17 has a run record but no automated test. A BullMQ drain test is not part of the plan. | BE | accepted (runbook check, as the AC row says) |
| Q10 | low | Lessons | Fold is due: 18 active lessons wait for a fold into skills (`lessons-learned`). | USER | open |
| Q11 | medium | Browser UIT | Browser cases U-01..U-22 of `docs/testing/item-master-fe-uit.md` are "Not run". No `fe` worker ran a browser (FQ06). The user runs them with BB46–BB56. | USER | open |

## Sign-off

- [ ] Every BB and WB row is PASS. (BB rows: not run, skipped by user decision; the automated test of each row is the evidence. WB rows: 51 PASS, 2 GAP: WB31, WB32.)
- [ ] No high or medium finding is open. (Open medium: Q6, Q11.)
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N, 2026-11-16. Black box sign-off (solo mode): skipped by user decision. Not done: the BB rows, U-01..U-22 of `docs/testing/item-master-fe-uit.md`, and the component tests of WB31 and WB32. Close them on a follow-up branch (L150).
