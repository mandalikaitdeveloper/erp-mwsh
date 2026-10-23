# Integration — Stock documents — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/integration-client/`.
Routes: `apps/web/src/app/(application)/integration-client/`. UIT document:
`docs/testing/integration-stock-document-fe-uit.md` (planned).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/integration-client/$code` (`app/(application)/integration-client/$code.tsx`) | Client detail: new card "Lokasi stok" under "API Key" | `system:integration:read` | add outlet, remove outlet (`system:integration:manage`) | planned |
| `/integration-client` and the client form | Scope picker shows the new scope "Dokumen stok (tulis)" | `system:integration:read` | edit scopes (`system:integration:manage`) | planned |
| Integration docs panel (`integration-docs.tsx`) | Shows `POST /stock-documents` from the generated OpenAPI | `system:integration:read` | — | planned |

Other screens keep their layout:
- The FG stock list and the outlet stock view show a negative balance as a number (BR19).
- The FG adjust and reject dialogs, and the outlet delete action, show the API message of a
  409 at an assigned outlet.

## Wireframes

### Card "Lokasi stok" on `/integration-client/$code`

```wireframe
Sidebar @sidebar | Integrasi API / POS Mandalika (lokal) @primary
Ringkasan client
API Key | + Buat key @primary
Tabel key @table
Lokasi stok | + Tambah outlet @primary
Info: "Stok outlet di daftar ini hanya berubah lewat dokumen dari client ini." @muted
Kode | Nama outlet | Ditambahkan oleh | Tanggal | Hapus @table
< 1 2 3 > @muted
Kosong: "Belum ada outlet. Client ini belum bisa mengirim dokumen stok." @muted
```

### Dialog "Tambah outlet"

```wireframe
Tambah outlet @primary
Outlet (combobox dengan pencarian kode atau nama; hanya outlet yang belum ditugaskan)
Batal @muted | Tambah @primary
```

The combobox reads `GET /api/app/integration-clients/stock-location-options`. It needs no
`outlet:read`. The server filters assigned and trashed outlets.

### Dialog "Hapus outlet"

```wireframe
Hapus outlet MKG dari client ini? @primary
"Setelah dihapus, import dan adjust stok FG dari ERP berlaku lagi di outlet ini. Riwayat tetap tersimpan." @muted
Batal @muted | Hapus @danger
```

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| "Lokasi stok" card | paged | 20 | – | 30 s | proposal; the user confirms it with the design approval |
| "Tambah outlet" combobox | search, first 20 results | 20 | – | 30 s | proposal; the user confirms it with the design approval |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `locPage` | pager of the "Lokasi stok" card | 1 |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Tambah outlet | `outlet_slug` | 409 `STOCK_LOCATION_ALREADY_ASSIGNED` → field; 404 → toast | planned |
| Hapus outlet | — | 409 `STOCK_LOCATION_NEGATIVE_BALANCE` → dialog message | planned |
| Client scopes | `scopes` (adds `integration:stock:write`) | existing | planned |

## States

- Loading: skeleton rows in the card, as in the API key table.
- Empty: the text in the wireframe.
- Error: the standard error state of the detail page.
- No permission: a user with only `system:integration:read` sees the table and no buttons.
