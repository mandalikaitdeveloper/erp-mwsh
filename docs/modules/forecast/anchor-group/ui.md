# Forecast — Anchor groups — UI

Design rules: `docs/DESIGN.md`. UIT document: `docs/testing/forecast-anchor-group-fe-uit.md` .

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings?section=anchor` | New section "Grup Anchor" in Forecast Settings. The route guard stays `forecast:read` (`apps/web/src/app/(application)/forecast/settings.tsx:11`) | `forecast:read` | create, edit, delete (`forecast:rm:anchor-groups`); preview (`forecast:read`) | implemented |
| `/forecast/rm?group=TESTER` | New tab "Kertas Tester" in Recommendation, in both modes | `forecast:rm:read` | override (`forecast:rm:adjust`), Work Order (`forecast:rm:workorder-write`) | implemented |
| `/forecast/rm/settings` dialog | Horizon and open PO for `TESTER` | `forecast:rm:read` | save (`forecast:rm:horizon-settings`) | implemented |

## Wireframes

### Settings section "Grup Anchor"

```wireframe
Sidebar @sidebar | Pengaturan Forecast — Grup Anchor @primary
Cari grup | + Tambah Grup @primary
Grup | Anchor RM | Satuan | Konversi | Member | Status | Aksi @table
< 1 2 > @muted
```

### Group form dialog

```wireframe
Grup Anchor: Kertas Absorb 0.6MM @primary
Nama grup | Anchor RM (combobox)
Satuan anchor: lembar | Isi per pack: 100 | Konversi: [140] pack = [5000] KG | Minimum beli: [20] pack per tipe | % Safety: 25
Dihitung: 1 lembar = 0,3571 KG · 1 pack = 35,71 KG @muted
Member RM (FG pasangan) | Yield (pcs/lembar) | Aksi @table
+ Tambah member @muted
Batal @muted | Simpan @primary
```

The preview is a separate action on a saved group ("Lihat preview"), because it reads saved
values only.

### Preview dialog

```wireframe
Preview Kertas Absorb 0.6MM — Okt 2026 @primary
Member | Demand FG (pcs) | Kebutuhan RM (pcs) | Lembar @table
Total anchor: 2.197,27 lembar · 21,97 pack · 784,74 KG @muted
Tutup @muted
```

### Recommendation tab "Kertas Tester"

```wireframe
Sidebar @sidebar | Rekomendasi — FFO | FP Import | FP Local | Kertas Tester @primary
Cari | Status | Horizon | Visibilitas
Grup | Peran | RM | Kebutuhan | Yield (pcs/unit) | Lembar | Pack | Stok FG pasangan | Stok RM | Open PO | Coverage (bln) | Rekomendasi @table
< 1 2 3 > @muted
```

The list is flat, one row per RM. Every anchor row comes first, then the members by group and
barcode, on the server ([flow](flow.md#scope-grouping-and-list-order), README BR15). Anchor rows
show sheets and packs next to the stock unit. The columns Grup, Peran, Yield (pcs/unit), Lembar, Pack, Stok FG
pasangan, and Coverage show only in the `TESTER` tab. "Yield (pcs/unit)" shows the member yield of the group on a member row and "—" on an anchor row; it is not in the Planning tab or the CSV export. "Stok FG pasangan" shows "pcs" on a member row and "lembar" on an anchor row.
"Minimum beli" uses the RM unit (`uom`, for example KG). The stock caption of a member row is "Stok FG"; other rows keep "Stok fisik". The Stok RM column of a member shows the
paired FG stock × multiplier only; the member RM stock is not counted (README BR8). An anchor with an override shows the badge "Anchor di-override". The override dialog of an
anchor states: "Override hanya mengubah anchor; member tidak berubah".

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Grup Anchor list | paged | 20 | – | 30 s | 2026-10-21, default accepted by user |
| Recommendation "Kertas Tester" | paged (same as other tabs) | existing | – | existing | 2026-10-21, default accepted by user |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `section=anchor` | settings sidebar | `global` |
| `search` | search input | empty |
| `group=TESTER` | Recommendation tab | `FFO` |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| anchor group | `name`, `anchor_rm_slug`, `anchor_unit_label`, `units_per_pack`, `reference_packs`, `reference_stock_quantity`, `minimum_order_packs`, `safety_percentage`, `members[]` (`rm_slug`, `yield_per_anchor_unit`) | 409 → member row or anchor field; 422 → fields | implemented |

## States

Standard loading, empty, error, and no-permission states (`docs/DESIGN.md`). Empty Grup Anchor
list: "Belum ada grup anchor". A group whose configuration broke after save (README BR6a), or that lost its anchor item or its last member item to an RM soft delete (README BR18), shows the status "Tidak valid" in the
Grup Anchor list, with the reasons in a popover. Its RM then appear in their supplier tab, so the
Recommendation tab shows no badge for them.
