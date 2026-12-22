# QC Incoming item names — UI

## Screen flow

```mermaid
flowchart LR
  reader["QC Incoming reader"] --> list["QC Incoming"]
  list -->|"+N lainnya"| names["Semua item"]
  names -->|"Esc or outside click"| list
  list -->|"Nomor"| detail["Detail Incoming"]
```

## Screens

| Route | Purpose | Read permission | Actions | Status |
|---|---|---|---|---|
| `/qc/incoming` | Compare arrivals | `qc:incoming:read` | Read names and open all names | implemented |
| `/qc/incoming/$slug` | Inspect one Incoming | `qc:incoming:read` | Follow the existing number link | implemented, unchanged |

## Elements

### List `/qc/incoming`

QC readers identify the items each time they compare Incoming records. Keep the existing list report and toolbar.
Use the existing `DataTable`. The sketch shows the first columns only. Keep all existing columns in their relative order.

```wireframe
QC Incoming @primary
Cari nomor Incoming atau SJ | Semua status
Nomor | PO / SJ | Supplier | Item | Gudang QC → Tujuan | Pemeriksaan
INC-001 | PO-014 | Sumber Jaya | Botol 30 ml | QC → RM | Dalam Perjalanan
 |  |  | Tutup Botol |  |
 |  |  | Pompa Silver |  |
 |  |  | +2 lainnya @muted |  |
INC-002 | PO-020 | Aroma | Vanilla | QC → RM | Cek Kuantitas
Halaman 1 @muted
```

| Element | Data shown | Action and source | Permission | AC |
|---|---|---|---|---|
| Item after Supplier | First three item names in detail order | Read `GET /api/app/qc/incoming` | `qc:incoming:read` | AC1–AC4 |
| `+N lainnya` | Count beyond three | Open the current row locally | `qc:incoming:read` | AC5–AC7 |
| Search, status, pager | Query and total | Refresh `GET /api/app/qc/incoming` | `qc:incoming:read` | AC9, AC13 |
| Nomor | Incoming number and slug | Navigate to `/qc/incoming/$slug` | `qc:incoming:read` | AC13 |

- Keep Nomor first. Left-align the Item header and names. Use one block per name with compact spacing.
- Bound the text width and allow wrapping inside the cell, including unbroken strings. Never hide a name behind hover.
- Keep horizontal scrolling in the table on narrow screens. Place Item after Supplier in the default order.
- Preserve saved column order. The shared table appends new columns to custom orders (`apps/web/src/components/ui/table/data.tsx:346–353`).
- Use a link-style `Button` after the third name only above three items. Include the Incoming number in its accessible name.
- Provide a minimum 44 px touch target on touch devices. Key preview and popover entries by item slug. Display only names.
- Keep the trigger secondary. There is no new primary action, edit, confirmation or toast.

### All items popover

```wireframe
Semua item · INC-001
1. Botol 30 ml
2. Tutup Botol
3. Pompa Silver
4. Label Botol
5. Dus
```

| Element | Data shown | Action and source | Permission | AC |
|---|---|---|---|---|
| Popover heading | Incoming number | Label the popover from the selected row | `qc:incoming:read` | AC7 |
| Ordered list | All names, including the preview | Scroll locally, dismiss without navigation | `qc:incoming:read` | AC7–AC9 |

Use the shared `Popover` with a portal, like `incoming-sampling-plan.tsx`. Anchor it to the trigger and constrain it to the viewport.
Keep the heading visible and allow vertical scrolling inside the list. Wrap long names. Use the existing light theme and semantic tokens.
Support click, tap, Enter and Space. Make the scroll region keyboard accessible. Escape restores focus to the trigger.
An outside click or another trigger closes the open popover. Keep the table position and URL. Never reuse a previous row's names.

## Permission matrix

| Action | Reader in scope | Reader outside category | Missing read permission |
|---|---|---|---|
| Read row and names | allow | deny | deny |
| Open all names | allow | deny | deny |
| Open detail | allow | deny | deny |

## List loading mode and URL state

Retain paged mode per BR6. Default to page 1 and 25 rows. Keep the existing 15-minute query stale time.
Keep `page`, `take`, `search`, `status`, sorting and existing filters in the URL. Popover state stays local.

## States

Keep the current loading skeleton, `Belum ada Incoming` state, retry after `Gagal memuat daftar Incoming.` and permission guard.
An empty or unavailable name list shows `—` without a trigger. An empty item name occupies one position and displays `—` in both views. One to three items show all names without a trigger.
The popover uses the current response. It has no independent loading, error or busy state.
