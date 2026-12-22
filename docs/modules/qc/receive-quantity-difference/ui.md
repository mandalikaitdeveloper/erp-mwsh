# QC receive with a quantity difference — UI

Status: implemented. Delta on the `Terima Fisik` dialog ([final-decision ui](../final-decision/ui.md#terima-fisik-dialog)) and
the bell ([notification ui](../../notification/ui.md)). Frame, accessibility, and uncertain saves: as
[lot-inspection ui](../lot-inspection/ui.md).

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: RM warehouse staff)"] -->|"Terima Fisik"| receive{{"Terima Fisik"}}
  receive -->|"Terima ke Gudang QC, an item above 110%"| confirm{{"Simpan jumlah di atas 110%?"}}
  confirm -->|"Simpan"| saved["Incoming detail, receipt saved"]
  confirm -->|"Batal"| receive
  receive -->|"Terima ke Gudang QC, no item above 110%"| saved
  saved -.->|"difference: one notification per recipient"| bell{{"Popover Notifikasi (entry: Purchasing, Manager Supply Chain)"}}
  bell -->|"row click"| delivery["/purchase/delivery/$poSlug, tab Semua"]
```

## Screen design decisions

- Task: RM warehouse staff record the boxes that arrived, once per Incoming. Purchasing and the Manager Supply Chain
  read a difference in the bell and follow up with the supplier.
- Floorplan: unchanged. `Terima Fisik` stays a dialog form with item rows; this keeps the DS-F04 deviation recorded in
  [lot-inspection ui → Known deviations](../lot-inspection/ui.md#known-deviations). The bell stays a popover list.
- Above 110% is a warning, not a field error. The save asks one confirmation for all items above 110% (BR3).
  DS-M03 allows it: the receipt posts stock and is never edited (S13); only a separate Koreksi Terima Fisik reverses it.
  The focus starts on "Batal", as the count confirmation
  (`apps/web/src/features/qc/incoming/components/count-confirm-dialog.tsx`).
- A server 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` opens the same dialog, also after a resend of an uncertain save (AC19),
  when the Incoming and PO versions of the sent request still equal the shown ones. When either version changed, the
  form shows "Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi." and asks nothing; the next save asks again with the current quantities.
- The bell row shows every differing item, one line per item (BR4). The PO Delivery detail lists only shipments
  (`apps/api/src/modules/application/purchase/tracking/tracking.service.ts:591-597`), so it cannot show an Incoming
  without a shipment. The popover scrolls when a row is long.
- The form compares with one reference (BR1): the shipment quantity ("dikirim"), or the allocation ("dialokasikan")
  when the Incoming has no shipment. Today the text compares with `delivery_note_qty` while the limit uses the allocation
  (`receive-item.tsx:113`, `incoming-forms.ts:84-85`); the change uses the reference for both.
- The bell shows for `purchase:tracking:read` holders (BR9).

## Elements

### Terima Fisik dialog — delta

```wireframe
BOTOL KACA 30 ML: Jumlah dikirim supplier 100 kg | [ ] Item ini tidak datang @primary
Jumlah Box 5 | Isi per Box 25 | = 125 kg
5 box · Jumlah diterima 125 kg dari 100 kg @card
Lebih 25 kg dari jumlah dikirim @muted
Di atas 110% jumlah dikirim. Konfirmasi saat simpan. @warning
Alasan kelebihan terima * | Supplier kirim lebih
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Jumlah diterima | boxes, total of all batches of the item, "dari <reference>", and "Kurang/Lebih … dari jumlah dikirim" or "… dari jumlah dialokasikan" without a shipment (`receiveReferences`) | – | `qc:incoming:receive` + PO category `read` and `receive` | AC3, AC28 |
| Field error above 110% | removed: "Paling banyak … (110% dari jumlah kiriman)" no longer shows | – | same | AC1 |
| Warning above 110% | "Di atas 110% jumlah dikirim. Konfirmasi saat simpan." ("jumlah dialokasikan" without a shipment) under the item total, `warning` text color (DS-C08), not an error | – | same | AC16 |
| Alasan kelebihan terima | one input per item above the reference; "Alasan kelebihan terima wajib diisi". The request copies it to every lot row of the item, the row with "Tidak ada batch" included (final-decision BR54) | – | same | AC2 |
| Terima ke Gudang QC | – | `POST /api/app/qc/incoming/:slug/receive`; with an item above 110%, opens the confirmation first | same | AC1, AC16 |

### Confirmation dialog "Simpan jumlah di atas 110%?"

```wireframe
Simpan jumlah di atas 110%? @title
Jumlah diterima lebih dari 110% jumlah dikirim. Periksa lagi isi per box dan jumlah box. @muted
Item | Dikirim | Diterima @header
BOTOL KACA 30 ML | 100 kg | 125 kg @row
Batal | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item list | per PO item above 110%: item name, Dikirim or Dialokasikan (the reference), Diterima (total of its batches) | – | same | AC16, AC27 |
| Simpan | – | sends the request with `confirm_over_tolerance: true` on every batch row of each listed item | same | AC1, AC17 |
| Batal | – | closes the dialog; the form keeps its entries | – | AC16 |
| Server refusal `QC_RECEIVE_CONFIRMATION_REQUIRED` | `details.items[]` (`po_item_slug`, `reference_qty`, `received_qty`) fills the item list | opens the same dialog when the sent versions equal the current ones; after an uncertain resend the form unlocks first (FS12). Otherwise the form message of the States table | – | AC4, AC19 |

### Topbar bell — delta

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Bell button | unchanged: unread count | opens the popover | shown only with `purchase:tracking:read` (`usePermissions().has`); was `purchase:tracking:write` | AC21 |

### Popover `Notifikasi` — delta

```wireframe
Notifikasi @title
• Selisih terima fisik QC @row
  PO-LOC-202612-000045 · Darat · SJ-01 · 21 Des 2026 10.12 @muted
  BOTOL KACA 30 ML 100 → 125 kg @muted
  TUTUP 24 MM tidak datang (dikirim 100 Pcs) @muted
  LABEL 2 1.000 → 900 Pcs @muted
  STIKER 500 → 450 Pcs @muted
• Selisih hitung QC @row
  PO-LOC-202612-000045 · Darat · BOTOL KACA 30 ML −8 kg · 21 Des 2026 11.40 @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row of a receive difference | `message` "Selisih terima fisik QC", `po.po_number`, `receive_difference.transport_method` and `shipment_reference` (left out when null), `created_at`; then one line per item of `receive_difference.items`: "<item_name> <reference_qty> → <received_qty> <unit>", or "<item_name> tidak datang (dikirim <reference_qty> <unit>)" when `is_absent` ("dialokasikan" when `shipment_slug` is null) | `GET /api/app/me/notifications`; click → `POST /api/app/me/notifications/:slug/read`, then `/purchase/delivery/$poSlug` tab `all` | own rows; created only for `purchase:tracking:read` + PO category `read` (BR5) | AC6, AC7, AC14, AC15, AC25, AC26 |
| Row of a count difference | unchanged text; recipients change to BR5 | unchanged | same as above | AC10 |

## Permission matrix

| Action (permission) | RM warehouse staff (`qc:incoming:read` + PO category `read` to open the detail, `incoming.service.ts:194-204`; `qc:incoming:receive` + PO category `read` and `receive` to save) | Purchasing, Manager Supply Chain (`purchase:tracking:read` + PO category `read`) | Account with `purchase:tracking:read` only |
|---|---|---|---|
| `Terima Fisik` above 110% with confirmation | allow | deny | deny |
| See the bell (UX only) | allow only with `purchase:tracking:read` | allow | allow (the list shows no row of an unreadable category) |
| Receive a receive or count difference notification | deny for the own save (actor); allow with the recipient keys | allow | deny |

## States

| Region | State | Text |
|---|---|---|
| Confirmation dialog | busy after "Simpan" | the button shows the busy state; the dialog stays open until the answer |
| Confirmation dialog | refusal other than confirmation | the dialog closes; the form shows the error as today |
| Confirmation dialog | reload with another Incoming or PO version, or other references, while the question is open and no request runs | the question closes; no form message |
| Confirmation dialog | a 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` that answers a request of older versions | the question does not open; form message "Data penerimaan berubah. Periksa lagi jumlah diterima, lalu simpan lagi." |
| Bell row | item without a unit | the quantity shows without a unit |
| Bell row | Incoming without a shipment | no transport and reference part; "dialokasikan" in place of "dikirim" |
