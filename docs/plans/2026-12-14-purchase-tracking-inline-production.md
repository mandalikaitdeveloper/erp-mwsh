# Plan: PO Tracking item rows with inline production status (frontend only)

Branch: `feature/purchase-tracking-inline-production` · Tier: Standard · Module: `docs/modules/purchase/tracking/`
Status: discovery (Ready stop pending). The plan, design delta, and tasks follow after Ready.

## Discovery

### Problem and impact

- **Problem.** On PO Tracking, a buyer changes production status only through a pencil icon that opens the dialog
  `Progres Produksi Supplier`. That dialog has a stage dropdown (`Menunggu`, `Diproduksi supplier`, `Siap kirim`) that
  repeats what `Tandai Selesai` already sets. The `Item PO` table puts five stacked lines in one cell.
  The sidebar icons of `PO Tracking` and `PO Delivery` do not match their jobs.
- **Who.** Purchasing staff (tracking write key). Read-only users see the same layout without buttons.
- **Outcome.** The buyer marks an item finished from its row in one click. The item table is easy to scan.
  The sidebar shows two distinct icons that match the screens.
- **Success signal.** A buyer finishes a started item without opening a dialog. The dialog has no stage field.
  Each row shows at most two buttons.
- **Non-goals.** No API, contract, or permission change. No new shipment rule (BR38 stays). No change to the lists
  (`/purchase/tracking`, `/purchase/delivery`), KPI tiles, `Keterangan`, or `Riwayat Perubahan`.
- **Affected.** `apps/web/src/features/purchase/tracking/` (items table, production dialog and cell, form schema),
  `apps/web/src/components/layout/sidebar.config.ts`, tests, and the delta in `docs/modules/purchase/tracking/ui.md`.

### Codebase findings

- `tracking-items-table.tsx:49-166`: columns `Item PO`, `Dipesan`, `Progres`, then `Produksi Supplier` (stacked cell plus pencil
  `TrackingIconButton`) and `Pengiriman` (`PO Delivery` link). The `delivery` view has `Pengiriman` with `Kirim`.
- `tracking-production-dialog.tsx:106-300`: `Tandai Selesai` and `Batalkan Selesai` already exist inside the dialog and call
  `setFinished` (`finished: true | false`). The stage select sits above `Lama Produksi (hari)`.
- `tracking.service.ts:735-770` (API): the server sets start and finish dates. `finished: true` forces stage `READY_TO_SHIP` and
  `finished: false` forces `IN_PRODUCTION`. A completed PO (`RECEIVED`) needs `reason` and an existing record. A finish before
  the start date is refused (422). `expected_revision` mismatch gives 409 `STALE_VERSION`.
- `tracking.schema.ts:183-197` (shared): the request keeps `stage` as a required field. The FE can send a derived stage.
  No contract change.
- `tracking-form.schema.ts:99-133`: `productionFormDefaults` and `productionFormToRequest` carry `stage`.
- `use.tracking.ts:263`: `useFormTrackingProduction` owns the idempotency key and the stale-save rule. Inline actions reuse it.
- `sidebar.config.ts:354-367`: `PO Tracking` uses `Truck`, `PO Delivery` uses `PackageCheck`. `Factory` is the Produksi group icon
  (`:157`), `TruckElectric` appears 3 times.
- Item rule: only a started, finished item may ship (termin-tracking BR38). So `Tandai Selesai` is the gate to `Kirim`.
- Existing UI rules: `docs/DESIGN.md` DS-G02 (identifier first, bold), DS-G03 (numbers right), DS-G04 (at most two row buttons),
  DS-B01 (one primary action per page), DS-M07 (uncertain save outcome).

### Practice (sources)

