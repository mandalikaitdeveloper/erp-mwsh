# Jenis Biaya PO (Charge Category) — FE UIT

Manual/browser test contract for the master "Jenis Biaya PO" page and the charge
category picker in the PO draft "Kelola Biaya" drawer and the amend drawer.
Evidence of the automated browser runs:
[`docs/superpowers/verification/2026-10-14-po-charge-category-ui-verification.md`](../superpowers/verification/2026-10-14-po-charge-category-ui-verification.md).

## Scope and environment

- Routes: `/master/charge-category`, `/purchase/po/:slug` (draft "Kelola Biaya", "Amend", "Cetak PDF").
- API on `:3000`, web on `:3001` (drive the browser through `:3001`). Use a migrated and seeded
  database (`20261014090000_purchase_charge_categories` + `prisma/seed.ts`). Never run against
  production; record no credentials, tokens or cookies.
- Accounts: an admin with `master:charge_category:*`; a Staff Purchasing account
  (seed grants `master:charge_category:read`); an account with PO write but without
  `master:charge_category:read`.

## Authentication and RBAC

| ID | Scenario | Expected |
|---|---|---|
| A1 | Sidebar as admin | "Jenis Biaya PO" visible, page loads |
| A2 | Account without `master:charge_category:read` opens `/master/charge-category` | Route guard blocks; sidebar entry hidden |
| A3 | Read-only account on the master page | No Tambah / Edit / Hapus controls |
| A4 | PO write without master read opens "Kelola Biaya" | Picker shows "Daftar jenis biaya gagal dimuat…"; existing charges keep their category |

## Master list, form and delete

| ID | Scenario | Expected |
|---|---|---|
| M1 | List | Name, Perlakuan, Ditagih oleh pill, default, status; legacy row badge "Sistem" |
| M2 | Search + "Aktif" filter + sort by name | URL search params change; results filter |
| M3 | Tambah with Persentase 5 → switch to Nominal → save | Percent field disappears; row shows "Nominal" |
| M4 | Tambah with a name that differs only in case from an existing one | Error "Nama jenis biaya sudah digunakan" on the form |
| M5 | Edit: open, wait | Button "Memuat..." disabled until the row loads, then "Simpan" |
| M6 | Edit legacy row | Name/Perlakuan/Ditagih oleh locked; Aktif toggle allowed |
| M7 | Hapus legacy row | Button disabled |
| M8 | Hapus a category used by a PO | 409 "Jenis biaya masih dipakai oleh Purchase Order; nonaktifkan saja" |
| M9 | Activate the 201st category | 409 "Batas 200 jenis biaya aktif tercapai; …" |

## PO draft "Kelola Biaya"

| ID | Scenario | Expected |
|---|---|---|
| D1 | Open drawer | Row 1: Jenis biaya + Label; row 2: Tipe + Nilai + amount; scope summary Tagihan supplier / Pihak ketiga / Total kas keluar |
| D2 | New charge, pick "PPN Lokal 11%" | Label "PPN Lokal 11%", type Persentase, value 11 |
| D3 | Type an amount, pick another FIXED category | Amount kept |
| D4 | Save without a category | "Jenis biaya wajib dipilih" on the picker |
| D5 | Category retired after the drawer opened, save a new charge with it | 422 "Jenis biaya sudah nonaktif" on that charge |

## Amend drawer

| ID | Scenario | Expected |
|---|---|---|
| E1 | Add a THIRD_PARTY charge (Freight) | "Pihak ketiga" badge; summary third party changes; Tagihan supplier unchanged; saves without resending terms |
| E2 | Change a SUPPLIER charge on a PO with terms | Terms rebalance against Tagihan supplier |
| E3 | Server 422 on `charges.<i>.category_slug` | Message under that charge's picker |
| E4 | "Persentase" type label | Not truncated |

## Detail, print and timeline

| ID | Scenario | Expected |
|---|---|---|
| V1 | Detail footer | Subtotal → supplier charges → Tagihan supplier → third-party charges → Total kas keluar |
| V2 | "Rincian Akuntansi" card | Landed cost, PPN masukan, pajak dibayar di muka, biaya pihak ketiga |
| V3 | After a remainder cancel | Warning "Jumlah termin (…) berbeda dari tagihan supplier" |
| V4 | Print | "TOTAL TAGIHAN SUPPLIER" row and "Biaya Impor / Pihak Ketiga" section |
| V5 | Timeline of an amend that changed charges | Category name per charge, supplier payable before/after |

## Network proof

Record method, path, status and payload shape (no headers/cookies): `GET /api/app/master/charge-category?is_active=true&sortBy=name&take=500`
for the picker; charge payloads contain `category_slug`; amend body omits `payment_terms` in E1.

## Responsive and accessibility

- 390px: master page without page-level horizontal scroll; dialog usable; PO detail renders the card.
- Keyboard: dialog opens with Enter, Tab order, Escape closes; picker searchable by keyboard.
- No native browser controls (shadcn Select/Checkbox/Input only).

## Browser sanity

No console errors other than the expected `401` from the refresh bootstrap on the login page.

## Sign-off

| Area | IDs | Result | Evidence | Date |
|---|---|---|---|---|
| Master | M1, M3, M5, M7 | PASS (automated) | verification doc checks 2–5, R4 | 2026-10-14 |
| RBAC | A4 (simulated 403) | PASS (automated) | verification doc R3 | 2026-10-14 |
| Draft drawer | D1–D3 | PASS (automated) | verification doc check 8, R1, R5 | 2026-10-14 |
| Amend | E1, E3 (UI test), E4 | PASS | verification doc check 9, R2; `po-actions.test.tsx` | 2026-10-14 |
| Detail/print | V1–V4 | PASS (automated) | verification doc checks 6, 7, 10, 11 | 2026-10-14 |
| Remaining | A1–A3, M2, M4, M6, M8, M9, D4, D5, E2, V5 | Not run in a browser (API/route/UI tests cover the server rules) | — | — |
