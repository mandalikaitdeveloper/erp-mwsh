# Item master FE UIT

Browser status is not run. The `fe` workers ran no browser (FQ06); the cases below are the visual evidence plans of T22, T23, T24, T28, and T29. Automated evidence is in the [plan ledger](../plans/2026-11-15-item-master.md#ledger).
FE source: branch `feature/item-master` (merged `fe` track). Module docs: [item master](../modules/inventory/item-master/README.md), [ui.md](../modules/inventory/item-master/ui.md).

## Scope

Routes: `/inventory/fg`, `/inventory/fg/builder`, `/inventory/fg/import`, `/inventory/fg/stock`, `/inventory/rm`, `/inventory/rm/import`, `/inventory/rm/stock`, `/purchase/general-item`, and the PO create, edit, and detail screens.

Use the rehearsal database of the [release runbook](item-master-release-runbook.md) or a disposable test database for write cases. Use a non-system account for each permission case.

| Actor | Permission keys |
|---|---|
| FG editor | `inventory:fg:read`, `inventory:fg:write` |
| RM editor | `inventory:rm:read`, `inventory:rm:write` |
| FG and RM deleter | `inventory:fg:delete`, `inventory:rm:delete` |
| Purchase staff | `inventory:item:read`, `inventory:item:write`, `inventory:item:delete`, `purchase:po:local:read`, `purchase:po:local:write` |
| FG reader | `inventory:fg:read` |

## Browser cases

| Case | Actor | Steps | Expected result | Result |
|---|---|---|---|---|
| U-01 | FG editor | Open Daftar Produk. | Columns SKU, Nama, Kategori, Status, Peran. Roles show "FG" or "FG + RM". Status filter offers Aktif, New Launching, Discontinue. | Not run |
| U-02 | FG reader | Open Daftar Produk. | Row actions that need a write or delete key are hidden. | Not run |
| U-03 | FG editor with `inventory:rm:write` | Row action Tambah peran RM on an FG-only item. | The dialog adds the RM role. The list shows "FG + RM" and the RM list shows the item. | Not run |
| U-04 | FG editor | Open FG Builder, step recipe. | No paired RM section. | Not run |
| U-05 | FG editor | Upload an FG import file. | The preview column reads "SKU". | Not run |
| U-06 | RM editor | Open Daftar RM. | Columns SKU, Peran, Status. The row menu differs for an RM-only and a dual-role item. | Not run |
| U-07 | RM editor with `inventory:fg:write` | Row action Tambah peran FG. | The dialog adds the FG role. A fractional obligation shows the 409 message. | Not run |
| U-08 | FG and RM deleter | Move a dual-role item to Sampah. | The confirm dialog names both roles. After confirm the item leaves both lists. | Not run |
| U-09 | RM editor | Upload an RM import and an RM stock import. | Both previews show the header "SKU". | Not run |
| U-10 | FG editor | Open Stok FG. | The condition group shows GOOD, HOLD, REJECT. The name cell shows the SKU. The summary has an SKU column. | Not run |
| U-11 | FG editor | Upload an FG and an RM issuance import. | Preview header "SKU" with values. | Not run |
| U-12 | Safety stock reader | Open Safety stock. | The status filter has 3 options. No Favourite or Pending pill. | Not run |
| U-13 | Forecast reader | Open Forecast Recommendation and Planning. | The stock line reads "Stok fisik: N". No "RM + FG" text. | Not run |
| U-14 | Purchase staff | Create a PO with a dual-role line and an RM-only line. | The Gudang tujuan list offers an FG warehouse for the dual-role line only. | Not run |
| U-15 | Purchase staff | Open the Barang Umum list at 1440 px and 390 px. | Paged list (25), role badge and stock column absent. Empty and filter states show the standard wording. | Not run |
| U-16 | Purchase staff | Create a general item with an SKU in use. | The SKU field shows the 409 message. | Not run |
| U-17 | Purchase staff | Open "Supplier & Harga" of a general item and of an FG-only item. | The supplier rows load and save. A token without the key shows the 403 message. | Not run |
| U-18 | Purchase staff | Open Sampah of Barang Umum. | Trashed general items show Pulihkan and Hapus permanen. | Not run |
| U-19 | Purchase staff | Create a PO on a supplier with an RM, an FG, and a general item. Open the line picker. | Three kinds appear with `SKU - Nama`. A supplier with more than 25 items shows "Muat lebih banyak". A search resets to page 1. | Not run |
| U-20 | Purchase staff | Open a PO detail with a general line. | The line shows "Tanpa QC" and a "Terima" button. | Not run |
| U-21 | Purchase staff | Receive part of a general line, then cancel the receipt. | "Batalkan penerimaan" opens a reason dialog. A repeated click sends the same idempotency key. | Not run |
| U-22 | Purchase staff | Open the sidebar. | The Purchase menu shows "Barang Umum" at `/purchase/general-item`. | Not run |

## Automated evidence

Per task counts are in the plan ledger (T21–T24, T28, T29 and the fe fix rounds). Last fe run on the merged result: `apps/web gate` 0 (logic 2810 tests), `check-parity --strict` 0 error, 0 warn.
