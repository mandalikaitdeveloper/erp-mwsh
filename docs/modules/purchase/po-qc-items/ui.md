# PO and QC on items — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`, `apps/web/src/features/purchase/po/candidates/`,
`apps/web/src/features/purchase/tracking/`, `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/issue/`,
`apps/web/src/features/qc/penyerahan/` (S4-2).
Routes: `apps/web/src/app/(application)/purchase/` (po, candidates, draft, tracking), `apps/web/src/app/(application)/qc/` (incoming,
issue, penyerahan), `apps/web/src/app/(application)/warehouse/stock/rm/disposal/` (S4-2).
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-item-s4-1-po.md` (S4-1), `docs/qa/<YYYY-MM-DD>-item-s4-2-qc.md` (S4-2).

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2a, S4-2b, and S4-2c implemented (S4-2 complete) (plans [S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md), [S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md), [S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)). S4-1 is a delta on existing screens: no new route, no new list screen, and no label change except
the identity column. S4-2 adds two new list screens: `/qc/penyerahan` with its detail, and `/warehouse/stock/rm/disposal`. Data names come from `@erp/shared` after the contract lock (`api.md`).

S4-2 scope addition 2026-12-15 (requirements, SA part A; Ready 2026-12-15): destination options are the main Warehouses
only (README BR13, BR34); `Terima Fisik` posts at the QC Warehouse (BR14); a new `Penyerahan` list and detail with automatic DRAFT rows (BR38–BR45);
disposal, the REJECT release, and the item opname accept the QC Warehouse (BR47–BR49). The main mark itself is set in
Detail Gudang ([supply ui.md](../../warehouse/supply/ui.md) → Revision 2026-12-15). Q-U1, Q-U2, and Q-U3 answered 2026-12-15: one
step by QC, its own paginated list and detail, automatic DRAFT rows, one-click "Ajukan", and the current main Warehouse
(README BR40, BR44). Keys and endpoints come from the ARC design ([api.md](api.md) → New endpoints (S4-2)).

## Screen design decisions

| Screen | Task | Floorplan | Create or edit | Primary action | Decision |
|---|---|---|---|---|---|
| PO editor (`/purchase/po/new`, `/purchase/draft/...`, wizard step "Item") | A buyer builds the lines of a draft (daily) | wizard (unchanged) | page (unchanged) | unchanged | The line picker "Item" replaces "Raw Material". It searches item options of the PO supplier (SKU and name, type chip `FG` or `RM`) from the purchase lookup, never `/inventory/rm`. A new field "Satuan" follows the item: a Select of the item unit plus the units of its conversion, each with its factor ("ROLL (= 500 PCS)"). Default: the item unit (BR10). Quantity and price labels name the line unit ("Harga / ROLL"). The master price hint and "Sinkron harga master" show only while the line unit is the item unit (BR12). A conversion that gives a fraction shows a field error (BR15) |
| PO detail `/purchase/po/$slug` (lines table, item view, print, timeline, receipt history, reject follow-ups) | A buyer or approver reads a PO | object page (unchanged) | – | unchanged | First line column "SKU" (DS-G02), then "Nama" with the type chip. Column "Satuan" shows the line unit; a line in another unit than the item unit shows "= n <item unit>" under the quantity. The print shows SKU, name, quantity, and the line unit |
| Amend (`Ubah PO`) | A buyer changes an ORDERED PO | dialog (unchanged) | dialog | unchanged | A line without a shipment or receipt may change "Satuan" (BR24); after the first shipment the Select is disabled with the hint "Satuan terkunci setelah ada pengiriman" |
| Kandidat WO `/purchase/candidates` (fragrance, local, import) | A buyer turns item Work Orders into PO lines (daily) | worklist (unchanged) | – | unchanged | Rows are item Work Orders (BR4); identity "SKU" + "Nama" + chip. Quantity in the item unit. Supplier compare dialog reads `item_suppliers` |
| PO list `/purchase/po/*` and approvals | A buyer or approver finds a PO | list report (unchanged) | – | unchanged | Only POs with item lines show (BR3). The item filter uses the item options lookup (SKU) |
| PO Tracking detail, shipment sheet (`Tambah Pengiriman`) | Purchasing records a shipment | object page + sheet (unchanged) | sheet (unchanged) | unchanged | Items table and shipment items show SKU, name, and quantities in the line unit. "Gudang tujuan" of the shipment: the main RM Warehouse only, filled in and read only. Per item: an FG item line may pick the main FG Warehouse (BR13); an RM item line uses the shipment destination only. No main RM Warehouse: the field shows "Gudang utama belum diatur" with a link to the Gudang list for a user with `warehouse:update`, and "Simpan" shows the same message from the server (BR34). S4-1: a save for a PO with item lines shows the 409 `QC_ITEM_FLOW_PENDING` message of BR22 and keeps the sheet open (implemented). S4-2: the 409 goes (BR27); the save creates the QC incoming of the item lines; a save on an old-row PO answers 404 (BR28) |
| PO Tracking `/purchase/tracking` tab Produksi (production items) and PO Delivery `/purchase/delivery` (deliveries; pages split by staging #923) | Purchasing follows production and shipments | list report (unchanged) | – (production dialog unchanged) | unchanged | Production rows of item lines: column "SKU" then "Nama" with the type chip; quantities in the line unit with "= n <item unit>" when the line unit differs (BR26). Search finds the SKU and the item name. Only POs with item lines show (BR3). The Pengiriman tab is per shipment and shows no item: only the BR3 filter changes |
| QC Incoming list and detail, `Terima Fisik`, count, correction, decision, sampling plan, coverage (S4-2) | QC and the warehouse receive and check a lot | object page + dialogs (unchanged) | dialogs | unchanged | The list shows incomings of item lines only; old `rm_id` incomings do not show (BR3). Lot identity: SKU, name, chip, never "Raw Material" (BR29); quantities in the line unit with "= n <item unit>" when they differ. `Terima Fisik` states that the goods go into "Gudang QC" (BR14) and shows "Gudang tujuan" (the `Penyerahan` target): every line shows the main RM Warehouse; only an FG item line may switch to the main FG Warehouse (BR13). The coverage text "Stok di QC (HOLD, GOOD, REJECT) belum menjadi stok operasional" (`po-qc-coverage.tsx:55`) goes: QC stock counts in the total stock (BR37). Each decided lot shows its remaining GOOD; the section "Penyerahan" lists the DRAFT and the posted documents of the incoming and links to their detail. The incoming detail has no create action for `Penyerahan` (BR40). The sampling plan shows the lot size in `PCS` and the lot quantity in the line unit when it differs (BR16). FG item quantity fields take whole numbers only, at any destination (BR15) |
| QC Issue list, dialog, and detail (S4-2) | QC issues decided GOOD from a lot | dialog (unchanged) | dialog | unchanged | The list shows goods issues of item lots only (BR3). Same identity and unit display as the lot (BR29). The issue takes the remaining GOOD of the lot at "Gudang QC" (BR33, BR39). A LOAN issue line with a returned quantity not released yet shows the action "Lepas ke Good"; a release shows in the section "Rilis ke Good" with its own "Balik" (BR48) |
| `Penyerahan` list `/qc/penyerahan` and detail `/qc/penyerahan/$slug` (S4-2 scope addition) | QC submits the automatic DRAFT that moves decided GOOD of lots from "Gudang QC" to the main Warehouse | list report (paginated, take 50, ADR 0026) + object page, after the old `Penyerahan RM` screens (removed by #925) | – (the system creates and syncs DRAFT rows, BR40; no create button) | "Ajukan" on a DRAFT (one step, posts at once); "Balik" on a POSTED document, with a reason (BR42); "Cetak" on a POSTED or REVERSED document (QC and receiver signature boxes) | List columns: number, status (DRAFT, POSTED, REVERSED), QC incoming, destination main Warehouse, date. Detail lines: SKU, name with chip, quantity in the line unit with "= n <item unit>". On a DRAFT, QC may lower a line quantity or remove a line before "Ajukan"; these changes live in the form and go with the submit. A removed line or the rest of a lowered line comes back in the next DRAFT (BR40) |
| Warehouse screens at "Gudang QC" (S4-2 scope addition, P4) | Inventory Control disposes and counts QC stock | unchanged floorplans; `/warehouse/stock/rm/disposal` copies the FG disposal screens (list, new and edit, document) | unchanged | unchanged | The Warehouse pickers of "Pemusnahan" (FG and RM disposal) and of the item opname plan list "Gudang QC" (BR47, BR49). RM disposal takes "Gudang QC" only; FG disposal takes a STANDARD Warehouse or "Gudang QC". Disposal at "Gudang QC" accepts RM items with 2 decimals and FG items with whole numbers, from REJECT. "Gudang QC" stays out of the pickers of adjust, "Saldo Awal", and transfer (BR50). The stock tab of Detail Gudang "Gudang QC" shows GOOD and REJECT per item; Tersedia is 0 (BR37). The release "Lepas ke Good" is a QC Issue action, not a Warehouse screen (BR48) |

List loading mode: every existing list keeps its current mode and page size. New lists: `/qc/penyerahan` is paged with
take 50 (user, 2026-12-15; ADR 0026). `/warehouse/stock/rm/disposal` takes the mode and page size of
`/warehouse/stock/fg/disposal`.

## Screen flow

```mermaid
flowchart LR
  cand["/purchase/candidates"] -->|"Tambah ke draft"| draft["PO editor (wizard)"]
  draft -->|"Item + Satuan + Qty"| draft
  draft -->|"Ajukan / Terbitkan"| det["/purchase/po/$slug"]
  det -->|"Ubah PO"| amend{{"Amend dialog"}}
  amend --> det
  det -->|"Tracking"| trk["PO Tracking detail"]
  trk -->|"Tambah Pengiriman"| ship{{"Shipment sheet"}}
  ship -->|"Simpan + dokumen"| inc["/qc/incoming/$slug (S4-2)"]
  inc -->|"Terima Fisik"| recv{{"Receive dialog"}}
  inc -->|"Hitung / Keputusan"| cnt{{"Count / decision dialogs"}}
  inc -->|"Keluarkan"| iss{{"Issue dialog"}}
  inc -->|"Keputusan GOOD: DRAFT otomatis"| plist["/qc/penyerahan (list)"]
  inc -->|"Section Penyerahan: buka"| pdet["/qc/penyerahan/$slug"]
  plist -->|"Buka baris"| pdet
  pdet -->|"Ajukan (DRAFT)"| pdet
  pdet -->|"Balik (POSTED)"| prev{{"Reverse dialog"}}
  prev --> pdet
  pdet -->|"Cetak"| pprint["Print view"]
  pdet -->|"Incoming"| inc
  iss -->|"Lepas ke Good"| rel{{"Release dialog"}}
  rel --> iss
  iss -->|"Balik rilis"| relrev{{"Release reverse dialog"}}
  relrev --> iss
  whq["/warehouse/$slug (Gudang QC, tab Stok)"] -->|"Pemusnahan"| disp["/warehouse/stock/{rm,fg}/disposal"]
  whq -->|"Stock Opname"| opn["/warehouse/stock-opname"]
```

Entry per role: the buyer enters from Kandidat WO or "Buat PO"; the approver from the approvals list; Purchasing from
PO Tracking; the warehouse and QC from the QC Incoming list; QC also from the menu "Penyerahan"; Inventory Control
from Detail Gudang "Gudang QC", the stock lists, and the Stock Opname list.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/*`, `/purchase/draft/*`, `/purchase/po/new` | PO list, editor, detail | `purchase:po:<category>:read` | unchanged keys (BR20) | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `/purchase/candidates` | Kandidat WO | `purchase:po:<category>:read` | unchanged keys | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `/purchase/tracking/*` | PO Tracking and shipments | `purchase:tracking:read` | unchanged keys | implemented (S4-1 display); receive link and FG destination implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md) read-only main RM, [S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md) FG destination and save) |
| `/purchase/tracking` (tab Produksi), `/purchase/delivery` | Production items and deliveries | `purchase:tracking:read` | unchanged keys | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `/qc/incoming/*`, `/qc/issue/*` | QC Incoming and goods issue | `qc:incoming:read`, `qc:issue:read` (+ PO category key) | unchanged keys; release `qc:issue:release`, release reversal `qc:issue:reverse` | implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)); release implemented ([S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)) |
| `/qc/penyerahan`, `/qc/penyerahan/$slug` | `Penyerahan` list, detail, print | `qc:penyerahan:read` + PO category key | submit `qc:penyerahan:submit`, reverse `qc:penyerahan:reverse` | implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)) |
| `/warehouse/stock/fg/disposal/*` (existing), `/warehouse/stock/rm/disposal/*` (new), `/warehouse/stock-opname/*`, `/warehouse/$slug` tab Stok | Disposal, opname, and stock at "Gudang QC" | `warehouse:item-stock:fg:read`, `warehouse:item-stock:rm:read`, `warehouse:opname:read`, `warehouse:stock:read` | FG: `warehouse:item-stock:fg:{dispose,approve-dispose}` (existing); RM: `warehouse:item-stock:rm:{dispose,approve-dispose}` (new); opname: `warehouse:opname:{write,approve}` (existing) | implemented ([S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)) |

## Elements

### PO editor — line (wizard step "Item")

Floorplan: wizard (unchanged). Only the line block changes.

```wireframe
Item [SKU - Nama  (FG|RM)] @combobox | Satuan [ROLL (= 500 PCS)] @select
Qty (ROLL) | Harga / ROLL | Total @muted
"= 1.500 PCS" @muted | "Harga master: Rp250 / PCS" @muted (only in the item unit)
[ ] Sinkron harga master (only in the item unit)
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item combobox | `item_id`, `sku`, `name`, `item_type`, `unit`, `units[]` (`unit_id`, `name`, `ratio`), `master_price`, `master_currency` | search → `GET /api/app/purchase/po/item-options?supplier_slug&search` | `purchase:po:<category>:write` or `:read` | AC1, AC2 |
| Satuan select | `units[]` of the chosen item | – (form state) | – | AC7, AC8, AC26 |
| Qty, Harga, Total | `ordered_qty`, `unit_price`, `line_total`, `item_unit_qty` | – | – | AC7 |
| Sinkron harga master | `sync_master_price` | sent with the draft save | – | AC25 |
| Simpan draft | the line rows above with `item_id`, `unit_id` | `POST /api/app/purchase/po`, `PUT /api/app/purchase/po/:slug` | `purchase:po:<category>:write` | AC7–AC11, AC21 |

### PO detail — lines table

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lines table | `sku`, `name` (snapshot), `item_type`, `unit` (line), `ordered_qty`, `item_unit_qty`, `unit_price`, `line_total`, received and open quantities | read → `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC19, AC24 |

### Amend dialog — line

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Satuan select (per line) | `unit_id`, `unit_locked` | save → `PATCH /api/app/purchase/po/:slug/amend` | `purchase:po:<category>:amend` | AC27 |

### Kandidat WO

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Candidate rows | `item_id`, `sku`, `name`, `item_type`, `unit`, open quantity | read → `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}` | `purchase:po:<category>:read` | AC5, AC6 |
| Tambah ke draft | `item_id`, Work Order ids | `POST /api/app/purchase/po/candidates/<bucket>/:item_id/add-to-draft` (was `:rm_slug`); suppliers, approve, and correction paths take `:item_id` too | `purchase:po:<category>:write` | AC10 |

### Shipment sheet — items (PO Tracking)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item rows | `sku`, `name`, `item_type`, `unit` (line), shippable quantity | read → `GET /api/app/purchase/tracking/:po_slug` | `purchase:tracking:read` | AC12 |
| Gudang tujuan (shipment) | the main RM Warehouse, read only; or the message "Gudang utama belum diatur" | options → `GET /api/app/purchase/tracking/destination-warehouses` (main only) | `purchase:tracking:read` | AC12, AC45, AC46 |
| Gudang tujuan per item | the main FG Warehouse (FG item only) | save → shipment endpoints (unchanged path) | `purchase:tracking:write` + receive keys | AC12, AC23, AC45 |

### Delivery — tab Produksi and tab Pengiriman

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Production rows | `item.sku`, `item.name`, `item.type`, `unit` (line), `net_ordered_qty`, `shipped_qty`, `outstanding_qty`, `item_unit_qty` with `item_unit.name` | read → `GET /api/app/purchase/tracking/production-items` | `purchase:tracking:read` | AC32 |
| Search | SKU, item name, PO number | read → same endpoint, query `search` | `purchase:tracking:read` | AC32 |
| Delivery rows | unchanged fields; item POs only | read → `GET /api/app/purchase/tracking/deliveries` | `purchase:tracking:read` | AC4 |

### QC Incoming — lots, `Terima Fisik`, count, decision, correction, sampling (S4-2)

Floorplan: object page with dialogs (unchanged). Only the identity, the unit display, and the posting target change.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Lot row | `sku`, `name`, `item_type`, `unit` (line), `item_unit_qty`, destination | read → `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC13, AC35 |
| Terima Fisik dialog | received quantity in the line unit, `Tanggal Terima`, the text "Masuk ke Gudang QC", destination per item (the main RM Warehouse for every line; the main FG Warehouse only for an FG item line) | `POST /api/app/qc/incoming/:slug/receive`; options → `GET /api/app/qc/incoming/destination-warehouses` (main only) | `qc:incoming:receive` | AC12, AC13, AC16, AC38–AC41, AC47 |
| Lot remaining GOOD | `good_qty` (the remaining GOOD, BR39) of each decided lot in the line unit with "= n <item unit>", its destination type. No create action (BR40) | read → `GET /api/app/qc/incoming/:slug` | `qc:incoming:read` | AC49, AC65 |
| Section "Penyerahan" | `penyerahan[]`: `penyerahan_number` ("Draf" when null), `status`, `destination_kind`, `destination_warehouse.name` (the current main Warehouse for a DRAFT; "Gudang utama belum diatur" when null), `line_count`, `submitted_at`, `submitted_by`; each row links to `/qc/penyerahan/$slug` | read → `GET /api/app/qc/incoming/:slug` (`penyerahan[]`) | `qc:incoming:read`; the link shows only with `qc:penyerahan:read` | AC49, AC55, AC65 |
| Count dialog | counted quantity in the line unit, "= n <item unit>" | `POST /api/app/qc/incoming/:slug/counts` | `qc:incoming:count` | AC14 |
| Decision dialog (REJECT) | rejected quantity in the line unit | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` | AC15 |
| Count correction dialog | corrected quantity in the line unit, reason | `POST /api/app/qc/incoming/:slug/corrections` | `qc:incoming:count` | AC14 |
| Sampling plan | lot size in `PCS`, the lot quantity in the line unit when it differs, sample size, Ac, Re, or "Tidak berlaku" | read → `GET /api/app/qc/incoming/:slug/sampling-plans` | `qc:incoming:read` | AC17 |
| Batalkan | not shown for an incoming from a shipment (shipment-arrival BR10, unchanged) | – | – | – |

### QC Issue — dialog and detail (S4-2)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Issue list | the issue summary: issue number, kind, purpose, status, and totals (an issue holds several lines, so the list shows no item fields) | read → `GET /api/app/qc/issue` | `qc:issue:read` | AC15 |
| Issue detail | per line: lot `sku`, `name`, `item_type`, `unit` (line), issued, returned, settled quantities | read → `GET /api/app/qc/issue/:slug` | `qc:issue:read` | AC15, AC35 |
| Issue dialog (from a lot) | quantity in the line unit | `POST /api/app/qc/issue` | `qc:issue:write` | AC15 |
| Return dialog | returned quantity in the line unit | `POST /api/app/qc/issue/:slug/returns` | `qc:issue:return` | AC42 |
| Settlement dialog | settled quantity in the line unit; no stock change (BR14) | `POST /api/app/qc/issue/:slug/settlements` | `qc:issue:settle` | AC42 |
| "Lepas ke Good" (LOAN issue line with returned − released > 0) | dialog: the issue line (lot, SKU, name with chip), returned quantity, `released_qty`, the maximum (returned − released), quantity in the line unit with "= n <item unit>", reason (required); `idempotency_key` per dialog open, `expected_version`; 422 → the quantity field | `POST /api/app/qc/issue/:slug/releases` | `qc:issue:release` + PO category key | AC62, AC65 |
| Section "Rilis ke Good" | `releases[]` per issue line: quantity in the line unit, reason, creator, time, reversal state and reason | read → `GET /api/app/qc/issue/:slug` | `qc:issue:read` | AC62 |
| "Balik" on a release (not reversed yet) | reason (required), `ConfirmDialog`; 409 `QC_RELEASE_ALREADY_REVERSED` → error toast and reload | `POST /api/app/qc/issue/:slug/releases/:event_slug/reverse` | `qc:issue:reverse` + PO category key | AC62 |
| Reverse (issue, return, settlement) | reason | `POST /api/app/qc/issue/:slug/reverse`, `…/returns/:event_slug/reverse`, `…/settlements/:event_slug/reverse` | `qc:issue:reverse` | – |

### `Penyerahan` list `/qc/penyerahan` (S4-2)

Floorplan: list report, paged, take 50 (ADR 0026). No primary action: the system creates the DRAFT rows (BR40).

```wireframe
Penyerahan
[Cari nomor, incoming, PO] | Status [Semua] @select | Tipe tujuan [Semua] @select
Nomor | Status | QC Incoming | PO | Gudang tujuan | Baris | Tanggal
Draf @muted | [DRAFT] | QCI-... | PO-... | Gudang Utama RM | 2 | 15 Des 2026
QCP-2612-0001 | [POSTED] | QCI-... | PO-... | Gudang Utama RM | 1 | 15 Des 2026
« 1 2 » @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Rows | `penyerahan_number` ("Draf" when null), `status` pill (DRAFT, POSTED, REVERSED), `incoming.incoming_number`, `po.po_number`, `destination_kind` with `destination_warehouse.name` (the current main Warehouse for a DRAFT; "Gudang utama belum diatur" when null), `line_count`, date (`submitted_at`, else `created_at`) | read → `GET /api/app/qc/penyerahan?page&take=50` | `qc:penyerahan:read` + PO category key (rows of the user's categories only) | AC51, AC60, AC67 |
| Search, Status, Tipe tujuan | query `search` (number, incoming number, PO number), `status`, `destination_kind`; kept in the URL | read → same endpoint | `qc:penyerahan:read` | AC67 |
| Pagination | page links, 50 rows per page; order newest first | read → same endpoint, query `page` | `qc:penyerahan:read` | AC67 |
| Number cell link | the `penyerahan_number` cell is the link (the QC list pattern; the DataTable has no row click) | → `/qc/penyerahan/$slug` | `qc:penyerahan:read` | AC67 |
| Empty state | "Belum ada Penyerahan. Draf dibuat otomatis setelah keputusan QC GOOD." | – | – | – |

### `Penyerahan` detail `/qc/penyerahan/$slug` (S4-2)

Floorplan: object page. One primary action per state: "Ajukan" on a DRAFT; "Balik" and "Cetak" on a POSTED document;
"Cetak" on a REVERSED document.

```wireframe
Draf Penyerahan [DRAFT] | Ajukan @primary
QC Incoming: QCI-... | PO: PO-... | Dari: Gudang QC | Ke: Gudang Utama RM
SKU | Nama | Lot | Sisa GOOD | Qty (ROLL) | 
SHR-10 | Shrink 10 (RM) | L-001 | 2,8 ROLL | [2] "= 1.000 PCS" @muted | Hapus baris @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `penyerahan_number` ("Draf" when null), `status`, `incoming` (link), `po`, `qc_warehouse.name`, `destination_warehouse.name` (the current main Warehouse for a DRAFT), `submitted_by`, `submitted_at`, `reversed_by`, `reversed_at`, `reverse_reason` | read → `GET /api/app/qc/penyerahan/:slug` | `qc:penyerahan:read` + PO category key (another category: 403) | AC56, AC57, AC67 |
| Lines table | per line: `item.sku`, `item.name` with the type chip, `lot.lot_code`, `lot.supplier_batch`; DRAFT: `remaining_good_qty` in the line unit; POSTED and REVERSED: `qty` with `unit.name` and "= `item_unit_qty` `item_unit.name`" | read → same endpoint | `qc:penyerahan:read` | AC49, AC50, AC67 |
| Qty field (DRAFT line) | line-unit number, default the remaining GOOD, above 0 and at most the remaining GOOD, 2 decimals; "= n <item unit>" under it (qty × `item_unit_ratio`); a 422 `QC_PENYERAHAN_QTY_INVALID` or `QC_ITEM_UNIT_QTY_INVALID` goes to the field | form state, sent with "Ajukan" | `qc:penyerahan:submit` (read only without it) | AC49–AC52 |
| "Hapus baris" (DRAFT line) | removes the line from this submit only; at least one line stays; the lot comes back in the next DRAFT (BR40) | form state | `qc:penyerahan:submit` | AC65 |
| "Ajukan" (DRAFT) | the lines with their quantities; one click, no confirm (BR40, user 2026-12-15); disabled while the request runs; `idempotency_key` per page open, new after a success; 409 `STALE_VERSION` → toast "Data berubah, muat ulang" and reload; 409 `WAREHOUSE_MAIN_NOT_SET` → "Gudang utama belum diatur"; 400 `STOCK_INSUFFICIENT` and 409 `STOCK_WAREHOUSE_FROZEN` → error toast with the server message | `POST /api/app/qc/penyerahan/:slug/submit` with `expected_version`, `idempotency_key`, `lines[]` (`line_slug`, `qty`) | `qc:penyerahan:submit` + PO category key | AC49, AC50, AC52–AC54, AC57, AC59, AC65 |
| "Balik" (POSTED) | dialog with a required reason (1–500), destructive `ConfirmDialog`; 400 `STOCK_INSUFFICIENT` → error toast | `POST /api/app/qc/penyerahan/:slug/reverse` with `expected_version`, `idempotency_key`, `reason` | `qc:penyerahan:reverse` + PO category key | AC53, AC55, AC65 |
| "Cetak" (POSTED, REVERSED) | print view: number, `submitted_at`, `submitted_by`, QC Warehouse, main Warehouse, incoming and PO numbers, supplier, lines (lot, SKU, name, `qty` with the line unit, `item_unit_qty` with the item unit), status, signature boxes "QC" and "Penerima" | `GET /api/app/qc/penyerahan/:slug/print-data` | `qc:penyerahan:read` + PO category key | AC67 |

### Stock screens of "Gudang QC" (S4-2, P4)

Floorplans unchanged. Only the Warehouse options, the item type, and the decimals change.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Detail Gudang "Gudang QC", tab Stok | per item: SKU, name with chip, GOOD, REJECT; Tersedia 0 (BR37) | read → `GET /api/app/warehouse/:slug/stock` | `warehouse:stock:read` (existing) | AC48 |
| RM disposal list, new and edit, document (`/warehouse/stock/rm/disposal`) | as the FG disposal screens; Warehouse = "Gudang QC" only; lines take RM items with REJECT above 0 at "Gudang QC", 2 decimals in the item unit; "Simpan" reserves REJECT (BR47, BR50) | list, item options, create, detail, update, cancel, attachments → `GET/POST/PUT /api/app/warehouse/stock/rm/disposal[...]` | read `warehouse:item-stock:rm:read`; create, edit, cancel, upload `warehouse:item-stock:rm:dispose` | AC61, AC64 |
| RM disposal "Setujui" | needs one proof attachment (item-stock BR70) | `POST /api/app/warehouse/stock/rm/disposal/:slug/approve` | `warehouse:item-stock:rm:approve-dispose` | AC61 |
| FG disposal at "Gudang QC" (`/warehouse/stock/fg/disposal`) | the Warehouse picker adds "Gudang QC"; lines take FG items with REJECT there, whole numbers | existing `/api/app/warehouse/stock/fg/disposal[...]` | `warehouse:item-stock:fg:{read,dispose,approve-dispose}` (existing) | AC61 |
| Stock Opname plan at "Gudang QC" (`/warehouse/stock-opname`) | the Warehouse picker adds "Gudang QC"; the count list holds the items with a balance other than 0 there, plus added items; GOOD only (BR49) | existing `POST /api/app/warehouse/stock-opname`, `…/:slug/start`, `…/:slug/counts`, `…/:slug/post`, `…/:slug/approve` | `warehouse:opname:read`, `warehouse:opname:write`, `warehouse:opname:approve` (existing) | AC63 |
| Pickers of adjust, "Saldo Awal", transfer | "Gudang QC" stays out (BR50) | existing endpoints | existing keys | AC64 |

## Permission matrix

S4-1 keys are unchanged (BR20). S4-2 adds `qc:penyerahan:{read,submit,reverse}`, `qc:issue:release`, and
`warehouse:item-stock:rm:{dispose,approve-dispose}` ([api.md](api.md) → Permission keys (S4-2): registry, dependencies,
levels, and the category action per route); no key has a `qc:handover:*` name (AB16). Roles: Buyer (`purchase:po:<category>:read`, `:write`, `:amend`), Approver (`:read`,
`:approve`), Purchasing tracking (`purchase:tracking:read`, `:write`, `qc:incoming:create`, category `:read` and
`:receive`), QC staff (`qc:incoming:*`, `qc:issue:*`, `qc:penyerahan:*`, and a category key: `:read`, `:receive`, or
`:reverse`), Inventory Control (`warehouse:stock:read`, `warehouse:item-stock:{fg,rm}:read`, `:fg:dispose`,
`:rm:dispose`, `warehouse:opname:read`, `:write`), Stock approver (`warehouse:item-stock:{fg,rm}:read`,
`:fg:approve-dispose`, `:rm:approve-dispose`, `warehouse:opname:read`, `:approve`). `<category>` is the PO category of
the supplier. Scope rule (unchanged, `permissions.ts:219,223`): PO Tracking needs a category read key, and every QC
screen that shows PO references needs a category key (read, receive, or reverse); that key sets the rows the user
sees. A role without the key of a PO's category does not see that PO (404 or an empty list) and gets 403 on its
actions. The QC rows below include the category key.

| Action (permission) | Buyer | Approver | Purchasing tracking | QC staff | Inventory Control | Stock approver |
|---|---|---|---|---|---|---|
| read item options (`purchase:po:<category>:read`) | allow | allow | deny | deny | deny | deny |
| save draft line with unit (`purchase:po:<category>:write`) | allow | deny | deny | deny | deny | deny |
| amend line unit (`purchase:po:<category>:amend`) | allow | deny | deny | deny | deny | deny |
| approve or request correction (`purchase:po:<category>:approve`) | deny | allow | deny | deny | deny | deny |
| read PO Tracking and Delivery (`purchase:tracking:read` + `purchase:po:<category>:read`) | deny | deny | allow | deny | deny | deny |
| shipment save with a file, destination, or SJ data (`purchase:tracking:write` + `qc:incoming:create` + `purchase:po:<category>:receive`) | deny | deny | allow | deny | deny | deny |
| read QC incoming and sampling plan (`qc:incoming:read` + `purchase:po:<category>:{read,receive,reverse}`) | deny | deny | deny | allow | deny | deny |
| `Terima Fisik` (`qc:incoming:receive`) | deny | deny | deny | allow | deny | deny |
| count (`qc:incoming:count`) | deny | deny | deny | allow | deny | deny |
| decision (`qc:incoming:decide`) | deny | deny | deny | allow | deny | deny |
| count correction (`qc:incoming:count`) | deny | deny | deny | allow | deny | deny |
| read goods issue (`qc:issue:read` + `purchase:po:<category>:{read,receive,reverse}`) | deny | deny | deny | allow | deny | deny |
| goods issue (`qc:issue:write`) | deny | deny | deny | allow | deny | deny |
| return (`qc:issue:return`) | deny | deny | deny | allow | deny | deny |
| loan settlement (`qc:issue:settle`) | deny | deny | deny | allow | deny | deny |
| reverse issue, return, settlement, release (`qc:issue:reverse`) | deny | deny | deny | allow | deny | deny |
| release "Lepas ke Good" at "Gudang QC" (`qc:issue:release` + `purchase:po:<category>:read`) | deny | deny | deny | allow | deny | deny |
| read `Penyerahan` list, detail, print (`qc:penyerahan:read` + `purchase:po:<category>:{read,receive,reverse}`) | deny | deny | deny | allow | deny | deny |
| `Penyerahan` submit "Ajukan" (`qc:penyerahan:submit` + `purchase:po:<category>:read` and `:receive`) | deny | deny | deny | allow | deny | deny |
| `Penyerahan` reverse "Balik" (`qc:penyerahan:reverse` + `purchase:po:<category>:read` and `:reverse`) | deny | deny | deny | allow | deny | deny |
| read the stock of "Gudang QC" in Detail Gudang (`warehouse:stock:read`) | deny | deny | deny | deny | allow | deny |
| RM disposal create, edit, cancel, upload at "Gudang QC" (`warehouse:item-stock:rm:dispose`) | deny | deny | deny | deny | allow | deny |
| RM disposal approve (`warehouse:item-stock:rm:approve-dispose`) | deny | deny | deny | deny | deny | allow |
| FG disposal create, edit, cancel, upload at "Gudang QC" (`warehouse:item-stock:fg:dispose`) | deny | deny | deny | deny | allow | deny |
| FG disposal approve (`warehouse:item-stock:fg:approve-dispose`) | deny | deny | deny | deny | deny | allow |
| opname plan, count, and post at "Gudang QC" (`warehouse:opname:write`) | deny | deny | deny | deny | allow | deny |
| opname approve at "Gudang QC" (`warehouse:opname:approve`) | deny | deny | deny | deny | deny | allow |
