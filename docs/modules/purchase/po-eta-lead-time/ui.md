# PO arrival estimate by lead time segments — UI

Status: implemented ([plan](../../../plans/2027-01-01-po-eta-lead-time.md))
Delta on the existing PO detail and PO print. No new route, no new screen, no new list.

## Screen design decisions

From `frontend-design`. Each row names the choice and its reason.

| Screen | Floorplan | Decision | Reason |
|---|---|---|---|
| PO detail (`/purchase/po/$slug`), section `Item PO` | Object page (existing), item table | The `Estimasi Tiba` cell shows the global date and `LT <n> hari`. A full-width segment strip under each item row shows the four segments, the total, and `Estimasi Tiba Rinci` | BR1, BR2; user 2027-01-01 ("Dua-duanya"; "2 rombak saja dan pastikan rapih dengan baik") |
| Same section, `Lihat Rincian` table | Object page (existing), wide item table | The same segment strip under each item row | One display of the same data on one page |
| PO list open row and the items dialog of the list (`compact`) | List report (existing) | No strip; the cell keeps the global date | Scope: PO detail and print only (user 2027-01-01) |
| Segment strip layout | Read-only facts | Desktop: one row of four segments left to right with a thin separator, then the total and `Estimasi Tiba Rinci` at the end. Phone (below `md`): a 2 × 2 grid of segments, then one line with the total and `Estimasi Tiba Rinci` | The row stays short on desktop; no sideways scroll on a phone |
| Segment content | Read-only fact | Label, days in bold (`7 hari`), the source below in small muted text | The user reads the days first, the source second |
| Empty segment | Inline text | `—` and the note in `text-warning` small text ("Menunggu estimasi produksi dari Purchase" or "Menunggu estimasi pengiriman dari Purchase") | BR5, BR6, BR7; a waiting state, not an error; no toast, no dialog |
| `Estimasi Tiba Rinci` empty | Inline text | `—` with "Belum lengkap" in muted text | BR7 |
| PO print (`Cetak`) | Print document (existing), grayscale (DS-P01) | The small detail text under each item name shows `<global date> · LT <n> hari · Rinci <date>` (the last part only when it exists). The header field `Estimated Arrival Date` keeps the global date. No segment | BR9; the print goes to the supplier |
| Message channel | None | No toast, no banner, no dialog | Read-only data |

## Screen flow

```mermaid
flowchart LR
  reader([Reader of the PO]) --> detail[PO detail: Item PO with segment strip]
  detail -->|Lihat Rincian| wide[Item table, wide: segment strip]
  detail -->|Cetak| print[PO print: Estimasi Tiba short form]
  purchase([Purchase]) --> tracking[PO Tracking: production days, shipment transit days]
  tracking -->|data read by the detail| detail
```

Entry points: the reader enters through the PO list or a link to the PO detail. Purchase enters the production and
shipping estimates on PO Tracking (existing screens, no change).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail | `purchase:po:<category>:read` | Cetak (existing) | implemented (delta) |

`<category>` is `local`, `import`, or `fragrance`, the category of the PO supplier.

## Elements

### PO detail `/purchase/po/$slug`, section `Item PO`

Wireframe (desktop, one item row with its strip):

