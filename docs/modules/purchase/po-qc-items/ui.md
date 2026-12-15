# PO and QC on items — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`, `apps/web/src/features/purchase/po/candidates/`,
`apps/web/src/features/purchase/tracking/`, `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/issue/`.
Routes: `apps/web/src/app/(application)/purchase/` (po, candidates, draft, tracking), `apps/web/src/app/(application)/qc/` (incoming, issue).
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-item-s4-1-po.md` (S4-1), `docs/qa/<YYYY-MM-DD>-item-s4-2-qc.md` (S4-2).

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2 planned (plan after S4-1 merges). This is a delta on existing screens. No new route, no new list screen, and no label change except
the identity column. Data names come from `@erp/shared` after the contract lock (`api.md`).

S4-2 scope addition 2026-12-15 (requirements, SA part A; Ready PENDING): destination options are the main Warehouses
only (README BR13, BR34); `Terima Fisik` posts at the QC Warehouse (BR14); a new `Penyerahan` list and detail with automatic DRAFT rows (BR38–BR45);
disposal, the REJECT release, and the item opname accept the QC Warehouse (BR47–BR49). The main mark itself is set in
Detail Gudang ([supply ui.md](../../warehouse/supply/ui.md) → Revision 2026-12-15). Open: Q-U1 (one or two steps) and
Q-U2 answered 2026-12-15: own paginated list and detail, automatic DRAFT rows, one-click "Ajukan" (README BR40).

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
| QC Incoming list and detail, `Terima Fisik`, count, correction, decision, sampling plan, coverage (S4-2) | QC and the warehouse receive and check a lot | object page + dialogs (unchanged) | dialogs | unchanged | The list shows incomings of item lines only; old `rm_id` incomings do not show (BR3). Lot identity: SKU, name, chip, never "Raw Material" (BR29); quantities in the line unit with "= n <item unit>" when they differ. `Terima Fisik` states that the goods go into "Gudang QC" (BR14) and shows "Gudang tujuan" (the `Penyerahan` target): every line shows the main RM Warehouse; only an FG item line may switch to the main FG Warehouse (BR13). The coverage text "Stok di QC (HOLD, GOOD, REJECT) belum menjadi stok operasional" (`po-qc-coverage.tsx:55`) goes: QC stock counts in the total stock (BR37). Each decided lot shows its remaining GOOD and the action "Serahkan" (BR38, BR39). The sampling plan shows the lot size in `PCS` and the lot quantity in the line unit when it differs (BR16). FG item quantity fields take whole numbers only, at any destination (BR15) |
| QC Issue list, dialog, and detail (S4-2) | QC issues decided GOOD from a lot | dialog (unchanged) | dialog | unchanged | The list shows goods issues of item lots only (BR3). Same identity and unit display as the lot (BR29). The issue takes the remaining GOOD of the lot at "Gudang QC" (BR33, BR39). A LOAN issue with a returned quantity shows the action "Lepas ke Good" (BR48) |
| `Penyerahan` list `/qc/penyerahan` and detail `/qc/penyerahan/$slug` (S4-2 scope addition) | QC submits the automatic DRAFT that moves decided GOOD of lots from "Gudang QC" to the main Warehouse | list report (paginated, take 50, ADR 0026) + object page, after the old `Penyerahan RM` screens (removed by #925) | – (DRAFT rows are created by the system, BR40) | "Ajukan" on a DRAFT (one step, posts at once); "Balik" on a posted document with a reason (BR42); "Cetak" (print with QC and receiver signature boxes) | Rows: number, status (DRAFT, POSTED, REVERSED), QC incoming, destination main Warehouse, lines (SKU, name with chip, quantity in the line unit with "= n <item unit>"). A DRAFT line quantity may be lowered or the line removed before "Ajukan" |
| Warehouse screens at "Gudang QC" (S4-2 scope addition) | Inventory Control disposes and counts QC stock | unchanged floorplans | unchanged | unchanged | The Warehouse pickers of "Pemusnahan" (disposal) and the item opname plan list "Gudang QC" (BR47, BR49). Disposal at "Gudang QC" accepts RM items with 2 decimals and FG items with whole numbers. "Gudang QC" stays out of the pickers of adjust, "Saldo Awal", and transfer (BR50). The stock tab of Detail Gudang "Gudang QC" shows GOOD and REJECT per item; Tersedia is 0 (BR37) |

List loading mode: no new list screen. Each list keeps its current mode and page size.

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
  inc -->|"Keputusan GOOD → DRAFT otomatis"| hand["/qc/penyerahan (list, detail, Ajukan)"]
  hand -->|"Simpan"| inc
  iss -->|"Lepas ke Good"| rel{{"Release dialog"}}
```

