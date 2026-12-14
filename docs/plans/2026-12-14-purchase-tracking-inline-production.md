# Plan: PO Tracking item rows with inline production status (frontend only)

Branch: `feature/purchase-tracking-inline-production` · Tier: Standard · Module: `docs/modules/purchase/tracking/`
Status: approved 2026-12-14 (start bundle: design and plan, mode 1, FE executor this session). Ready stop passed 2026-12-14. Review rounds so far: 3 (Codex gpt-6-luna medium).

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
| IP-BR1 | An item card on PO Tracking has a footer `Aksi` with at most two buttons: the status button, then `Ubah Progres`; `PO Delivery` is a link at the right, not a button. There is no edit icon in a production cell. A card on PO Delivery has only the button `Kirim` (BR38 rules unchanged). | User Q1 and the user's change request 2026-12-14 ("semua di column aksi", "layout tidak table"); Fiori Action Placement |
| IP-BR2 | The status button reads `Tandai Selesai` for a started, unfinished item and `Batalkan Selesai` for a finished item. It sends the saved `production_days` and `blocker_note` with `finished: true` or `false` and the row `expected_revision`. | User Q1; `tracking.service.ts:752-766` |
| IP-BR3 | `Tandai Selesai` saves at once and shows a toast. `Batalkan Selesai` asks `ConfirmDialog` first because it locks shipment again. | User Q3 |
| IP-BR4 | An item with no started production (EDIT mode) shows `Atur Produksi` as its first button and no `Ubah Progres`. It opens the dialog. | Weak point 2; ASSUMPTION A2 |
| IP-BR5 | A completed PO (CORRECTION mode) shows no inline status button. `Ubah Progres` is the first button; it opens the dialog, which asks the correction note. | `tracking.service.ts:737-741` |
| IP-BR6 | The dialog has no stage field. The request still carries `stage`. The FE derives it: a plain save of a finished item (a saved `actual_finish_date`) sends `READY_TO_SHIP`, whatever the days; a plain save of an unfinished item sends `WAITING` when the days are empty and `IN_PRODUCTION` when they are set; `Tandai Selesai` sends `READY_TO_SHIP` with `finished: true`; `Batalkan Selesai` sends `IN_PRODUCTION` with `finished: false`. The server decides the final stage on `finished` and clears `check_required` on every save. The page shows the stage and the check flag from the response. | User Q (Tahap); `tracking.service.ts:752-784` |
| IP-BR7 | An inline status action uses `useFormTrackingProduction` (one hook instance per row). The key lives per payload and stays after an error, so a retry with the same payload resends the same key; it ends on success. The payload holds the row `expected_revision`, so a success starts a new payload. One pending request per item: the button is disabled while pending. A 409 `STALE_VERSION` refetches the detail and shows an `Alert` `Data item berubah. Periksa baris lalu ulangi.` A network error or a 5xx shows an `Alert` `Hasil belum pasti. Periksa baris item.` with `Muat ulang`, and the user retries only after the row is read again (DS-M07). | `use.tracking.ts:263-277`; `use-command-key.ts:10-55`; DS-M07; FS10 |
| IP-BR8 | The `Item PO` section is a list of cards, not a table, on PO Tracking and PO Delivery. A card has a header (name in bold above the code, `Dipesan` at the right), a body (`Progres`; on PO Tracking also `Produksi`: stage pill, `Cek Produksi`, finish pill, one text line with start, days, ETA, and actual dates, then the blocker), and the footer `Aksi`. Its parts wrap on a narrow screen. | User (2026-12-14: no table); DS-G02, DS-G03, DS-G04; Fiori |
| IP-BR9 | PO Delivery uses the same cards. A card has no `Produksi` part and no production button. Its footer holds the button `Kirim` (BR38 rules unchanged) and no `PO Delivery` link. | User Q4 (answer "2") |
| IP-BR10 | The sidebar shows distinct icons: `PO Delivery` uses `Truck`. `PO Tracking` uses `Gauge`, which no other entry uses. | User; ASSUMPTION A1 |
| IP-BR11 | A user without the tracking write key, or a PO that is not editable, sees no status button and no edit icon. `PO Delivery` stays. | `tracking-items-table.tsx:77-83`; DS-O03 |

### Acceptance criteria

