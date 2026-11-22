# Purchase — Receipt Flow — UI

Status: implemented ([plan](../../../plans/2026-11-21-purchase-receipt-flow.md), design 2026-11-21). Requirements: [README](README.md) BR1–BR15, AC1–AC20.
This change edits existing screens; it adds no route and no list screen.

## Screen flow

```mermaid
flowchart LR
  T["Tracking detail /purchase/tracking/$poSlug"] -->|"Tambah Pengiriman"| S["Shipment page .../shipments/new"]
  T -->|"Tandai Tiba (row)"| A["Tandai Tiba dialog"]
  A -->|"Simpan"| Q["QC Incoming detail /qc/incoming/$slug"]
  Q -->|"Terima Fisik, Hitung, Keputusan"| Q
  Q -->|"lot GOOD"| H["Penyerahan RM editor (dialog on /qc/handover)"]
  P["PO detail /purchase/po/$slug"] -->|"Tindak lanjut (row)"| R["Tindak Lanjut REJECT dialog"]
  P -->|"Pelacakan"| T
  T -->|"Ubah progres (row)"| D["Produksi Supplier dialog"]
  W["PO wizard /purchase/po/new"] -->|"Buat Draf"| P
```

Entry per role: Purchasing starts at the Tracking detail (shipments, arrival) and the PO detail
(REJECT follow-up); QC starts at QC Incoming and Penyerahan RM.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/tracking/$poSlug` | Tracking detail: items, supplier production, shipments | `purchase:tracking:read` + PO category read | Tandai Tiba (`purchase:tracking:write` + `purchase:po:<category>:receive` + `qc:incoming:create`) | implemented |
| `/purchase/po/$slug` | PO detail: quantities, QC coverage, REJECT follow-up | `purchase:po:<category>:read` | Tindak lanjut REJECT (`purchase:po:<category>:order`); "Catat Kedatangan" removed | implemented |
| `/qc/incoming/$slug` | QC incoming detail | `qc:incoming:read` | existing receive, count, decide; cancel reopens the shipment | implemented |
| `/qc/handover` ("Draft Penyerahan" dialog), `/qc/handover/$slug` | Penyerahan RM editor | `qc:handover:read` | destination picker (`qc:handover:write`) | implemented |
| `/purchase/po/new`, PO edit | PO wizard | `purchase:po:<category>:write` | no destination field; master price on every line | implemented |

## Elements

### Tracking detail — shipments section `/purchase/tracking/$poSlug`

Floorplan: object page (existing). Task: Purchasing records each supplier shipment (SJ) and marks
it arrived, several times per PO. Decision: arrival is a dialog (5 fields, one group, no line
items; DS-F04).

```wireframe
Pengiriman                                              [Tambah Pengiriman]
| Referensi (SJ) | Item | Tanggal Kirim | ETA | Tanggal Tiba | Status          | Aksi |
| SJ-OASE-0001   | 1    | 21/11/2026    | 28/11 | —        | Dikirim         | [Tandai Tiba] [⋯] |
| SJ-OASE-0002   | 1    | —             | 05/12 | 03/12    | Tiba · QCI-0003 | [⋯]  |
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Shipment row | `reference`, `items`, `shipped_on`, `eta_date`, `arrived_on`, `status`, `qc_incoming.code` | open QC incoming → `/qc/incoming/$slug` | `purchase:tracking:read` (+ `qc:incoming:read` for the link) | AC1, AC20 |
| Tandai Tiba (row, shown while `arrived_on` is empty) | – | → Tandai Tiba dialog | write keys above | AC2 |
| Row menu "Ubah" | – | → shipment page; hidden after arrival (items and quantities lock) | `purchase:tracking:write` | AC14 |

### Tandai Tiba dialog

