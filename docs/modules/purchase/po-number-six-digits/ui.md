# Purchase — PO and receipt number with six digits — UI

Status: implemented ([plan](../../../plans/2026-11-26-po-number-six-digits.md))

Requirements: [README.md](README.md) (BR1–BR9, AC1–AC20). No new screen. The change touches one
element of the "Ubah PO" sheet: the manual number input of the section "Tanggal & Nomor PO"
([po-number-edit/ui.md](../po-number-edit/ui.md)). Every other screen shows the stored number as
text and needs no change.

## Screen flow

```mermaid
flowchart LR
    L[PO list] -->|Sort Nomor PO, numeric per month BR9| L
    L -->|Open row| D[PO detail]
    D -->|Ubah PO, key amend| S[Sheet Ubah PO]
    S -->|Isi nomor manual, 6 digits BR6| S
    S -->|Simpan with Catatan amend| D
```

Entry per role: a holder of the category `amend` key enters the sheet at the PO detail. A holder
of the category `read` key sees the list and the detail.

## Screens

| Screen | Floorplan | Change |
|---|---|---|
| PO list (`/purchase/po`) | List report (existing) | None visible; the sort "Nomor PO" orders by month, then by sequence value (BR9) |
| PO detail (`/purchase/po/$slug`) | Object page (existing) | "Ubah PO" sheet: the manual number input takes 6 digits (BR6) |

## Elements

### PO detail — Sheet "Ubah PO", section "Tanggal & Nomor PO", manual number

```text
│ Nomor PO      PO-202611-0123                           │
│ [x] Isi nomor manual                                   │
│     PO-202611- [ 000123 ]                              │
│     Isi 6 digit nomor PO          ← field error (AC13) │
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Manual number input | Fixed prefix `PO-<YYYYMM of the picked date>-`; the user types 6 digits; non-digits are removed; at most 6 characters; `aria-label` "Enam digit nomor PO"; sends the full `po_number` | Type | `PATCH /api/app/purchase/po/:slug/amend` | `purchase:po:<category>:amend` | AC10, AC13, AC14 |
| Field error, client | "Isi 6 digit nomor PO" when the input has fewer than 6 digits; no request is sent | — | — | — | AC13 |
| Field error, server | 400 `VALIDATION_ERROR` on `po_number` "Format nomor PO: PO-YYYYMM-NNNNNN"; 422 month mismatch or blocked text; 409 "Nomor PO sudah dipakai" | — | `PATCH .../amend` | `amend` | AC11, AC15, AC16, AC17 |
| Number preview, automatic | "PO-<YYYYMM>-… (nomor baru otomatis saat disimpan)" (existing); the saved number has 6 digits | — | — | — | AC3 |

### PO list — sort "Nomor PO"

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Column sort "Nomor PO" (existing) | `sort_by=po_number`, `sort_order`; the stored number as text, 4 or 6 digits | Sort | `GET /api/app/purchase/po` | `purchase:po:<category>:read` | AC18 |

## Permission matrix

| Role \ action | Type a 6-digit manual number | Sort the list by PO number |
|---|---|---|
| Category `amend` holder | allow | allow (with `read`) |
| Category `read` only | deny | allow |
| Other category key only | deny | deny |

## List loading mode

N/A: no new list screen. The PO list keeps its mode.

## Forms

The amend form keeps the form-only field `manualDigits`. Its client check changes from 4 to 6
digits. The converter sends `po_number` only when the toggle is on (existing).

## States

| State | Behavior |
|---|---|
| Fewer than 6 digits on Simpan | Field error "Isi 6 digit nomor PO"; no request |
| 409 number taken (also an equivalent 4-digit number of another PO, BR8) | Field error "Nomor PO sudah dipakai" (existing) |
| Old 4-digit number shown anywhere | Shown as stored; no change |
