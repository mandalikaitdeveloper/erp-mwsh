# Integration — Purchase orders — UI

> **Removed** (item slice S4-1, BR19): the API key form no longer shows the purchase order scopes. See [PO and QC on items](../../purchase/po-qc-items/README.md). This file stays as history.

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/integration-client/`.
Routes: `apps/web/src/app/(application)/integration-client/`. UIT document:
[`docs/testing/integration-purchase-order-fe-uit.md`](../../../testing/integration-purchase-order-fe-uit.md) (8 Pass, 3 Not run, 2026-11-06).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| Client dialog "Tambah Client" / "Ubah Client" (`integration-client-form-dialog.tsx`) | One "Purchase order (baca)" group check box. While it is ticked, three sub check boxes show: Fragrance, Import, Local. The other scopes stay flat check boxes. | `system:integration:read` | save (`system:integration:manage`) | implemented |
| Integration docs panel (`integration-docs.tsx`, parser `integration-docs.openapi.ts`) | Shows the PO list and PO detail endpoints. The parser accepts a `GET` whose 200 `data` is one object. The heading of a PO endpoint shows the three PO scope labels. It shows "Client ini belum punya izin" only when the client holds none of them. | `system:integration:read` | — | implemented |

No new route and no new screen. The client list (`table/columns.tsx:38`) and the client detail
(`integration-client-detail.tsx:72`) show the new labels through the same label record.

## Scope labels

| Scope | Label (pills, `INTEGRATION_SCOPE_LABELS`) | Sub check box in the group (`PURCHASE_ORDER_CATEGORY_LABELS`) |
|---|---|---|
| `integration:purchase-order:fragrance:read` | Purchase order fragrance (baca) | Fragrance |
| `integration:purchase-order:import:read` | Purchase order import (baca) | Import |
| `integration:purchase-order:local:read` | Purchase order local (baca) | Local |

Group check box: label "Purchase order (baca)", description "Baca PO terbuka beserta baris RM dan
qty sisa, per jenis PO". Contract v1 Q1 proposed the label "Purchase order (baca)"; it is now the
group label. The sub labels match the Purchase Order menu (Fragrance, Import, Local).

## Forms

| Form | Rule | Error text | Status |
|---|---|---|---|
| Client dialog, PO group | Ticking the group ticks all three categories. More than one category may stay ticked. | — | implemented |
| Client dialog, PO group | The group is ticked and no category is ticked → Simpan is refused and nothing is sent ([README.md#business-rules](README.md#business-rules) BR11). | "Pilih minimal 1 jenis PO" under the group | implemented |
| Client dialog, PO group | Unticking the group removes the three PO scopes from the form value. | — | implemented |
| Client dialog, edit | The group opens ticked when the client holds any PO scope, with exactly those categories ticked. | — | implemented |
| Client dialog, all scopes | The existing rule stays: at least one scope of any kind. | "Pilih minimal 1 scope" (existing) | implemented |

## Wireframes

### Dialog "Ubah Client"

```wireframe
Ubah Client @primary
Kode | Nama | Domain (label) | Deskripsi
Scope
[ ] Katalog (baca) | [ ] Stok outlet (baca) | [ ] Dokumen stok (tulis)
[x] Purchase order (baca) — Baca PO terbuka beserta baris RM dan qty sisa, per jenis PO
[x] Fragrance | [ ] Import | [x] Local
Batal @muted | Simpan @primary
```

### Dialog "Ubah Client", empty PO group

```wireframe
Scope
[x] Purchase order (baca) — Baca PO terbuka beserta baris RM dan qty sisa, per jenis PO
[ ] Fragrance | [ ] Import | [ ] Local
Pilih minimal 1 jenis PO
Batal @muted | Simpan @primary
```

### Docs panel, purchase order section

```wireframe
GET | /purchase-orders | Purchase order fragrance (baca) | Purchase order import (baca) | Purchase order local (baca)
Daftar PO terbuka (ORDERED, PARTIALLY_RECEIVED) dari kategori yang dicentang
Param: take, cursor
GET | /purchase-orders/{po_number} | Purchase order fragrance (baca) | Purchase order import (baca) | Purchase order local (baca)
Satu PO menurut nomor PO, termasuk RECEIVED dan CANCELLED
Param: po_number
```

## States

The panel keeps its standard loading and error states. A client without any PO scope sees the
warning pill "Client ini belum punya izin" on both PO endpoints, as for other scopes today.
