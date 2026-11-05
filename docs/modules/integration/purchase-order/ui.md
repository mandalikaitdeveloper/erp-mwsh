# Integration — Purchase orders — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/integration-client/`.
Routes: `apps/web/src/app/(application)/integration-client/`. UIT document:
`docs/testing/integration-purchase-order-fe-uit.md` (planned, [plan](../../../plans/2026-11-05-integration-purchase-order.md)).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| Client dialog "Tambah Client" / "Ubah Client" (`integration-client-form-dialog.tsx`) | Three new check boxes, one per PO category. They come from the scope registry and their labels. | `system:integration:read` | save (`system:integration:manage`) | planned |
| Integration docs panel (`integration-docs.tsx`, parser `integration-docs.openapi.ts`) | Shows the PO list and PO detail endpoints. The parser accepts a `GET` whose 200 `data` is one object. The heading of a PO endpoint shows the three PO scope labels. It shows "Client ini belum punya izin" only when the client holds none of them. | `system:integration:read` | — | planned |

No new route and no new screen. The client list (`table/columns.tsx:38`) and the client detail
(`integration-client-detail.tsx:72`) show the new labels through the same label record.

## Scope labels

| Scope | Label | Description |
|---|---|---|
| `integration:purchase-order:fragrance:read` | Purchase order fragrance (baca) | Baca PO fragrance yang terbuka beserta baris RM dan qty sisa |
| `integration:purchase-order:import:read` | Purchase order import (baca) | Baca PO import yang terbuka beserta baris RM dan qty sisa |
| `integration:purchase-order:local:read` | Purchase order local (baca) | Baca PO local yang terbuka beserta baris RM dan qty sisa |

Contract v1 Q1 proposed one label, "Purchase order (baca)". Three scopes need three labels; the
category names match the Purchase Order menu (Fragrance, Import, Local).

## Wireframes

### Dialog "Ubah Client"

```wireframe
Ubah Client @primary
Kode | Nama
Domain (label)
Deskripsi
Scope
[ ] Katalog (baca) — Baca katalog finished goods dan outlet
[ ] Stok outlet (baca) — Baca stok finished goods saat ini per outlet
[ ] Dokumen stok (tulis) — Kirim dokumen stok FG dari POS
[x] Purchase order fragrance (baca) — Baca PO fragrance yang terbuka beserta baris RM dan qty sisa
[x] Purchase order import (baca) — Baca PO import yang terbuka beserta baris RM dan qty sisa
[x] Purchase order local (baca) — Baca PO local yang terbuka beserta baris RM dan qty sisa
Batal @muted | Simpan @primary
```

### Docs panel, purchase order section

```wireframe
GET @success | /purchase-orders | Purchase order fragrance (baca) | Purchase order import (baca) | Purchase order local (baca)
Daftar PO terbuka (ORDERED, PARTIALLY_RECEIVED) dari kategori yang dicentang
Param: take, cursor
GET @success | /purchase-orders/{po_number} | Purchase order fragrance (baca) | Purchase order import (baca) | Purchase order local (baca)
Satu PO menurut nomor PO, termasuk RECEIVED dan CANCELLED
Param: po_number
```

## States

The panel keeps its standard loading and error states. A client without any PO scope sees the
warning pill "Client ini belum punya izin" on both PO endpoints, as for other scopes today.
