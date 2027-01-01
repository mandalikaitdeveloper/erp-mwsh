# Payment per term — UI

Status: implemented ([plan](../../../plans/2027-01-02-po-payment-term.md))
Delta on the existing PO detail: the `Catat Pembayaran` dialog, the terms card, and the `Batalkan Pembayaran` dialog. No new
route, no new screen, no new list.

## Screen design decisions

From `frontend-design`. Each row names the choice and its reason.

| Screen | Floorplan | Decision | Reason |
|---|---|---|---|
| `Catat Pembayaran` dialog | Dialog form (existing), one primary action | A read-only target line at the top of the form: `Untuk: Termin <n> · sisa <money>`. No term picker | BR1, BR2; user 2027-01-02 ("Satu tombol + pilih termin"; "sebelum termin sebelumnya lunas harusnya bayar dulu") |
| Same dialog, remainder choice | Radio group (`radio-group.tsx`), shown only when the amount is above 0 and below the target remainder | Label `Sisa termin`. Options `Tetap di termin ini` (default) and `Pindah ke termin berikutnya`, each with one helper line that names the money and the term | BR5; user default "Tetap di termin ini"; DS-N01 (no native control) |
| Same dialog, new term due date | Date picker (`DatePickerForm`), shown only when `Pindah` needs a new term | Label `Jatuh Tempo Termin Baru`, required; days before `Tanggal Bayar` are disabled | BR6, ASSUMPTION A2 |
| Same dialog, preview | Existing `Pratinjau alokasi` section | One row per changed term, plus one row for the new term (`Termin <n> (baru)`) | BR9 |
| Terms card | Object page section (existing) | A term that a payment created shows the muted caption `Termin tambahan dari sisa pembayaran` under its name. It shows no `Disesuaikan` chip and no `Rencana <money>` text: its planned amount is 0 by design (data.md) | BR6; the user sees why a term appeared; SA 2027-01-02 (FE security note N1; QA Q1 for the `Rencana` text) |
| `Batalkan Pembayaran` dialog | Confirm dialog with a required note (existing) | When the payment created a term, the description adds `Termin <n> (tambahan) ikut dihapus.` | BR8 |
| Message channel | Field errors and the dialog alert line (existing) | A 422 on `new_term_due_date` shows at its field. The target 422 (`Lunasi Termin <n> dulu`) and the document 400 show in the dialog alert line. Success keeps the toast `Pembayaran dicatat` | DS-M rules of `docs/DESIGN.md`; existing channels of the dialog |

## Screen flow

```mermaid
flowchart LR
  purchase([Purchase: category pay key]) --> detail[PO detail: terms card]
  detail -->|Catat Pembayaran| record[Catat Pembayaran dialog]
  record -->|amount below target remainder| choice[Sisa termin radio]
  choice -->|Pindah, no later open term| due[Jatuh Tempo Termin Baru]
  record -->|Catat Pembayaran| detail
  detail -->|Riwayat Pembayaran: Batalkan| cancel[Batalkan Pembayaran dialog]
  cancel -->|Batalkan Pembayaran| detail
```

Entry point: a holder of the category `pay` key opens the PO detail and uses `Catat Pembayaran` on the terms card.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail | `purchase:po:<category>:read` | Catat Pembayaran, Batalkan Pembayaran (`purchase:po:<category>:pay`) | implemented (delta) |

`<category>` is `local`, `import`, or `fragrance`, the category of the PO supplier.

## Elements

### `Catat Pembayaran` dialog

Wireframe (Termin 1 Rp 10.000.000 and Termin 2 Rp 10.000.000 open, amount Rp 4.000.000, `Pindah` selected):

```
┌ Catat Pembayaran ─────────────────────────────────────┐
│ Sisa pembayaran PO Rp 20.000.000                       │
│ Untuk: Termin 1 · sisa Rp 10.000.000                   │
│ Nominal [ 4.000.000          ] [Bayar Lunas]           │
│ Tanggal Bayar [ 02 Jan 2027 ]                          │
│ Sisa termin                                            │
│ ( ) Tetap di termin ini                                │
│     Termin 1 tetap terbuka, sisa Rp 6.000.000          │
│ (•) Pindah ke termin berikutnya                        │
│     Termin 1 ditutup Rp 4.000.000, sisa Rp 6.000.000   │
│     masuk Termin 2                                     │
│ Catatan [                          ]                   │
│ ┌ Pratinjau alokasi ─────────────────────────────────┐ │
│ │ Termin 1  Rp 4.000.000 → Lunas, termin menjadi     │ │
│ │           Rp 4.000.000                             │ │
│ │ Termin 2  bertambah Rp 6.000.000 dari termin       │ │
│ │           sebelumnya, menjadi Rp 16.000.000        │ │
│ └────────────────────────────────────────────────────┘ │
│ Dokumen (opsional) ...                                 │
│                              [Batal] [Catat Pembayaran] │
└────────────────────────────────────────────────────────┘
```

