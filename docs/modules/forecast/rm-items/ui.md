# RM Recommendation on items — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/rm/`, `apps/web/src/features/forecast/settings/`.
Routes: `apps/web/src/app/(application)/forecast/rm.tsx`, `/forecast/rm-tmp` (from the back-merge of #843).
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-item-s3b-rm-recommendation.md` (S3b-1), `docs/qa/2026-12-10-item-s3b2-rm-engine.md` (S3b-2).

Status: S3b-1 implemented on `feature/item-s3b-rm-recommendation` ([plan S3b-1](../../../plans/2026-12-09-item-s3b1-rm-recommendation.md), PR #856); S3b-2 implemented on `feature/item-s3b2-rm-engine` ([plan S3b-2](../../../plans/2026-12-10-item-s3b2-rm-engine.md)). This is a delta on existing screens. No new route. Labels stay (user, 2026-12-09). Data names come
from `@erp/shared` after the contract lock (`api.md`).

## Screen design decisions

| Screen | Task | Floorplan | Create or edit | Primary action | Decision |
|---|---|---|---|---|---|
| `/forecast/rm` (Master RM, no group) | A planner reviews the need and the stock of every planned item per month (daily) | list report (unchanged) | – | Run (unchanged; S3b-2 mode only) | Identity: first column "SKU" (DS-G02), then "Nama" with a type chip `FG` or `RM`. Column "Di QC" removed; "Stok" is one live total (BR8). With FG Forecast active, `/forecast/rm` without a group opens FFO (`rmMasterRedirectGroup`, unchanged from staging). "Belum SO bulan ini" mark and the paired FG stock hover removed (ID4, ID5) |
| `/forecast/rm?group=FFO\|FP_IMPORT\|FP_LOCAL` | A planner writes Work Orders and signs the group per month (daily) | list report (unchanged) | dialogs (unchanged) | unchanged | Same identity change. Stock: no own "Stok" column; the Net Stock cell shows "Stok: n", the one live total (BR8), next to Net Stock and "Stok + Open PO"; "Di QC" removed. Open PO shows 0 for items until S4 (BR9); the "≠ WO" mark has no data until S4 |
| `/forecast/rm?group=TESTER` (Kertas Tester) | A planner plans KT and KA items (weekly) | list report (unchanged) | dialogs (unchanged) | unchanged | Rows: flagged FG items `KT*` and RM items `KA-*` (BR11). Anchor-first order, pack and yield columns, and the "Rekomendasi Base" column are removed (BR12). Order: KA rows first, then KT rows, each by SKU |
| `/forecast/rm-tmp` (Recommendation Sementara) | A planner reads the Sementara numbers (daily) | list report (unchanged copy) | – | – | Same identity and stock changes as `/forecast/rm`; no Finalize, Unfinalize, or sign-off (BR18) |
| Dialogs: Work Order, Work Order history, need override, visibility, note, note history, model history, open PO, safety ratio, total need, finalize, reset, bulk reset, run | unchanged tasks | dialog (unchanged) | dialog | unchanged | Title and body name the item by SKU and name, not by RM code |
| `/forecast/settings` | A forecast admin edits settings | object page (unchanged) | – | unchanged | The section "Grup Anchor" is removed (BR12). The buffer section and the recommendation horizon settings stay |
| Sidebar "Forecast RM" and "Sementara" | – | – | – | – | Labels unchanged: Master RM, FFO, FP Import, FP Local, Kertas Tester. With FG Forecast active the groups read "Rekomendasi" and "Rekomendasi Sementara" (QA Q2, user 2026-12-09) |

List loading mode: no new list screen. Each list keeps its current mode and page size.

RM_ENGINE mode (FG Forecast inactive, S3b-2): `/forecast/rm` and Sementara list the item rows; the S3b-1 Alert
"Mode RM Issuance untuk item belum tersedia." is removed. Run dialog result: the message, "N RM diproses, M dilewati", and the list of
skipped SKUs (no visible caption; accessible name "Item yang dilewati"); with skipped SKUs the dialog stays open until "Tutup", otherwise it closes after 1 s.

## Screen flow

```mermaid
flowchart LR
  side["Sidebar Forecast RM"] --> master["/forecast/rm (Master RM)"]
  side --> grp["/forecast/rm?group=… (FFO, FP Import, FP Local, Kertas Tester)"]
  sem["Sidebar Sementara"] --> tmp["/forecast/rm-tmp"]
  master -->|"baris: Override, Catatan, Riwayat model"| dlg{{"dialog per item"}}
  grp -->|"Work Order"| wo{{"Work Order dialog"}}
  wo -->|"Simpan"| grp
  grp -->|"Tanda tangan / Batalkan"| so{{"Sign-off confirm"}}
  so --> grp
  master -->|"Run (FG Forecast nonaktif)"| run{{"Run dialog"}}
  set["/forecast/settings"] -->|"buffer, horizon"| set
```

Entry per role: the planner enters from the sidebar "Forecast RM". The maker and the approver sign from a group tab.
The forecast admin enters `/forecast/settings`.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm` | Item need, safety, stock, recommendation; Master and group tabs | `forecast:rm:read` | unchanged keys (BR20) | implemented (S3b-1: identity, stock, TESTER, anchor removal) |
| `/forecast/rm-tmp` | Sementara copy | `forecast:rm:read` | the actions of `/forecast/rm` with the same keys (Run, override, visibility, note, Work Order, CSV, print), except Finalize, Unfinalize, and sign-off (BR18) | implemented (S3b-1: identity, stock) |
| `/forecast/settings` | Settings | `forecast:read` | buffer (`forecast:rm:buffer`), horizon (`forecast:rm:horizon-settings`) | implemented (S3b-1: anchor section removed) |

## Elements

### Recommendation list `/forecast/rm` and `/forecast/rm-tmp`

Floorplan: list report (unchanged). Only the identity, stock, and tester parts change.

```wireframe
Sidebar @sidebar | Forecast RM · Master RM @primary
Cari SKU atau nama… | Kategori | Periode | Run @primary
Table: SKU | Nama [FG|RM] | Riwayat | M1 … Mn | Safety | Stok | Open PO | Total Need | Rekomendasi | Work Order | Catatan @table
```

The wireframe shows Master RM. The group tables (FFO, FP Import, FP Local, Kertas Tester, and their `/forecast/rm-tmp` copies) have no own Stok column: the Net Stock cell shows "Stok: n" (BR8).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "SKU" (first data column) | `sku` | sort → `GET /api/app/forecast/rm?sortBy=sku` | `forecast:rm:read` | AC1, AC2 |
| Column "Nama" with chip | `name`, `item_type`, `uom` | – | `forecast:rm:read` | AC1 |
| Search | – | `GET /api/app/forecast/rm?search` (SKU or name) | `forecast:rm:read` | AC1 |
| Filter "Kategori" | item categories of planned items (`slug`, `name`) | `GET /api/app/forecast/rm?category_slugs` | `forecast:rm:read` | AC1 |
| Month columns (need) | `planning.monthly[]` (`source_need`, `override_need`, `effective_need`); RM_ENGINE: `monthly_data[]` | – | `forecast:rm:read` | AC6, AC7, AC8, AC15 |
| Column "Safety" | `planning.safety_stock`; RM_ENGINE: `effective_safety_stock` | – | `forecast:rm:read` | AC9 |
| Column "Stok" | `current_stock` (one live total; `in_qc_quantity`, `stock_last_balance`, `paired_fg_stock` leave the contract) | – | `forecast:rm:read` | AC10, AC11 |
| Column "Open PO" | `open_po_quantity`, `open_po_monthly` (0 and empty until S4) | open PO dialog → `GET /api/app/forecast/rm/:item_id/open-po` | `forecast:rm:read` | AC12 |
| Column "Rekomendasi" | `recommendation_quantity`, `recommendation_correction` | – | `forecast:rm:read` | AC8, AC9, AC15 |
| Column "Work Order" | `work_order_quantity`, `work_order_status`, `work_order_id`, `work_order_version` | Work Order dialog → `PUT /api/app/forecast/rm/workorder`, `DELETE /api/app/forecast/rm/workorder/:item_id` | `forecast:rm:workorder-write` | AC17, AC24, AC25 |
| Work Order panel: approve and correction | `work_order_status`, `work_order_version`, the correction quantity, reason, and version | Setujui → `POST /api/app/forecast/rm/workorder/:item_id/approve`; Simpan koreksi → `PUT …/:item_id/correction`; Hapus koreksi (ConfirmDialog) → `DELETE …/:item_id/correction` | the `purchase:po:{fragrance,local,import}:candidate-approve` or `candidate-correction` key of the item's Purchase bucket (BR13; `api.md` rows 40–41) | AC17b |
| Need override (cell action) | `planning.monthly[].override_need` | `PUT /api/app/forecast/rm/planning/override`, `DELETE …/planning/override/:item_id` | `forecast:rm:adjust` | AC4 |
| Visibility toggle | `planning.hidden_at` | `PATCH /api/app/forecast/rm/planning/visibility` (`item_ids`) | `forecast:rm:adjust` | AC4 |
| Column "Catatan" | `note` (text, `version`) | `PUT /api/app/forecast/rm/notes/:item_id`, history `GET …/notes/:item_id/history` | `forecast:rm:adjust` / `read` | AC21 |
| Run (Master, FG Forecast inactive; S3b-2) | – | `POST /api/app/forecast/rm/run` (`item_id?`) | `forecast:rm:run` | AC27–AC31 |
| Finalize, Unfinalize, period delete (not on `rm-tmp`) | – | `PATCH …/finalize`, `PATCH …/unfinalize`, `DELETE …/period` | `forecast:rm:finalize`, `unfinalize` | AC23 |
| CSV, print | report columns (`sku`, `name` replace `rm_code`, `rm_name`; no `in_qc`) | `GET /api/app/forecast/rm/export` (`export_mode`, `export_columns`, `selected_item_ids`; `rm.service.ts` `exportCsv` via `use.planning-report.ts`), `POST /api/app/forecast/rm/report/csv`, `/report/print`; `GET …/planning/report` | `forecast:rm:read` | AC10, AC23 |

### Kertas Tester tab `/forecast/rm?group=TESTER`

```wireframe
Forecast RM · Kertas Tester @primary
Table: SKU | Nama [FG|RM] | M1 … Mn | Safety | Net Stock ("Stok: n") | Total Need | Rekomendasi | Work Order @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Rows | KA RM items first, then flagged KT FG items, each by `sku` | `GET /api/app/forecast/rm?group=TESTER` | `forecast:rm:read` | AC14, AC15 |
| Removed | pack, yield, "Rekomendasi Base", anchor chip, minimum order packs | – | – | AC16 |

### Sign-off block (group tabs; not on `rm-tmp`)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "Dibuat Oleh" / "Diketahui Oleh" / stage | sign-off rows, `stage`, `status` (VALID, STALE) | `POST /api/app/forecast/rm/sign-off`, `/revoke`, `/approver`, `/approver/revoke` | unchanged (wo-signature BR3) | AC5, AC18 |

### Forecast Settings `/forecast/settings`

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Section "Grup Anchor" | – | removed; `GET /api/app/forecast/rm/anchor-groups` → 422 (reads as `/:item_id`) | – | AC16 |

## Permission matrix

| Action | Planner (`forecast:rm:read`, `adjust`, `workorder-write`) | Maker (`+ finalize`) | Approver (purchase candidate-approve key) | Forecast admin (`forecast:read`, `rm:buffer`, `rm:horizon-settings`) | User without `forecast:rm:read` |
|---|---|---|---|---|---|
| Open `/forecast/rm`, `/forecast/rm-tmp` | allow | allow | deny | deny | deny |
| Save or reset a Work Order | allow | allow | deny | deny | deny |
| Approve an item Work Order from the Recommendation (BR13) | deny | deny | allow with the `candidate-approve` key of the item's bucket and `forecast:rm:read` | deny | deny |
| Save or clear a recommendation correction (BR13) | deny unless the `candidate-correction` key of the item's bucket | deny unless that key | deny unless that key | deny | deny |
| Override, visibility, note | allow | allow | deny | deny | deny |
| Maker sign or revoke | deny | allow | deny | deny | deny |
| Approver sign or revoke | deny | deny | allow | deny | deny |
| Edit buffer and horizon settings | deny | deny | deny | allow | deny |
| Run (S3b-2) | deny unless `forecast:rm:run` | deny unless `forecast:rm:run` | deny | deny | deny |
