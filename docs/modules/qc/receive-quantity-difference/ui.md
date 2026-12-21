# QC receive with a quantity difference — UI

Status: planned. Delta on the `Terima Fisik` dialog ([final-decision ui](../final-decision/ui.md#terima-fisik-dialog)) and
the bell popover ([notification ui](../../notification/ui.md#popover-notifikasi)). Frame, accessibility, and uncertain
saves: as [lot-inspection ui](../lot-inspection/ui.md).

## Screen flow

```mermaid
flowchart LR
  detail["/qc/incoming/$slug (entry: QC staff)"] -->|"Terima Fisik"| receive{{"Terima Fisik"}}
  receive -->|"Terima ke Gudang QC, an item above 110%"| confirm{{"Simpan jumlah di atas 110%?"}}
  confirm -->|"Simpan"| saved["Incoming detail, receipt saved"]
  confirm -->|"Batal"| receive
  receive -->|"Terima ke Gudang QC, no item above 110%"| saved
  saved -.->|"difference: one notification per recipient"| bell{{"Popover Notifikasi (entry: Purchasing, Manager Supply Chain)"}}
  bell -->|"row click"| delivery["/purchase/delivery/$poSlug, tab Semua"]
```

## Screen design decisions

- Task: QC staff record the boxes that arrived, once per Incoming. Purchasing and the Manager Supply Chain read a
  difference in the bell and follow up with the supplier.
- Floorplan: unchanged. `Terima Fisik` stays a dialog form (DS-F04). The bell stays a popover list.
- Above 110% is a warning, not a field error. The save asks one confirmation for all items above 110% (BR3).
  DS-M03 allows it: the receipt posts stock and is never edited (S13); only a separate Koreksi Terima Fisik reverses it. The focus starts on "Batal", as the count confirmation
  (`apps/web/src/features/qc/incoming/components/count-confirm-dialog.tsx`).
- The bell row lists at most 2 differing items and then "+n item lain". The PO Delivery detail shows every item
  (lot-inspection BR32).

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
| Jumlah diterima | unchanged: boxes, quantity, and "Kurang/Lebih … dari jumlah dikirim" | – | `qc:incoming:receive` + PO category `receive` | AC3 |
| Field error above 110% | removed: "Paling banyak … (110% dari jumlah kiriman)" no longer shows | – | same | AC1 |
| Warning above 110% | "Di atas 110% jumlah dikirim. Konfirmasi saat simpan." under the item total, warning text color (DS-C08), not an error | – | same | AC1, AC4 |
| Alasan kelebihan terima | unchanged: required above the reference; "Alasan kelebihan terima wajib diisi" | – | same | AC2 |
| Terima ke Gudang QC | – | `POST /qc/incoming/:slug/receive`; with an item above 110% and no confirmation, opens the confirmation first | same | AC1, AC5 |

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
| Item list | per item above 110%: item name, Dikirim (`sj_qty`, or the allocation without a shipment), Diterima (form total) | – | same | AC1, AC4 |
| Simpan | – | sends the same request again with `confirm_over_tolerance: true` on each listed item | same | AC1 |
| Batal | – | closes the dialog; the form keeps its entries | – | AC4 |
| Server refusal `QC_RECEIVE_CONFIRMATION_REQUIRED` | `details.items` fills the item list when the client check did not ask (stale form) | opens the same dialog | – | AC4 |

### Popover `Notifikasi` — delta

```wireframe
Notifikasi @title
• Selisih terima fisik QC @row
  PO-LOC-202612-000045 · Darat · BOTOL KACA 30 ML +25 kg · TUTUP 24 MM tidak datang · +1 item lain · 21 Des 2026 10.12 @muted
• Selisih hitung QC @row
  PO-LOC-202612-000045 · Darat · BOTOL KACA 30 ML −8 kg · 21 Des 2026 11.40 @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row of a receive difference | `message` "Selisih terima fisik QC", `po.po_number`, `receive_difference.transport_method`, the first 2 `receive_difference.items` as "<item_name> +/−<difference_qty> <unit>" or "<item_name> tidak datang", "+n item lain" for the rest, `created_at` | `GET /api/app/me/notifications`; click → mark read, then `/purchase/delivery/$poSlug` tab `all` | own rows; created only for `purchase:tracking:read` + PO category `read` (BR5) | AC6, AC7, AC14, AC15 |
| Row of a count difference | unchanged text; recipients change to BR5 | unchanged | same as above | AC10 |

## Permission matrix

| Action (permission) | QC staff (receive keys) | Purchasing, Manager Supply Chain (`purchase:tracking:read` + PO category `read`) | Account with `purchase:tracking:read` only |
|---|---|---|---|
| `Terima Fisik` above 110% with confirmation | allow | deny | deny |
| Receive a receive difference notification | deny for the own save (actor); allow with the recipient keys | allow | deny |
| Receive a count difference notification | deny for the own save (actor); allow with the recipient keys | allow | deny |

## States

| Region | State | Text |
|---|---|---|
| Confirmation dialog | busy after "Simpan" | the button shows the busy state; the dialog stays open until the answer |
| Confirmation dialog | refusal other than confirmation | the dialog closes; the form shows the error as today |
| Bell row | item without a unit | the quantity shows without a unit |
