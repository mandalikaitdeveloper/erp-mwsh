# Issuance mode — UI

Status: implemented ([2026-11-30-issuance-forecast-eligibility](../../../plans/2026-11-30-issuance-forecast-eligibility.md))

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

| Route | Floorplan (DS-F01) | Route guard (unchanged) | Change | Status |
|---|---|---|---|---|
| `/inventory/issuance/rm` | list report | `inventory:rm-issuance:read` | flag false → info page; the list query does not run | implemented |
| `/inventory/issuance/rm/rekap` | list report | `inventory:rm-issuance:read` | flag false → info page; the rekap query does not run | implemented |
| `/inventory/issuance/rm/import` | wizard-like import page (existing deviation) | `inventory:rm-issuance:import` | flag false → info page; an import already in progress keeps its read-only progress panel, and its final result stays until the user dismisses it or leaves | implemented |
| `/inventory/issuance/fg` | list report | `inventory:fg-issuance:read` | FG picker without PENDING | implemented |
| `/forecast/rm` | list report (filter row above the table, `features/forecast/rm/components/index.tsx:243-246`) | `forecast:rm:read` | usage tooltip; FormulaHint text | implemented |
| `/forecast/settings` | object page (form sections) | `forecast:read` (save: `forecast:settings`) | refetch the flag after save | implemented |
| Struktur Organisasi (RBAC) | existing org chart (desktop `OrgChartCanvas`, mobile `OrgTreeList`, `org-chart-panel.tsx:87-109`) → position sheet (`role-sheet.tsx`) → `PermissionsDialog` (`role-sheet.tsx:143-149`); known deviation kept: chart, not a DS-F01 floorplan | any RBAC read key (`role.route.ts:17-18`); save `system:role:manage` | RM Issuance scope hidden while the flag is false; the server keeps the role's RM Issuance keys | implemented |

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
| Saving | – | existing busy button (DS-M04) | – | – |
| Save answer lost (network) | error text in the dialog (existing, `bulk-save-dialog.tsx:115-123`) | known deviation kept: no DS-M07 uncertain-outcome state. A resubmit cannot create a second row (unique key per RM, channel, month). A successful resubmit overwrites the qty again, including a change made by another user meanwhile, and writes another activity log entry. A resubmit can also be rejected (row locked meanwhile: 409 `ISSUANCE_LOCKED`; mode turned active: 409 `RM_ISSUANCE_DISABLED`) and then writes nothing | – | – |
| Save error 409 `RM_ISSUANCE_DISABLED` | toast "RM Issuance nonaktif karena FG Forecast aktif" | set the flag false, close the dialog, show the info page, refetch the flag | – | AC28 |

### RM Issuance dialog Kunci (flag true)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| RM picker | as Catat | as Catat | `inventory:rm-issuance:read` | AC26 |
| Periode, channel, action | `year`, `month`, `channel_code` (optional), `action` (`lock` \| `unlock`) | → `POST /api/app/inventory/issuance/rm/lock` | `inventory:rm-issuance:lock` | AC26 |
| Error 409 `RM_ISSUANCE_DISABLED` | toast as Catat | as Catat | – | AC28 |

### RM Issuance import, job status

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Progress panel, failed | `failedReason` `RM_ISSUANCE_DISABLED` → "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif." | `GET /api/app/inventory/issuance/rm/import/status/:import_id` (HTTP 200); this reason hides "Mulai Import Baru" at once, whatever the flag, sets the flag false, and refetches it under the session guard; the message stays until dismissal or navigation | `inventory:rm-issuance:import` | AC36 |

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
| Flag refresh failed after a confirmed save | warning `Alert` "Pengaturan tersimpan, tetapi menu belum diperbarui." + "Muat Ulang" | Muat Ulang → refetch `GET /api/auth/me` | – | AC27 |

### Role editor

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Scope "Inventory — RM Issuance" | keys `inventory:rm-issuance:*` | hidden while the flag is false; left out of the diff | any RBAC read key | AC13 |
| Simpan role | visible selection | existing role update; the server keeps the role's current RM Issuance keys while off | `system:role:manage` | AC13, AC38 |
| Salin dari role | source keys | while the scope is hidden, the copy drops the source's RM Issuance keys and keeps the target's loaded ones; the payload never carries a source RM Issuance key, also when the save happens after the mode turned inactive | `system:role:manage` | AC30 |

### RM master `/inventory/rm` (legacy Inventory → RM)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Others checkbox (create and edit forms, `rm-form-fields.tsx`) | `is_others` | hidden while `rm_issuance_enabled` is false; the form keeps and sends the stored value (create: `false`) | `inventory:rm:create` / `:update` (unchanged) | AC41 |
| Bulk "Others" action (selection bar, `BulkOthersDialog`) | `is_others` | hidden while `rm_issuance_enabled` is false | existing bulk key (unchanged) | AC42 |
| Others column | `is_others` | read-only, both modes | `inventory:rm:read` | AC42 |

## Known deviations kept

| Rule | Where | Reason |
|---|---|---|
| DS-M07 | RM Issuance dialog Catat has no uncertain-outcome state (`bulk-save-dialog.tsx:115-123`) | Existing; this change does not touch the save flow. One row per RM, channel, and month holds; a resubmit is not free of effects (see Catat) |
| DS-F01 | Struktur Organisasi is an org chart with a sheet and a dialog | Existing RBAC screen |
| DS-F01 | RM Issuance import page is wizard-like without the DS-F05 summary step | Existing import page |

## Permission matrix

| Action (permission) | Warehouse staff | PPIC planner | Forecast admin | RBAC admin |
|---|---|---|---|---|
| See Raw Material menu, flag true (`inventory:rm-issuance:read`) | allow | allow | deny | deny |
| See Raw Material menu, flag false | deny | deny | deny | deny |
| Open RM Issuance URL, flag false (route guard) | allow (info page) | allow (info page) | deny | deny |
| Catat / Kunci / Import, flag true (`:write`, `:lock`, `:import`) | allow | allow | deny | deny |
| Catat / Kunci / Import, flag false | deny | deny | deny | deny |
| Print RM Issuance, flag true (`inventory:rm-issuance:read`) | allow | allow | deny | deny |
| CSV RM Issuance, flag true (`inventory:rm-issuance:export`) | allow | allow | deny | deny |
| Open role editor (any RBAC read key) | deny | deny | deny | allow |
| FG picker (`inventory:fg:read`) | allow | allow | deny | deny |
| Read Forecast RM and tooltip (`forecast:rm:read`) | deny | allow | allow | deny |
| Open Forecast Settings (`forecast:read`) | deny | allow | allow | deny |
| Save FG Forecast toggle (`forecast:settings`) | deny | deny | allow | deny |
| Edit role keys (`system:role:manage`) | deny | deny | deny | allow |

Roles are examples; the keys decide. A system position passes every check.

## List loading mode (user decision, FD04)

No new list screen. The RM Issuance list keeps its paged mode.