| ID | Rule | Example |
|---|---|---|
| IP-AC1 | IP-BR2 | Given a started, unfinished item, when the buyer clicks `Tandai Selesai` on its row, then one request with `finished: true` goes out, the row shows `Selesai`, and a toast shows. |
| IP-AC2 | IP-BR2, IP-BR3 | Given a finished item, when the buyer clicks `Batalkan Selesai` and confirms, then `finished: false` goes out and the row returns to `Diproduksi supplier`. Cancel in the confirm sends nothing. |
| IP-AC3 | IP-BR4 | Given an item with no production, when the page opens, then the slot shows `Atur Produksi` and no `Tandai Selesai`. |
| IP-AC4 | IP-BR5 | Given a completed PO with a saved record, then no `Tandai Selesai` or `Batalkan Selesai` shows. The edit icon opens the dialog with the required correction note. |
| IP-AC5 | IP-BR6 | Given the dialog, then there is no field `Tahap produksi supplier`. Saving 7 days on an empty item sends `stage: IN_PRODUCTION`. Clearing the days sends `WAITING`. |
| IP-AC6 | IP-BR7 | Given a stale revision, when the buyer clicks `Tandai Selesai`, then the detail is read again, the `Alert` `Data item berubah. Periksa baris lalu ulangi.` shows, and no second request goes out. Given a lost answer, then the `Alert` `Hasil belum pasti. Periksa baris item.` shows, and a retry after `Muat ulang` with the same payload sends the same key. |
| IP-AC14 | IP-BR6 | Given a finished item, when the buyer changes the days from 7 to 10 or clears them in the dialog and saves, then the request carries `stage: READY_TO_SHIP` and no `finished`, and the row still shows `Selesai`. |
| IP-AC15 | IP-BR5, IP-BR11 | Given a writer on a cancelled PO (read-only mode), then the row has no status button and no edit icon, and `PO Delivery` stays. |
| IP-AC13 | IP-BR6 | Given a started item whose days change from 7 to 10 in the dialog, then the request carries `stage: IN_PRODUCTION` and no `finished`. Given `Tandai Selesai`, then `stage: READY_TO_SHIP, finished: true`. Given `Batalkan Selesai`, then `stage: IN_PRODUCTION, finished: false`. Given an auto-started item (`Cek Produksi`) saved once, then the response has no `check_required` and the pill is gone. |
| IP-AC7 | IP-BR7 | Given two quick clicks on `Tandai Selesai`, then one request goes out. |
| IP-AC8 | IP-BR1, IP-BR11 | Given a read-only user, then a card has no status button and no `Ubah Progres`, and only the `PO Delivery` link. Given a writer on an active PO, then the footer shows at most two buttons and the link. |
| IP-AC9 | IP-BR8 | Given an item with a blocker note and a late finish, then its card shows the name in bold above the code, `Dipesan` with its quantity, the progress bar, the stage pill, the finish pill, one text line with start, days, ETA, and actual dates, and the blocker. The list has no table header and no `columnheader`. |
| IP-AC10 | IP-BR9 | Given PO Delivery, then each card shows the name, `Dipesan`, and `Progres` with no `Produksi` part, and the button `Kirim` for a shippable item. |
| IP-AC11 | IP-BR10 | Given the sidebar, then `PO Tracking` and `PO Delivery` have different icons and neither icon appears on another entry. |
| IP-AC12 | IP-BR2 | Given a finish before the start date, then the server error `Tanggal mulai produksi belum tiba` shows as a message on the page and the row does not change. |

### Abuse cases

| Case | Handling |
|---|---|
| Forged `finished` without the write key | The API refuses (existing `requirePerm`). The UI hides the button (UX only). |
| Double click or two tabs | One pending request per item. The second tab gets a stale revision (IP-BR7). |
| Mark finished before the start date | The API refuses (422). The row shows the message (IP-AC12). |

### Coverage

| # | Category | Status |
|---|---|---|
| C1 | Problem and outcome | Clear (user, 2026-12-14) |
| C2 | Actors, permissions, scope | Clear (`tracking-access.ts`, no key change) |
| C3 | Scope and non-goals | Clear (Q4: both pages; no API change) |
| C4 | Rules and examples | Clear (IP-BR1-BR11, IP-AC1-AC15) |
| C5 | Data, lifecycle, delete | N/A (no data change) |
| C6 | States and transitions | Clear (stage derived, server sets finish) |
| C7 | UX flow and list mode | Clear (Q1-Q3; lists unchanged) |
| C8 | Edge, failure, abuse | Clear (IP-BR7, IP-AC6, IP-AC7, IP-AC12) |
| C9 | Integrations, background | N/A |
| C10 | Non-functional, privacy | N/A (no new data) |
| C11 | Impact on modules, contract | Clear (web only; shared contract unchanged) |
| C12 | Terminology | Clear (`Tandai Selesai`, `Batalkan Selesai`, `PO Delivery`) |
| C13 | Completion signal | Clear (IP-AC1-AC12 as `test:logic`, `test:ui`, live QA) |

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
ASSUMPTION A3: replaced by the card list. No Fiori pop-in is needed (the user asked for a non-table layout on 2026-12-14).
ASSUMPTION A2: an item with no started production shows `Atur Produksi` in the status slot (opens the dialog).

