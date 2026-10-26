# Integration — Stock documents — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/integration-client/`.
Routes: `apps/web/src/app/(application)/integration-client/`. UIT document:
[`docs/testing/integration-stock-document-fe-uit.md`](../../../testing/integration-stock-document-fe-uit.md) (plans 1 and 2, not run).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Plan |
|---|---|---|---|---|
| Client dialog "Tambah Client" / "Ubah Client" (`integration-client-form-dialog.tsx`) | New check box "Dokumen stok (tulis)"; it appears from the scope registry and its label | `system:integration:read` | save (`system:integration:manage`) | 1 |
| Integration docs panel (`integration-docs.tsx`, parser `integration-docs.openapi.ts`) | The parser accepts paths with `post` and skips them in the GET endpoint list. The scope "Dokumen stok (tulis)" shows a short note that points to `docs/integration/README.md` and the OpenAPI download. The stock text (`integration-docs.tsx:175`) says that stock documents from a client change the outlet stock | `system:integration:read` | — | 1 |
| Same client dialog | Outlet picker under the new check box, shown only while it is ticked | `system:integration:read` | save (`system:integration:manage`) | 2 |
| `/integration-client/$code` (`app/(application)/integration-client/$code.tsx`) | Summary card shows "Outlet stok" with the outlet codes of the client | `system:integration:read` | — | 2 |

No new route and no new screen. The FG stock list and the outlet stock
view show a negative balance as a number. Plan 2: the FG adjust and reject dialogs and the
outlet delete action show the API message of a 409.

## Wireframes

### Dialog "Ubah Client", plan 1

```wireframe
Ubah Client @primary
Kode | Nama
Domain (label)
Deskripsi
Scope
[x] Katalog (baca) — Baca katalog finished goods dan outlet
[x] Stok outlet (baca) — Baca stok finished goods saat ini per outlet
[x] Dokumen stok (tulis) — Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal
Batal @muted | Simpan @primary
```

### Dialog "Ubah Client", plan 2

```wireframe
Ubah Client @primary
Kode | Nama
Domain (label)
Deskripsi
Scope
[x] Katalog (baca)
[x] Stok outlet (baca)
[x] Dokumen stok (tulis)
Outlet stok (combobox dengan pencarian kode atau nama)
MKG — Mandalika Kemang | PVJ — Mandalika PVJ | BSD — Mandalika BSD (dipakai: pos_uji, tidak bisa dipilih) @muted
MKG × | PVJ × @muted
Info: "Stok outlet terpilih hanya berubah lewat dokumen dari client ini. Import dan adjust stok FG dari ERP ditolak di outlet ini." @muted
Batal @muted | Simpan @primary
```

The chips start from `stock_outlets` of the client detail. The combobox reads
`GET /api/app/integration-clients/stock-location-options`; it needs no `outlet:read`. Each
option shows its `assigned_client_code`:
- `null` or the edited client: selectable;
- another client: shown disabled with "dipakai: <kode client>", so the admin sees why it cannot be chosen (one client per outlet, BR5).

A chip removed before save stays selectable until save. Unticking "Dokumen stok (tulis)" hides
the picker and clears the chips.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Outlet picker in the client dialog | search, first 20 results | 20 | – | 30 s | user decision 2026-10-24 |
| Outlet chips and "Outlet stok" on the detail page | full set of the client, at most 500 | – | – | with the client query | user decision 2026-10-24; bounded by the contract (S22) |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Plan |
|---|---|---|---|
| Client create and edit | `code`, `name`, `domain`, `description`, `scopes` (adds `integration:stock:write`) | existing | 1 |
| Same form | `stock_outlet_codes` (always sent by the dialog, the full set of outlet codes) | 409 `STOCK_LOCATION_ALREADY_ASSIGNED` and 404 → field `stock_outlet_codes` with the outlet code; 422 → field | 2 |

## States

- Loading: the picker shows a loading row; the dialog keeps its existing states.
- Empty search: "Outlet tidak ditemukan".
- Empty set: the detail page shows "Belum ada outlet" under "Outlet stok" while the client has the scope.
- No permission: a user with only `system:integration:read` sees the detail page with "Outlet stok" and no edit button.
