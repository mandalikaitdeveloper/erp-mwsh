# Payment by amount — UI (slice S1)

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`. Route:
`apps/web/src/app/(application)/purchase/po/$slug`. QA report: `docs/qa/<YYYY-MM-DD>-termin-tracking-s1.md`.

Scope of this file: slice S1 (BR1–BR13). Slices S2–S4 add their screens here before their plan.

## Screen flow

```mermaid
flowchart LR
  detail["/purchase/po/$slug PO detail"] -->|"Catat Pembayaran"| pay{{"Catat Pembayaran dialog"}}
  pay -->|"Catat Pembayaran"| detail
  detail -->|"Batalkan Pembayaran (history row)"| cancel{{"Batalkan Pembayaran dialog"}}
  cancel -->|"Batalkan Pembayaran"| detail
  detail -->|"Ubah Termin (amend)"| amend{{"Amend payment terms"}}
  amend -->|"Simpan"| detail
```

Entry point: Purchasing or finance opens a PO from the PO list or the approval inbox.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` | PO detail, card `Termin Pembayaran` | `purchase:po:<category>:read` | record payment, cancel payment (`purchase:po:<category>:pay`) | implemented |

## Elements

### PO detail → card `Termin Pembayaran`

Floorplan: object page section (the existing card). Task: Purchasing records each supplier transfer
as it appears in the bank, a few times per PO. The card has one header action. It is not the page
primary action (DS-B01): the button is `outline`.

```wireframe
Termin Pembayaran                                   [Catat Pembayaran] @outline
Total Termin Rp 3.000.000 | Dibayar Rp 600.000 | Sisa Rp 2.400.000 @muted
Termin 1  30%  Jatuh tempo 01/03/2027  Rp 600.000  Lunas  (Rencana Rp 1.000.000) @row
Termin 2  40%  Jatuh tempo 01/04/2027  Rp 1.400.000  Belum Dibayar  Disesuaikan @row
Termin 3  30%  Jatuh tempo 01/05/2027  Rp 1.000.000  Belum Dibayar @row
  Dokumen (n)  [Tambah dokumen] @muted
Riwayat Pembayaran @section
05/03/2027  Rp 600.000  Catatan  a@x  Aktif  [Batalkan Pembayaran] @row
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Catat Pembayaran` | - | → `Catat Pembayaran` dialog. Shown when the PO status is payable (BR11) and `payment_summary.remaining_amount` > 0 | `purchase:po:<category>:pay` | AC1, AC11 |
| Summary line | `payment_summary.total_amount`, `paid_amount`, `remaining_amount`, PO `currency` | - | `purchase:po:<category>:read` | AC1, AC7 |
| Term row | `index`, `percent_of_total`, `due_date`, `amount`, `paid_amount`, `planned_amount`, `status`; label `Lunas` (status `PAID`), `Dibayar Sebagian` (`UNPAID` and `paid_amount` > 0), `Belum Dibayar`; chip `Disesuaikan` when `amount` ≠ `planned_amount`; text `Rencana <planned_amount>` when they differ | - | `purchase:po:<category>:read` | AC1–AC4 |
| Term documents | existing (`documents`) | existing upload and delete | existing `*Document` keys | - |
| `Riwayat Pembayaran` row | `paid_on`, `amount`, `amount_idr` (non-IDR PO only), `note`, `created_by`, `status` (`Aktif` / `Dibatalkan`), `cancel_note`, `cancelled_by`, `cancelled_at`; legacy rows show `Termin n` | - | `purchase:po:<category>:read` | AC8, AC13 |
| `Batalkan Pembayaran` (row) | - | → `Batalkan Pembayaran` dialog. Shown on `Aktif` rows of a payable PO | `purchase:po:<category>:pay` | AC8 |
| Empty history | "Belum ada pembayaran." | - | read | - |

Removed: the `Bayar` and `Batalkan Pembayaran` buttons on each term row, and `PayTermDialog`
(`term-documents/pay-term-dialog.tsx`), `UnpayTermDialog` (`actions/unpay-term-dialog.tsx`).

### Dialog `Catat Pembayaran`

Dialog test (DS-F04): 3–4 fields, one object, no line items → dialog. The wireframe shows a partial
payment of 2.000 out of the 2.400 remaining (state of the card wireframe above).

