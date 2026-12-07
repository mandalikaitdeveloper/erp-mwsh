# Master unit — UI

| Screen or control | Route or file | Gate | Calls | Status |
|---|---|---|---|---|
| Unit screen (management) | `/master/unit` (`apps/web/src/app/(application)/master/unit/index.tsx`) | route `master:unit:read`; sidebar `master:unit:read`; `<Can>` per create, update, delete key | list, detail, writes | implemented |
| RM list filter **Satuan Bahan Baku** | `inventory/rm/components/rm-filters.tsx` | the RM list's own key; no unit key (global lookup read, frontend-auth) | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| Unit field in the FG forms and the FG builder | `inventory/fg/components/form/fg-form-fields.tsx`, `inventory/fg/builder/components/step-product.tsx`, `recipe-item-row.tsx` | the form's own key; no unit key | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |
| Unit field in the RM form | `inventory/rm/components/form/rm-form-fields.tsx` | the form's own key; no unit key | list | implemented ([plan](../../../plans/2026-11-13-master-unit-global-read.md)) |

The management screen keeps its three permission layers, because it also calls the detail and
the writes (plan note N3). UIT: [master-unit-global-read-fe-uit.md](../../../testing/master-unit-global-read-fe-uit.md).

## Unit name rule (F3, planned)

Requirements: [README](README.md) BR5–BR8, AC9. The change touches the "Tambah Unit" and
"Ubah Unit" dialog only (`apps/web/src/features/master/unit/components/unit-form-dialog.tsx`).

### Screen design decisions

| Decision | Choice | Rule |
|---|---|---|
| Floorplan | Unchanged: list report with a create and edit dialog | DS-F |
| Taken name (409 with `details` path `name`) | Message at the field "Nama Unit"; the dialog stays open | DS-M01 (field problem → at the field), DS-M06 |
| Other error without a field (409 without `details`, 404, 500, network) | `errorAtom` toast; the dialog stays open. Today such an error shows nothing | DS-M01 (ERP: an error that belongs to no field) |
| 400 or 422 with `details` | Unchanged: `handleApiFormError` maps it to the field | F rules (frontend-forms) |
| Lost answer (DS-M07) | Out of scope; the dialog stays on the DS-M07 backlog | DESIGN.md DS-M07 adoption row |

### Screen flow

```mermaid
flowchart LR
  L[Unit list /master/unit] -->|Tambah / Ubah| D[Unit dialog]
  D -->|Simpan: 201 or 200| L
  D -->|Simpan: 409 name taken| E[Same dialog: message under Nama Unit]
  E -->|change the name, Simpan| D
```

Entry: a unit editor (`master:unit:create` or `master:unit:update`) from the unit list.

### Elements — unit dialog

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Field "Nama Unit" | `name` (sent); server message "Nama unit sudah ada" on 409 | type the name | — | — | AC9 |
| Button "Simpan" (create) | `name` | create | `POST /api/app/master/unit` | `master:unit:create` | AC3, AC4, AC9 |
| Button "Simpan" (edit) | `name` | rename | `PUT /api/app/master/unit/:id` | `master:unit:update` | AC5, AC7, AC8 |

### Permission matrix

| Role | Create | Rename |
|---|---|---|
| Unit editor with the key | allow | allow |
| Account without the key | deny (button hidden, API 403) | deny (button hidden, API 403) |
