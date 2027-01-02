# PO date lock — UI

Status: implemented ([plan](../../../plans/2027-01-01-po-date-lock.md))
Delta on the existing PO screens. No new route, no new screen, no new list.

## Screen design decisions

From `frontend-design`. Each row names the choice and its reason.

| Screen | Floorplan | Decision | Reason |
|---|---|---|---|
| PO form (`/purchase/po/new`, `/purchase/po/$slug/edit`) | Object page in edit mode (existing) | `Tanggal PO` is read-only text, not a field | BR2; user 2027-01-01 ("Teks baca-saja") |
| PO detail (`/purchase/po/$slug`) | Object page (existing) | `Tanggal Dibuat` is one more fact in the "Dokumen" group, right after `Tanggal PO` | BR6; user 2027-01-01 ("Sebelah Tanggal PO") |
| `Ubah PO` (drawer in the detail) | Existing side panel | The picker allows every day up to the last day of the current business month; the helper text names that range | BR4, BR5 |
| Message channel | Inline helper text | No warning, no toast, no blocking dialog for the WO month | BR4; user: "pastikan tidak menjadi blocker" |

## Screen flow

```mermaid
flowchart LR
  buyer([Buyer]) --> form[PO form: Tanggal PO read-only]
  approver([Approver]) --> rec[Recommendation approve]
  rec -->|creates Draft PO| detail[PO detail: Tanggal PO + Tanggal Dibuat]
  form -->|Simpan Draf| detail
  detail -->|Ordered, Ubah PO| amend[Ubah PO drawer: Tanggal PO picker]
  amend -->|Simpan with reason| detail
```

Entry points: the buyer enters through the PO form or the PO list; the approver creates drafts through the Recommendation approval.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/new` | Create Draft PO | `purchase:po:<category>:read` | Buat Draf (`purchase:po:<category>:write`) | implemented (delta) |
| `/purchase/po/$slug/edit` | Edit Draft PO | `purchase:po:<category>:read` | Simpan Draf (`purchase:po:<category>:write`) | implemented (delta) |
| `/purchase/po/$slug` | PO detail | `purchase:po:<category>:read` | Ubah PO (`purchase:po:<category>:amend`) | implemented (delta) |

`<category>` is `local`, `import`, or `fragrance`, the category of the PO supplier.

## Elements

### PO form `/purchase/po/new`, `/purchase/po/$slug/edit`

Wireframe (the supplier section, existing layout):

```
Supplier [Select]        Mata uang [Select]
Tanggal PO
  5 Jan 2027                                   (saved draft)
  Hari ini, otomatis                           (new draft)
  Ikut tanggal draft dibuat. Koreksi lewat Ubah PO setelah Ordered.
Perkiraan Pengiriman [Date]   Kurs [Input]
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Tanggal PO` text (saved draft) | `po_date` of the detail response | none (read-only) | `purchase:po:<category>:read` | AC5, AC6 |
| `Tanggal PO` text (new draft) | the text "Hari ini, otomatis" | none (read-only) | `purchase:po:<category>:write` | AC3, AC6 |
| Helper text | the text "Ikut tanggal draft dibuat. Koreksi lewat Ubah PO setelah Ordered." | none | – | AC6 |
| Buat Draf | form values without `po_date` | `POST /api/app/purchase/po` | `purchase:po:<category>:write` | AC3, AC4 |
| Simpan Draf | form values without `po_date` | `PUT /api/app/purchase/po/:slug` | `purchase:po:<category>:write` | AC5 |

The draft preview in the facts row (`draftPreview.date`) shows the stored `po_date`, or the Asia/Jakarta today for a new draft.

### PO detail `/purchase/po/$slug`

Wireframe (the facts row, existing layout):

```
Supplier            Tanggal PO     Tanggal Dibuat        Batas Ordered
PT Contoh (SUP01)   5 Jan 2027     5 Jan 2027, 10.15     12 Jan 2027
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Tanggal PO` fact | `po_date` | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC11, AC12 |
| `Tanggal Dibuat` fact | `created_at`, shown as the Asia/Jakarta date and time (`d MMM yyyy, HH.mm`) | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC11, AC12 |

On a phone, `Tanggal Dibuat` follows the `Tanggal PO` fact: hidden until the user opens "lainnya".

### `Ubah PO` drawer (detail, `ORDERED`)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Tanggal PO` picker | `po_date`; range from `po_date_rule` (always `UP_TO_MONTH`) | `PATCH /api/app/purchase/po/:slug/amend` | `purchase:po:<category>:amend` | AC8, AC9 |
| Helper text | "Boleh bulan lalu s.d. <bulan berjalan>" | none | – | AC9 |

## Permission matrix

| Action (permission) | Buyer | Approver | Reader |
|---|---|---|---|
| read PO detail with `Tanggal Dibuat` (`purchase:po:<category>:read`) | allow | allow | allow |
| create or save a draft; `Tanggal PO` read-only (`purchase:po:<category>:write`) | allow | deny | deny |
| change `Tanggal PO` with `Ubah PO` (`purchase:po:<category>:amend`) | allow | deny | deny |

A role gets each cell from its permission keys; the table shows the usual roles.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| PO form | `po_date` removed from the form values and the payload | – | implemented |
| `Ubah PO` | `po_date` (unchanged), range from `po_date_rule` | 422 `po_date` → field (AC9) | implemented (range text changes) |

## States

| State | Screen | Shown |
|---|---|---|
| New draft before the first save | PO form | `Tanggal PO`: "Hari ini, otomatis" |
| Old draft with a WO month PO date (BR7) | PO form, detail | the stored `po_date`; no warning |
