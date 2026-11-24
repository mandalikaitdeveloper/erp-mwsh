# Activity log — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/activity-log/`. Route:
`apps/web/src/app/(application)/activity-log/`. QA report: `docs/qa/2026-11-24-data-retention.md` (planned).

Only the clean dialog changes. The list screen keeps its legacy design and is listed for the flow.

## Screen flow

```mermaid
flowchart LR
  list["/activity-log list"] -->|"Bersihkan Log (activity_log:clean)"| clean{{"Bersihkan Log Aktivitas dialog"}}
  clean -->|"Bersihkan"| confirm{{"ConfirmDialog: Hapus log lebih lama dari N hari?"}}
  confirm -->|"Bersihkan"| status{{"same dialog: status of the job"}}
  confirm -->|"Batal"| clean
  status -->|"Tutup"| list
```

Entry: the sidebar item "Log Aktivitas" (`activity_log:read`).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/activity-log` (`app/(application)/activity-log/index.tsx`) | List and filter | `activity_log:read` | open the clean dialog (`activity_log:clean`) | implemented |
| Clean dialog (`features/activity-log/components/clean-dialog.tsx`) | Start a manual clean and watch its job | – | clean (`activity_log:clean`) | implemented |

## Elements

### List `/activity-log` (legacy screen, unchanged)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `email`, `activity`, `description`, `created_at` | – | `activity_log:read` | – |
| Filter bar | – | filter → `GET /api/app/activity-logs?search&email&activity&date_from&date_to&page&take` | `activity_log:read` | – |
| Bersihkan Log | – | → Clean dialog | `activity_log:clean` | AC11 |

### Clean dialog "Bersihkan Log Aktivitas"

Floorplan: form dialog with one destructive action (`frontend-design`). The dialog keeps its
asynchronous status part (processing, completed with the deleted count).

```wireframe
Bersihkan Log Aktivitas @title
Pembersihan berjalan asinkron di latar belakang. @muted
Hapus log lebih lama dari:
[365 hari] [730 hari] [1095 hari]
Atau jumlah hari kustom
Input number (range: README BR5)
Log 365 hari terakhir selalu disimpan. @muted
Batal | Bersihkan @destructive
```

The input range of the wireframe follows [README BR5](README.md#business-rules); a wireframe block renders no link.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Preset buttons 365, 730, 1095 hari | `days` | set `days` | `activity_log:clean` | AC11 |
| Custom days input | `days` | set `days`; below 365 shows "Minimal 365 hari" | `activity_log:clean` | AC11 |
| Retention note | fixed text "Log 365 hari terakhir selalu disimpan." | – | – | AC11 |
| Bersihkan | – | validates the form, then opens the ConfirmDialog | `activity_log:clean` | AC11 |
| ConfirmDialog (`components/ui/dialog/dialog.confirm.tsx`, variant destructive): "Hapus log lebih lama dari N hari?", buttons "Batal" and "Bersihkan" | `days` | confirm → `POST /api/app/activity-logs/clean` with `{ mode: "olderThan", days }`; cancel → back to the form, no request | `activity_log:clean` | AC8, AC11 |
| Status part | `status`, `deleted` | poll `GET /api/app/activity-logs/clean/:jobId` | `activity_log:clean` | AC8 |

The ConfirmDialog step comes from the fe security review (finding 1, 2026-11-24): a bulk delete needs a
confirmation (DS-M01, FF08). It replaces the removed typed confirmation.

Removed: the mode cards "Lebih lama dari" and "Semua log", the "Purge total" warning, and the
typed confirmation `PURGE_CONFIRM`. The dialog has one mode, so it sends `mode: "olderThan"`
always.

## Permission matrix

| Action (permission) | Holder of `activity_log:read` only | Holder of `activity_log:read` and `activity_log:clean` |
|---|---|---|
| read list (`activity_log:read`) | allow | allow |
| open clean dialog and clean (`activity_log:clean`) | deny | allow |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| clean | `days` (the form sends `mode` itself) | 422 → `days`; 409 → toast "Pembersihan log sedang berjalan di latar belakang." | implemented |

## States

Unchanged: processing (spinner and job state), completed (deleted count), and error toast.
