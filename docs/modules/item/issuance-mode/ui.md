# Item issuance mode — UI

Status: implemented ([2026-11-30-item-issuance-mode](../../../plans/2026-11-30-item-issuance-mode.md))

The mode comes from `account.features.rm_issuance_enabled` of the bootstrap `GET /api/auth/me`
(forecast/issuance-mode BR5). Every screen below reads that one flag through
`useRmIssuanceEnabled()`. Until the flag arrives, the web treats RM Issuance as disabled. No
screen reads `GET /forecast/settings` for it.

## Screen design decisions

| Screen | Floorplan (DS-F01) | Dialog or page | Primary action | Message channel | Decision |
|---|---|---|---|---|---|
| `/item/issuance/rm`, `/rekap`, `/import` while the flag is false | initial page (DS-M01): one info `Alert`, no table, no toolbar | page | none | inline `Alert` | Same info page as RM Issuance (#609 AC12); title of the item page ("Issuance Raw Material") |
| Catat panel, lock panel, import page while the flag turns false during a write | unchanged | unchanged | unchanged | toast (409) + switch to the info page | Same as #609: the 409 turns the flag false and the page re-renders as the info page |
| RM item form (side panel) while the flag is false | unchanged object form | side panel (unchanged) | Simpan (unchanged) | – | Others checkbox not rendered; the form keeps the loaded value |
| RM item list while the flag is false | list report (unchanged) | – | unchanged | – | Selection menu without "Ubah Others"; column and filter stay |
| Role editor while the flag is false | existing `PermissionsDialog` (known deviation kept) | dialog (unchanged) | Simpan (unchanged) | – | Scope of `item:rm-issuance:*` hidden like `inventory:rm-issuance:*` |

## Screen flow

```mermaid
flowchart LR
    Shell["App shell<br/>(bootstrap /api/auth/me)"] -->|flag true| Side["Sidebar: Issuance → Raw Material"]
    Shell -->|flag false or not loaded| SideOff["Sidebar: Issuance without Raw Material"]
    Side --> RmList["Item RM issuance list / rekap / import"]
    RmList -->|Catat, row edit| Catat["Panel Catat"]
    RmList -->|Kunci, row lock| Lock["Panel Kunci"]
    Url["Direct URL /item/issuance/rm*"] -->|flag false| Info["Info page, no actions"]
    Catat -->|409 RM_ISSUANCE_DISABLED| Info
    Lock -->|409 RM_ISSUANCE_DISABLED| Info
    RmList -->|import job failed_code RM_ISSUANCE_DISABLED| Info
    ItemRm["Item RM list / form"] -->|flag false| NoOthers["No Others checkbox, no Ubah Others"]
    Admin["Role editor"] -->|flag false| Hidden["item:rm-issuance scope hidden, grants kept"]
```

Entry points: warehouse staff and PPIC → sidebar Issuance; item admin → Item → Raw Material;
RBAC admin → role editor.

## Screens

Floorplans stay as they are; only the elements below change.

| Route | Floorplan (DS-F01) | Route guard (unchanged) | Change | Status |
|---|---|---|---|---|
| `/item/issuance/rm` | list report | `item:rm-issuance:read` | flag false → info page; the list query does not run | implemented |
| `/item/issuance/rm/rekap` | list report | `item:rm-issuance:read` | flag false → info page; the rekap query does not run | implemented |
| `/item/issuance/rm/import` | import page (existing) | `item:rm-issuance:import` | flag false → info page; an import already in progress keeps its read-only progress panel, and its final result stays until the user dismisses it or leaves (as #609) | implemented |
| `/item/issuance/fg*` | unchanged | `item:fg-issuance:*` | none | – |
| `/item/rm` (list, form side panel) | list report + side panel | `item:rm:read`; form `item:rm:write` | flag false → no Others checkbox, no "Ubah Others" | implemented |
| `/item/fg` | unchanged | `item:fg:*` | none ("Ubah Others" stays) | – |
| Role editor (`PermissionsDialog`) | existing | any RBAC read key; save `system:role:manage` | `item:rm-issuance:*` scope hidden while the flag is false | implemented |

The route guard runs first; the info page shows only to a user who passes it.

## Elements

### Sidebar

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Issuance → Raw Material (`/item/issuance/rm`) | – | shown only when `rm_issuance_enabled` is true (`requiresRmIssuance`) | `item:rm-issuance:read` | AC11 |
| Issuance → Finish Goods | – | unchanged | `item:fg-issuance:read` | AC11 |

### Item RM issuance pages (flag false)

Floorplan: initial page with one info `Alert`, no table, no toolbar (DS-M01).

```
┌──────────────────────────────────────────────────────────────┐
│ Issuance Raw Material                                        │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ (i) RM Issuance nonaktif karena FG Forecast aktif.       │ │
│ │     Kebutuhan RM dihitung dari FG Forecast dan BOM.      │ │
│ └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | page title of the route (`ISSUANCE_TITLE.rm`, "Rekap …", "Import …") | – | route guard | AC12 |
| Info `Alert` | fixed text above | none | route guard | AC12 |

### Item RM issuance writes (flag true, then rejected)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Panel Catat → Simpan | – | `PUT /api/app/item/issuance/rm`; 409 `RM_ISSUANCE_DISABLED` → toast "RM Issuance nonaktif karena FG Forecast aktif", flag false, info page | `item:rm-issuance:write` | AC7 |
| Panel Kunci → Kunci / Buka | – | `POST /api/app/item/issuance/rm/lock`; same 409 handling | `item:rm-issuance:lock` | AC7 |
| Import → Pratinjau, Proses | – | `POST …/rm/import/preview`, `POST …/rm/import/execute`; same 409 handling | `item:rm-issuance:import` | AC7 |
| Import progress | `state`, counts, `failed_reason`, `failed_code` | `GET …/rm/import/status/:import_id`; `failed_code = RM_ISSUANCE_DISABLED` → message "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.", flag false | `item:rm-issuance:import` | AC9 |

### Item RM form and list (flag false)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Form checkbox Others | `is_others` | not rendered; `PUT /api/app/item/rm/:id` sends the loaded `is_others` | `item:rm:write` | AC13, AC15 |
| Selection menu "Ubah Others" (RM list) | – | not rendered; FG list unchanged | `item:rm:write` | AC14 |
| Column and filter Others | `is_others` | unchanged | `item:rm:read` | AC14 |

### Role editor (flag false)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Scope of `item:rm-issuance:*` | – | hidden; the save body leaves the role's loaded keys of that prefix; `PUT /api/app/rbac/roles/:id/permissions` keeps the stored ones | `system:role:manage` | AC16, AC17 |

## Permission matrix

| Role \ action | Read RM item issuance (API) | Open RM item issuance pages | Save, lock, import RM item issuance | See Others in RM item form | Grant `item:rm-issuance:*` in role editor |
|---|---|---|---|---|---|
| Holder of `item:rm-issuance:*`, flag true | allow | allow | allow | allow (with `item:rm:write`) | allow (with `system:role:manage`) |
| Holder of `item:rm-issuance:*`, flag false | allow | deny (info page) | deny (409) | deny (hidden) | deny (hidden; stored grants kept) |
| No `item:rm-issuance:*` key | deny (403) | deny (route guard) | deny (403) | per `item:rm:write` | per `system:role:manage` |