### Ready

Ready: 2026-12-14, user. Next: SA writes the `ui.md` delta (`feature-design`).
Run shape: inline. Doc and code reviewer: Codex gpt-6-luna medium, cap 5. Finish: stop before push. GitHub tracking: no.

## Change brief

- **What.** PO Tracking item rows get a one-click status button (`Tandai Selesai`, `Batalkan Selesai` with a confirm, or
  `Atur Produksi`). The item table gets five columns with the action column last, on PO Tracking and PO Delivery. The
  dialog `Progres Produksi Supplier` loses the stage field. The sidebar shows `Gauge` for PO Tracking and `Truck` for PO Delivery.
- **Why.** A buyer finishes an item without opening a dialog. The table follows the SAP Fiori responsive table and DS-G02 to DS-G04.
- **Design.** [ui.md delta](../modules/purchase/tracking/ui.md#change-2026-12-14-implemented-inline-production-status-item-layout-sidebar-icons).
  Rules IP-BR1 to IP-BR11 and IP-AC1 to IP-AC15 are in `## Discovery` above.
- **Contract.** None. The shared request keeps `stage`. The FE sends the derived stage (IP-BR6). No migration, no endpoint, no permission key.
- **IDs.** The rules and examples of this change use the prefix `IP-` (`IP-BR1`, `IP-AC1`). The tracking README already holds
  `BR1` to `BR43` and `AC1` to `AC43` (L146).
- **Non-goals.** No API change, no list change, no shipment rule change.
- **Codebase findings.** See `## Discovery` → Codebase findings. Recommendation: reuse `useFormTrackingProduction`
  (`use.tracking.ts:263`) for the inline action, so the stale and uncertain-outcome rules stay in one place.

## Per position

Team mode, one holder for all positions: Mikael Aditya N. This session acts for SA, ARC, FE, and QA. `BE` is `n/a`.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed; hand-off note | ARC |
| ARC | Mikael Aditya N | T4–T5, T12–T13 | `self-review ARC`; approved plan commit is the hand-off SHA (no contract lock); records: `ui.md` implemented, PRD note | FE; after T12: QA |
| BE | n/a | – | No backend change | – |
| FE | Mikael Aditya N | T6–T11 | Tasks in the ledger, affected tests and web type check green, security self-review | ARC (records) |
| QA | Mikael Aditya N | T14–T17 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`frontend-verify`) runs once on the final commit in `branch-finish`. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/plans/2026-12-14-purchase-tracking-inline-production.md` (Discovery), `docs/modules/purchase/tracking/ui.md` (delta) | `feature-discovery`, `feature-design` | – | Ready stop recorded 2026-12-14 (done) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, IP-AC6 and IP-AC12 are negative cases, every `Elements` row names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note: commit, next ARC. SA stops unless the holder also holds ARC | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist and `plan-checks.md` greps; no contract task (shared contract unchanged) | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit `docs(plan): ... approved` is the hand-off SHA; next FE | T4 |
| T6 | fe | FE | form | `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `apps/web/src/test/purchase/tracking/tracking-form.test.ts` | `frontend-forms`, `frontend-testing` | FF05, FD09, FQ07 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts` (IP-AC13, IP-AC14: derived stage `WAITING`, `IN_PRODUCTION`, `READY_TO_SHIP`, finished item keeps `READY_TO_SHIP`; fails first); `bun run --cwd apps/web typecheck` | T5 |
| T7 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-production-dialog.tsx`, `apps/web/src/test/purchase/tracking/tracking-production-dialog.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-O03, DS-M07, FQ07 | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking/tracking-production-dialog.test.tsx` (IP-AC5, IP-AC14: no `Tahap produksi supplier`, request carries the derived stage; fails first); `bun run --cwd apps/web typecheck` | T6 |
| T8 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-status-button.tsx` (new), `tracking-items-table.tsx`, `apps/web/src/test/purchase/tracking/tracking-status-button.test.tsx` (new), `tracking-items-table.test.tsx` | `frontend-ui`, `frontend-api-client`, `frontend-testing` | DS-G04, DS-B01, DS-M07, FS10, FS12, FF08, FQ07 | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking/tracking-status-button.test.tsx src/test/purchase/tracking/tracking-items-table.test.tsx` (IP-AC1 to IP-AC4, IP-AC6 to IP-AC8, IP-AC12, IP-AC13, IP-AC15; exact call list per click, same key on a retry; fails first); `bun run --cwd apps/web typecheck` | T6 |
| T9 | fe | FE | ui (superseded by T18, table layout shipped in c01544d56) | `apps/web/src/features/purchase/tracking/components/tracking-items-table.tsx`, `tracking-detail.tsx`, `apps/web/src/test/purchase/tracking/tracking-items-table.test.tsx`, `tracking-detail.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-testing` | DS-G02, DS-G03, DS-G04, FQ07 | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking/tracking-items-table.test.tsx src/test/purchase/tracking/tracking-detail.test.tsx` (IP-AC9, IP-AC10: columns, order, bold identifier, right aligned quantity, cell lines, `Aksi` last on both views; fails first); `bun run --cwd apps/web typecheck` | T8 |
| T10 | fe | FE | ui | `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/purchase/tracking/tracking-menu.test.ts` (grep of `apps/web/src/test` finds no other test that asserts a sidebar icon, only titles and permissions) | `frontend-ui`, `frontend-testing` | DS-N01, FQ07 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-menu.test.ts` (IP-AC11: distinct icons, none shared with another entry; fails first); `bun run --cwd apps/web typecheck` | T5 |
| T18 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-item-card.tsx` (new), `tracking-item-list.tsx` (new, replaces `tracking-items-table.tsx`, which is removed), `tracking-detail.tsx`, `apps/web/src/test/purchase/tracking/tracking-item-list.test.tsx` (renamed from `tracking-items-table.test.tsx`), `tracking-detail.test.tsx` | `frontend-ui`, `frontend-design`, `frontend-testing` | DS-G02, DS-G03, DS-G04, DS-B01, FQ07 | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking/tracking-item-list.test.tsx src/test/purchase/tracking/tracking-detail.test.tsx src/test/purchase/tracking/tracking-status-button.test.tsx` (IP-AC3, IP-AC4, IP-AC8 to IP-AC10, IP-AC15: card parts, no `columnheader`, footer buttons per state, the `PO Delivery` link, no `Produksi` part on PO Delivery; fails first); `bun run --cwd apps/web typecheck` | T8 |
| T11 | fe | FE | self-review | – | `frontend-security-review` | FS01, FS10, FS12 | Affected tests and `bun run --cwd apps/web typecheck` green; evidence file `docs/reviews/2026-12-14-purchase-tracking-inline-production-fe-security.md`; each `ui.md` `Elements` row and permission matrix line checked against the components (L230); ledger row `self-review FE` | T7, T10, T18 |
| T12 | docs | ARC | docs | `docs/modules/purchase/tracking/ui.md`, `docs/prd/README.md` | `module-documentation` | – | Delta set to `implemented`; links resolve; committed before the CODE branch review | T11 |
| T13 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA. ARC stops unless the holder also holds QA | T12 |
| T14 | qa | QA | black box | `docs/qa/2026-12-14-purchase-tracking-inline-production.md` → Black box | `frontend-testing` | – | One BB case per AC (IP-AC1 to IP-AC15) with negative and permission cases; live QA on the clone database; every row PASS | T13 |
| T15 | qa | QA | white box | `docs/qa/2026-12-14-purchase-tracking-inline-production.md` → White box, Security review | `frontend-security-review`, `frontend-code-review` | – | One WB row per BR (IP-BR1 to IP-BR11) with `path:line` and test; CODE branch review `APPROVED` | T13 |
| T16 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T14, T15 |
| T17 | qa | QA | hand-off | `docs/qa/2026-12-14-purchase-tracking-inline-production.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (finish: stop before push); end stop to the user | T16 |

Notes:
- N3: T18 replaces the table of T9 after the user asked for cards (2026-12-14). `DataTable` and `TrackingDataTable` stay for the lists. The status button and the notice stay as T8 built them; only the host changes from a table cell to the card footer. The doc review was not repeated for this change (the review cap of the Standard tier was used); the CODE review covers it.
- N1: T8 and T9 both edit `tracking-items-table.tsx` and its test. They run in order in one session (T9 depends on T8), so no track conflict.
- N2: T8 sends `finished: true | false` with `production_days` and `blocker_note` from the saved production and the row `expected_revision`. It reuses `useFormTrackingProduction`. `Atur Produksi` and the edit icon call the existing `onEditProduction`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | Mikael Aditya N (this session) | `feature/purchase-tracking-inline-production` | `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/purchase/tracking/`, `apps/web/src/components/layout/sidebar.config.ts` | `apps/api/`, `packages/` |
| docs | plan owner (`ARC`, this session) | same branch, after T11 | `docs/modules/purchase/tracking/`, `docs/prd/README.md`, `docs/reviews/`, the plan ledger | `apps/*/src/`, `packages/` |
| qa | `QA` holder (this session) | same branch, after T13 | `docs/qa/2026-12-14-purchase-tracking-inline-production.md`, `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (full execution)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:sonnet-5.5`
- Doc reviewer: `codex:gpt-6-luna medium`
- Main executor: `claude:sonnet-5.5 (this session)`
- Parallel executors: `be = none; fe = claude:sonnet-5.5 (this session)`
- Code reviewer: `codex:gpt-6-luna medium`
- Review cap: `5` (user choice at the roster; the Standard default in `.agents/prompt-review.md` is 2 total, and 3 DESIGN+PLAN rounds ran)
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-14-purchase-tracking-inline-production.md`
- Contract SHA: `n/a` (no contract lock; shared contract unchanged)
- Fork SHA: `n/a` (single track, no worktree)
- Base commit: `0f476e92f` (`origin/main`)
- Environment per track: `PENDING` (web tests need no database; live QA uses the clone database `flamboyan_qalive`, API :3000, web :3001)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| design | T1 | claude:sonnet-5.5 | 1eb1c3648 → 0384b7ceb | discovery and ui.md delta | – | Ready stop 2026-12-14; Codex DESIGN+PLAN review r1 to r3 in `/tmp/purchase-tracking-inline/`, findings fixed (rounds beyond the Standard cap of 2 ran on the user's cap 5) |
| self-review SA | T2 | claude:sonnet-5.5 | – | checklist | 0 | every BR has an AC, IP-AC6 and IP-AC12 are negative cases, every Elements row names its source |
| self-review ARC | T4 | claude:sonnet-5.5 | – | plan checks | 0 | no contract task; grep of removed symbols found only the tracking tests and dialog (all owned by T6, T7); sidebar tests assert titles only |
| T6 | T6 | claude:sonnet-5.5 | bd15933b0~1 → 3c7141173 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts` | 0 | RED 20 failed, GREEN 109 passed; typecheck went green with T7 (the dialog still read `stage`) |
| T7 | T7 | claude:sonnet-5.5 | 3c7141173 → bd15933b0 | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking/tracking-production-dialog.test.tsx` | 0 | RED 4 failed, GREEN 58 passed; typecheck green; no lesson |
| T8 | T8 | claude:sonnet-5.5 | bd15933b0 → f93078d47 | `test:ui src/test/purchase/tracking` | 0 | status-button test RED (module missing), 519 passed; `tracking-detail.tsx` got one prop line (`onReload`), outside the T8 file list, listed in T9 |
| T9 | T9 | claude:sonnet-5.5 | f93078d47 → c01544d56 | `test:ui` items table and detail | 0 | 120 passed; narrow-screen pop-in not built (ASSUMPTION A3, DataTable has none); docs synced |
| T10 | T10 | claude:sonnet-5.5 | c01544d56 → 27baee2a1 | `test:logic src/test/purchase/tracking/tracking-menu.test.ts`, `test:logic src/test/layout` | 0 | RED 1 failed; GREEN 21 and 269 passed; typecheck green |
| security | T11 | claude:sonnet-5.5 | – | `bun run check:security -- --base 0f476e92f --head HEAD` | 0 | `docs/reviews/2026-12-14-purchase-tracking-inline-production-fe-security.md`: Status PASS, no findings |
| self-review FE | T11 | claude:sonnet-5.5 | – | frontend-security-review checklist | 0 | see the evidence file; ui.md Elements rows and the permission matrix checked against the components |
| review | – | codex:gpt-6-luna medium | 015a9045a → d21d0c84c | CODE branch review r1 (REVISE, 4 findings), r2 (APPROVED), r3 (APPROVED, card layout) | 0 | `docs/reviews/2026-12-14-purchase-tracking-inline-production-code-branch-r1.md` and `-r2.md`: F2, F3, F4 accepted, F1 and R3 F1 rejected with reason |
| T18 | T18 | claude:sonnet-5.5 | 0aea625fa → d21d0c84c | `test:ui src/test/purchase/tracking` (526 passed), `typecheck` | 0 | user asked for cards with every action in the footer; table removed; docs and BR/AC updated first (c26d66f17); live QA R-1 to R-5 matched (shots/R-*.png); lesson: a pencil in another column read as a second button (no lesson file, a design choice the user changed) |
