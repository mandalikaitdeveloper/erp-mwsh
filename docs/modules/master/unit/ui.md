# Master unit — UI

| Screen or control | Route or file | Gate | Calls | Status |
|---|---|---|---|---|
| Unit screen (management) | `/master/unit` (`apps/web/src/app/(application)/master/unit/index.tsx`) | route `master:unit:read`; sidebar `master:unit:read`; `<Can>` per create, update, delete key | list, detail, writes | implemented |
| RM list filter **Satuan Bahan Baku** | `inventory/rm/components/rm-filters.tsx` | the RM list's own key; no unit key (global lookup read, frontend-auth) | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| Unit field in the FG forms and the FG builder | `inventory/fg/components/form/fg-form-fields.tsx`, `inventory/fg/builder/components/step-product.tsx`, `recipe-item-row.tsx` | the form's own key; no unit key | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| Unit field in the RM form | `inventory/rm/components/form/rm-form-fields.tsx` | the form's own key; no unit key | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |

The management screen keeps its three permission layers, because it also calls the detail and
the writes (plan note N3). UIT: [master-unit-global-read-fe-uit.md](../../../testing/master-unit-global-read-fe-uit.md).

## Unit name rule (F3, implemented)

Requirements: [README](README.md) BR5–BR8, AC9. The change touches the "Tambah Unit" and
"Ubah Unit" form only (`apps/web/src/features/master/unit/components/unit-form-dialog.tsx`). The form moves from a `Dialog` to a side panel (DS-F04 adoption, user 2026-12-07). The text below says "dialog" for that side panel.

### Screen design decisions

| Decision | Choice | Rule |
|---|---|---|
| Floorplan | List report; create and edit in a side panel (`Sheet` from the right, one field), replacing the old `Dialog` | DS-F04 (adoption row `docs/DESIGN.md:937`, user 2026-12-07) |
| Taken name (409 with `details` path `name`) | Message at the field "Nama Unit"; the dialog stays open | DS-M01 (field problem → at the field), DS-M06 |
| Confirmed failure without a field (409 without `details`, 404, a 5xx with a domain code) | `errorAtom` toast; the dialog stays open. Today such an error shows nothing | DS-M01 (ERP: an error that belongs to no field) |
| Lost answer (`ApiOutcomeUnknownError`, or any error `classifyMutationOutcome` calls `uncertain`) | DS-M07 with `MutationOutcomeNotice` (`components/ui/mutation-outcome-notice.tsx`): fields read-only; title "Status penyimpanan belum pasti"; body "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."; action "Periksa Data"; footer primary "Kirim Ulang" sends the same payload; close asks "Tutup tanpa memastikan status?" with "Tutup" and "Batal". Wording as `features/item/item-messages.ts:196-197` | DS-M07, BR9 |
| "Kirim Ulang" of a create or a rename gets 409 `UNIT_NAME_TAKEN` | Stays uncertain: the first send may have saved it, or another user changed the unit or took the name. Body "Nama unit sudah ada. Unit ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan." Neighbor: `SKU_TAKEN_UNCERTAIN_MESSAGE` (`features/item/item-messages.ts:12`) | BR9, FS12 (no proof without a server replay check) |
| "Periksa Data" | Closes the dialog without the close question and sets the unit list search to the sent name, so the user sees whether the unit exists | DS-M07, BR9 |
| Saved, but the list refresh fails | Success toast, the dialog closes, warning `Alert` "Unit tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" on the list (AC12) | DS-M07 |
| 400 or 422 with `details` | Unchanged: `handleApiFormError` maps it to the field | F rules (frontend-forms) |

### Screen flow

```mermaid
flowchart LR
  L[Unit list /master/unit] -->|Tambah / Ubah| D[Unit dialog]
  D -->|Simpan: 201 or 200| L
  D -->|Simpan: 409 name taken| E[Same dialog: message under Nama Unit]
  E -->|change the name, Simpan| D
  D -->|Simpan: answer lost| U[Same dialog: read-only, Status penyimpanan belum pasti]
  U -->|Kirim Ulang: 201 or 200| L
  U -->|Periksa Data| L
```

Entry: a unit editor (`master:unit:create` or `master:unit:update`) from the unit list.

### Elements — unit dialog

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Field "Nama Unit" | `name` (sent); server message "Nama unit sudah ada" on 409 | type the name | — | — | AC9 |
| Button "Simpan" (create) | `name` | create | `POST /api/app/master/unit` | `master:unit:create` | AC3, AC4, AC9 |
| Button "Simpan" (edit) | `name` | rename | `PUT /api/app/master/unit/:id` | `master:unit:update` | AC5, AC7, AC8 |
| `MutationOutcomeNotice` "Status penyimpanan belum pasti" with action "Periksa Data" | the uncertain message, or the name-taken message after a create or rename resend 409 | check: close and search the list by the sent name | `GET /api/app/master/unit?search=` | none (global lookup read) | AC10, AC11 |
| Footer button "Kirim Ulang" | the same `name` as the lost send | resend | the same `POST` or `PUT` | the same key | AC10, AC11 |

### Permission matrix

| Role | Create | Rename |
|---|---|---|
| Unit editor with the key | allow | allow |
| Account without the key | deny (button hidden, API 403) | deny (button hidden, API 403) |
