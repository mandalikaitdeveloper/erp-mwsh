# PO arrival estimate by lead time segments — UI

Status: implemented ([plan](../../../plans/2027-01-01-po-eta-lead-time.md)); revision 2027-01-02 implemented ([plan](../../../plans/2027-01-02-po-eta-display.md))
Delta on the existing PO detail and PO print. No new route, no new screen, no new list.

## Screen design decisions

From `frontend-design`. Each row names the choice and its reason. Revision 2027-01-02 replaces the always-open strip.

| Screen | Floorplan | Decision | Reason |
|---|---|---|---|
| PO detail (`/purchase/po/$slug`), section `Item PO` | Object page (existing), item table | The `Estimasi Tiba` cell shows one date (BR11) and its basis on a second line: `LT global · <n> hari`, or `Rinci · <n> hari` with the total days. A third line holds the toggle `Tahapan` | BR11; user 2027-01-02 (one date; "LT global jadi data pembanding") |
| Same section, wide item table (`Lihat Rincian`) | Object page (existing), wide item table | The same cell and the same toggle; the strip opens in the row under the item | One display of the same data (BR11, BR12) |
| PO list open row and the items dialog of the list (`compact`) | List report (existing) | Unchanged: the cell keeps the global date; no basis, no toggle, no strip | Scope: detail and print (user 2027-01-02, Q "Detail + cetak dulu"); ARC 2027-01-02 after the FE worker report (this row first named the dialog under the wide table by mistake) |
| Segment strip | Pop-in area of a responsive table (Fiori `Show Details`), closed by default | Opens per item from the toggle; closed again from the same toggle. Several items may be open at once. The state lives in the table and resets when the page reloads | BR12; user 2027-01-02 (Q "Strip bisa dibuka-tutup", Q "Tertutup"); SAP Fiori responsive table pop-in |
| Toggle `Tahapan` | Link-style ghost `Button` with a chevron, as the `Lihat Rincian` toggle of the same section (`po-detail-items.tsx:154-157`) | `aria-expanded` and `aria-controls` name the strip; the accessible name is "Tahapan estimasi tiba <item>". The content sits in the next table row, so a `Collapsible` root cannot wrap it; the button controls the row by state | A minor in-place action, at most one primary action per page (DS-B01); the section precedent; `Collapsible` maps one DOM subtree |
| Strip layout (desktop, `md` and up) | Read-only facts | One row: four segment cells, then the total cell. No outer box: a light muted band (`bg-muted/30`) with thin separators. The total cell shows `Total <n> hari` and the basis with its date | The band reads as part of its row; the user compares five numbers left to right |
| Strip layout (phone, below `md`) | Read-only facts in the item card | A list of five rows under the toggle: label on the left, days and source on the right; the total row last, in bold | One column on a narrow screen; no 2 × 2 grid |
| Empty segment | Inline text | `—` and the note in `text-muted-foreground` small text ("Menunggu estimasi produksi dari Purchase" or "Menunggu estimasi pengiriman dari Purchase") | A waiting state is neutral (DS-C08), not critical; BR5, BR6 |
| Total, chain not complete | Inline text | `Total <lead_time_days> hari`, below it `LT global · <global date>` | BR7 revision, BR11 |
| Total, chain complete | Inline text | `Total <total_days> hari`, below it `Rinci · <detailed date>`; under the strip one muted line `Pembanding LT global: <n> hari · <global date>` | BR1 revision (comparison), BR11 |
| No master lead time, chain not complete | Inline text | Cell `—` without a basis line; the total `—`; the toggle still shows | BR7 revision, AC24 |
| PO list view `Item PO` (`/purchase/po`) | List report (existing) | The `Estimasi Tiba` cell shows the global date and a muted second line `LT global`; no toggle, no strip | BR13; the list read has no segments |
| PO print (`Cetak`) and the revision print | Print document (existing), grayscale (DS-P01) | The small detail text under each item name shows the BR11 date; with the global basis it adds ` · LT <n> hari`. The header `Estimated Arrival Date` shows the date when all lines share it, else blank. No segment, no comparison | BR9 revision; the print goes to the supplier |
| Known Deviations adopted | – | `po-lines-table.tsx` moves from a raw `<table>` to the `Table*` primitives (DS-N02); `po-item-view-table.tsx` moves from a `title` tooltip to `Tooltip` (DS-N02). Both files leave `docs/DESIGN.md` → Known Deviations | L456, L510; user 2027-01-02 (Q "Rapikan sekalian") |
| Message channel | None | No toast, no banner, no dialog | Read-only data |

## Screen flow

```mermaid
flowchart LR
  reader([Reader of the PO]) --> detail[PO detail: Item PO, one Estimasi Tiba per item]
  detail -->|Tahapan| strip[Segment strip of that item]
  strip -->|Tahapan| detail
  detail -->|Lihat Rincian| wide[Wide item table: same cell and toggle]
  wide -->|Tahapan| strip
  detail -->|Cetak| print[PO print: Estimasi Tiba short form]
  list([PO list, view Item PO]) --> listcell[Estimasi Tiba: global date, LT global]
  purchase([Purchase]) --> tracking[PO Tracking: production days, shipment transit days]
  tracking -->|data read by the detail| detail
```

Entry points: the reader enters through the PO list or a link to the PO detail. Purchase enters the production and
shipping estimates on PO Tracking (existing screens, no change).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail | `purchase:po:<category>:read` | Cetak (existing), Tahapan (no request) | implemented (delta); revision implemented |
| `/purchase/po` | PO list, view `Item PO` | `purchase:po:<category>:read` | – | revision implemented (label only) |

`<category>` is `local`, `import`, or `fragrance`, the category of the PO supplier.

