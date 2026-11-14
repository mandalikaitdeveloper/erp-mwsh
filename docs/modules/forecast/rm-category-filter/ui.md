# RM category filter — UI

Screen: `/forecast/rm`, Master RM and every Recommendation group. Floorplan: list report (unchanged, DS-F01).
List mode: paged (unchanged). Status: implemented. UIT: `docs/testing/forecast-rm-category-filter-fe-uit.md` (2026-11-14: 4 Pass; C-01 passed after the L163 fix).

- The filter row gets "Kategori RM", a multi-select after the search input. Options come from the RM category
  lookup with `take` 500 (the endpoint maximum), sorted by name. When `meta.total` is above 500, the popover shows
  "Hanya 500 kategori pertama yang tampil". Each option has a checkbox. The trigger shows "Semua kategori" or the count,
  for example "2 kategori".
- A change applies at once, writes `category_slugs` to the URL, sets the page to 1, and clears the row selection
  (`frontend-design/references/list-and-table.md:14`). The "Reset" action clears it with the other filters.
- The filter stays when the user switches between Master RM and a Recommendation group.
- CSV and print with scope "Semua", Bulk horizon, Bulk hide or show, and Bulk reset use the filtered rows.
- Loading options: the trigger shows "Memuat kategori…" and is disabled. A failed lookup shows
  "Kategori gagal dimuat" in the popover; the rest of the filter row still works.

```wireframe
[ Cari RM... ] [ Kategori RM: 2 kategori ▾ ] [ Semua Status ▾ ] [ Status WO ▾ ]   Reset
               ┌──────────────────────────┐
               │ [x] Botol                │
               │ [x] Kemasan              │
               │ [ ] Label                │
               │ [ ] Minyak wangi         │
               │            Hapus pilihan │
               └──────────────────────────┘
```
