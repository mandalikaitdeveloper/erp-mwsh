# Issuance mode — UI

Status: planned ([2026-11-30-issuance-forecast-eligibility](../../../plans/2026-11-30-issuance-forecast-eligibility.md))

The mode comes from `account.features.rm_issuance_enabled` in the bootstrap `GET /api/auth/me`
(BR5). Every screen below reads that one flag. Until the flag arrives, the web treats RM
Issuance as disabled. No screen reads `GET /forecast/settings` for it.

## Screen flow

```mermaid
flowchart LR
    Shell["App shell<br/>(bootstrap /api/auth/me)"] -->|flag true| Side["Sidebar: Issuance → Raw Material"]
    Shell -->|flag false or not loaded| SideOff["Sidebar: Issuance without Raw Material"]
    Side --> RmList["RM Issuance list / rekap / import"]
    RmList -->|Catat, row edit| Save["Dialog Catat"]
    RmList -->|Kunci, row lock| Lock["Dialog Kunci"]
    Url["Direct URL /inventory/issuance/rm*"] -->|flag false| Info["Info page, no actions"]
    Save -->|409 RM_ISSUANCE_DISABLED| Info
    FgList["FG Issuance list"] -->|Catat| FgSave["Dialog Catat (FG picker without PENDING)"]
    Settings["Forecast Settings save"] -->|fetch /api/auth/me| Shell
    Planner["Forecast RM list"] -->|hover a month| Tip["Tooltip: RM Issuance + BOM"]
    Admin["Role editor"] -->|flag false| Hidden["RM Issuance scope hidden, grants kept"]
```

Entry points: warehouse staff and PPIC → sidebar Issuance; planners → Forecast RM; RBAC admin →
role editor; forecast admin → Forecast Settings.

## Screens

Floorplans stay as they are (known deviations kept); only the elements below change.

| Route | Purpose | Route guard (unchanged) | Change | Status |
|---|---|---|---|---|
| `/inventory/issuance/rm` | RM Issuance list | `inventory:rm-issuance:read` | flag false → info page; the list query does not run | planned |
| `/inventory/issuance/rm/rekap` | RM Issuance rekap | `inventory:rm-issuance:read` | flag false → info page; the rekap query does not run | planned |
| `/inventory/issuance/rm/import` | RM Issuance import | `inventory:rm-issuance:import` | flag false → info page; job status shows `RM_ISSUANCE_DISABLED` | planned |
| `/inventory/issuance/fg` | FG Issuance | `inventory:fg-issuance:read` | FG picker without PENDING | planned |
| `/forecast/rm` | Forecast RM / Rekomendasi | `forecast:rm:read` | usage tooltip; FormulaHint text | planned |
| `/forecast/settings` | Forecast Settings | `forecast:read` (save: `forecast:settings`) | refetch the flag after save | planned |
| Role editor (RBAC) | Grant keys to a role | `system:role:read` keys (save: `system:role:manage`) | RM Issuance scope hidden while the flag is false; grants kept | planned |

The route guard runs first; the info page shows only to a user who passes it.

## Elements

### Sidebar

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Issuance → Raw Material | – | → `/inventory/issuance/rm`; shown only when `rm_issuance_enabled` is true | `inventory:rm-issuance:read` | AC11 |
| Issuance group | – | hidden when no child is visible (existing filter) | child keys | AC11 |

### RM Issuance pages (flag false)

Floorplan: initial page with one info `Alert`, no table, no toolbar (DS-M01).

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
| Info `Alert` | fixed text | none | route guard | AC12 |