```
Item                          Estimasi Tiba      Jumlah Pesan   Harga Satuan   Subtotal
[▣] Alcohol 96% [RM]          19 Feb 2027        100 L          Rp 25.000      Rp 2.500.000
    RM-001                    LT 45 hari
┌───────────────────────────────────────────────────────────────────────────────────────┐
│ Approval        │ Menunggu Pembayaran │ Produksi      │ Pengiriman    │ Total 49 hari      │
│ 7 hari          │ 3 hari              │ 23 hari       │ 16 hari       │ Estimasi Tiba Rinci │
│ Batas Ordered   │ Jatuh Tempo         │ Histori       │ Histori       │ 23 Feb 2027        │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

Wireframe (desktop, shipping without any source):

```
│ Approval 3 hari │ Menunggu Pembayaran 4 hari │ Produksi 24 hari │ Pengiriman —                     │ Total —            │
│ Aktual          │ Aktual                     │ Aktual           │ Menunggu estimasi pengiriman     │ Estimasi Tiba Rinci │
│                 │                            │                  │ dari Purchase                    │ — Belum lengkap    │
```

Wireframe (phone, below `md`):

```
Alcohol 96% [RM]  RM-001
Estimasi Tiba         19 Feb 2027 · LT 45 hari
┌──────────────────────┬──────────────────────┐
│ Approval             │ Menunggu Pembayaran  │
│ 7 hari · Batas Ordered│ 3 hari · Jatuh Tempo │
├──────────────────────┼──────────────────────┤
│ Produksi             │ Pengiriman           │
│ 23 hari · Histori    │ 16 hari · Histori    │
└──────────────────────┴──────────────────────┘
Total 49 hari · Estimasi Tiba Rinci 23 Feb 2027
Jumlah Pesan   100 L
...
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Estimasi Tiba` cell | `estimated_arrival_date`, `lead_time_days` as `LT <n> hari` (no second line when `null`) | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC1 |
| Segment `Approval` | `arrival_segments.approval.days`, `.source` (`ACTUAL` → "Aktual", `ORDER_DEADLINE` → "Batas Ordered") | same | same | AC2, AC3, AC4 |
| Segment `Menunggu Pembayaran` | `arrival_segments.payment_wait.days`, `.source` (`ACTUAL` → "Aktual", `TERM_DUE` → "Jatuh Tempo", `NO_TERM` → "Tanpa termin") | same | same | AC5, AC6, AC7 |
| Segment `Produksi` | `arrival_segments.production.days`, `.source` (`ACTUAL`, `PURCHASE_INPUT` → "Input Purchase", `HISTORY` → "Histori", `null` → `—` and "Menunggu estimasi produksi dari Purchase") | same | same | AC8–AC11, AC9 |
| Segment `Pengiriman` | `arrival_segments.shipping.days`, `.source` (as `Produksi`; `null` → `—` and "Menunggu estimasi pengiriman dari Purchase") | same | same | AC12–AC14, AC16 |
| Total | `arrival_segments.total_days` as `Total <n> hari`, or `Total —` | same | same | AC15 |
| `Estimasi Tiba Rinci` | `arrival_segments.estimated_arrival_date`, or `—` with "Belum lengkap" | same | same | AC13–AC17 |
| Strip absent | `arrival_segments` is absent or `null` (compact list views) | – | – | – |

The `Lihat Rincian` table shows the same strip under each item row.

### PO print (`Cetak` on the detail)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item detail text, part 1 | `estimated_arrival_date` | existing print (client side, from the detail response) | `purchase:po:<category>:read` | AC18, AC19 |
| Part 2 | `LT <lead_time_days> hari` (absent when `null`) | same | same | AC18, AC19 |
| Part 3 | `Rinci <arrival_segments.estimated_arrival_date>` (absent when `null`) | same | same | AC18, AC19 |
| Header field `Estimated Arrival Date` | `estimated_arrival_date` when all lines share it (unchanged, `po-print.ts:275`) | same | same | – |

No segment name and no source appears on the print.

## Permission matrix

| Action (permission) | Buyer | Approver | Reader | Purchase tracking |
|---|---|---|---|---|
| read PO detail with the segment strip (`purchase:po:<category>:read`) | allow | allow | allow | allow |
| print the PO (`purchase:po:<category>:read`) | allow | allow | allow | allow |
| enter production and shipping estimates (existing tracking keys, PO Tracking) | deny | deny | deny | allow |

A role gets each cell from its permission keys; the table shows the usual roles. No new key.

## States

| State | Screen | Shown |
|---|---|---|
| Draft PO | detail | Approval `Batas Ordered`; later segments from term due date and history |
| Supplier without history, no Purchase entry | detail | Produksi and or Pengiriman `—` with the note; total and `Estimasi Tiba Rinci` `—` |
| Item arrived (ATA) | detail | `Estimasi Tiba Rinci` = ATA; total filled (BR7 exception) |
| Master lead time not set | detail, print | `Estimasi Tiba` `—`; no `LT` line; the strip still shows |
| Loading, error | detail | existing states of the detail page |
