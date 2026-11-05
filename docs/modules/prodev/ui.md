# Prodev — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/prodev/`. Routes:
`apps/web/src/app/(application)/prodev/`. UIT document: `docs/testing/prodev-fe-uit.md`.
Endpoints: [api.md](api.md). Rules: [README.md](README.md#business-rules).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/prodev` (`app/(application)/prodev/index.tsx`) | Projection list | `prodev:read` | "Tambah Proyeksi" (`prodev:manage`) | planned |
| `/prodev/$id` (`app/(application)/prodev/$id.tsx`) | Projection detail with tabs: Ringkasan, Penjualan, BOM, Forecast FG, Rekomendasi RM | `prodev:read` | edit, delete, run, adjust, corrections, save and discard draft Work Orders (`prodev:manage`); "Edit BOM" link (`forecast:recipe:write`); "Selesai Proyeksi" (`prodev:finish`) | planned |
| PO Candidate panel (existing, `apps/web/src/features/purchase/po/candidates/`) | Bucket label per Work Order source | existing | existing | planned |
| Sidebar | Item "Proyeksi New Launching" in the existing PPIC group (DS-L06) | `prodev:read` | — | planned |
| Recipe (existing, `/forecast/recipe`) | Search param `edit=<fg_slug>` opens the editor dialog for that FG, `NEW_LAUNCHING` included (BR15) | `forecast:recipe:read` | edit (`forecast:recipe:write`) | planned |
| Forecast RM Recommendation (existing, `apps/web/src/features/forecast/rm/`) | Column "Cadangan Prodev", shown only when a row has a value above 0 (BR8) | existing | existing | planned |
| PO detail and draft line (existing, `apps/web/src/features/purchase/po/`) | Note "Termasuk Prodev: <Projection>" on a line with a Prodev allocation (BR11) | existing | existing | planned |

## Wireframes

### List `/prodev`

```wireframe
Sidebar @sidebar | Proyeksi New Launching @primary
Search grup | Status: Semua / Open / Selesai | + Tambah Proyeksi @primary
Table @table: Grup | Referensi | Launch | Horizon | Jumlah FG | Status | Diubah
< 1 2 3 > @muted
```

### Projection dialog (create and edit)

```wireframe
Dialog "Proyeksi New Launching"
Nama grup [input]
Anggota FG (NEW_LAUNCHING) [multi-select] | Role per FG [select: Main Bottle / Vial / Atomizer / Single]
Grup referensi [combobox]
Table @table: FG baru | Role | FG referensi [select, default = same role]
Bulan launch [month picker] | Horizon (bulan) [1–12]
Batal | Simpan @primary
```

### Detail `/prodev/$id`

```wireframe
Sidebar @sidebar | <Nama grup> · Status badge | Edit | Hapus @destructive | Selesai Proyeksi @primary
Tabs: Ringkasan | Penjualan | BOM | Forecast FG | Rekomendasi RM
[Forecast FG] Run Forecast @primary | Table @table: FG | Role | M1 … Mn (base / final, edit) | Safety | Need
[Rekomendasi RM] Search RM | Bulk koreksi | Periode WO [month] | Buat Draft WO @primary
Table @table: RM | Kebutuhan Proyeksi | Safety | Target (koreksi) | Sudah dipesan (WO approved) | Rekomendasi | WO Prodev (status) | Buang draft
< 1 2 3 > @muted
```

### PO Candidate bucket (change)

```wireframe
Bucket row: Periode | WO qty | Sumber: [General] or [Prodev · <Nama grup> · FG A, FG B] or [Prodev (selesai) · <Nama grup>] @muted | Status WO | Approve
```

The source label shows only when the RM has a Prodev bucket (BR11, BR16).

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Projection list | paged | 20 | – | 30 s | 2026-11-05, user |
| Rekomendasi RM tab | paged | 20 | – | 30 s | 2026-11-05, user |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `search` | search input | empty |
| `status` | select | all |
| `page`, `take` | pagination | 1, 20 |
| `tab` (detail) | tabs | `ringkasan` |
| `month`, `year` (detail, Rekomendasi RM) | "Periode WO" month picker for new draft Work Orders | current month |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Projection create and edit | group name, members with role, reference group, member reference, launch month and year, horizon, `version` (edit) | 400 (member or reference not allowed) → form message naming the FG; 409 → form message; 422 → fields | planned |
| Forecast adjust | member, month, year, final forecast, `version` | 409 → toast and reload; 422 → field | planned |
| Recommendation corrections (bulk) | rows of RM, target quantity or clear, reason, `version` (at most 100) | 409 → toast and reload; 422 → row | planned |
| Discard draft Work Orders | `ConfirmDialog`: "Draft WO yang dipilih akan dihapus."; rows of `work_order_id` and `expected_version` | 409 → toast and reload | planned |
| Draft Work Orders (bulk) | Periode WO, rows of RM and quantity with `expected_work_order_id` and `expected_version`, one `idempotency_key` per dialog open | 409 → toast and reload; 422 → row | planned |
| Finish confirm | `ConfirmDialog`: "FG akan berstatus ACTIVE dan masuk forecast reguler." | 409 → toast | planned |

## States

- Empty list: "Belum ada Proyeksi" with "Tambah Proyeksi" for `prodev:manage`.
- Forecast FG tab before the first run: "Forecast belum dijalankan" and the run button.
- Rekomendasi RM without a BOM line: row message "FG belum punya BOM", with the "Edit BOM" link
  (`/forecast/recipe?edit=<fg_slug>`) only for `forecast:recipe:write`; read-only text otherwise.
- A `FINISHED` Projection: every edit action is hidden; a badge "Selesai".
- Loading, error, and no-permission states follow `docs/DESIGN.md`.