Entry per role: the buyer enters from Kandidat WO or "Buat PO"; the approver from the approvals list; Purchasing from
PO Tracking; the warehouse and QC from the QC Incoming list.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/*`, `/purchase/draft/*`, `/purchase/po/new` | PO list, editor, detail | `purchase:po:<category>:read` | unchanged keys (BR20) | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `/purchase/candidates` | Kandidat WO | `purchase:po:<category>:read` | unchanged keys | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `/purchase/tracking/*` | PO Tracking and shipments | `purchase:tracking:read` | unchanged keys | implemented (S4-1 display); receive link and FG destination planned (S4-2) |
| `/purchase/tracking` (tab Produksi), `/purchase/delivery` | Production items and deliveries | `purchase:tracking:read` | unchanged keys | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `/qc/incoming/*`, `/qc/issue/*` | QC Incoming and goods issue | `qc:incoming:read`, `qc:issue:read` | unchanged keys; new `Penyerahan` keys (create, reverse) and a release key (ARC names) | planned (S4-2) |
| `/warehouse/stock/{fg,rm}` (disposal), `/warehouse/opname` | Disposal and opname at "Gudang QC" | existing keys | existing keys; RM disposal and release keys (ARC) | planned (S4-2 scope addition) |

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
| Lot remaining GOOD and "Serahkan" | remaining GOOD of each decided lot in the line unit, its destination | → `Penyerahan` dialog | `Penyerahan` create key (ARC) | AC49, AC51 |
| `Penyerahan` dialog | per line: lot, SKU, name, remaining GOOD, quantity in the line unit, "= n <item unit>"; one destination per document | save → new `Penyerahan` endpoint (ARC) with `idempotency_key` per dialog open | `Penyerahan` create key | AC49–AC54, AC57, AC59 |
| Section "Penyerahan" | number, time, creator, destination, lines, status (posted, reversed) | read → incoming detail or new read (ARC) | `qc:incoming:read` | AC55, AC56 |
| "Balik" (`Penyerahan` reversal) | reason, ConfirmDialog | reverse → new endpoint (ARC) | `Penyerahan` reverse key | AC55, AC58 |
| Count dialog | counted quantity in the line unit, "= n <item unit>" | `POST /api/app/qc/incoming/:slug/counts` | `qc:incoming:count` | AC14 |
| Decision dialog (REJECT) | rejected quantity in the line unit | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` | AC15 |
| Count correction dialog | corrected quantity in the line unit, reason | `POST /api/app/qc/incoming/:slug/corrections` | `qc:incoming:correct` | AC14 |
| Sampling plan | lot size in `PCS`, the lot quantity in the line unit when it differs, sample size, Ac, Re, or "Tidak berlaku" | read → `GET /api/app/qc/incoming/:slug/sampling-plans` | `qc:incoming:read` | AC17 |
| Batalkan | not shown for an incoming from a shipment (shipment-arrival BR10, unchanged) | – | – | – |

### QC Issue — dialog and detail (S4-2)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Issue list and detail | lot `sku`, `name`, `item_type`, `unit` (line), issued, returned, settled quantities | read → `GET /api/app/qc/issue`, `GET /api/app/qc/issue/:slug` | `qc:issue:read` | AC15, AC35 |
| Issue dialog (from a lot) | quantity in the line unit | `POST /api/app/qc/issue` | `qc:issue:write` | AC15 |
| Return dialog | returned quantity in the line unit | `POST /api/app/qc/issue/:slug/returns` | `qc:issue:return` | AC42 |
| Settlement dialog | settled quantity in the line unit; no stock change (BR14) | `POST /api/app/qc/issue/:slug/settlements` | `qc:issue:settle` | AC42 |
| "Lepas ke Good" (LOAN issue with a return) | returned quantity not released yet, quantity in the line unit, reason | → release endpoint (ARC) | release key (ARC) | AC62 |
| Reverse (issue, return, settlement) | reason | `POST /api/app/qc/issue/:slug/reverse`, `…/returns/:event_slug/reverse`, `…/settlements/:event_slug/reverse` | `qc:issue:reverse` | – |

## Permission matrix

Every key is unchanged (BR20). Roles: Buyer (`purchase:po:<category>:read`, `:write`, `:amend`), Approver
(`:read`, `:approve`), Purchasing tracking (`purchase:tracking:read`, `:write`, `qc:incoming:create`, category
`:read` and `:receive`), QC staff (`qc:incoming:*`, `qc:issue:*`, and a category key: `:read`, `:receive`, or
`:reverse`). `<category>` is the PO category of the supplier. Scope rule (unchanged, `permissions.ts:219,223`):
PO Tracking needs a category read key, and every QC screen that shows PO references needs a category key
(read, receive, or reverse); that key sets the rows the user sees. A role without the key of a PO's category
does not see that PO (404 or an empty list) and gets 403 on its actions.

| Action (permission) | Buyer | Approver | Purchasing tracking | QC staff |
|---|---|---|---|---|
| read item options (`purchase:po:<category>:read`) | allow | allow | deny | deny |
| save draft line with unit (`purchase:po:<category>:write`) | allow | deny | deny | deny |
| amend line unit (`purchase:po:<category>:amend`) | allow | deny | deny | deny |
| approve or request correction (`purchase:po:<category>:approve`) | deny | allow | deny | deny |
| read PO Tracking and Delivery (`purchase:tracking:read` + `purchase:po:<category>:read`) | deny | deny | allow | deny |
| shipment save with a file, destination, or SJ data (`purchase:tracking:write` + `qc:incoming:create` + `purchase:po:<category>:receive`) | deny | deny | allow | deny |
| read QC incoming and sampling plan (`qc:incoming:read` + `purchase:po:<category>:{read,receive,reverse}`) | deny | deny | deny | allow |
| `Terima Fisik` (`qc:incoming:receive`) | deny | deny | deny | allow |
| count (`qc:incoming:count`) | deny | deny | deny | allow |
| decision (`qc:incoming:decide`) | deny | deny | deny | allow |
| count correction (`qc:incoming:correct`) | deny | deny | deny | allow |
| read goods issue (`qc:issue:read` + `purchase:po:<category>:{read,receive,reverse}`) | deny | deny | deny | allow |
| goods issue (`qc:issue:write`) | deny | deny | deny | allow |
| return (`qc:issue:return`) | deny | deny | deny | allow |
| loan settlement (`qc:issue:settle`) | deny | deny | deny | allow |
| reverse issue, return, settlement (`qc:issue:reverse`) | deny | deny | deny | allow |
| `Penyerahan` create (new key, ARC) | deny | deny | deny | allow |
| `Penyerahan` reverse (new key, ARC) | deny | deny | deny | allow |
| REJECT release "Lepas ke Good" at "Gudang QC" (key, ARC) | deny | deny | deny | allow |