### RM Issuance dialog Catat (flag true)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| RM picker | `rm_slug`, `rm_barcode`, `rm_name`, `rm_unit` | search → `GET /api/app/inventory/issuance/rm?search&take=50&sortBy=rm_name&sortOrder=asc` | `inventory:rm-issuance:read` | AC3, AC29 |
| Periode, channel qty | `year`, `month`, `channels[].channel_code`, `channels[].qty` | Simpan → `PUT /api/app/inventory/issuance/rm` | `inventory:rm-issuance:write` | AC3, AC5, AC6 |
| Save error 409 `RM_ISSUANCE_DISABLED` | message | close dialog, refetch the flag, show the info page | – | AC28 |

### RM Issuance dialog Kunci (flag true)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| RM picker | as Catat | as Catat | `inventory:rm-issuance:read` | AC26 |
| Periode, channel, action | `year`, `month`, `channel_code` (optional), `action` (`lock` \| `unlock`) | → `POST /api/app/inventory/issuance/rm/lock` | `inventory:rm-issuance:lock` | AC26 |

Picker states: loading → existing spinner; no hit → "Tidak ada RM"; a selected RM outside the 50
hits stays selected (its label comes from the row or the last search).

### FG Issuance dialogs Catat and Kunci

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG picker | `slug`, `code`, `name` | search → `GET /api/app/inventory/fg?search&take=50&exclude_status=PENDING` | `inventory:fg:read` (unchanged) | AC15 |

### Forecast RM `/forecast/rm`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Riwayat Pemakaian month cell | `sales_history[].actual_sales` (total) | – | `forecast:rm:read` | AC17 |
| Tooltip on hover or focus | "RM Issuance" `sales_history[].rm_issuance`, "BOM" `sales_history[].bom_usage` | – | `forecast:rm:read` | AC18 |
| Safety Stok (Avg) FormulaHint | text "AVG(pemakaian RM: RM Issuance + BOM, N bulan terakhir)" | – | `forecast:rm:read` | AC20 |

Tooltip: shadcn `Tooltip` on a focusable cell (no `title`, DS-N04). Numbers use `formatQty`.
Print and CSV keep the total only (BR10).

### Forecast Settings

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG Forecast toggle + Simpan | `fg_forecast_active` | existing settings save; on success fetch `GET /api/auth/me` and hydrate the flag | `forecast:settings` | AC27 |
| Refresh failure | – | keep the old flag; no message (the next bootstrap corrects it) | – | AC27 |

### Role editor

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Scope "Inventory — RM Issuance" | keys `inventory:rm-issuance:*` | hidden while the flag is false | `system:role:read` keys | AC13 |
| Simpan role | visible selection | existing role update; payload adds the target role's current RM Issuance keys while hidden | `system:role:manage` | AC13 |
| Salin dari role | source keys | never copies the source's RM Issuance keys while hidden; keeps the target's | `system:role:manage` | AC30 |

## Permission matrix

| Action (permission) | Warehouse staff | PPIC planner | Forecast admin | RBAC admin |
|---|---|---|---|---|
| See Raw Material menu, flag true (`inventory:rm-issuance:read`) | allow | allow | deny | deny |
| See Raw Material menu, flag false | deny | deny | deny | deny |
| Open RM Issuance URL, flag false (route guard) | allow (info page) | allow (info page) | deny | deny |
| Catat / Kunci / Import, flag true (`:write`, `:lock`, `:import`) | allow | allow | deny | deny |
| Catat / Kunci / Import, flag false | deny | deny | deny | deny |
| Print / CSV RM Issuance, flag true (`:export`) | allow | allow | deny | deny |
| FG picker (`inventory:fg:read`) | allow | allow | deny | deny |
| Read Forecast RM and tooltip (`forecast:rm:read`) | deny | allow | allow | deny |
| Open Forecast Settings (`forecast:read`) | deny | allow | allow | deny |
| Save FG Forecast toggle (`forecast:settings`) | deny | deny | allow | deny |
| Edit role keys (`system:role:manage`) | deny | deny | deny | allow |

Roles are examples; the keys decide. A system position passes every check.

## List loading mode (user decision, FD04)

No new list screen. The RM Issuance list keeps its paged mode.
