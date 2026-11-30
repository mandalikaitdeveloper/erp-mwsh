# Issuance mode — UI

Status: planned ([2026-11-30-issuance-forecast-eligibility](../../plans/2026-11-30-issuance-forecast-eligibility.md))

The mode comes from `rm_issuance_enabled` in the bootstrap `GET /api/auth/me` (BR5). Every screen
below reads that one flag. No screen reads `GET /forecast/settings` for it.

## Screen flow

```mermaid
flowchart LR
    Shell["App shell<br/>(bootstrap /api/auth/me)"] -->|rm_issuance_enabled = true| Side["Sidebar: Issuance → RM Issuance"]
    Shell -->|rm_issuance_enabled = false| SideOff["Sidebar: Issuance without RM Issuance"]
    Side --> RmList["RM Issuance list / rekap / import"]
    RmList -->|Catat, row edit| Save["Dialog Catat (RM picker)"]
    RmList -->|Kunci, row lock| Lock["Dialog Kunci (RM picker)"]
    Url["Direct URL /inventory/issuance/rm*"] -->|flag false| Info["Info page, no actions"]
    FgList["FG Issuance list"] -->|Catat| FgSave["Dialog Catat (FG picker, no PENDING)"]
    Settings["Forecast Settings save"] -->|refresh /api/auth/me| Shell
    Planner["Forecast RM list"] -->|hover a month| Tip["Tooltip: RM Issuance + BOM"]
    Admin["Role editor"] -->|flag false| Hidden["RM Issuance keys hidden"]
```

Entry points: warehouse staff and PPIC → sidebar Issuance; planners → Forecast RM; RBAC admin → role editor.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/inventory/issuance/rm` (+ `/rekap`, `/import`) | RM Issuance list, rekap, import | `inventory:rm-issuance:read` | Catat (`:write`), Kunci (`:lock`), Import (`:import`), Export (`:export`) | changed: info page when the flag is false |
| `/inventory/issuance/fg` | FG Issuance | `inventory:fg-issuance:read` | Catat (`inventory:fg-issuance:write`) | changed: FG picker |
| `/forecast/rm` | Forecast RM / Rekomendasi | `forecast:rm:read` | – | changed: usage tooltip |
| Role editor (RBAC) | Grant permissions to a role | existing RBAC keys | save role | changed: hides the RM Issuance scope when the flag is false |
| Forecast Settings | Toggle FG Forecast | `forecast:settings` | save | changed: refreshes the bootstrap after save |

## Elements

### Sidebar (app shell)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Issuance → RM Issuance item | – | → `/inventory/issuance/rm`; shown only when `rm_issuance_enabled` is true | `inventory:rm-issuance:read` | AC11 |

### RM Issuance `/inventory/issuance/rm`, `/rekap`, `/import` (flag false)

Floorplan: initial page with one `Alert` (info), no table, no toolbar (DS-M01).

```
┌──────────────────────────────────────────────────────────────┐
│ Pengeluaran RM                                               │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ (i) RM Issuance nonaktif karena FG Forecast aktif.       │ │
│ │     Kebutuhan RM dihitung dari FG Forecast dan BOM.      │ │
│ └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Info `Alert` | text "RM Issuance nonaktif karena FG Forecast aktif." | none | `inventory:rm-issuance:read` | AC12 |

### RM Issuance (flag true): dialogs Catat and Kunci

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| RM picker | `rm_slug`, `rm_barcode`, `rm_name`, `rm_unit` | search → `GET /api/app/inventory/issuance/rm?search&take=50&sortBy=rm_name&sortOrder=asc` | `inventory:rm-issuance:read` | AC1, AC3 |
| Simpan / Kunci | `channels[].qty`, `year`, `month` | existing save and lock endpoints | `:write`, `:lock` | AC3, AC5, AC6 |

The picker shows every RM the list shows (BR1). It no longer calls `GET /inventory/rm`, so it
no longer needs `inventory:rm:read`.

### FG Issuance dialogs Catat and Kunci

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG picker | `slug`, `code`, `name` | search → `GET /api/app/inventory/fg?search&take=50&exclude_status=PENDING` | `inventory:fg:read` (unchanged) | AC15 |

### Forecast RM `/forecast/rm`: column Riwayat Pemakaian

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Month cell | `sales_history[].actual_sales` (total) | – | `forecast:rm:read` | AC17 |
| Tooltip on hover or focus | "RM Issuance" `sales_history[].rm_issuance`, "BOM" `sales_history[].bom_usage` | – | `forecast:rm:read` | AC18 |

Tooltip: shadcn `Tooltip` on a focusable cell (no `title`, DS-N04). Numbers use `formatQty`.
Print and CSV keep the total only (BR10).

### Role editor

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Scope "Inventory — RM Issuance" | keys `inventory:rm-issuance:*` | hidden when `rm_issuance_enabled` is false; a save keeps the hidden grants | existing RBAC keys | AC13 |

## Permission matrix

| Action (permission) | Warehouse staff | PPIC planner | Forecast admin | RBAC admin |
|---|---|---|---|---|
| See RM Issuance menu, flag true (`inventory:rm-issuance:read`) | allow | allow | deny | deny |
| See RM Issuance menu, flag false | deny | deny | deny | deny |
| Catat / Kunci / Import RM Issuance, flag true (`:write`, `:lock`, `:import`) | allow | allow | deny | deny |
| Catat / Kunci / Import RM Issuance, flag false | deny | deny | deny | deny |
| Read Forecast RM tooltip (`forecast:rm:read`) | deny | allow | allow | deny |
| Toggle FG Forecast (`forecast:settings`) | deny | deny | allow | deny |
| Edit role keys (RBAC keys) | deny | deny | deny | allow |

## List loading mode (user decision, FD04)

No new list screen. The RM Issuance list keeps its paged mode.