- Practice: row actions sit inline in a cell or in a dedicated row-level column, at most two buttons per line item, most
  important on the left. [SAP Fiori Responsive Table](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/responsive-table),
  [Action Placement](https://www.sap.com/design-system/fiori-design-web/v1-151/foundations/best-practices/global-patterns/action-placement)
- Practice: three to five columns on desktop; keep the identifier and the key status columns visible; lower-priority data drops to
  a second line (pop-in) on small screens. [SAP Fiori Responsive Table](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/responsive-table)
- Practice: a progress indicator fits inline in a table cell and is not interactive.
  [SAP Fiori Progress Indicator](https://www.sap.com/design-system/fiori-design-web/v1-136/ui-elements/progress-indicator/usage?external)

### Weak points of the request

1. [Certain] Three row controls (status button, edit icon, `PO Delivery`) break the two-button rule. Fix: the edit stays a small
   icon inside the production cell, not a button in the action column (user choice, Q1).
2. [Certain] A first start needs `production_days` (1 to 999). It is not a one-click action. Fix: an item with no started
   production shows `Atur Produksi` in the status slot. It opens the dialog.
3. [Certain] A completed PO needs a `reason` for every correction. Fix: no inline status button in correction mode. The icon
   opens the dialog.
4. [Likely] Removing the stage select removes the manual way back to `Menunggu`. Fix: `Menunggu` means no production days yet.
   Nobody used the dropdown for anything else in the docs (grep of `docs/modules/purchase/` finds no rule that needs it).
5. [Certain] The sidebar request names no icon. Assumption row A1.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | An item row on PO Tracking shows one status button and the `PO Delivery` button, at most two buttons (DS-G04). The production edit is a small icon in the `Produksi Supplier` cell. | User Q1 (2026-12-14); Fiori Action Placement |
| BR2 | The status button reads `Tandai Selesai` for a started, unfinished item and `Batalkan Selesai` for a finished item. It sends the saved `production_days` and `blocker_note` with `finished: true` or `false` and the row `expected_revision`. | User Q1; `tracking.service.ts:752-766` |
| BR3 | `Tandai Selesai` saves at once and shows a toast. `Batalkan Selesai` asks `ConfirmDialog` first because it locks shipment again. | User Q3 |
| BR4 | An item with no started production (EDIT mode) shows `Atur Produksi` in the status slot. It opens the dialog. | Weak point 2; ASSUMPTION A2 |
| BR5 | A completed PO (CORRECTION mode) shows no inline status button. The edit icon opens the dialog, which asks the correction note. | `tracking.service.ts:737-741` |
| BR6 | The dialog has no stage field. The FE sends `WAITING` when the days are empty and `IN_PRODUCTION` when they are set. The server still sets `READY_TO_SHIP` or `IN_PRODUCTION` on `finished`. | User Q (Tahap) |
| BR7 | An inline status action follows the dialog rules: one idempotency key per intent, one pending request per item, stale revision (409 `STALE_VERSION`) shows the refresh notice, an uncertain answer is not shown as a failure. | `use.tracking.ts:263`; DS-M07; FS10, FS12 |
| BR8 | The item table has five columns: `Item PO` (bold name above code, first), `Dipesan` (right), `Progres`, `Produksi Supplier` (stage pill, ETA and ATA on one line with the finish pill, blocker on a second line), `Aksi` (last). On a narrow screen the lower-priority parts wrap under the item. | User Q2; DS-G02, DS-G03, DS-G04; Fiori |
| BR9 | PO Delivery uses the same first three columns and the same `Aksi` column position with `Kirim`. It has no production edit. | User Q4 (answer "2") |
| BR10 | The sidebar shows distinct icons: `PO Delivery` uses `Truck`. `PO Tracking` uses `Gauge`, which no other entry uses. | User; ASSUMPTION A1 |
| BR11 | A user without the tracking write key, or a PO that is not editable, sees no status button and no edit icon. `PO Delivery` stays. | `tracking-items-table.tsx:77-83`; DS-O03 |

### Acceptance criteria

| ID | Rule | Example |
|---|---|---|
| AC1 | BR2 | Given a started, unfinished item, when the buyer clicks `Tandai Selesai` on its row, then one request with `finished: true` goes out, the row shows `Selesai`, and a toast shows. |
| AC2 | BR2, BR3 | Given a finished item, when the buyer clicks `Batalkan Selesai` and confirms, then `finished: false` goes out and the row returns to `Diproduksi supplier`. Cancel in the confirm sends nothing. |
| AC3 | BR4 | Given an item with no production, when the page opens, then the slot shows `Atur Produksi` and no `Tandai Selesai`. |
| AC4 | BR5 | Given a completed PO with a saved record, then no `Tandai Selesai` or `Batalkan Selesai` shows. The edit icon opens the dialog with the required correction note. |
| AC5 | BR6 | Given the dialog, then there is no field `Tahap produksi supplier`. Saving 7 days on an empty item sends `stage: IN_PRODUCTION`. Clearing the days sends `WAITING`. |
| AC6 | BR7 | Given a stale revision, when the buyer clicks `Tandai Selesai`, then the page shows the refresh notice and the row does not change. |
| AC7 | BR7 | Given two quick clicks on `Tandai Selesai`, then one request goes out. |
| AC8 | BR1, BR11 | Given a read-only user, then the row has no status button and no edit icon. Given a writer, then a row shows at most two buttons. |
| AC9 | BR8 | Given an item with a blocker note and a late finish, then the `Produksi Supplier` cell shows stage, dates, finish status, and blocker. |
| AC10 | BR9 | Given PO Delivery, then the columns `Item PO`, `Dipesan`, `Progres`, `Aksi` show with `Kirim` for a shippable item. |
| AC11 | BR10 | Given the sidebar, then `PO Tracking` and `PO Delivery` have different icons and neither icon appears on another entry. |
| AC12 | BR2 | Given a finish before the start date, then the server error `Tanggal mulai produksi belum tiba` shows as a message on the page and the row does not change. |

### Abuse cases

| Case | Handling |
|---|---|
| Forged `finished` without the write key | The API refuses (existing `requirePerm`). The UI hides the button (UX only). |
| Double click or two tabs | One pending request per item. The second tab gets a stale revision (BR7). |
| Mark finished before the start date | The API refuses (422). The row shows the message (AC12). |

### Coverage

| # | Category | Status |
|---|---|---|
| C1 | Problem and outcome | Clear (user, 2026-12-14) |
| C2 | Actors, permissions, scope | Clear (`tracking-access.ts`, no key change) |
| C3 | Scope and non-goals | Clear (Q4: both pages; no API change) |
| C4 | Rules and examples | Clear (BR1-BR11, AC1-AC12) |
| C5 | Data, lifecycle, delete | N/A (no data change) |
| C6 | States and transitions | Clear (stage derived, server sets finish) |
| C7 | UX flow and list mode | Clear (Q1-Q3; lists unchanged) |
| C8 | Edge, failure, abuse | Clear (BR7, AC6, AC7, AC12) |
| C9 | Integrations, background | N/A |
| C10 | Non-functional, privacy | N/A (no new data) |
| C11 | Impact on modules, contract | Clear (web only; shared contract unchanged) |
| C12 | Terminology | Clear (`Tandai Selesai`, `Batalkan Selesai`, `PO Delivery`) |
| C13 | Completion signal | Clear (AC1-AC12 as `test:logic`, `test:ui`, live QA) |

### Clarifications

#### Session 2026-12-14

- Q1 Which status buttons go to the row? → Option 1: `Tandai Selesai` plus `PO Delivery`; production edit by a small icon.
  "Simplify" also applies to the dialog stage dropdown (user, with image).
- Q2 Row layout? → Five-column table, action column last.
- Q3 Confirmation? → `Tandai Selesai` at once with a toast. `Batalkan Selesai` with `ConfirmDialog`.
- Q4 Which pages? → Both PO Tracking and PO Delivery (user: "2 harusnya").
- Q5 Remove the stage dropdown? → Yes, the stage is automatic.
- Q6 Sidebar icon? → `PO Delivery` = `Truck`; `PO Tracking` = a production-style icon, unique in the sidebar.

ASSUMPTION A1: the icon for `PO Tracking` is `Gauge`. `Factory` and `ListChecks` are taken by other entries
(`sidebar.config.ts:157`, `:142`). The Ready stop named `ListChecks`; the design check replaced it.
ASSUMPTION A2: an item with no started production shows `Atur Produksi` in the status slot (opens the dialog).

### Ready

Ready: 2026-12-14, user. Next: SA writes the `ui.md` delta (`feature-design`).
Run shape: inline. Doc and code reviewer: Codex gpt-6-luna medium, cap 5. Finish: stop before push. GitHub tracking: no.
