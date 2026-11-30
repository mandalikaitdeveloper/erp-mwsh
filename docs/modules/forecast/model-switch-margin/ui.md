# Forecast Model Switch Margin — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/` (settings and rm).
Routes: `apps/web/src/app/(application)/forecast/settings.tsx` and `forecast/rm.tsx`.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-forecast-model-switch-margin.md`.

The change adds one input to an existing settings form and one read-only dialog to an
existing list. It adds no route.

## Screen flow

```mermaid
flowchart LR
  settings["/forecast/settings · Engine Forecast · Auto"] -->|"Simpan Pengaturan"| settings
  settings -->|"Riwayat (existing)"| cfghist["/forecast/settings · Riwayat Pengaturan"]
  rm["/forecast/rm · Master RM (FG Forecast tidak aktif)"] -->|"Riwayat Model (baris)"| history{{"Dialog Riwayat Model"}}
  history -->|"Tutup"| rm
```

Entry points: the Forecast admin enters at `/forecast/settings`. The planner enters at
`/forecast/rm`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/settings` (`app/(application)/forecast/settings.tsx`) | Forecast Settings; the Auto card gets the margin input; Riwayat Pengaturan shows margin changes | `forecast:read` | save settings (`forecast:settings`) | implemented |
| `/forecast/rm` (`app/(application)/forecast/rm.tsx`) | Forecast RM, Master RM view; each row gets "Riwayat Model" | `forecast:rm:read` | open the model history (`forecast:rm:read`) | implemented |

## Elements

### Forecast Settings — Auto card `/forecast/settings`

Floorplan: object page (existing global settings form). The change adds one field to the Auto
card of "Engine Forecast" and changes one help text. Both fields show only while FG Forecast is
inactive, as the threshold does today (`engine-settings-section.tsx:292`). The form keeps its
one primary action "Simpan Pengaturan".

```wireframe
Engine Forecast @muted
[Model] [Percentage]
Auto · Metrik aktif: MAPE @muted
Batas Ambang MAPE (%) | Margin Ganti Model (poin %)
Help: pengaman dan margin @muted
Simpan Pengaturan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Batas Ambang MAPE (%) | `auto_mape_threshold` (empty = "Tanpa batas") | save → `PUT /api/app/forecast/settings` | `forecast:settings` | AC4, AC5 |
| Help text under the threshold | – | – | – | AC4 |
| Margin Ganti Model (poin %) | `auto_switch_margin` (0–100, 2 decimals; the form starts from the stored value and always sends it) | save → `PUT /api/app/forecast/settings` | `forecast:settings` | AC8, AC15, AC25 |
| Help text under the margin | – | – | – | AC1, AC3 |
| Simpan Pengaturan (existing) | – | `PUT /api/app/forecast/settings` | `forecast:settings` | AC15 |

UI text (DS-W):

- Threshold help: "Forecast RM Auto: model periode lalu langsung diganti bila MAPE-nya di atas ambang. Kosongkan untuk mematikan."
- Margin help: "Forecast RM Auto: model periode lalu tetap dipakai, kecuali model terbaik lebih akurat lebih dari margin ini. Isi 0 untuk mematikan."
- Field error from a 422 on `auto_switch_margin`: "Margin harus 0 sampai 100, maksimal 2 desimal."

The form keeps the margin while FG Forecast is active and the field is hidden: it sends the
stored value, so a save in that mode does not change it.

### Riwayat Pengaturan entry (existing, `/forecast/settings`)

Floorplan: existing history panel. A `SETTINGS` entry gets one more before → after row
(`history-snapshot-diff.tsx:49-62` lists the fields explicitly).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row "Margin Ganti Model" | `before.auto_switch_margin` → `after.auto_switch_margin`; absent shows "—" (the panel's existing placeholder) | existing history read | `forecast:read` | AC26 |

A user without `forecast:settings` sees both values read-only, as the other fields of the form.

### Dialog Riwayat Model (from `/forecast/rm`)

Floorplan: dialog over the list report (DS-F04: read-only, one group, no form). Trigger: the
row button "Riwayat Model" in the AKSI column, before "Reset Forecast". DS-G04 allows two
direct buttons per row. The button shows only while FG Forecast is inactive and the view is
Master RM (not a Recommendation group). It needs `forecast:rm:read` only, so a planner without
`forecast:rm:adjust` also sees it. The dialog has no primary action; the footer has "Tutup".

```wireframe
Riwayat Model · <Nama RM> (<Kode RM>) @primary
Periode | Model Lama (MAPE) | Model Terbaik (MAPE) | Model Dipakai | Alasan | Margin | Ambang
Nov 2026 | Theta 18,50% | ETS 16,00% | ETS | Selisih MAPE melewati margin | 2 | – @table
Okt 2026 | Regresi linear 15,10% | Theta 14,90% | Regresi linear | Model lama dipertahankan | 2 | – @table
Tutup
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Riwayat Model (row button) | – | open → `GET /api/app/forecast/rm/:rm_slug/model-history` | `forecast:rm:read` | AC16 |
| Dialog title | `rm_name`, `rm_code` | – | `forecast:rm:read` | AC16 |
| Table row, newest period first | `year`, `month`, `previous_model`, `previous_mape`, `best_model`, `best_mape`, `chosen_model`, `chosen_mape`, `reason`, `margin_used`, `threshold_used` | – | `forecast:rm:read` | AC1–AC10, AC16–AC24, AC29 |
| Tutup | – | close | – | – |

Display rules:

- Model names use the existing Model label text (`apps/web/src/features/forecast/model-label.ts`).
- MAPE shows the stored value with 2 decimals and "%": the value the run compared (BR13). Null
  shows "–". Numbers align right (DS-T02).
- "Model Dipakai" shows `chosen_model` with `chosen_mape`.
- `threshold_used` null shows "–" (guard off).
- Reason labels: `NEW` "RM baru, belum ada model periode lalu"; `THRESHOLD` "MAPE model lama di
  atas ambang"; `MARGIN` "Selisih MAPE melewati margin"; `KEPT` "Model lama dipertahankan";
  `NO_MAPE` "MAPE tidak dapat dihitung"; `MARGIN_OFF` "Margin 0, model MAPE terendah";
  `MANUAL` "Model dipilih manual".

States:

| State | Shown |
|---|---|
| Loading | Skeleton rows in the dialog table; the trigger is not blocked |
| Empty | "Belum ada riwayat model untuk RM ini. Riwayat tercatat saat Forecast RM dijalankan dengan FG Forecast tidak aktif." |
| Error | `Alert` in the dialog: "Riwayat model gagal dimuat. Tutup dialog lalu coba lagi." |
| 404 | `Alert`: "RM tidak ditemukan atau sudah dihapus." |

## Permission matrix

| Action (permission) | Forecast admin | Planner | Reader without `forecast:rm:read` |
|---|---|---|---|
| read Forecast Settings and Riwayat Pengaturan (`forecast:read`) | allow | allow | allow |
| save margin and threshold (`forecast:settings`) | allow | deny | deny |
| run Forecast RM (`forecast:rm:run`) | allow | allow | deny |
| open Riwayat Model (`forecast:rm:read`) | allow | allow | deny |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Dialog Riwayat Model | not a list screen: one bounded response, at most 36 rows | – | – | 30 s | 2026-11-30, design (bounded by one decision per RM and month) |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Forecast Settings (existing) | adds `auto_switch_margin` | 422 → field `auto_switch_margin` | implemented |