On the last open term, `Pindah` reads `Termin 2 ditutup Rp 7.000.000, sisa Rp 3.000.000 masuk termin baru (Termin 3)`, and the
field `Jatuh Tempo Termin Baru` appears under the radio group.

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Target line `Untuk: Termin <n> · sisa <money>` | The earliest open term of `payment_terms` in `sort_order` (position and `amount − paid_amount`); the request sends its `slug` as `term_slug` | – | `GET /api/app/purchase/po/:slug` (read) | `purchase:po:<category>:read` | AC1 |
| `Nominal` + `Bayar Lunas` (existing) | `amount` | – | – | – | AC8, AC9 |
| `Tanggal Bayar` (existing) | `paid_on` | – | – | – | – |
| `Sisa termin` radio group | `remainder_choice`: `KEEP` (`Tetap di termin ini`) or `MOVE` (`Pindah ke termin berikutnya`). Shown only when 0 < amount < target remainder; otherwise the request sends `KEEP` | – | – | – | AC3, AC5, AC12 |
| Helper line of `Tetap di termin ini` | `Termin <n> tetap terbuka, sisa <money>` | – | – | – | AC12 |
| Helper line of `Pindah ke termin berikutnya` | `Termin <n> ditutup <paid>, sisa <money> masuk Termin <m>`, or `... masuk termin baru (Termin <m>)` when no later open term exists | – | – | – | AC5, AC6 |
| `Pindah ke termin berikutnya` at the term limit | When the move needs a new term and the PO already has `PURCHASE_ORDER_PAYMENT_TERM_LIMIT` (20) terms, the option is disabled. Its helper line reads `Maksimal 20 termin pembayaran; sisa tetap di termin ini` | – | – | – | BR6 (api.md row 10) |
| Error line under `Sisa termin` | The server message of a 422 on `remainder_choice` (api.md row 10), under the radio group | – | `POST /api/app/purchase/po/:slug/payments` | – | BR6 |
| `Jatuh Tempo Termin Baru` | `new_term_due_date`. Shown and required only when `MOVE` needs a new term; days before `Tanggal Bayar` are disabled | – | – | – | AC6, AC7 |
| `Pratinjau alokasi` (existing, extended) | The shared allocation with the new payment, its choice, and the new term; a new term row reads `Termin <m> (baru)  <money>, jatuh tempo <date>` (or `jatuh tempo belum diisi`) | – | – | – | AC12, AC13 |
| `Catat Pembayaran` (submit, existing) | `amount`, `paid_on`, `note`, `term_slug`, `remainder_choice`, `new_term_due_date`, `expected_version`, `idempotency_key` | Record the payment | `POST /api/app/purchase/po/:slug/payments` | `purchase:po:<category>:pay` | AC2–AC9 |
| Dialog alert line (existing) | The 422 text `Lunasi Termin <n> dulu` or another unmapped error | – | – | – | AC2 |

### Terms card (existing)

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Caption `Termin tambahan dari sisa pembayaran` | Shown when `payment_terms[].created_by_payment_slug` is not null | – | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC6 |
| Term status (existing) | `Lunas`, `Dibayar Sebagian`, `Belum Dibayar` from `status` and `paid_amount` | – | – | – | AC3, AC4 |

### `Batalkan Pembayaran` dialog (existing)

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Description line `Termin <n> (tambahan) ikut dihapus.` | Shown when a term has `created_by_payment_slug` equal to the payment `slug`; `<n>` is its position | – | – | – | AC10 |
| `Batalkan Pembayaran` (existing) | `note`, `expected_version`, `idempotency_key` | Cancel the payment | `POST /api/app/purchase/po/:slug/payments/:payment_slug/cancel` | `purchase:po:<category>:pay` | AC10, AC11 |

## Permission matrix

| Role | Open the dialog and see the target | Record a payment | Cancel a payment | See the caption |
|---|---|---|---|---|
| Holder of `purchase:po:<category>:pay` and `read` | allow | allow | allow | allow |
| Holder of `purchase:po:<category>:read` only | deny | deny | deny | allow |
| No category key | deny | deny | deny | deny |

The backend `requirePerm` and the category check are the authority; `<Can>` only hides the buttons.

## States

| State | What the dialog shows |
|---|---|
| Amount empty, 0, or not a number | No radio group, no preview |
| 0 < amount < target remainder | Radio group with `Tetap di termin ini` selected; preview |
| Amount = target remainder | No radio group; preview with the target `Lunas` |
| Amount > target remainder, ≤ PO remaining | No radio group; preview with the next terms (BR4) |
| Amount > PO remaining | Field error on `Nominal` (existing, BR3) |
| `Pindah` and no later open term | `Jatuh Tempo Termin Baru` field; preview row `Termin <m> (baru)` |
| No open term | `Catat Pembayaran` disabled (existing) |
