# UI — PO Tracking lists: ETA per shipment

Status: implemented ([plan](../../../plans/2027-01-02-po-tracking-shipment-eta.md))

## Screen design decisions

| Screen | Floorplan | Decision | Rule |
| --- | --- | --- | --- |
| PO Tracking, tab `PO Terbuka` | List report (existing) | Columns `ETA 1`, `ETA 2`, `ETA 3` replace `ETA Terbaru` at the same place. No new action. The sort and the indicators stay. | DS-F02, DS-G02, DS-G03 |
| PO Tracking, tab `Riwayat` | List report (existing) | The same three columns replace `ETA`. `ATA` stays. | DS-F02 |
| PO Delivery | List report (existing) | `Kirim n dari N` under the PO number. No new column. | DS-G02 |
| PO Tracking detail → `Ubah ETA` | Side panel (existing) | `ETA PO baru` (date picker) becomes `Lead time (hari)` (number input). The computed date shows below the field. One primary action `Simpan` stays. | DS-F04, DS-O02, DS-W |

Phone (below 600 px): the lists already show one card per row. The card shows `ETA 1`, `ETA 2`, and `ETA 3` as `dt`/`dd`
pairs where the list table shows columns; a pair whose column shows `-` is left out, except `ETA 1`.

## Screen flow

```mermaid
flowchart LR
  L["PO Tracking list (PO Terbuka / Riwayat)"] -->|"Nomor PO"| D["PO Tracking detail"]
  L -->|"+n lainnya in ETA 3"| PD["PO Delivery detail"]
  DL["PO Delivery list"] -->|"Nomor PO"| PD
  D -->|"Ubah ETA"| S["Side panel Ubah ETA (Lead time (hari))"]
```

## PO Tracking list — ETA columns

```wireframe
Nomor PO | Supplier | Sumber | Prioritas | Tanggal PO | ETA 1 | ETA 2 | ETA 3 | Total Item | Dipesan | ... @table
PO-A | Supplier A | Forecast | - | 21/04/2026 | 14/03/2026 · Tiba 20/04/2026 | 16/07/2026 | - | 2 | ...
PO-B | Supplier B | Forecast | - | 02/05/2026 | 01/06/2026 | 20/07/2026 · Belum dikirim (muted) | - | 1 | ...
PO-C | Supplier C | Manual | - | 10/05/2026 | 20/08/2026 · Belum dikirim (muted) | - | - | 3 | ...
PO-D | Supplier D | Forecast | - | 01/03/2026 | 05/04/2026 · Tiba 06/04/2026 | 12/04/2026 · Tiba 12/04/2026 | 18/04/2026 · +5 lainnya › | 1 | ...
```

Cell rules (BR1–BR4):

1. `ETA n` shows `shipment_etas[n-1]`: line 1 is the ETA (`dd/MM/yyyy`, tabular numbers) or `ETA belum diisi`.
   Line 2 is `Tiba <dd/MM/yyyy>` when `arrived_on` is set.
2. The first `ETA n` without a shipment shows `unshipped_eta` when it is not null: line 1 the date (or `ETA belum diisi`)
   in `text-muted-foreground`, line 2 `Belum dikirim`.
3. With 3 or more shipments and `unshipped_eta` not null, `ETA 3` adds a line `Belum dikirim <date>` (muted).
4. With `shipment_count` above 3, `ETA 3` adds the link `+<shipment_count − 3> lainnya`. It opens
   `/purchase/delivery/$poSlug`. Accessible name: `Lihat <n> pengiriman lain PO <PO number>`.
5. Any other cell shows `-`.
6. The text stays `text-xs`, no wrap inside a date (`whitespace-nowrap` on each line).

## PO Delivery list — shipment number

```wireframe
Nomor PO | Supplier | No. Referensi / BL | Status | ETA | Ketepatan | ATA | ... @table
POI20251022001 › / Kirim 1 dari 2 | Supplier A | RESI-YW-64297 | Tiba | 12/02/2026 | Tepat waktu | 12/02/2026 | ...
POI20251022001 › / Kirim 2 dari 2 | Supplier A | ISSUE CUSTOM | Dalam Perjalanan | 16/07/2026 | - | - | ...
```

`Kirim n dari N` is a second line under the PO number link, `text-xs text-muted-foreground`, outside the link. The phone card
shows it under the PO number.

## Ubah ETA (side panel)

```wireframe
Ubah ETA PO @sheet
ETA saat ini: 20/07/2026 (90 hari dari tanggal PO 21/04/2026)
Lead time (hari) * [ 95 ]
ETA PO baru: 25/07/2026
Alasan perubahan * [ ............ ]
Riwayat ETA lama tetap tersimpan. ETA Awal 20/07/2026 tidak berubah.
[Batal] [Simpan] @footer
```

- The field opens with `po_eta_lead_days`, or empty when the PO has no PO ETA.
- `ETA PO baru` shows the PO date + the entered days, as a preview only. The server computes the stored date (BR7).
- Field errors: `Isi lead time dalam hari.` (empty), `Lead time harus bilangan bulat 0–365 hari.` (out of range or not whole),
  `ETA sama dengan ETA PO saat ini` (server 422).

## Elements

| Screen | Element | Data shown or sent | Action | Endpoint | Permission | AC |
| --- | --- | --- | --- | --- | --- | --- |
| PO Tracking list | `ETA 1`–`ETA 3` | `shipment_etas[].eta_date`, `.arrived_on`, `unshipped_eta.eta_date`, `shipment_count` | Read | `GET /api/app/purchase/tracking` | `purchase:tracking:read` + category read | AC1–AC6, AC8, AC11, AC12 |
| PO Tracking list | `+n lainnya` | `shipment_count`, `slug` | Opens PO Delivery detail | — | same | AC9 |
| PO Tracking `Riwayat` | `ETA 1`–`ETA 3` | same as the first tab | Read | `GET /api/app/purchase/tracking?tab=history` | same | AC7 |
| PO Delivery list | `Kirim n dari N` | `shipment_no`, `shipment_count` | Read | `GET /api/app/purchase/tracking/deliveries` | same | AC10 |
| Ubah ETA | `Lead time (hari)` | `lead_time_days` (sent), `po_eta_lead_days` (shown) | Save | `PUT /api/app/purchase/tracking/:poSlug/eta` | `purchase:tracking:read` + `purchase:tracking:write` + category | AC13–AC18 |

## Permission matrix

| Actor | Read ETA columns | Open `+n lainnya` | Save `Ubah ETA` |
| --- | --- | --- | --- |
| Purchasing with tracking read and write + category read | allow | allow | allow |
| Reader with tracking read + category read only | allow | allow | deny |
| Account without tracking read or category read | deny | deny | deny |
