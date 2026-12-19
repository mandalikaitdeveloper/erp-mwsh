> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Prodev — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/prodev/`. Routes:
`apps/web/src/app/(application)/prodev/`. UIT document: `docs/testing/prodev-fe-uit.md`.
Endpoints: [api.md](api.md). Rules: [README.md](README.md#business-rules).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/prodev` (`app/(application)/prodev/index.tsx`) | Projection list | `prodev:read` | "Tambah Proyeksi" (`prodev:manage`) | implemented |
| `/prodev/$id` (`app/(application)/prodev/$id.tsx`) | Projection detail with tabs: Ringkasan, Penjualan, BOM, Forecast FG, Rekomendasi RM | `prodev:read` | edit (opens the Projection modal; "Edit BOM" opens it at step 3), delete, run, adjust, corrections, save and discard draft Work Orders (`prodev:manage`); "Selesai Proyeksi" (`prodev:finish`) | implemented |
| PO Candidate panel (existing, `apps/web/src/features/purchase/po/candidates/`) | Bucket label per Work Order source; rows keyed by `work_order_id`; no correction control on a Prodev bucket | existing | existing | implemented |
| Sidebar | New group "Prodev" after PPIC with the item "Proyeksi New Launching" (DS-L06, user decision 2026-11-05); hidden without `prodev:read`; menu search keywords "prodev", "r&d", "new launching", "proyeksi", "produk baru" | `prodev:read` | — | implemented |
| RBAC role editor (existing, `apps/web/src/features/rbac/`) | Scope "Prodev" with `prodev:read`, `prodev:manage`, `prodev:finish` (AC20) | existing | existing | implemented |
| Forecast RM Recommendation (existing, `apps/web/src/features/forecast/rm/`) | Column "Cadangan Prodev", shown only when a row has a value above 0 (BR8) | existing | existing | implemented |
| PO detail and draft line (existing, `apps/web/src/features/purchase/po/`) | Note "Termasuk Prodev: <Projection>" on a line with a Prodev allocation, read from `GET .../po/prodev-sources?po_item_slugs=`, one call per page of lines (BR11) | existing | existing | implemented |

## Wireframes

### List `/prodev`

```wireframe
Sidebar @sidebar | Proyeksi New Launching @primary
Search grup | Status: Semua / Open / Selesai | + Tambah Proyeksi @primary
Table @table: Grup | Referensi | Launch | Horizon | Jumlah FG | Status | Diubah
< 1 2 3 > @muted
```

### Projection modal (create and edit), 4 steps

One modal with a stepper (`components/ui/stepper.tsx`, new). "Lanjut" is active only when the
step is valid. "Kembali" keeps the values. Nothing is saved before "Simpan" on step 4; one request
saves all steps. Closing a changed modal asks `ConfirmDialog` "Perubahan belum disimpan.". Edit opens
the same modal with the saved values; "Edit BOM" opens it at step 3.

Change 2026-11-06 (BR1, BR23–BR25): step 1 picks the group mode; step 2 creates new FG from the
reference instead of a pick of existing FG. Status of the two wireframes below: implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)).

```wireframe
Dialog "Proyeksi New Launching" | Stepper: 1 Grup & Referensi > 2 FG Baru > 3 BOM > 4 Periode
[Step 1] Grup [radio: Buat grup baru | Pakai grup New Launching yang sudah ada]
  Buat grup baru: Nama grup baru [input] | Singkatan kode [input, mis. MAG] | Gender [select, default dari referensi]
  Pakai grup: Grup New Launching [combobox: adoptable groups, "MAGNETISM · 3 FG"] | Singkatan kode [input, default dari kode FG grup] | Gender FG baru [select]
Grup referensi [combobox: ACTIVE / FAVOURITE groups]
Table @table (read-only): Kode | FG referensi | Role | Status | Penjualan 6 bln
Batal | Lanjut @primary
```