## Elements

### PO detail `/purchase/po/$slug`, section `Item PO`

Wireframe (desktop, closed, chain not complete):

```
Item                          Estimasi Tiba          Jumlah Pesan   Harga Satuan   Subtotal
[▣] FRAGRANCE OIL THE ONLY    17 Mar 2027            19.500 ML      Rp3.319        Rp64.720.500
    ONE [RM] FO-THE           LT global · 90 hari
                              [▾ Tahapan]
```

Wireframe (desktop, open, chain not complete):

```
                              [▴ Tahapan]
  Approval        Menunggu Pembayaran  Produksi                 Pengiriman                Total 90 hari
  7 hari          0 hari               —                        —                         LT global · 17 Mar 2027
  Batas Ordered   Tanpa termin         Menunggu estimasi        Menunggu estimasi
                                       produksi dari Purchase   pengiriman dari Purchase
```

Wireframe (desktop, open, chain complete):

```
[▣] Alcohol 96% [RM]          23 Feb 2027
    RM-001                    Rinci · 49 hari
                              [▴ Tahapan]
  Approval        Menunggu Pembayaran  Produksi      Pengiriman    Total 49 hari
  7 hari          3 hari               23 hari       16 hari       Rinci · 23 Feb 2027
  Batas Ordered   Jatuh Tempo          Histori       Histori
  Pembanding LT global: 45 hari · 19 Feb 2027
```

Wireframe (phone, below `md`, open):

```
Alcohol 96% [RM]  RM-001
Estimasi Tiba         23 Feb 2027
                      Rinci · 49 hari
[▴ Tahapan]
  Approval                7 hari · Batas Ordered
  Menunggu Pembayaran     3 hari · Jatuh Tempo
  Produksi               23 hari · Histori
  Pengiriman             16 hari · Histori
  Total                  49 hari · Rinci 23 Feb 2027
  Pembanding LT global: 45 hari · 19 Feb 2027
Jumlah Pesan   100 L
...
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Estimasi Tiba` cell, date | `arrival_segments.estimated_arrival_date` when not `null`, else `estimated_arrival_date`, else `—` | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC1, AC20–AC24 |
| `Estimasi Tiba` cell, basis | `Rinci · <arrival_segments.total_days> hari`, or `LT global · <lead_time_days> hari`; absent when both are `null` | same | same | AC20–AC24 |
| Toggle `Tahapan` | open or closed state of the item (client state) | opens or closes the strip; no request | same | AC25 |
| Segment `Approval` | `arrival_segments.approval.days`, `.source` (`ACTUAL` → "Aktual", `ORDER_DEADLINE` → "Batas Ordered") | same | same | AC2, AC3, AC4 |
| Segment `Menunggu Pembayaran` | `arrival_segments.payment_wait.days`, `.source` (`ACTUAL` → "Aktual", `TERM_DUE` → "Jatuh Tempo", `NO_TERM` → "Tanpa termin") | same | same | AC5, AC6, AC7 |
| Segment `Produksi` | `arrival_segments.production.days`, `.source` (`ACTUAL`, `PURCHASE_INPUT` → "Input Purchase", `HISTORY` → "Histori", `null` → `—` and "Menunggu estimasi produksi dari Purchase") | same | same | AC8–AC11 |
| Segment `Pengiriman` | `arrival_segments.shipping.days`, `.source` (as `Produksi`; `null` → `—` and "Menunggu estimasi pengiriman dari Purchase") | same | same | AC12–AC14, AC16 |
| Total | `arrival_segments.total_days` with `Rinci · <detailed date>`; else `lead_time_days` with `LT global · <estimated_arrival_date>`; else `—` | same | same | AC15, AC20, AC21, AC24 |
| Comparison line | `Pembanding LT global: <lead_time_days> hari · <estimated_arrival_date>`; only when the chain is complete and `lead_time_days` is not `null` | same | same | AC21 |
| No toggle, no strip | `arrival_segments` is absent or `null` (compact list views) | – | – | – |

### PO list `/purchase/po`, view `Item PO`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Estimasi Tiba` cell | `estimated_arrival_date` and the muted line `LT global`; `—` when `null` (no label) | existing list read | `purchase:po:<category>:read` | AC27 |

### PO print (`Cetak` on the detail)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Item detail text, date | the BR11 date: `arrival_segments.estimated_arrival_date`, else `estimated_arrival_date` | existing print (client side, from the detail response) | `purchase:po:<category>:read` | AC18, AC19 |
| Item detail text, lead time | ` · LT <lead_time_days> hari`, only with the global basis | same | same | AC18, AC19 |
| Header field `Estimated Arrival Date` | the BR11 date when all lines share it, else blank | same | same | AC26 |
| Revision print, item date | the BR11 date of the current line | same | same | AC18 |

No segment name, no source, and no comparison appears on the print.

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
| Page opens | detail | Every strip closed; each cell shows its date and basis |
| Draft PO | detail | Approval `Batas Ordered`; later segments from term due date and history |
| Supplier without history, no Purchase entry | detail | Cell: global date and `LT global · <n> hari`. Open strip: Produksi and or Pengiriman `—` with the muted note; total = master lead time with `LT global` |
| Partial chain (Produksi known, Pengiriman empty) | detail | As the row above: global date (BR11) |
| Chain complete | detail | Cell: detailed date and `Rinci · <n> hari`. Open strip: total = `total_days` and the comparison line |
| Item arrived (ATA) | detail | Cell: ATA with `Rinci`; total filled (BR7 exception) |
| Master lead time not set, chain not complete | detail, print | Cell `—`, no basis line; total `—`; the toggle still shows; print shows no date part |
| Loading, error | detail | existing states of the detail page |