Since 2026-11-22 the dialog also has two file areas, Surat Jalan (required) and Packing List
(optional): [qc/arrival-sj-document](../../qc/arrival-sj-document/ui.md#tandai-tiba-dialog).

```wireframe
Tandai Tiba — SJ-OASE-0001
Tanggal Tiba*        [21/11/2026]
Gudang QC*           [Pilih gudang QC        v]
Nomor SJ*            [SJ-OASE-0001]          (dari Referensi)
Tanggal SJ*          [21/11/2026]            (dari Tanggal Kirim, atau Tanggal Tiba)
Catatan              [                         ]
Item: KERTAS VIAL 2ML … · 600 PCS · Dapat tiba 1.000 PCS
                                        [Batal] [Tandai Tiba]
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Fields | `arrived_on`, `qc_warehouse_slug`, `sj_number`, `sj_date`, `notes` | – | – | AC2, AC3, AC18 |
| QC warehouse select | `slug`, `name` of active `QC_INCOMING` Warehouses | load → `GET /api/app/purchase/tracking/qc-warehouses` (planned, BR17) | `purchase:tracking:write` + `qc:incoming:create` | AC22 |
| Item summary | `items[].quantity`, `items[].arrival_room_qty` | – | – | AC6 |
| Tandai Tiba (primary) | – | `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` | write keys above | AC2, AC6, AC14, AC18 |

Messages: success → toast "SJ-OASE-0001 ditandai tiba. Dokumen QC QCI-… dibuat." and the row
shows the QC link. Field errors at the field (QC warehouse required; "Kuantitas melebihi yang
dapat tiba: 400 PCS"). Conflict 409 (already arrived, or the shipment changed) → `Alert` in the
dialog with "Muat ulang".

### Produksi Supplier dialog (Tracking detail, item row)

Wording only (BR14). Title "Progres Produksi Supplier"; helper line under the title
"Diisi dari kabar supplier. Bukan produksi internal perusahaan."; stage label "Tahap produksi
supplier" with options "Menunggu", "Diproduksi supplier", "Siap kirim"; dates "Rencana mulai
(supplier)", "Rencana selesai (supplier)", "Mulai aktual (supplier)", "Selesai aktual
(supplier)"; "Catatan kendala supplier". The items-table column header becomes
"Produksi Supplier". Fields, endpoint, and permission do not change (AC19).

### PO detail `/purchase/po/$slug`

Floorplan: object page (existing). Changes:

```wireframe
PO-202611-0002 · HELICONIA                    [Ubah PO] [⋯]      (no "Catat Kedatangan")
Item PO
| Material | Dipesan | Dikirim | Dalam QC | Diterima | Open |
| TS110E-GOR | 500   | 300     | 290      | 290      | 210  |
Tindak Lanjut REJECT  (shown when a REJECT waits or was followed up)
| Material | Lot | Qty REJECT | Alasan QC | Status                         | Aksi |
| TS110E-GOR | LOT-…01 | 10  | Cetakan cacat | Menunggu tindak lanjut     | [Tindak lanjut] |
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item quantities | `shipped_qty`, `in_qc_qty`, `received_qty`, `open_qty` per item | – | `purchase:po:<category>:read` | AC4, AC5, AC20 |
| Tindak Lanjut REJECT row | `rm`, `lot_code`, `reject_qty`, `qc_reason`, `followup_status`, `outcome`, `decided_by`, `decided_at` | → Tindak Lanjut dialog | `purchase:po:<category>:order` | AC7–AC10 |
| Header actions | "Catat Kedatangan" removed; arrival starts from Tracking | – | – | AC1 |

### Tindak Lanjut REJECT dialog

```wireframe
Tindak lanjut REJECT — LOT-202611-00001 · 10 PCS
(•) Minta pengganti — 10 PCS kembali menjadi Open
( ) Tutup kurang — PO dianggap kurang kirim 10 PCS
Alasan*   [                                  ]
                                   [Batal] [Simpan]
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Outcome radio, reason | `outcome` (`REPLACE` / `CLOSE_SHORT`), `reason` | – | – | AC8, AC9 |
| Simpan (primary) | – | `POST /api/app/purchase/po/:slug/reject-followups/:followupSlug` | `purchase:po:<category>:order` | AC8–AC10 |

Messages: toast "Tindak lanjut disimpan."; 409 (already followed up, or the PO changed) → `Alert`
with "Muat ulang". No confirm dialog: the action loses no data and is recorded with a reason.

### Penyerahan RM editor ("Draft Penyerahan" dialog on `/qc/handover`)

Floorplan: object page form (existing). Change: a "Gudang Tujuan" combobox at the top, required.
Options: STANDARD RM warehouses; FG warehouses appear only when every chosen lot is a
"Kertas Tester" RM with an active paired FG. A lot from a pre-release incoming that still holds a
destination prefills it, and QC may change it (Q9); a handover created before the release keeps its destination (BR12).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang Tujuan | `destination_warehouse_slug` (warehouse `name`, `type`) | options from `GET /api/app/warehouse?type=…&stock_role=STANDARD` | `qc:handover:write` | AC12, AC13 |
| Save | – | existing `POST /api/app/qc/handover`, `PATCH /api/app/qc/handover/:slug` | `qc:handover:write` | AC12, AC13 |

### PO wizard `/purchase/po/new` and PO edit

The "Gudang Tujuan" field and its hint are removed from step 1 (BR7). A line added with
"+ Tambah Baris" gets the supplier master price when its RM is chosen, as the first line does
(BR10, AC15). No new endpoint; the wizard stops sending the deprecated `destination_warehouse_slug` ([api.md](api.md)).

## Permission matrix

| Action (permission) | Purchasing staff | Purchasing manager | QC Incoming staff | RM warehouse |
|---|---|---|---|---|
| read Tracking and PO detail (`purchase:tracking:read`, `purchase:po:<category>:read`) | allow | allow | deny | deny |
| Tandai Tiba (`purchase:tracking:write` + `purchase:po:<category>:receive` + `qc:incoming:create`; the QC warehouse options come from `GET /api/app/purchase/tracking/qc-warehouses`, no Warehouse key, BR17) | allow | allow | deny | deny |
| Tindak lanjut REJECT (`purchase:po:<category>:order`) | allow | allow | deny | deny |
| QC receive, count, decide (`qc:incoming:receive/count/decide`) | deny | deny | allow | deny |
| pick destination in Penyerahan RM (`qc:handover:write`) | deny | deny | allow | deny |
| approve RM handover (`qc:handover:approve-rm`) | deny | deny | deny | allow |

Roles are grants an admin gives; the seed holds no role with these keys (`apps/api/prisma/seed-data/rbac.ts`). A system position passes every check.

## List loading mode (user decision, FD04)

No new list screen. The shipments table and the REJECT follow-up table are sections of an object
page and show every row of one PO (bounded by the PO lines).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Tandai Tiba | `idempotency_key`, `expected_revision`, `arrived_on`, `qc_warehouse_slug`, `sj_number`, `sj_date`, `notes` | 422 → fields; 409 → Alert | implemented |
| Tindak lanjut REJECT | `idempotency_key`, `expected_version`, `outcome`, `reason` | 400 or 422 details → fields; 409 → Alert | implemented |
| Penyerahan RM | existing fields; `destination_warehouse_slug` picked, not copied from the lot | 422 `HANDOVER_DESTINATION_*` → field | implemented |

## States

| Region | Empty | Loading | Error | Busy |
|---|---|---|---|---|
| Shipments section | "Belum ada pengiriman. Catat pengiriman pertama dari supplier." | skeleton rows | section `Alert` with "Coba lagi" | Tandai Tiba button busy |
| Tindak Lanjut REJECT | section hidden when the PO has no REJECT | skeleton rows | section `Alert` | Simpan busy |
| Gudang Tujuan options | "Tidak ada gudang tujuan yang cocok untuk lot ini." | combobox loading | field error | – |
