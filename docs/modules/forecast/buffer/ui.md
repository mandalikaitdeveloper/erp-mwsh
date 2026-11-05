# Forecast — RM forecast buffer — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/settings/` and
`apps/web/src/features/forecast/rm/`. UIT document: `docs/testing/forecast-buffer-fe-uit.md`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings?section=buffer` (`app/(application)/forecast/settings.tsx`) | Section "Buffer RM": buffer list, shown only while FG Forecast is inactive | `forecast:read` (route guard) | create, edit, activate, deactivate, delete (`forecast:rm:buffer`) | implemented |
| `/forecast/rm` (Master RM and every group tab) | Chip with the active buffer in the page header | `forecast:rm:read` | pick the active buffer or "Tanpa buffer" (`forecast:rm:buffer`); no create, edit, or delete here | implemented |

## Wireframes

### Settings section "Buffer RM"

```wireframe
Sidebar @sidebar | Pengaturan Forecast @primary
Panel Pengaturan: Global & Engine | FG Grouping | Growth Bulanan | Grup Anchor | Buffer RM @primary | Audit History
Cari nama | Status: Semua/Aktif/Non-aktif | + Tambah Buffer @primary
Table @table: Nama | Buffer % | Aktif (switch) | Diperbarui | Aksi (edit, hapus)
< 1 2 3 > @muted
```

The sidebar shows "Buffer RM" only while FG Forecast is inactive (`fg_forecast_active = false`
from the global settings query). With FG Forecast active, the section is hidden and
`?section=buffer` opens Global & Engine ([apply.md](apply.md) AA12). Status: implemented.

### Buffer dialog (create and edit)

```wireframe
Dialog: Tambah Buffer Forecast RM
Nama [ Lebaran ]
Buffer (%) [ 25,00 ]
Aktifkan [switch]  "Buffer aktif lain akan dinonaktifkan." @muted
Batal | Simpan @primary
```

### Forecast RM page chip

```wireframe
Header: Rekomendasi FFO | ... | Chip "Buffer aktif: Normal 10%" @primary (or "Tanpa buffer" @muted)
Chip click → Dialog: Buffer Forecast RM
  Radio list: (•) Normal 10% | ( ) Lebaran 25% | ( ) Low season 5% | ( ) Tanpa buffer
  Link "Kelola buffer" → /forecast/settings?section=buffer (inside <Can perm={PERMISSIONS.forecast.read}>: the settings route guard needs forecast:read)
  Batal | Simpan @primary
```

Without `forecast:rm:buffer` the chip is read-only (no dialog). The chip reads `GET /buffers/active`. The dialog reads `GET /buffers` with `take: 100` (the BR6 cap), so every buffer is a choice.
The chip shows only while FG Forecast is inactive (`fg_forecast_active = false` from the global settings query); with FG Forecast active it is hidden ([apply.md](apply.md) AA12). Status: implemented.

### Forecast RM month cell (apply.md AA11)

```wireframe
Cell: 1.300 ↑ with marker "B +10%" @primary (only when buffer_quantity > 0)
Popover: Forecast 1.200 + Buffer 10% (100) = 1.300
```

The cell value is `final_forecast` from the API (already buffered). The marker and popover read
`buffer_percentage` and `buffer_quantity`; the frontend computes nothing. The existing
additional-ratio marker stays. Status: implemented.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Buffer RM list | paged | 20 | – | 30 s | 2026-11-03, user ("1 Buffer RM untuk semua"; at most 100 rows) |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `section` | settings sidebar | `global` |
| `search` | search input (`useDebouncedUrlInput`) | empty |
| `is_active` | select (Semua → absent, Aktif → `true`, Non-aktif → `false`) | absent |
| `page`, `take` | pagination | 1, 20 |

The fields come from the shared buffer query schema. `ForecastSettingsSearchSchema`
(`apps/web/src/features/forecast/settings/use.settings.ts:70-103`) adds `is_active` and adds
`"buffer"` to the section values; `search`, `page`, and `take` reuse the shared fields the
other sections already use. A filter change resets `page` to 1.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Buffer create and edit | `name`, `percentage`, `is_active` | 409 → `name` (duplicate) or toast (activation race, cap), 422 → fields | implemented |
| Switch in the table | `is_active` only (PATCH) | error → toast, switch reverts | implemented |
| Chip dialog | pick one buffer (PATCH `is_active: true`) or "Tanpa buffer" (PATCH the active one `is_active: false`) | 409 → toast and refetch | implemented |
| Delete | ConfirmDialog "Hapus buffer <nama>?"; for the active one add "Tidak ada buffer aktif setelah ini." | 404 → toast | implemented |

After each mutation, invalidate the buffer list and the active buffer query.

## States

Standard loading, empty ("Belum ada buffer forecast RM"), error, and no-permission states
(`docs/DESIGN.md`). Without `forecast:rm:buffer` the create, edit, switch, and delete controls
are hidden.
