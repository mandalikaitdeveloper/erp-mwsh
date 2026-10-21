# Forecast — Anchor groups — UI

Design rules: `docs/DESIGN.md`. UIT document: `docs/testing/forecast-anchor-group-fe-uit.md` (planned).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings?section=anchor` | New section "Grup Anchor" in Forecast Settings | `forecast:rm:read` or `forecast:read` | create, edit, delete (`forecast:rm:anchor-groups`) | planned |
| `/forecast/rm?group=TESTER` | New tab "Kertas Tester" in Recommendation | `forecast:rm:read` | override (`forecast:rm:adjust`), Work Order (`forecast:rm:workorder-write`) | planned |
| `/forecast/rm/settings` dialog | Horizon and open PO for `TESTER` | `forecast:rm:read` | save (`forecast:rm:horizon-settings`) | planned |

## Wireframes

### Settings section "Grup Anchor"

```wireframe
Sidebar @sidebar | Pengaturan Forecast — Grup Anchor @primary
Cari grup | + Tambah Grup @primary
Grup | Anchor RM | Satuan | Konversi | Member | Aksi @table
< 1 2 > @muted
```

### Group form dialog

```wireframe
Grup Anchor: Kertas Absorb 0.6MM @primary
Nama grup | Anchor RM (combobox)
Satuan anchor: lembar | Isi per pack: 100 | Stok per lembar: 5000 / 14000 KG
Member FG | Yield (pcs/lembar) | Sumber demand | Ikat/toko/minggu | Pcs/ikat | Toko | Minggu/bulan @table
+ Tambah member @muted
Preview bulan ini: 2.197 lembar · 22 pack · 784,7 KG @muted
Batal @muted | Simpan @primary
```

### Recommendation tab "Kertas Tester"

```wireframe
Sidebar @sidebar | Rekomendasi — FFO | FP Import | FP Local | Kertas Tester @primary
Cari | Status | Horizon | Visibilitas
RM | Peran | Kebutuhan | Lembar | Pack | Stok FG pasangan | Stok RM | Open PO | Coverage (bln) | Rekomendasi @table
< 1 2 3 > @muted
```

Anchor rows show sheets and packs next to the stock unit. Member rows are indented under their
anchor. The override dialog states the cascade: "Override anchor dibagi ke member sesuai porsi".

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
| anchor group | `name`, `anchor_rm_slug`, `anchor_unit_label`, `units_per_pack`, `stock_per_anchor_unit`, `members[]` (`fg_slug`, `yield_per_anchor_unit`, `demand_mode`, usage fields) | 409 → member row or anchor field; 422 → fields | planned |

Usage fields show only when `demand_mode = OUTLET_USAGE`.

## States

Standard loading, empty, error, and no-permission states (`docs/DESIGN.md`). Empty Grup Anchor
list: "Belum ada grup anchor". A tab row whose member FG has no paired RM shows the warning badge
"RM pasangan belum di-link".
