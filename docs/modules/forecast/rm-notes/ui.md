# Forecast — RM notes per month — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/rm/` and
`apps/web/src/features/forecast/discontinue/`. UIT document:
[`docs/testing/forecast-rm-notes-fe-uit.md`](../../../testing/forecast-rm-notes-fe-uit.md).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm` (Master RM) | Column "Catatan" for the selected month | `forecast:rm:read` | edit note (`forecast:rm:adjust`); history (`forecast:rm:read`) | implemented |
| `/forecast/rm?group=FFO\|FP_IMPORT\|FP_LOCAL\|TESTER` | Same column on each Recommendation | `forecast:rm:read` | same | implemented |
| `/forecast/discontinue` (material view) | Same column for the view's month | `forecast:rm:read` | same | implemented |

No new route. The column, the edit dialog, and the history dialog are new files. The RM list
component (`components/index.tsx`, 392 lines) gets only the wiring.

## Wireframes

### Column "Catatan" (all six screens)

```wireframe
Kode RM | Nama RM | ... | Catatan @primary
RM-001 | Alkohol | ... | Supplier libur, order maju… [✎] [🕘]
RM-002 | Botol 50ml | ... | — [+] [🕘]
```

- The cell shows a single-line preview. Select the preview to open the full note in a popover, including its line breaks.
- Hover over the preview to read the note without opening the popover. The hover preview uses the note already loaded with the row.
- `✎` / `+` opens the edit dialog. It shows only with `forecast:rm:adjust` (`<Can>`).
- `🕘` opens "Riwayat Catatan". The icons stay in the cell.
- Each icon has a tooltip and an accessible name. Use "Tambah catatan", "Ubah catatan", or "Riwayat catatan".

### Dialog "Catatan RM"

```wireframe
Catatan RM — RM-001 Alkohol @primary
Periode: November 2026 @muted
Textarea (maks. 2000 karakter) | 37/2000 @muted
Terakhir diubah oleh planner@… · 11 Nov 2026 14:02 @muted
Batal | Simpan @primary
```

- Empty text + "Simpan" clears the note. The button label stays "Simpan"; the helper text says "Kosongkan untuk menghapus catatan bulan ini."
- 409: toast "Catatan sudah diubah pengguna lain. Data dimuat ulang." The dialog reloads the current note and keeps the user's text in the field.

### Dialog "Riwayat Catatan"

```wireframe
Riwayat Catatan — RM-001 Alkohol @primary
Filter Periode: Semua | Periode (bulan + tahun)
Nov 2026 · planner@… · 11 Nov 14:02 · Diubah
  Sebelum: Order normal @muted
  Sesudah: Supplier libur, order maju
Okt 2026 · planner@… · 3 Okt 09:10 · Dibuat
  Sesudah: Stok aman
Sep 2026 · admin@… · 2 Sep 11:00 · Dihapus
  Sebelum: Cek MOQ @muted
< 1 2 > @muted
```

The period filter sends one month and year together, or none. Action label from the revision: "Dibuat" (no before-text), "Dihapus" (no after-text), else "Diubah".

## List loading mode (FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Riwayat Catatan dialog | paged | 20 | – | 30 s | 2026-11-11, agent default inside the user's history decision; the user approves it with the docs |

The six lists keep their current mode.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Catatan RM | `text` (`month`, `year`, `version` from the row) | 409 → toast and reload; 422 → field `text` | implemented |

## Reports

The column picker of the reports offers "Catatan" on the six screens (README A1). The
Discontinue material view has CSV only. Print escapes the text through `apps/web/src/lib/utils/print-report.ts`.

## States

- No note: the cell shows "—".
- Without `forecast:rm:adjust`: no edit icon; history stays available.
- Hidden RM (visibility `HIDDEN`): the note still shows when the row is shown.
