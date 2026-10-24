# Integration — Stock documents — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/integration-client/`.
Routes: `apps/web/src/app/(application)/integration-client/`. UIT document:
`docs/testing/integration-stock-document-fe-uit.md` (planned).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Plan |
|---|---|---|---|---|
| Client dialog "Tambah Client" / "Ubah Client" (`integration-client-form-dialog.tsx`) | New check box "Dokumen stok (tulis)"; it appears from the scope registry and its label | `system:integration:read` | save (`system:integration:manage`) | 1 |
| Same dialog | Outlet picker under the new check box, shown only while it is ticked | `system:integration:read` | save (`system:integration:manage`) | 2 |
| `/integration-client/$code` (`app/(application)/integration-client/$code.tsx`) | Summary card shows "Outlet stok" with the outlet codes of the client | `system:integration:read` | — | 2 |
| Integration docs panel (`integration-docs.tsx`) | Shows `POST /stock-documents` from the generated OpenAPI; one new tag-to-scope entry | `system:integration:read` | — | 1 |

No new route and no new screen. FG stock screens and the outlet stock view show a negative
balance as a number (BR19). Plan 2: the FG adjust and reject dialogs and the outlet delete
action show the API message of a 409.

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
Outlet stok (combobox dengan pencarian kode atau nama; outlet milik client lain tidak muncul)
MKG × | BSD × | PVJ × @muted
Info: "Stok outlet terpilih hanya berubah lewat dokumen dari client ini. Import dan adjust stok FG dari ERP ditolak di outlet ini." @muted
Batal @muted | Simpan @primary
```

The combobox reads `GET /api/app/integration-clients/stock-location-options`; it needs no
`outlet:read`. Unticking "Dokumen stok (tulis)" hides the picker and clears the chips before save.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Outlet picker in the client dialog | search, first 20 results | 20 | – | 30 s | proposal; the user confirms it with the design approval |
| Outlet chips and "Outlet stok" on the detail page | full set of the client, at most 500 | – | – | with the client query | proposal; bounded by the contract (S22) |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Plan |
|---|---|---|---|
| Client create and edit | `code`, `name`, `domain`, `description`, `scopes` (adds `integration:stock:write`) | existing | 1 |
| Same form | `stock_outlet_slugs` | 409 `STOCK_LOCATION_ALREADY_ASSIGNED` and 404 → field `stock_outlet_slugs` with the outlet code; 422 → field | 2 |

## States

- Loading: the picker shows a loading row; the dialog keeps its existing states.
- Empty search: "Outlet tidak ditemukan".
- No permission: a user with only `system:integration:read` sees the detail page with "Outlet stok" and no edit button.