```wireframe
Dialog "Proyeksi New Launching" | Stepper: 1 Grup & Referensi > 2 FG Baru > 3 BOM > 4 Periode
[Step 2] Table @table: FG referensi [kode + nama] | Role | FG baru | Ikut
  Row new FG: FG baru = Kode [input, default PW110E-MAG] + "Baru · <nama grup> · 110 ml" @muted | Ikut [checkbox, on]
  Row adopted FG: FG baru = "PU120E-MAG · MAGNETISM" [read-only, badge Grup lama] | Ikut [on, disabled]
  Row adopted FG without a matching role: FG referensi = [select reference member, empty, required] | FG baru = "A10M-MAG · MAGNETISM" [read-only, badge Grup lama] | Ikut [on, disabled]
  Row of a saved member (edit): FG baru = its code [read-only] | Ikut [checkbox; off removes it; a created FG is soft deleted]
+ Tambah FG baru (Kode [input] | FG referensi [select])
Count above the table: "n/20 FG" (adopted rows + new-FG rows that are on, BR25)
New-FG rows start on in reference order while slots remain; the rest start off. At 20, an off row cannot be turned on, and "Tambah FG baru" is disabled, with "Maksimal 20 FG per Proyeksi."
Validation: unique code per request; code taken → message on the row (400)
Kembali | Lanjut @primary
```

```wireframe
Dialog "Proyeksi New Launching" | Stepper: 1 Grup & Referensi > 2 FG Baru > 3 BOM > 4 Periode
[Step 3] Tabs per member, adopted FG included (BR15): FG A | FG B | FG C @muted
Info (only after a copy): "BOM disalin dari <FG referensi>. Periksa dan ubah bila berbeda."
Table @table: RM [combobox, Prodev RM lookup] | Qty | Hitung per ukuran [checkbox] | Hapus
+ Tambah RM | Salin ulang dari referensi (ConfirmDialog when the BOM is not empty)
Kembali | Lanjut @primary
```

```wireframe
Dialog "Proyeksi New Launching" | Stepper: 1 Grup & Referensi > 2 FG Baru > 3 BOM > 4 Periode
[Step 4] Bulan launch [month picker] | Horizon (bulan) [1–12] | "Rencana: Feb 2027 – Apr 2027"
Ringkasan: Grup, jumlah FG, referensi, jumlah baris BOM per FG
Kembali | Simpan @primary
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
| Projection modal (4 steps) | step 1: group name, reference group; step 2: one row per reference member with its new FG (auto-filled) or skipped, plus added FG with a manual reference; step 3: BOM items per member (RM, quantity, "Hitung per ukuran"); step 4: launch month and year, horizon; `version` (edit) | 400 (member or reference not allowed) → message on the step that holds the FG; 409 → form message; 422 → field on its step, and the modal opens that step | implemented |
| Projection modal, change 2026-11-06 | step 1: group mode (new: name, abbreviation, gender; adopt: adoptable group, abbreviation, gender), reference group; step 2: per row an adopted FG, or a new FG code (default from BR24), skip for new-FG rows, "Tambah FG baru" with code and reference; step 3: a BOM tab per member, adopted FG included (BR15); step 4 unchanged. The code suggestion runs again when the abbreviation changes, except for a code the user edited | 400 code taken or duplicate code → message on the row in step 2 (from the `details` path); 409 adopted group used → step 1 message; other mapping as above | implemented ([2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)) |
| Forecast adjust | member, month, year, final forecast, `version` | 409 → toast and reload; 422 → field | implemented |
| Recommendation corrections (bulk) | rows of RM, target quantity or clear, reason, `version` (at most 100) | 409 → toast and reload; 422 → row | implemented |
| Discard draft Work Orders | `ConfirmDialog`: "Draft WO yang dipilih akan dihapus."; rows of `work_order_id` and `expected_version` | 409 → toast and reload | implemented |
| Draft Work Orders (bulk) | Periode WO, rows of RM and quantity with `expected_work_order_id` and `expected_version`, one `idempotency_key` per dialog open | 409 → toast and reload; 422 → row | implemented |
| Finish confirm | `ConfirmDialog`: "FG akan berstatus ACTIVE dan masuk forecast reguler." | 409 → toast | implemented |

## States

- Empty list: "Belum ada Proyeksi" with "Tambah Proyeksi" for `prodev:manage`.
- Step 1, adoption mode without an adoptable group: "Belum ada grup New Launching yang bisa dipakai."
- Detail Ringkasan: a member that Prodev created shows a badge "Dibuat Prodev"; an adopted group
  shows "Grup lama" next to its name (implemented, [2026-11-06-prodev-fg-from-reference](../../plans/2026-11-06-prodev-fg-from-reference.md)).
- Forecast FG tab before the first run: "Forecast belum dijalankan" and the run button.
- Rekomendasi RM without a BOM line: row message "FG belum punya BOM", with "Edit BOM" (opens the
  modal at step 3) only for `prodev:manage`; read-only text otherwise.
- A `FINISHED` Projection: every edit action is hidden; a badge "Selesai".
- Loading, error, and no-permission states follow `docs/DESIGN.md`.
