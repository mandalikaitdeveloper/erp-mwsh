# PO number format per PO category — UI

Status: planned (plan pending)

Requirements: [README.md](README.md) (BR1–BR16, AC1–AC38). Floorplans follow `docs/DESIGN.md` →
Screen Patterns and `frontend-design`. No new screen and no new dialog. The change touches the PO
detail header, the section "Tanggal & Nomor PO" of the "Ubah PO" sheet, and two error messages of
approve and submit.

Design decisions (`frontend-design` steps 1–8):

- Task: a Purchasing user with the amend key corrects the PO date or the PO number of one
  `ORDERED` PO. It is a rare correction, not a daily task.
- Floorplan: the object page `/purchase/po/$slug` stays (DS-F01). The edit stays in the "Ubah PO"
  sheet: it holds line items, so the dialog test fails (DS-F04). User decision D1.
- Actions: one icon-only pencil at the PO title opens the sheet (DS-B05: "edit" is known to every
  user; it has an `aria-label` and a `Tooltip`). "Simpan" stays the one primary action of the
  sheet (DS-B01).
- Control: the number choice has at most 3 visible options. It uses the existing `ToggleGroup`
  block as a single choice (DS-O02, DS-N04 step 1: no new block and no new dependency).

## Screen flow

```mermaid
flowchart LR
    A[Approve or submit] -->|PO becomes ORDERED with a number in the format of its PO category, BR1| D[PO detail]
    D -->|Pencil at the PO number, key amend, no change block| S[Sheet Ubah PO, section Tanggal dan Nomor PO]
    D -->|Ubah PO, key amend| S
    S -->|Nomor PO: Tetap, Format baru, or Urutan manual| S
    S -->|Simpan with Catatan amend| D
    D -->|Header shows Nomor lama, timeline shows the old and the new number| D
```

Entry per role: an approver enters at the PO detail approval controls. A user with the `amend`
key enters at the pencil or at "Ubah PO".

## Screens

| Screen | Floorplan | Change |
|---|---|---|
| PO detail (`/purchase/po/$slug`) — header | Object page (existing) | Pencil icon at the right of the PO title |
| PO detail — sheet "Ubah PO" | Sheet (existing) | Section "Tanggal & Nomor PO": number choice, 3-digit manual input, new texts |
| PO detail — approve and submit controls | Object page (existing) | Two new error messages; no layout change |

## Elements

### PO detail — header

```wireframe
Kembali ke Daftar @muted
POL20261126001 | Pensil | ORDERED | Ubah PO @muted | Cetak @muted
Supplier · kode · Tanggal PO
Nomor lama: PO-202611-000124
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Pencil icon button, at the right of the PO title | `aria-label` and tooltip "Ubah tanggal dan nomor PO". Shown only when the viewer holds the amend key of the PO category and `number_change_block` is null | Opens the sheet "Ubah PO" with the section "Tanggal & Nomor PO" in view and the focus on "Tanggal PO" | `GET /api/app/purchase/po/:slug` (the fields that decide the display) | `purchase:po:<category>:amend` | AC23, AC34, AC35 |
| PO title (existing) | The current `po_number` in any stored form | — | `GET /api/app/purchase/po/:slug` | `read` | AC37 |
| "Nomor lama" (existing) | `retired_po_numbers`, oldest first | — | `GET /api/app/purchase/po/:slug` | `read` | AC17, AC23 |

The pencil is hidden, not disabled, on a blocked PO: the user can never change that number
(DS-O03). "Ubah PO" stays and shows the existing blocked note in the section.

### PO detail — sheet "Ubah PO", section "Tanggal & Nomor PO"

```wireframe
Ubah PO PO-202611-000124 @primary
Tanggal & Nomor PO
Tanggal PO * | 26 Nov 2026
Nomor PO | Tetap | Format baru | Urutan manual
Nomor setelah disimpan: POL20261126… (nomor baru otomatis saat disimpan)
POL20261126 | 3 digit urutan
Bagian lain: kurs, harga, biaya, termin @muted
Catatan amend *
Batal @muted | Simpan @primary
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Date picker `po_date` (existing) | Current `po_date`; allowed range from `po_date_rule` | Pick a day; sent only when it differs | `PATCH /api/app/purchase/po/:slug/amend` | `amend` | AC17, AC19, AC20, AC21 |
| Number choice "Nomor PO" | One of the options below; the default is the first option | Choose one | — | `amend` | AC23, AC27 |
| Outcome line "Nomor setelah disimpan" | The number that the save gives, from the shared number functions and `number_series` (table below) | — | `GET /api/app/purchase/po/:slug` (`number_series`, `po_number`, `po_date`) | `read` | AC17, AC20, AC23 |
| Manual input | Fixed text: the number prefix and the date part of the picked date. The user types 3 digits. Sends `po_number_change` with mode `MANUAL` and the 3 digits | Type | `PATCH .../amend` | `amend` | AC27, AC28, AC29, AC31–AC33 |
| Missing-prefix note | Shown when `number_series` is null on a `FRAGRANCE` PO. The date and number controls are hidden | — | `GET /api/app/purchase/po/:slug` | `read` | AC15 |
| Blocked note (existing) | `number_change_block` → the existing texts; the date and number controls are hidden | — | `GET /api/app/purchase/po/:slug` | `read` | AC34, AC35 |
| Catatan amend (existing) | `reason`, required, max 500 | Type | `PATCH .../amend` | `amend` | AC17, AC23 |
| Simpan (existing primary) | `expected_version`, the changed fields, and `po_number_change` when the choice is not the first option | Submit | `PATCH .../amend` | `amend` | AC22, AC26 |
| Field and toast errors | 409 "Nomor PO sudah dipakai" and 422 "Nomor PO sudah sesuai format" at the number choice; 409 sequence exhausted and 409 missing prefix as an error toast; 409 stale → the existing reload flow | — | — | — | AC12, AC26, AC31–AC33 |

