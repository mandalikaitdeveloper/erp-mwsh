# Purchase — PO month and PO number edit — UI

Status: implemented on the feature branch ([plan](../../../plans/2026-11-25-po-number-edit.md)).

Requirements: [README.md](README.md) (BR1–BR14, AC1–AC31). Floorplans follow `docs/DESIGN.md` →
Screen Patterns and `frontend-design`. No new screen: the change adds one section to the existing
"Ubah PO" sheet, one rule to the PO date field of the draft wizard, and one timeline label.

## Screen flow

```mermaid
flowchart LR
    K[Kandidat RM: Tambah ke PO] -->|BR4 date from WO month, BR5 merge same month| W[PO wizard draft]
    W -->|Tanggal PO picker limited to the allowed month BR2 BR3| W
    W -->|Ajukan / Terbitkan| D[PO detail]
    D -->|Ubah PO, key amend| S[Sheet Ubah PO]
    S -->|Section Tanggal & Nomor PO, ORDERED without receipt or QC incoming| S
    S -->|Simpan with Catatan amend| D
    D -->|Timeline: PO Diubah shows old and new date and number| D
```

Entry per role: purchasing staff with the `write` key enter at Kandidat or the wizard; with the
`amend` key at the PO detail.

## Screens

| Screen | Floorplan | Change |
|---|---|---|
| Kandidat RM (`/purchase/candidates/general-local`, `/general-import`, `/fragrance`) | Worklist (existing) | None visible; the new draft date follows BR4 |
| PO wizard (`/purchase/po/new`, `/purchase/po/$slug/edit`) | Wizard (existing) | Tanggal PO picker limits and helper text (D3) |
| PO detail (`/purchase/po/$slug`) | Object page (existing) | "Ubah PO" sheet gets the section "Tanggal & Nomor PO" (D1); timeline label |

## Elements

### PO wizard — field Tanggal PO

```text
Tanggal PO *
[ 31 Okt 2026      📅 ]
Mengikuti bulan WO: Oktober 2026            ← WO-locked PO (BR2)
Boleh bulan lalu s.d. November 2026         ← free PO (BR3)
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Date picker `po_date` | The date; days outside the allowed range are disabled | Pick a day | `POST /api/app/purchase/po`, `PUT /api/app/purchase/po/:slug` | `purchase:po:<category>:write` | AC2, AC4, AC5, AC6, AC7 |
| Helper text | The allowed range from the shared PO date rule: WO month, or "s.d. <current month>" | — | — | — | AC2, AC5 |
| Field error | Server 422 message on `po_date` | — | same as above | — | AC2, AC4, AC6 |

The picker limit is UX only. The server is the authority (BR2, BR3). The rule input is the set of WO
months of the allocations in the form, and the current business month.

### PO detail — Sheet "Ubah PO", section "Tanggal & Nomor PO" (first section)

```text
┌ Ubah PO PO-202611-0007 ───────────────────────────────┐
│ Tanggal & Nomor PO                                     │
│ Tanggal PO *  [ 03 Nov 2026 📅 ]                      │
│   Boleh bulan lalu s.d. November 2026                  │
│ Nomor PO      PO-202610-…  (nomor baru otomatis saat   │
│               disimpan)                                │
│ [ ] Isi nomor manual                                   │
│     PO-202610- [ 0050 ]                                │
│ ── or, when blocked ──                                 │
│ ⓘ Tanggal dan nomor PO tidak bisa diubah: PO sudah     │
│   punya penerimaan.                                    │
│ ...existing sections: kurs, harga, biaya, termin...    │
│ Catatan amend *  [                                   ] │
│                               [Batal] [Simpan]         │
└────────────────────────────────────────────────────────┘
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Date picker `po_date` | Current `po_date`; allowed range from the PO date rule of the PO (`po_date_rule` in the detail) | Pick a day; sent only when it differs | `PATCH /api/app/purchase/po/:slug/amend` | `purchase:po:<category>:amend` | AC3, AC14, AC18, AC19 |
| Number preview | Current `po_number`; when the month differs, "PO-<YYYYMM>-… (nomor baru otomatis saat disimpan)"; same month: the current number | — | — | — | AC14, AC19 |
| Toggle "Isi nomor manual" | Off by default (D5) | Opens the manual input | — | — | AC20 |
| Manual number input | Fixed prefix `PO-<YYYYMM of the picked date>-`, the user types 4 digits; sends the full `po_number` | Type | `PATCH .../amend` | `amend` | AC20, AC21, AC22, AC24 |
| Blocked note | `number_change_block` from the detail: `STATUS`, `HAS_RECEIPT`, `HAS_QC_INCOMING` → the Indonesian text below; the date and number controls are hidden | — | `GET /api/app/purchase/po/:slug` | `read` | AC15, AC16 |
| Catatan amend (existing) | `reason`, required, max 500 | Type | `PATCH .../amend` | `amend` | AC25 |
| Simpan (existing primary) | `expected_version` + changed fields | Submit | `PATCH .../amend` | `amend` | AC27, AC28 |
| Field and toast errors | 422 on `po_date` or `po_number`; 409 number taken on `po_number`; 409 stale → the existing reload flow (`use-conflict-reload.ts`) | — | — | — | AC22, AC24, AC27 |

Blocked texts: `STATUS` → "Tanggal dan nomor PO hanya bisa diubah saat status Ordered."
`HAS_RECEIPT` → "Tanggal dan nomor PO tidak bisa diubah: PO sudah punya penerimaan."
`HAS_QC_INCOMING` → "Tanggal dan nomor PO tidak bisa diubah: PO sudah masuk QC incoming."

The amend summary (`amend-summary.tsx`) adds the rows "Tanggal PO" and "Nomor PO" (before → after)
when they change. The automatic number shows "otomatis" until the server answers.

### PO detail — Timeline and header

| Element | Data shown | Endpoint | AC |
|---|---|---|---|
| Timeline entry "PO Diubah" (existing `AMENDED`) | Adds "Tanggal PO: 03 Nov 2026 → 15 Okt 2026" and "Nomor PO: PO-202611-0007 → PO-202610-0013" with the reason and the actor | `GET /api/app/purchase/po/:slug` (`timeline`) | AC25 |
| Header | "Nomor lama: PO-202611-0007" under the PO number when `retired_po_numbers` is not empty | `GET /api/app/purchase/po/:slug` | AC23 |

## Permission matrix

| Role \ action | Pick draft PO date | Change date and number in Ubah PO | See retired numbers and timeline |
|---|---|---|---|
| Category `write` holder | allow | deny | allow (with `read`) |
| Category `amend` holder | deny (needs `write`) | allow | allow (with `read`) |
| Category `read` only | deny | deny | allow |
| Other category key only | deny | deny | deny |

## List loading mode

N/A: no new list screen.

## Forms

- Wizard: the existing react-hook-form; `po_date` keeps `DatePickerForm` with the min and max of
  the rule (D3).
- Ubah PO sheet: the existing amend form gets `po_date` and `manual_number` (form-only toggle +
  4 digits). The converter sends `po_date` only when changed and `po_number` only when the toggle
  is on.

## States

| State | Behavior |
|---|---|
| Detail loading | Existing skeleton |
| Blocked (`number_change_block` not null) | Blocked note; other amend sections stay active |
| Saving | Existing busy state on Simpan |
| 409 number taken | Field error on the manual number: "Nomor PO sudah dipakai" |
| 409 stale | Existing reload dialog |
