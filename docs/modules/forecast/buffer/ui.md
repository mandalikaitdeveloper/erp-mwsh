# Forecast — RM forecast buffer — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/settings/` and
`apps/web/src/features/forecast/rm/`. UIT document: `docs/testing/forecast-buffer-fe-uit.md`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings?section=buffer` (`app/(application)/forecast/settings.tsx`) | Section "Buffer RM": buffer list | `forecast:read` (route guard) | create, edit, switch, delete (`forecast:rm:buffer`) | planned |
| `/forecast/rm` (all group tabs and Master RM) | Buffer badge per RM row, buffer line in the month detail, quick edit | `forecast:rm:read` | quick create, edit, switch, delete (`forecast:rm:buffer`) | planned |

## Wireframes

### Settings section "Buffer RM"

```wireframe
Sidebar @sidebar | Pengaturan Forecast @primary
Panel Pengaturan: Global & Engine | FG Grouping | Growth Bulanan | Grup Anchor | Buffer RM @primary | Audit History
Cari material | Status: Semua/Aktif/Non-aktif | + Tambah Buffer @primary
Table @table: Material (nama + barcode) | Buffer % | Status (switch) | Diperbarui | Aksi (edit, hapus)
< 1 2 3 > @muted
```

### Buffer dialog (create and edit)

```wireframe
Dialog: Tambah Buffer Forecast RM
Material (combobox, disabled on edit)
Buffer (%) [ 10,00 ]
Aktif [switch]
Batal | Simpan @primary
```

### Forecast RM row and month detail

```wireframe
Table @table: Material | ... | Badge "Buffer +10%" @primary (muted "Buffer 10% (non-aktif)", or "Tidak berlaku (grup anchor)")
Month cell popover: Forecast 1.200 | Buffer 10% = 100 | Total 1.300
Row action menu: Atur buffer (opens Buffer dialog with the RM fixed)
```

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Buffer RM list | paged (ASSUMPTION) | 20 | – | 30 s | pending user, 2026-11-03 |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `section` | settings sidebar | `global` |
| `buffer_search` | search input | empty |
| `buffer_status` | select (Semua, Aktif, Non-aktif) | Semua |
| `buffer_page` | pagination | 1 |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Buffer create | `rm_slug`, `percentage`, `is_active` | 409 → `rm_slug`, 404 → `rm_slug`, 422 → fields | planned |
| Buffer edit (settings and quick edit) | `percentage`, `is_active` | 404 → toast, 422 → fields | planned |
| Switch in the table | `is_active` only (PATCH) | error → toast, switch reverts | planned |
| Delete | ConfirmDialog "Hapus buffer forecast <material>?" | 404 → toast | planned |

After each mutation, invalidate the buffer list and the Forecast RM queries (list and detail).

## States

Standard loading, empty ("Belum ada buffer forecast RM"), error, and no-permission states
(`docs/DESIGN.md`). Without `forecast:rm:buffer` the create, edit, switch, and delete controls
are hidden; the badge and the month detail stay visible.