Options of the number choice:

| Option | Shown when | Sends |
|---|---|---|
| "Tetap" | The picked date equals the stored PO date | Nothing for the number |
| "Otomatis" (takes the place of "Tetap") | The picked date differs from the stored PO date | Nothing for the number; the server applies BR9 or BR10 |
| "Format baru" | The picked date equals the stored PO date and the stored number is a non-conforming number | `po_number_change` with mode `AUTOMATIC` |
| "Urutan manual" | Always | `po_number_change` with mode `MANUAL` and 3 digits |

Outcome line:

| Case | Text |
|---|---|
| "Tetap" | The stored number |
| "Otomatis", `POI` or `POL` PO | "`POL20261120…` (nomor baru otomatis saat disimpan)" |
| "Otomatis", fragrance PO, same year, stored number in the fragrance format of its prefix | "`FOM20092026-026` (urutan tetap, tanggal mengikuti)" |
| "Otomatis", fragrance PO, other cases | "`FOM05012027-…` (nomor baru otomatis saat disimpan)" |
| "Format baru" | "`POL20261126…` (nomor baru otomatis saat disimpan)" |
| "Urutan manual" | The fixed text plus the typed digits, for example `POL20261126050` |

The amend summary (`amend-summary.tsx`) keeps its rows "Tanggal PO" and "Nomor PO" (before →
after). An automatic number shows the outcome line text until the server answers.

### PO detail — approve and submit controls

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Error toast, missing fragrance prefix | The server message | — | `POST /api/app/purchase/po/:slug/approve`, `POST /api/app/purchase/po/:slug/submit` | `approve`, `order` | AC15 |
| Error toast, sequence exhausted | The server message | — | same | same | AC12, AC13 |

## UI text

| Place | Text |
|---|---|
| Pencil tooltip and `aria-label` | "Ubah tanggal dan nomor PO" |
| Number choice label | "Nomor PO" |
| Options | "Tetap", "Otomatis", "Format baru", "Urutan manual" |
| Manual input `aria-label` | "Tiga digit urutan nomor PO" |
| Manual input error (form) | "Isi 3 digit urutan (001–999)" |
| Missing-prefix note | "Prefix nomor PO fragrance belum diatur. Hubungi administrator sistem." |
| Number taken (server) | "Nomor PO sudah dipakai" |
| Conforming number (server) | "Nomor PO sudah sesuai format" |
| Sequence exhausted, `POI` or `POL` (server) | "Urutan nomor PO untuk tanggal ini sudah habis (maksimal 999). Pilih Tanggal PO lain." |
| Sequence exhausted, fragrance (server) | "Urutan nomor PO fragrance tahun ini sudah habis (maksimal 999). Hubungi administrator sistem." |

## Permission matrix

| Role \ action | See the PO number and "Nomor lama" | See the pencil; change the date and number | Approve (the PO gets its number) | Submit with the PO approval off |
|---|---|---|---|---|
| Category `read` only | allow | deny | deny | deny |
| Category `amend` holder (with `read`) | allow | allow | deny | deny |
| Category `approve` holder (with `read`) | allow | deny | allow | deny |
| Category `order` holder (with `read`) | allow | deny | deny | allow |
| A key of another PO category only | deny | deny | deny | deny |

The `<Can>` check and the hidden pencil are UX only. The server checks the amend key and the
change block again (BR15, AB5).

## List loading mode

N/A: no new list screen.

## Forms

The existing amend form (react-hook-form) changes two form-only fields:

- `numberMode`: `KEEP`, `AUTOMATIC`, or `MANUAL`; default `KEEP`. It replaces the toggle "Isi
  nomor manual".
- `manualDigits`: 3 digits, used with `MANUAL`.

The converter sends `po_date` only when it changed. It sends `po_number_change` only for
`AUTOMATIC` and `MANUAL`. The form never builds the saved number: the server does (S10).

## States

| State | Behavior |
|---|---|
| Detail loading | Existing skeleton |
| Blocked (`number_change_block` not null) | Pencil hidden; blocked note in the section; other amend sections stay active |
| No fragrance prefix (`number_series` null) | Pencil hidden; missing-prefix note in the section; other amend sections stay active |
| Saving | Existing busy state on "Simpan" |
| 409 number taken, 422 conforming number | Error text at the number choice; the sheet stays open |
| 409 sequence exhausted, 409 missing prefix | Error toast; the sheet or the approval controls stay as they are |
| 409 stale | Existing reload dialog |