```wireframe
Catat Pembayaran @title
Sisa pembayaran PO Rp 2.400.000 @muted
Nominal [ 2.000.000 ] [Bayar Lunas] @field
Tanggal Bayar [ 05/03/2027 ] @field
Catatan [ ............ ] @field
Pratinjau alokasi @section
Termin 2  Rp 1.400.000 -> Lunas @row
Termin 3  Rp 600.000 -> Dibayar Sebagian, sisa Rp 400.000 @row
Dokumen (opsional): Jenis | Judul | file @muted
[Batal] [Catat Pembayaran] @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Nominal` | sends `amount`; 2 decimals; above 0 | field error 422 at `amount` | pay | AC5, AC6 |
| `Bayar Lunas` | fills `amount` = `payment_summary.remaining_amount` | - | pay | AC7 |
| `Tanggal Bayar` | sends `paid_on`; default today (Asia/Jakarta); editable; not after today and not before the day the PO was created (A12) | field error 422 at `paid_on` | pay | AC1 |
| `Catatan` | sends `note` (optional, 0–500 characters) | - | pay | - |
| `Pratinjau alokasi` | per term touched: amount paid, new state, moved remainder; computed with the shared allocation function of `@erp/shared` on the loaded terms. Read-only; the server result decides | - | pay | AC1–AC4 |
| `Dokumen` (optional) | existing type, title, file; uploaded after the save to `recorded_payment.first_term_slug` of the response (Amendment 1) | existing `POST` term document | `*Document` key | - |
| `Catat Pembayaran` | sends `amount`, `paid_on`, `note`, `expected_version`, `idempotency_key` (one per dialog open) | `POST /api/app/purchase/po/:slug/payments` | pay | AC1–AC7, AB2 |
| `Batal` | - | closes the dialog | - | - |

Messages: success toast "Pembayaran dicatat". Busy text "Menyimpan...". 422 maps to the fields. 409
stale version: "PO sudah berubah. Muat ulang lalu catat lagi." and the detail refetches. Uncertain
outcome (DS-M07): title "Status penyimpanan belum pasti", text "Server belum memberi jawaban yang dapat
dibaca. Pilih Kirim Ulang untuk memastikan. Pembayaran tidak akan tercatat dua kali.", action `Kirim Ulang`
(same `idempotency_key` and payload). Close while uncertain asks "Tutup tanpa memastikan status?" —
"Periksa Riwayat Pembayaran sebelum mencatat lagi agar tidak ganda." with `Kembali` and `Tutup`.
Document upload failure after a saved payment: "Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: <pesan>" with "Coba unggah lagi".

### Dialog `Batalkan Pembayaran`

```wireframe
Batalkan pembayaran Rp 600.000 tanggal 05/03/2027? @title
Termin dihitung ulang dari pembayaran yang tersisa. @muted
Catatan [ wajib ] @field
[Kembali] [Batalkan Pembayaran] @destructive
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | `amount`, `paid_on` of the row | - | pay | AC8 |
| `Catatan` | sends `note` (required, 1–500 characters) | field error 422 at `note` | pay | AC9 |
| `Batalkan Pembayaran` | sends `note`, `expected_version`, `idempotency_key` (one per dialog open; `Kirim Ulang` keeps it, DS-M07) | `POST /api/app/purchase/po/:slug/payments/:payment_slug/cancel` | pay | AC8 |

Success toast "Pembayaran dibatalkan".

### Dialog `Ubah Termin` (amend, existing)

| Element | Change | AC |
|---|---|---|
| Term row | Locked (amount, due date, position) when `paid_amount` > 0, not only when `status` is `PAID` | AC15 |
| `Termin Pembayaran` message (A13) | "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar." when the new payable is below the paid total, or "Termin terakhir yang belum dibayar harus lebih dari 0." when the absorbing term is 0 or below; `Simpan Perubahan` sends nothing while either shows | AC15 |

## Permission matrix

`<category>` is the PO category: `purchase:po:fragrance:pay`, `purchase:po:import:pay`, or
`purchase:po:local:pay` with the matching `...:read` key (`packages/shared/src/rbac/permissions.ts`).
The buttons show only for the key of the PO's own category (`<Can>`); the backend checks the same key.

| Action (permission) | Purchasing / finance (pay + read) | PO reader (read only) |
|---|---|---|
| See terms, summary, and payment history (`purchase:po:<category>:read`) | allow | allow |
| Record a payment (`purchase:po:<category>:pay`) | allow | deny |
| Cancel a payment (`purchase:po:<category>:pay`) | allow | deny |
| Upload a term document (`purchase:po:<category>:document`, existing) | allow when held | deny |

## List loading mode

No list screen in S1. The payment history is part of the PO detail response (no paging; a PO has few
payments).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Catat Pembayaran | `amount`, `paid_on`, `note`, `expected_version`, `idempotency_key` | 422 → `amount`, `paid_on`, `note`; 409 → dialog message and refetch | implemented |
| Batalkan Pembayaran | `note`, `expected_version` | 422 → `note`; 409 → dialog message and refetch | implemented |

## States

- Card: the existing detail loading and error states apply.
- No terms: "Belum ada termin pembayaran." (existing). No payments: "Belum ada pembayaran.".
- PO not payable (draft, approval, cancelled): no `Catat Pembayaran` and no `Batalkan Pembayaran`.
- Fully paid PO: no `Catat Pembayaran`; history rows keep `Batalkan Pembayaran`.
