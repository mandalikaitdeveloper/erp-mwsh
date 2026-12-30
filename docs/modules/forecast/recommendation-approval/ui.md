# Forecast — Recommendation approval — UI

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../purchase-estimate/README.md)). Text in this file about them is history.

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/forecast/rm/`,
`apps/web/src/features/forecast/discontinue/`, `apps/web/src/features/prodev/`,
`apps/web/src/features/purchase/po/` (Kandidat WO tab and PO detail). Routes: none new.
QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-recommendation-approval.md`, planned.

This change adds no route and no sidebar entry (README Q30). It adds regions to three existing
Recommendation screens, one side panel opened from them, and a few dialogs. Rules and examples:
[README.md](README.md). Endpoints: [api.md](api.md). Fields: [data.md](data.md).

Task: PPIC prepares the Recommendation of one unit about once a month and submits it. The Manager
Supply Chain (Manager SC) approves the units of a month, mostly in one action. The approval
creates the Draft POs.

Neighbor docs: this file replaces the signature panel and the Work Order approval parts of
[wo-signature ui.md](../wo-signature/ui.md) for new units (BR20). Units that finish in the old flow
keep that panel.

## Screen design decisions

| Decision | Choice | Reason |
|---|---|---|
| Floorplan of the three screens | Unchanged: list report (RM per group, Discontinue tab) and object page tab (Prodev tab) | DS-F01. The change adds regions, not a floorplan |
| Where the unit trace lives | A "unit panel" region below the table, in the place of the old signature panel. It holds the stage, the blocking strip, the totals, the three signature boxes, the actions, and two tabs ("Draft PO per WO", "Riwayat") | README Q22 and Q30: no new page |
| Month approval (cross-unit) | A side panel (`Sheet`, from the right) opened by the header button "Persetujuan Bulan". Floorplan inside: worklist with tabs and counts and one filter: "Bulan", a multi-select of up to 12 months (default: the read month of the screen). The selection stays when the months change. The tabs read `GET units?filter=<tab>`: the server filters before it pages, and the tab counts cover all pages. The table appends the next page with "Muat lebih banyak" (A26) | DS-F02 (worklist), DS-F04 (a dialog holds decisions, not a table of rows). BR8 and BR9 need many units of one or several months at once (Q37) |
| Two scopes of Setujui | "Setujui (n)" acts on exactly the selected rows. The Bulan filter of its dialog can only remove months from that selection, and it shows the lines "Cakupan: n unit di <bulan>" before the preview runs. "Setujui Semua yang Siap (m)" acts on the ready units that the server returns for the chosen months, whatever the loaded page or the selection. A change of its months shows the new scope line and needs "Perbarui Pratinjau" before "Setujui" enables. The dialog never re-reads units of "Setujui (n)" | S4-R2-F5, R7: the two scopes stay distinct, and a change of scope is visible and confirmed |
| Decision confirmations | `Dialog`: Ajukan, Mulai Revisi, Setujui, Tolak, Konfirmasi Kosong, and the bulk result | DS-F04: a dialog is for decisions and confirmations |
| Priority edit | For FFO, FP Import, FP Local and Kertas Tester, use [direct Priority and bulk Aksi](../recommendation-responsive/ui.md). Other views keep the existing menu. A menu item "Atur Priority" in the row menu and in the selection menu "Aksi". It saves at once. No field, no dialog | A routine, reversible change (DS-M03). The Work Order dialog is not touched, so its Known Deviations (DS-F04, DS-M07 in `docs/DESIGN.md`) stay as they are (L510) |
| Primary action | One per page, by screen and stage. In the stages DRAFT and REVISION_REQUIRED the edit buttons of the screen are the primary action where they exist: "Buat Draft WO" on the Prodev tab and "Simpan Work Order" on Discontinue. So "Ajukan" is `outline` on those two screens, and `default` on the RM screen (its edit is the row dialog). In WAITING_APPROVAL the edit buttons are not rendered, and "Setujui" (`success`) is the only primary action, with "Tolak" beside it. In APPROVED the edit buttons are not rendered, "Setujui" is hidden, and "Mulai Revisi" (`outline`) is the only action: the panel has no primary action there. "Ajukan" and "Setujui" never show together for one unit | DS-B01, DS-B03. Hierarchy of the existing actions: S4-F21, S4-R2-F14 |
| Old controls by `flow` | For `flow = RECOMMENDATION` the screens hide the per-WO "Setujui" and "Koreksi" of `recommendation-work-order-panel.tsx:129-172` and the old bulk approval of `planning-toolbar.tsx:23`. The lock helper `isUnitLocked` (`components/signature/unit-stage.ts:13`) knows the new stages: a unit is locked in WAITING_APPROVAL and APPROVED. The old hint "batalkan tanda tangan" is replaced by "Tunggu keputusan Manager SC" or "Mulai Revisi dulu". The helper opens the edit in REVISION_REQUIRED, but it never opens "Reset" and "Hapus" for a WO that holds an allocation: both are disabled with the reason "WO sudah punya alokasi PO" (BR16, AC23c, AC52). The row data `has_allocation` comes with the list row, and it is true when any allocation row exists, also a fully cancelled one. An unfinished legacy unit keeps the old controls and hints. A finished legacy unit (`legacy_finished = true` on the unit read) hides every old approval control: the per-WO "Setujui" and "Koreksi", the old bulk approval control of the selection toolbar (`approvalAction` of `planning-toolbar.tsx:23`, the same control that is hidden for `flow = RECOMMENDATION`), and the sign and revoke buttons. The strip says "Unit lama sudah selesai. Tidak ada aksi lagi." (BR27, AC59, S4-R3-F12, S4-R4-F4) | BR21, BR3, BR16, BR27, AC31, AC52, AC59 |
| Route guard of the tab "Kebutuhan WO" (PU1: the tab is removed; the legacy page `/purchase/candidates` keeps the candidate-key part of this guard, the forecast-key part moves to the unit panel tab "Total Pembelian" — implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`)) | The tab has its own guard: any of `forecast:rm:submit`, `forecast:rm:approve`, or an old candidate key for a legacy unit. Its category picker lists all three categories (fragrance, local, import) for a holder of a forecast key (they read totals). For a holder of only old candidate keys it lists a category only when the user holds **both** a candidate key of that category (`purchase:po:<category>:candidate-approve` or `:candidate-correction`) and `purchase:po:<category>:read`: the candidates list of the category answers 403 without a candidate key, and the supplier lookup of "Tambah ke PO" needs the read key (`candidates.route.ts:57,64,71`, R11, R25, AC56). A user with a read key and no candidate key in a category does not see it. "Tambah ke PO" works only when the user holds the read key and the write key (`purchase:po:<category>:write`) of the category. Otherwise it is disabled with one reason, checked in this order: no read key gives "Perlu akses baca PO <kategori>", and a read key without the write key gives "Perlu akses tulis PO <kategori>" (R37, S4-R4-F5). The purchase guard (`requirePurchaseOrderListCategory`, `features/purchase/po/po-capability-guard.tsx:120-134`) stays for the other tabs and the detail. A user without a purchase read key opens `/purchase/po` on this tab only | BR21; S3-F10, S4-F2, S2-R2-F10, S4-R2-F7: `features/purchase/po/components/index.tsx:83-89` derives the category from the purchase read key |
| Header button "Persetujuan Bulan" | `outline`, header right, for `forecast:rm:approve` | DS-B02: a page action that does not finish the task sits in the header |
| Messages | One `Alert` strip in the unit panel for the blocking state. Success is a toast. A bulk run with skipped or failed units opens a result dialog | DS-M01, DS-M02, `frontend-design` → actions-and-messages |
| Uncertain outcome | The new write dialogs (Ajukan, Setujui, Tolak, Konfirmasi Kosong, Mulai Revisi) adopt DS-M07. Each dialog makes one `idempotency_key` when it opens and keeps it until it closes (`frontend-forms`). The dialog stays open on a lost answer, and "Kirim Ulang" sends the same body with the same key and the same sign-off ids. A repeat answers 200 with `replayed: true` and the stored first result, with the Draft PO links of the first run. The dialog shows that result by the rules of a first answer: the success toast when every unit passed, and the "Hasil" dialog when the result holds a skipped unit, a failed unit, or `already_approved_count` above 0. A new dialog open makes a new key. A request that is out of date answers 409 with the current stage, and the dialog shows it (BR12, [flow.md](flow.md#replay-and-idempotency)). After a success, the hooks invalidate the queries of the unit panel, the three Recommendation lists, the Sheet, the PO list and detail, and the Kandidat WO query (approve and revise change its totals, S4-R2-F12, AC53). When the refetch fails after the commit, the screen shows the `Alert` "Tersimpan, tetapi data gagal dimuat ulang" with "Coba Lagi" | DS-M07, FD05 |
| Draft delete dialog | Touched by BR17. It adopts DS-M07 and the reason field. A 404 after "Kirim Ulang" reads as "Draft sudah dihapus" | L510: a touched write dialog adopts the rows of Known Deviations |
| Old-flow units | The panel reads `flow` from the unit response. `LEGACY` renders the old signature panel of wo-signature unchanged. `RECOMMENDATION` renders the unit panel of this file | BR20 |
| List mode | Not applicable: no new list screen (README Q31). The existing tables keep their paged mode and their own page size | `AGENTS.md` → Open decisions |
| Panel sub-tables | "Draft PO per WO", "Riwayat", and the Sheet table are sections of an existing screen. They keep `page` in component state, not in the URL | DS-G01 covers list screens; the screen URL already holds the page of its main table |
| UI text | Indonesian, with the verbs of DS-W01: "Ajukan" for the approval flow, "Setujui", "Tolak" | DS-W01, DS-W04 |

## Screen flow

Two flows by role. The nodes `rm`, `prodev`, and `disc` stand for the three Recommendation
screens; the flows draw `rm` once. An account may hold both keys, so it may walk both flows.

PPIC (`forecast:rm:submit`):

```mermaid
flowchart LR
  rm["/forecast/rm?group (Rekomendasi)"] -->|"Atur Priority (menu)"| rm
  rm -->|"Ubah Qty (row)"| wo{{"Work Order dialog (existing)"}}
  wo -->|"Simpan"| rm
  rm -->|"Ajukan"| submit{{"Ajukan dialog"}}
  submit -->|"Ajukan"| rm
  rm -->|"Mulai Revisi"| revise{{"Mulai Revisi dialog"}}
  revise -->|"Mulai Revisi"| rm
  rm -->|"Print PDF"| print[["Print host"]]
  rm -->|"Total Pembelian"| cand["/purchase/po tab Kebutuhan WO (read only)"]
```

**Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management ui.md](../../purchase/draft-po-management/ui.md)): the edge
"Total Pembelian" no longer leaves the screen. It opens the tab "Total Pembelian" of the unit panel. The node `cand` is removed.

Entry point: PPIC enters at the Recommendation of its group (RM per group, Prodev tab, Discontinue
tab). Manager SC (`forecast:rm:approve`):

```mermaid
flowchart LR
  rm["Recommendation screen"] -->|"Setujui"| approve{{"Setujui dialog (preview, grouping)"}}
  rm -->|"Tolak"| reject{{"Tolak dialog (reason)"}}
  rm -->|"Konfirmasi Kosong"| empty{{"Konfirmasi Kosong dialog"}}
  rm -->|"Persetujuan Bulan"| sheet[/"Sheet: units of the month"/]
  sheet -->|"Setujui (n), Setujui Semua yang Siap"| approve
  sheet -->|"Tolak (n)"| reject
  sheet -->|"Konfirmasi Kosong (n)"| empty
  approve -->|"mixed result"| result{{"Hasil dialog"}}
  rm -->|"PO number in Draft PO per WO"| po["/purchase/po/$slug"]
  po -->|"Hapus Draft (Purchase)"| del{{"Hapus Draft dialog, reason required"}}
```

Entry point: Manager SC enters at any Recommendation screen and opens "Persetujuan Bulan".
Purchase enters at the PO detail from a Draft PO link. The dialogs `approve`, `reject`, and `empty`
open from the unit panel (one unit) or from the Sheet (many units).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/forecast/rm?group=…` (`app/(application)/forecast/rm.tsx`) | RM Recommendation of one group; the unit is the group and the read month | `forecast:rm:read` | Priority, submit, revise (`forecast:rm:submit`); approve, reject, confirm empty, month approval (`forecast:rm:approve`) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `/prodev/$id`, tab `rekomendasi` | Prodev Recommendation of one Projection; the unit is the Projection and the month "Periode WO" | `prodev:read` | same keys as above (README A2) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `/forecast/discontinue`, tab `material` | Discontinue Recommendation of one month | `forecast:rm:read` | same keys as above | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| `/purchase/po` tab `wo` ("Kebutuhan WO", the Kandidat WO page) | Purchase totals, read only for new-flow units | `forecast:rm:submit` or `forecast:rm:approve`; the old candidate keys for legacy units while BR27 holds | none for new-flow units | implemented (`docs/plans/2026-12-24-recommendation-approval.md`); PU1: removed, totals move to the unit panel tab "Total Pembelian", legacy units move to `/purchase/candidates` — implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`) |
| `/purchase/po/$slug` | PO detail: the source unit of each line and the draft delete (the cancel dialog changes belong to `bugfix/po-cancel-allocation-unit`, BR29) | `purchase:po:<category>:read` | Hapus Draft (`purchase:po:<category>:delete`); Batalkan qty (`purchase:po:<category>:order`, existing) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |

## Elements

### Unit panel (shared region of the three Recommendation screens)

Floorplan: none of its own. It is a display region with actions, the last region of the Card on
each screen, below the table and its pagination. One shared component serves the three screens. It
replaces `RmSignOff` (`apps/web/src/features/forecast/rm/components/rm-sign-off.tsx:19`) for units with
`flow = RECOMMENDATION`.

```wireframe
Rekomendasi FFO Januari 2027 | Menunggu Approval @primary
Alert: Menunggu Approval Manager Supply Chain. Pemilik: Manager SC. Aksi: Setujui atau Tolak.
12 WO | Priority 3 | Non-Priority 9
[Dibuat Oleh | image | Nama | 23 Des 2026 10:15] [Diketahui Oleh | ( Head Dept / Manager )] [Disetujui Oleh | ( Direktur / CSCO )]
Tolak @danger | Setujui @primary
Draft PO per WO | Riwayat @muted
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Stage pill | `stage`: Draf, Menunggu Approval, Perlu Revisi, Disetujui, Kosong Terkonfirmasi | read → `GET /api/app/forecast/recommendation/unit?kind&key&month&year` | read key of the screen | AC31 |
| Blocking strip | `blockers[]`: `cause`, `owners` (one or two), `action`, the rows (item, cause) for a list cause, and the POs for a PO cause. The screen maps each code to the text of [Blocking indicators](#blocking-indicators-br24) | read → same endpoint | read key | AC5, AC20a, AC31 |
| Totals | `totals`: WO count, `priority_count`, `non_priority_count` of the whole unit | read → same endpoint | read key | AC3 |
| Tab "Total Pembelian" (PU1, implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`)). An approve or a revise of the unit refetches its totals query: the key sits under `recommendationKeys.all`, which `onCommit` invalidates (test `apps/web/src/test/forecast/recommendation/recommendation-cross-track.test.tsx`, AC53 case) | per WO: item (`sku`, `name`), WO `status`, `quantity`, `allocated_qty`, `remaining_qty`, `unit_name`; summary `wo_count`, `fully_allocated_count`, `open_count`. Replaces the link "Total Pembelian" below. Shown only with `forecast:rm:submit` or `forecast:rm:approve` | read → `GET /api/app/forecast/recommendation/unit/purchase-totals?kind&key&month&year&page&take` | `forecast:rm:submit` or `forecast:rm:approve` | draft-po-management AC33 |
| Link "Total Pembelian" (PU1: removed, replaced by the tab "Total Pembelian" above — implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`)) | opens `/purchase/po` on the tab "Kebutuhan WO" (no `status` or `scope`: the default tab, `po-list-tabs.ts:24-33`) with the unit period (`wo_month`, `wo_year`, `po-list.schema.ts:11-14`). A unit of an RM group with one category takes that category (the reverse of wo-signature BR20) as the `category` search value, which is the `PurchaseOrderCategory` enum (`packages/shared/src/enums.ts:91`; the list search drops a value that fails it): FFO → `FRAGRANCE`, FP_IMPORT → `IMPORT`, FP_LOCAL → `LOCAL`. TESTER, a Projection, and DISCONTINUE have no single PO category: the link sends no category, and the tab applies its own category choice (row "Route guard of the tab "Kebutuhan WO"") | navigate, no request | the route guard of the tab | AC3 |
| "Dibuat Oleh" box | `maker`: `signer_name`, `signature_url`, `signed_at`. No row: "Belum ditandatangani" | read → same endpoint | read key | AC6, AC30 |
| "Diketahui Oleh" box | `approver`: `signer_name`, `signature_url`, `signed_at`, and `is_empty_confirmation`; none: the caption "( Head Dept / Manager )" | read → same endpoint | read key | AC7, AC19, AC30 |
| "Disetujui Oleh" box | the fixed text "( Direktur / CSCO )", no signer (BR23) | – | read key | AC30 |
| Ajukan (`default` on the RM screen, `outline` on Prodev and Discontinue) | shown when `stage` is Draf or Perlu Revisi and the unit has a WO with quantity above 0; disabled with the strip cause while `blockers` holds a submit blocker | → Ajukan dialog | `forecast:rm:submit` | AC5, AC6 |
| Setujui (primary, `success`) | shown when `stage` is Menunggu Approval; disabled with the strip cause while `blockers` holds a cause that the approve would skip (a stale content, a missing supplier, a finalized period, a missing rate), so a unit that is not ready is never offered as ready (BR8). "Tolak" stays enabled | → Setujui dialog | `forecast:rm:approve` | AC7 |
| Tolak (`destructive` outline) | shown when `stage` is Menunggu Approval | → Tolak dialog | `forecast:rm:approve` | AC17 |
| Konfirmasi Kosong (`outline`) | shown when `empty` is true and the unit is not confirmed | → Konfirmasi Kosong dialog | `forecast:rm:approve` | AC19, AC20a |
| Mulai Revisi (`outline`) | shown when `stage` is Disetujui | → Mulai Revisi dialog | `forecast:rm:submit` | AC21, AC22 |
| Tab "Draft PO per WO" | per WO (`work_order_id`): item (SKU and name), `quantity`, `priority` (the snapshot of the allocation), `po_number` or the label "Draft (belum bernomor)" when it is null, `supplier_name`, `po_status`, `allocated_qty`. The cell is a link to `/purchase/po/$po_slug` when the user holds `purchase:po:<po_category>:read` (the `po_category` of the row); otherwise plain text | read → `GET /api/app/forecast/recommendation/unit/draft-pos?kind&key&month&year&page&take` | read key | AC29 |
| Tab "Riwayat" | `occurred_at`, `event` (the list of [api.md](api.md#history-events): sign-off events, WO changes, "Draft PO dibuat", "PO dialokasikan", "Draft PO dihapus", "WO pindah keluar", "WO pindah masuk"), `actor_name`, `note` (reason), the document reference (PO number or slug, or the WO). A WO change row with `unit_known = false` shows the note "Dicatat sebelum pembaruan, ditampilkan di unit saat ini" (A29) | read → `GET /api/app/forecast/recommendation/unit/history?kind&key&month&year&page&take` | read key | AC17, AC32, AC41 |

A failed signature image shows the name and time without the image (pattern of
`features/me/signature/use.signature.ts:51-78`). The stage `Draf` with `empty = true` shows the strip
"Perlu konfirmasi kosong — Manager SC" and no "Ajukan" (AC20a).

### Table columns and row actions (three screens)

Floorplan: the existing list report. Changes only: one column, one filter, two menu items, and one row type of the WO history dialog (plan review r5, P1-R5-F3).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Priority" | `work_order_priority`: Priority or Non-Priority; no WO: "–" | read → the existing list endpoint of the screen (additive field) | read key | AC2, AC3 |
| Filter "Priority" | – | filter → the same list endpoint with `priority` | read key | AC3 |
| Row menu "Atur Priority" | the row's WO | `PATCH /api/app/forecast/recommendation/work-orders/priority` | `forecast:rm:submit` | AC3 |
| Selection menu "Aksi" → "Atur Priority" | the selected rows that have a WO, at most 500 | same endpoint | `forecast:rm:submit` | AC3 |
| WO history dialog (`work-order-history-dialog.tsx`), a `PRIORITY_UPDATED` row | the badge "Priority Diubah" and the line "Priority: <before> → <after>", each value Priority or Non-Priority (`before.priority`, `after.priority`) | read → `GET /api/app/forecast/rm/workorder/:item_id/history` (api.md → Changed behavior) | read key | – |
| Row menu "Reset" (General) and "Hapus" (Prodev, Discontinue) | the row's WO. Disabled with the reason "WO sudah punya alokasi PO" when `has_allocation` is true (BR16) | the existing WO reset or discard endpoints (409 on the server, AC23c) | `forecast:rm:workorder-write` or `prodev:manage` | AC23c, AC52 |

The two menu items are disabled with the reason "Rekomendasi sudah diajukan" when the unit stage is not
Draf, Perlu Revisi, or Kosong Terkonfirmasi (AC4, DS-G05). The row checkbox is never disabled. The request names
the unit and the WO rows of that unit only (AB7).

### Ajukan dialog

Floorplan: confirmation dialog with the signature preview (DS-F04: no fields), the same as the sign
dialog of wo-signature.

```wireframe
Ajukan Rekomendasi FFO Januari 2027? @primary
Pratinjau tanda tangan Anda | or Alert: Anda belum punya TTD. Hanya nama dan waktu yang tersimpan. Unggah di Profil.
WO tidak bisa diubah sampai Manager SC memutuskan.
Batal @muted | Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Preview | own `signature.url` | read → `GET /api/app/me/signature` | authenticated | AC6 |
| Ajukan | the unit, the `fingerprint` and the `lifecycle_id` of the last read, and the `idempotency_key` of this dialog open | `POST /api/app/forecast/recommendation/submit` | `forecast:rm:submit` | AC1, AC5, AC6, AC16f |

Messages. Success: toast "Rekomendasi FFO Januari 2027 diajukan". 422 supplier: the dialog closes and
the strip lists each row "RM-005 — Supplier belum tersedia" (AC5). 409 fingerprint: an `Alert` "Isi
rekomendasi berubah. Muat ulang, lalu ajukan lagi." with "Muat Ulang". 403 act-as: toast error
"Ajukan tidak bisa dilakukan saat act-as".

### Setujui dialog

Floorplan: decision dialog. It opens from the unit panel (one unit) or from the Sheet (many).

```wireframe
Setujui 3 unit Rekomendasi? @primary
Bulan | Januari 2027, Februari 2027
Cakupan: 3 unit di Januari 2027, Februari 2027
3 unit, 24 WO. Draft PO dibuat otomatis. 1 unit tidak dikirim: Belum diajukan PPIC.
Pengelompokan | ( ) Gabung per supplier dan mata uang: 2 Draft PO | ( ) Pisah per supplier, mata uang, dan Priority: 3 Draft PO
[ ] Konfirmasi juga 2 unit kosong
Info qty di bawah minimum beli: 2 item
Batal @muted | Setujui (3) @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Filter "Bulan" (multi-select, up to 12 months) | the months of the units of the action. Default: the months of the selected units. In "Setujui (n)" a month can only be removed, which drops the selected units of that month from the action. In "Setujui Semua yang Siap" a month change re-reads the ready units of the chosen months. Both show the line "Cakupan: n unit di <bulan>" and disable "Setujui" until "Perbarui Pratinjau" ran the preview for the new scope. Both scopes build the batch with one rule (README BR8, R32). The batch holds at most 200 entries, `SIGNED` and `EMPTY` together. The dialog adds the empty units of the box first, then the ready units in table order. It applies both bounds to every entry, `EMPTY` and `SIGNED` alike: the batch stays at 200 entries and at 2000 WOs (the `work_order_count` of each row, all WO rows of the unit, also WOs of quantity 0) (G1). A unit of either kind above 2000 WOs is never added to a batch of several units: when it is the first unit of the walk, the batch is that unit alone, otherwise it waits and the walk goes on. For "Setujui Semua yang Siap" the ready units come from the server list (`GET units?filter=READY`). For "Setujui (n)" they are the selected rows with `ready = true`. The dialog recomputes when the box changes, and shows the final scope line "Cakupan: n unit di <bulan>" (ready and empty counted apart) before the preview and before "Setujui" (S4-R3-F5). It says how many units wait: "<n> unit siap menunggu aksi berikutnya" (and "<k> unit kosong" when empty units wait), for both scopes (AC43b, AC43d, AC43e, AC43f) | read → `GET /api/app/forecast/recommendation/units?months&filter=READY&cursor` | `forecast:rm:approve` | AC42, AC43, AC43b, AC43d, AC43e, AC43f |
| Summary | `unit_count`, `work_order_count`, `skipped[]` (unit, cause, each with owner and action). A selected unit without an active level-1 sign-off is listed here as "Belum diajukan PPIC" and is not sent (BR8) | read → `POST /api/app/purchase/po/recommendation-approval/preview` | `forecast:rm:approve` | AC9 |
| Grouping choice (`RadioGroup`, DS-O02) | `merge_po_count`, `separate_po_count`. Shown only when the two counts differ; no default is selected. Until a choice is made, "Setujui" is disabled with the reason "Pilih pengelompokan" | – | `forecast:rm:approve` | AC10, AC10b, AC11, AC12 |
| Checkbox "Konfirmasi juga n unit kosong" | `n` = the new-flow empty units that are not confirmed (`filter=EMPTY` of the API, never a legacy unit and never CONFIRMED_EMPTY). In "Setujui (n)" it counts the selected rows that qualify, taken from the rows the user selected, with no re-read of units (the same rows give the `EMPTY` entries). In "Setujui Semua yang Siap" it is `counts.empty` of the chosen months, and the entries come from `GET units?filter=EMPTY`. The box shows whenever `n` is above 0, also when the units of the dialog are all ready units. Disabled with the reason "Hanya untuk satu bulan" when the empty units span more than one month (BR14). Unchecked by default. Ticked: the dialog adds one `EMPTY` entry per empty unit before any ready unit. It counts them in the 200-entry cap and in the 2000-WO bound by `work_order_count`, because an empty unit can hold WOs of quantity 0 (G1). Above the bounds it sends the units that fit and shows how many wait (AC43d, AC43f). An empty unit above 2000 WOs goes alone | read → `GET /api/app/forecast/recommendation/units?months&filter=EMPTY` (only for "Setujui Semua yang Siap") | `forecast:rm:approve` | AC9, AC43b, AC43f, AC44 |
| MOQ info list | per line: item, `quantity`, `min_buy`, only when `quantity` < `min_buy`; information only | read → the preview endpoint | `forecast:rm:approve` | AC14 |
| Setujui (n) (`success`) | `idempotency_key` of this dialog open, `grouping`, and `units[]`: a `SIGNED` entry (`unit`, `fingerprint`, `maker_sign_off_id`) for each ready unit and an `EMPTY` entry (`unit`, `fingerprint`, `lifecycle_id`) for each empty unit that the box adds | `POST /api/app/purchase/po/recommendation-approval/approve` | `forecast:rm:approve` | AC7, AC8, AC9, AC16, AC16b, AC16d |

When the approve answers 409 `RECOMMENDATION_GROUPING_REQUIRED` (the counts changed after the preview), the dialog
shows the new counts and the choice again. A chosen grouping is followed even when the preview counts moved.

Messages (R37, G5). Success: toast "3 unit disetujui, 2 Draft PO dibuat" (when the run also confirmed empty units it
adds the sentence "1 unit kosong dikonfirmasi"). A run that confirmed only empty units (`approved_count` 0) shows the
toast "200 unit kosong dikonfirmasi" and never "0 unit disetujui" (AC63). The toast shows when `approved_count` or
`confirmed_empty_count` is above 0. The "Hasil" dialog opens only when `skipped_count`, a failed unit, or
`already_approved_count` is above 0 (after the toast when the toast shows). It never opens by the value of
`approved_count` alone: a clean empty-only run shows the toast and no "Hasil". A response with `approved_count` 0 and
`already_approved_count` above 0 opens "Hasil" with the rows and the Draft PO links (AC60). **One status per kind of failure:** a request with one unit that the
server refuses answers the status of the cause, and the dialog shows an `Alert` with the cause (for example 409
`SIGN_OFF_STALE`: "Isi berubah. Muat ulang."); a request with several units answers 200, and each refused unit is a row of
"Hasil" with its cause while the other units stay processed (BR8). 409 `IDEMPOTENCY_CONFLICT` is a request error, never a unit
cause. 403 act-as: toast error. The button is disabled until the preview loads and, when the choice shows, until the
user picks one (DS-G05).

### Hasil dialog

Floorplan: message dialog (DS: a bulk action with mixed results shows the rows and reasons).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Counts | By action, the counts that the response of that action holds. Setujui: `approved_count`, `already_approved_count`, `confirmed_empty_count`, `draft_po_count`, `skipped_count`. Tolak: `rejected_count`, `skipped_count`. Konfirmasi Kosong: `confirmed_empty_count`, `skipped_count`. The dialog shows only the counts of its action. After a replay (`replayed: true`) the counts are those of the first run | – | – | AC9, AC16c, AC64 |
| Rows | per unit: label, `result` (Disetujui, Sudah disetujui, Kosong dikonfirmasi, Dilewati, Ditolak), `cause` with its owner and action from the blocking table | – | – | AC9 |
| Draft PO links | `draft_pos[]` per unit (`po_slug`, `po_category`, `supplier_name`), also for a unit that an earlier call approved. A link shows only when the user holds `purchase:po:<po_category>:read`; otherwise the supplier name is plain text | link → `/purchase/po/$slug` | `purchase:po:<po_category>:read` | AC16, AC16c |
| Tutup | – | closes | – | – |

### Tolak dialog

Floorplan: decision dialog with one field. A decision dialog may hold the reason of the decision.

```wireframe
Tolak 2 unit Rekomendasi? @primary
Alasan (wajib, maks. 500 karakter)
Textarea
Batal @muted | Tolak @danger
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Alasan (`TextareaForm`, required mark from the wrapper) | `reason`, 1–500 characters. One reason for all selected units (BR13) | – | `forecast:rm:approve` | AC18 |
| Tolak (`destructive`) | the `idempotency_key` of this dialog open, the units with their `fingerprint` (the one of the last read, which may differ from the stored level-1 fingerprint, BR13) and `maker_sign_off_id` (read with the unit, not typed), and `reason` | `POST /api/app/forecast/recommendation/reject` | `forecast:rm:approve` | AC17, AC18 |

Messages. Success: toast "Rekomendasi FFO Januari 2027 ditolak. Menunggu revisi PPIC". The unit shows
"Perlu Revisi" and the strip shows the reason, the owner PPIC, and the action "Ubah, lalu ajukan ulang".
Failures follow the same split as Setujui (R37): a request error (400 reason, 409 `IDEMPOTENCY_CONFLICT`, 413, 429, 503) shows
in the dialog and never as a unit cause; a request with one unit that the server refuses answers 409 and the dialog
shows an `Alert` with "Muat Ulang"; a request with several units answers 200 and each refused unit is a row of "Hasil".
A bulk reject of several units shows the toast "2 unit ditolak" from `rejected_count`, only when `rejected_count` is
above 0: a run where every unit is skipped shows no success toast, never "0 unit ditolak". "Hasil" opens only when
`skipped_count` is above 0, and it shows `rejected_count` and `skipped_count` (G5, AC64).

### Konfirmasi Kosong dialog

Floorplan: confirmation dialog with the signature preview. The text names the effect: no Draft PO.

```wireframe
Konfirmasi 15 unit kosong Januari 2027? @primary
Pratinjau tanda tangan Anda
Tidak ada Draft PO yang dibuat.
Batal @muted | Konfirmasi Kosong @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Konfirmasi Kosong | the `idempotency_key` of this dialog open, the units (`unit`, `fingerprint`, `lifecycle_id`) of one month | `POST /api/app/forecast/recommendation/confirm-empty` | `forecast:rm:approve` | AC19, AC20, AC16g |

Messages. Success: toast "15 unit kosong dikonfirmasi" from `confirmed_empty_count`, only when it is above 0: a run
where every unit is skipped shows no success toast. "Hasil" opens only when `skipped_count` is above 0 (AC63). 422 for a single non-empty unit: the dialog
stays with the `Alert` "Unit ini punya WO dengan qty. Gunakan Setujui." One unit that the server refuses
for another reason (409 `SIGN_OFF_STALE` or `RECOMMENDATION_WRONG_STAGE`) shows an `Alert` with "Muat Ulang". Several
units answer 200: each refused unit is a row of "Hasil" with its cause (`NOT_EMPTY`, `SIGN_OFF_STALE`, `WRONG_STAGE`,
`LEGACY`). 400 for units of several months and 409 `IDEMPOTENCY_CONFLICT` are request errors in the dialog (R37).

### Mulai Revisi dialog

Floorplan: confirmation dialog. It confirms because it ends two signatures that cannot return (DS-M03).

```wireframe
Mulai revisi Rekomendasi FFO Januari 2027? @primary
Tanda tangan PPIC dan Manager SC berakhir dan tersimpan di riwayat. WO bisa diubah lagi.
Batal @muted | Mulai Revisi @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Mulai Revisi | the `idempotency_key` of this dialog open, the unit and its `approver_sign_off_id` | `POST /api/app/forecast/recommendation/revise` | `forecast:rm:submit` | AC21, AC22 |
| Blocking PO list (shown on 409) | `blocking_pos[]`: `po_number` or "Draft", `supplier_name`, `status`, per line `item_sku`, `open_qty`, and `unit_name` ("<SKU>: <open_qty> <unit>") | – | – | AC21 |

409 text: "Revisi belum bisa dimulai. PO berikut masih punya qty terbuka." The list tells the owner
(Purchase) and the action per status: Draft → "hapus draft dengan alasan"; Pending Approval → "minta
koreksi, lalu hapus draft"; Ordered or Partially Received → "batalkan qty PO". The footer shows only
"Tutup". The edit of a WO below the quantity that stays allocated answers 422 "Qty tidak boleh di bawah qty yang
sudah dialokasikan (60)" at the quantity field of the existing Work Order dialog (AC23b). After the revision starts,
every WO of the unit is a draft again, and the unit shows "Perlu Revisi" until PPIC submits it again (AC23d).

### Persetujuan Bulan (Sheet)

Floorplan: worklist in a side panel. Header: title and the filter "Bulan" (multi-select, up to 12 months,
default the read month of the screen). Tabs with counts: "Semua", "Siap", "Kosong", "Belum Siap", "Selesai".

```wireframe
Persetujuan Rekomendasi | Bulan: Januari 2027, Februari 2027 | Tutup @muted
Semua (9) | Siap (3) | Kosong (2) | Belum Siap (3) | Selesai (1)
2 dipilih | Konfirmasi Kosong (0) @muted | Tolak (2) @danger | Setujui Semua yang Siap (3) @muted
Table @table
Tutup @muted | Setujui (2) @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `label` (first column, bold: group, "Prodev: <Projection>", "Discontinue", with the month), `stage` pill, `work_order_count`, `priority_count`, `non_priority_count`, `blockers[]`, `maker` name and time, `draft_po_count`, and the hidden fields `flow` and `ready` that the bulk buttons read. The cell "Penghambat" shows the first cause and a badge "+n". The badge opens a `Popover` with every cause: cause, owner, and action. The row checkbox is enabled for every row, whatever the stage | read → `GET /api/app/forecast/recommendation/units?months&filter&cursor` | `forecast:rm:approve` | AC9, AC19 |
| Row menu "Buka" | – | goes to the screen of the unit. Shown only when the user holds the read key of that screen (`forecast:rm:read` or `prodev:read`) | read key of that screen | – |
| Tab counts | `counts` by tab, over all pages | read → same endpoint | `forecast:rm:approve` | AC9 |
| "Muat lebih banyak" | appends the next page (`next_cursor`). Hidden when `next_cursor` is null | read → same endpoint | `forecast:rm:approve` | AC43 |
| Setujui (n) | the selected rows with `ready = true` (README BR8: a unit in Menunggu Approval with no cause that the approve would skip, so a stale or supplier-less unit is not counted). The count n is these rows only. The selected new-flow rows that are empty and not confirmed join through the checkbox of the dialog. A selected row that is not ready is named in the dialog with its cause | → Setujui dialog (scope: the selection, no re-read) | `forecast:rm:approve` | AC7, AC9 |
| Setujui Semua yang Siap (m) | m = `counts.ready` of the chosen months. It works with no selection. The dialog takes the first batch from the server list, whatever the loaded page or the selection | → Setujui dialog (scope: server list) | `forecast:rm:approve` | AC9, AC43 |
| Tolak (n) | selected new-flow units in Menunggu Approval | → Tolak dialog | `forecast:rm:approve` | AC17 |
| Konfirmasi Kosong (k) | the qualifying rows: selected new-flow units that are empty and not confirmed (`empty = true`, `flow = RECOMMENDATION`, stage Draf or Perlu Revisi). Not a legacy unit, not a Kosong Terkonfirmasi unit. One month only. k counts these rows. The row of a legacy unit carries `flow = LEGACY` | → Konfirmasi Kosong dialog | `forecast:rm:approve` | AC19, AC20e, AC61 |

Each bulk button has its own enabled condition and its own reason (DS-G05, S4-R3-F10). The line under the toolbar names
the reason of the button that the user points at or last tried. The conditions and reasons:

| Button | Enabled when | Reason when disabled |
|---|---|---|
| Setujui (n) | at least one selected row has `ready = true` | "Pilih unit dulu" (no row is selected), else "Pilih unit yang siap disetujui" (a selected row waits for approval but is not ready: its cause shows in the strip and in the dialog) |
| Tolak (n) | at least one selected row is in Menunggu Approval (a stale unit can be rejected, BR13) | "Pilih unit dulu" (no row is selected), else "Pilih unit yang menunggu approval" |
| Konfirmasi Kosong (k) | the qualifying rows are the selected new-flow empty units that are not confirmed. At least one exists, and they are in one month | The reason follows the qualifying rows, not the selection. In this order: "Pilih unit dulu" (no row is selected); "Pilih unit kosong" (no selected row is empty); "Unit lama diselesaikan di alur lama" (every selected empty row is a legacy unit); "Unit yang dipilih sudah terkonfirmasi kosong" (every selected new-flow empty row is confirmed); "Konfirmasi Kosong hanya untuk satu bulan" (the qualifying rows span several months) |
| Setujui Semua yang Siap (m) | `counts.ready` of the chosen months is above 0. The selection does not matter | "Tidak ada unit siap". It never says "Pilih unit dulu" |

A selected row that does not qualify for a button is named in the dialog summary with its
cause (a DRAFT unit: "Belum diajukan PPIC") A partial run warns first with the counts: "1 dari 3 unit dilewati". The
table loads the units of the chosen months: 4 groups, Discontinue, and one row per open Prodev Projection (README C10),
50 rows a page (the default of `limit`), with "Muat lebih banyak" for the rest. An approve holder sees every Projection (A13).

### Kandidat WO tab (Purchase totals, read only)

**Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management BR1, BR17, BR18](../../purchase/draft-po-management/README.md)):
this tab is gone from `/purchase/po`. The totals of new-flow units are the unit panel tab "Total Pembelian" (BR18). The legacy rows
and actions are on the page "Kandidat WO Lama" at `/purchase/candidates`, for the old candidate keys only, while an
unfinished legacy unit exists. The section below is history: it describes the screen before PU1.

Floorplan: worklist card (unchanged). For a unit of this flow it shows totals only. The existing
actions "Setujui WO", "Koreksi", and "Tambah ke PO" disappear for these units (BR21).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Info strip | "Halaman ini hanya menampilkan total pembelian. Persetujuan ada di Rekomendasi." | – | – | AC28 |
| Rows and totals | per item and month for units of this flow: the approved quantity, the allocated quantity (allocated − cancelled), and the remaining quantity. Every WO that is APPROVED or holds an allocation counts, a fully allocated WO and a DRAFT WO of a revision too (A19, AC49). Legacy units keep the existing candidate fields | read → `GET /api/app/purchase/po/candidates/<category>` | `forecast:rm:submit` or `forecast:rm:approve`; for legacy units the old candidate keys while BR27 holds | AC28b |
| Actions for legacy units | as wo-signature | existing endpoints | old candidate keys | AC27, AC27c |

The tab has its own route guard and its own category picker ([Screen design decisions](#screen-design-decisions)).
A holder of only a read key `purchase:po:<category>:read` sees no tab (AC28b). When BR27 closes the legacy flow, the
old keys no longer open the tab: the read of a category with no unfinished legacy unit answers 403 for a token with only
old candidate keys, and the category shows the existing `Alert` "Anda tidak punya akses". A holder of a forecast key
still reads the totals (AC28d, R36).

### PO detail and Hapus Draft

Floorplan: object page (unchanged). The line table adds the column "Sumber".

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Sumber" | per line: `source_units[]` (unit label) and the line `priority`, from the PO-level map `recommendation_lines` keyed by the line slug (the line schema is strict) | read → the existing `GET /api/app/purchase/po/:slug` (additive field) | `purchase:po:<category>:read` | AC15c, AC29 |
| Hapus Draft dialog, field "Alasan" | `reason`. Required when `has_recommendation_lines` is true; optional otherwise | `DELETE /api/app/purchase/po/:slug` | `purchase:po:<category>:delete` | AC22, AC24 |

Messages. 400 without a reason: the field message "Alasan penghapusan wajib diisi" and the draft stays.

### Cancel dialog of a PO line

This branch does not touch the cancel dialog. Its changes (the unit of the allocation buckets, the body, and DS-M07 on a
lost answer) belong to `bugfix/po-cancel-allocation-unit` (user 2026-12-24, README BR29).

### Print

The unit print shows three boxes in one row (DS-P01): "Dibuat Oleh" = the level-1 signature, "Diketahui
Oleh" = the level-2 signature or the empty confirmation, and "Disetujui Oleh" with the text "( Direktur /
CSCO )" and no signer (BR23). The print host waits for the images before `print()`. The image rules of
wo-signature ui.md → Print stay (`https:` URL only, the note for a partial table). The button "Print PDF" of the RM
screen (`features/forecast/rm/components/index.tsx:222`) is disabled today when the table has no rows. For a unit in
the stage Kosong Terkonfirmasi it stays enabled: the print shows the three boxes and the text "Rekomendasi kosong
dikonfirmasi" in the place of the table (BR14, BR23).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Print boxes | `maker`, `approver` from a fresh read of the unit | read → `GET /api/app/forecast/recommendation/unit?kind&key&month&year` | read key of the screen | AC30 |

## Blocking indicators (BR24)

Each row is one cause. The strip shows the cause, the owner, and the action. A disabled button
shows the same cause. The owner follows request §10 (the status owner) and §13 (the responsibility). The
column "Source" says where the row comes from: **§11.1** is a row of the request matrix with its indicator, **§10** is
a status owner, and **design** is a cause that the request does not list. A design owner is a choice that the start
bundle confirms (A12). The role names are those of README → Actors. "Admin Forecast" is the holder of
`forecast:rm:unfinalize` (the key of the Forecast RM route that opens a finalized period again,
`rm-forecast.route.ts:157`). "Admin Kurs" is the holder of `master:exchange_rate:refresh`. Every `cause` code of
[api.md](api.md#request-errors-and-unit-causes) has a row below. A cause code that needs no action of its own is
named in the paragraph after the table.

The column "Codes" holds the codes of the `blockers[]` entry, as `@erp/shared` defines them
([api.md](api.md#request-and-response-shape)): the blocker cause (`RECOMMENDATION_BLOCKER_CAUSE`), the owners
(`RECOMMENDATION_BLOCKER_OWNER`), and the action (`RECOMMENDATION_BLOCKER_ACTION`). A row with "unit cause" has no
blocker code: its code is a `cause` of a `SKIPPED` unit or an error (`RECOMMENDATION_UNIT_CAUSE`). A row with "no code"
is a screen state that the server does not send.

| Cause (text on screen) | Indicator (request) | Blocks | Owner | Action (text on screen) | Source | Codes (cause / owners / action) |
|---|---|---|---|---|---|---|
| "RM-005 — Supplier belum tersedia" (an item with no or two active preferred suppliers). It blocks Setujui too, because the supplier can change after Ajukan | Missing Supplier | Ajukan, Setujui | Purchase | "Atur supplier utama item" | §11.1 for the cause and the action. The owner is a design choice | `SUPPLIER_MISSING` / `PURCHASE` / `SET_PREFERRED_SUPPLIER` |
| "Belum diajukan PPIC" | Waiting Signature | Setujui | PPIC | "Ajukan" | §11.1, §13 | `NOT_SUBMITTED` / `PPIC` / `SUBMIT` |
| "Menunggu Approval Manager Supply Chain" | Waiting Approval | edit, Ajukan | Manager SC | "Setujui atau Tolak" | §11.1, §10 | `WAITING_APPROVAL` / `MANAGER_SC` / `APPROVE_OR_REJECT` |
| "Perlu konfirmasi kosong — Manager SC" | Confirmation Required | Ajukan | Manager SC | "Konfirmasi Kosong" | §11.1, §10 | `EMPTY_CONFIRMATION_REQUIRED` / `MANAGER_SC` / `CONFIRM_EMPTY` |
| "Pengelompokan belum dipilih" | Action Required | Setujui (n) | Manager SC | "Pilih Gabung atau Pisah" | §11.1, §13 | no code (a dialog state) |
| "Perlu revisi: <reason>" | Revision Required | Setujui | PPIC | "Ubah, lalu ajukan ulang" | §11.1, §10 | `REVISION_REQUIRED` / `PPIC` / `EDIT_AND_RESUBMIT` |
| "Draft PO sudah dibuat: DPO-001" (shown on an APPROVED unit, information) | PO Generated | – | Purchase | "Lihat Draft PO" | §11.1, §10 | `DRAFT_PO_CREATED` / `PURCHASE` / `VIEW_DRAFT_PO` |
| "Draft PO masih terbuka: DPO-001 — Supplier A" | Revision Blocked | Mulai Revisi | Purchase | "Hapus draft dengan alasan" | §11.1, §13 | `DRAFT_PO_OPEN` / `PURCHASE` / `DELETE_DRAFT_WITH_REASON` |
| "PO menunggu persetujuan: PO-0012" | Revision Blocked | Mulai Revisi | Purchase | "Minta koreksi, lalu hapus draft" | §11.1 (BR18) | `PO_PENDING_APPROVAL` / `PURCHASE` / `REQUEST_CORRECTION_THEN_DELETE` |
| "PO berjalan: PO-0012, qty terbuka 40" | Revision Blocked | Mulai Revisi | Purchase | "Batalkan qty PO" | §11.1 (BR17) | `PO_OPEN_QTY` / `PURCHASE` / `CANCEL_PO_QTY` |
| "Anda tidak punya akses" | Access Restricted | every action | Admin RBAC | "Hubungi pihak berwenang" | §11.1. The owner is a design choice | no code (a client permission check) |
| "Isi berubah setelah diajukan" (the unit content changed after level 1, so the fingerprint differs) | – | Setujui | Manager SC | "Tolak, lalu PPIC mengajukan ulang". The button "Tolak" works with the new fingerprint of a reload | design | `SIGN_OFF_STALE` / `MANAGER_SC` / `REJECT_THEN_RESUBMIT` |
| "Periode sudah di-finalize" (`RM_PERIOD_FINALIZED`) | – | Setujui | Admin Forecast | "Buka periode (Unfinalize)" | design | `RM_PERIOD_FINALIZED` / `ADMIN_FORECAST` / `UNFINALIZE_PERIOD` |
| "Kurs belum tersedia" (`RATE_MISSING`: a non-IDR supplier and no valid rate snapshot) | – | Setujui | Admin Kurs | "Perbarui kurs" | design | `RATE_MISSING` / `ADMIN_KURS` / `REFRESH_RATE` |
| "Supplier berubah saat diproses — coba lagi" (`SUPPLIER_CHANGED`: a preferred supplier changed after the item lock, A23) | – | Setujui (the unit is skipped), Ajukan (409) | Manager SC for Setujui, PPIC for Ajukan | "Muat ulang, lalu ulangi" | design | unit cause `SUPPLIER_CHANGED` |
| "Unit masih memakai alur lama" (`LEGACY`: the unit is in the legacy set, BR20) | – | Ajukan, Setujui | PPIC, Manager SC | "Selesaikan di halaman Kandidat WO" | design | `LEGACY` / `PPIC`, `MANAGER_SC` / `FINISH_ON_CANDIDATES` |
| "Unit lama sudah selesai. Tidak ada aksi lagi." (a legacy unit with `legacy_finished = true`, BR27; also the text of a new old-action request, "Tambah ke PO" included, that answers 409 `RECOMMENDATION_LEGACY_CLOSED`: the screen then refreshes the WO and PO reads it may open and does not retry. A replay of a stored key returns the current detail of its PO, [flow.md](flow.md) → Legacy closing) | – | the old per-WO actions, "Tambah ke PO", sign, and revoke | Purchase, PPIC | "Tidak ada aksi" | design | `LEGACY_FINISHED` / `PURCHASE`, `PPIC` / `NO_ACTION` |
| "Tahap unit tidak cocok: <tahap sekarang>" (`WRONG_STAGE`, with `current_stage`) | – | Setujui, Tolak | Manager SC | "Muat ulang daftar" | design | unit cause `WRONG_STAGE` |
| "Unit tidak kosong lagi" (`NOT_EMPTY`: a WO above 0 exists, so the empty confirmation does not fit) | – | Konfirmasi Kosong | Manager SC | "Muat ulang daftar" | design | unit cause `NOT_EMPTY` |
| "Unit sudah disetujui" (`ALREADY_APPROVED`: a new key finds the unit approved, no Draft PO is added) | – | Setujui | Manager SC | "Lihat Draft PO" | design | unit cause `ALREADY_APPROVED` |
| "PO masih berjalan: PO-0012" (`OPEN_PO`: an open PO blocks the action, BR17, BR18) | Revision Blocked | Mulai Revisi | Purchase | "Batalkan qty PO atau hapus draft" | §11.1 | unit cause `OPEN_PO` |
| "Kuantitas melebihi batas 1.000.000.000" (`QUANTITY_OVER_LIMIT`: a line of the unit is above the bound of a PO line, BR28; a WO written before the bound) | – | Setujui (the unit is skipped) | PPIC | "Kurangi kuantitas Work Order" | design | unit cause `QUANTITY_OVER_LIMIT` |

The cause code `EMPTY` (a unit without WO in a multi-unit approve with no `EMPTY` entry) has the text "Perlu
konfirmasi kosong — Manager SC" of the row above. `SIGN_OFF_STALE` has the row "Isi berubah setelah diajukan".
`SUPPLIER_MISSING` has the row "RM-005 — Supplier belum tersedia". A stage, a sign-off id, or a `lifecycle_id` that
changed after the screen read gives the same advice for each: reload the list.

An item row of a list cause (`rows[]`) has one item row cause code (`RECOMMENDATION_ITEM_ROW_CAUSE`):
`NO_PREFERRED_SUPPLIER` (no active preferred supplier), `MULTIPLE_PREFERRED_SUPPLIERS` (two active preferred
suppliers), or `RATE_MISSING` (no valid rate snapshot).

Rows of the request matrix that do not apply: "Quantity belum lengkap" (a WO always has a quantity; an empty unit is the
"Perlu konfirmasi kosong" row), "Priority belum ditentukan" (BR2, the default is Non-Priority), and "Generate Draft PO
gagal" (the approve is synchronous and stores nothing on a failure, Q5).

## Permission matrix

Roles come from README → Actors and permissions. "Both" is one account with both keys (BR19).
"Admin Forecast" holds `forecast:rm:unfinalize`. "Admin Kurs" holds `master:exchange_rate:refresh`. The roles PPIC and
Manager SC also hold `forecast:rm:read` (`prodev:read` for the Prodev screen), because every screen guard needs it
([api.md](api.md#keys)).
Every cell is `allow` or `deny`. A system position passes every check and is not listed. Any
submit, approve, reject, or confirm under act-as is `deny` for every role. Revise under act-as follows the key (Q39).

| Action (permission) | PPIC | Manager SC | Both | Purchase | Reader | Admin Forecast | Admin Kurs |
|---|---|---|---|---|---|---|---|
| see the unit panel, Priority column, and print (`forecast:rm:read` or `prodev:read`) | allow | allow | allow | deny | allow | deny | deny |
| set Priority (`forecast:rm:submit`) | allow | deny | allow | deny | deny | deny | deny |
| edit quantity: General and Discontinue (`forecast:rm:workorder-write`) | allow | deny | allow | deny | deny | deny | deny |
| edit quantity and discard: Prodev WO (`prodev:manage`) | allow | deny | allow | deny | deny | deny | deny |
| submit (Ajukan) and Mulai Revisi (`forecast:rm:submit`) | allow | deny | allow | deny | deny | deny | deny |
| approve, reject, confirm empty (`forecast:rm:approve`) | deny | allow | allow | deny | deny | deny | deny |
| open "Persetujuan Bulan" (`forecast:rm:approve`) | deny | allow | allow | deny | deny | deny | deny |
| see the Kandidat WO totals (`forecast:rm:submit` or `forecast:rm:approve`); PU1, implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`): the same cells apply to the unit panel tab "Total Pembelian" | allow | allow | allow | deny | deny | deny | deny |
| approve, correct, "Tambah ke PO" for a legacy unit (old candidate keys, BR27) | deny | deny | deny | allow | deny | deny | deny |
| work on a Draft PO, see "Sumber" (`purchase:po:<category>:*`) | deny | deny | deny | allow | deny | deny | deny |
| delete a Draft PO with a reason (`purchase:po:<category>:delete`) | deny | deny | deny | allow | deny | deny | deny |
| cancel PO quantity in the cancel dialog (`purchase:po:<category>:order`) | deny | deny | deny | allow | deny | deny | deny |
| open the period again (`forecast:rm:unfinalize`) | deny | deny | deny | deny | deny | allow | deny |
| update the exchange rate (`master:exchange_rate:refresh`) | deny | deny | deny | deny | deny | deny | allow |
| any submit, approve, reject, or confirm under act-as | deny | deny | deny | deny | deny | deny | deny |

A reader sees the Prodev panel only with `prodev:read`. An approve or submit holder opens the units of every scope (A13).
A role with several keys gets the union. The Purchase cells of the Kandidat WO row are `deny` for new-flow units.
A Purchase holder of an old candidate key reaches the tab for legacy units while BR27 holds (README BR27, AC27,
AC27c; [api.md](api.md#keys)). Keys are granted to roles in the RBAC editor, not by the seed.

## List loading mode

The Sheet "Persetujuan Bulan" is a worklist inside a dialog-like sheet, not a new list screen (README Q31, Q30). It
appends pages: 50 rows a page, "Muat lebih banyak" for the next page, and the server filter per tab (A26). The tables of the three screens keep
their paged mode and their own page size: take 25 on the RM screen (`features/forecast/rm/components/index.tsx:291-292`)
and take 20 on Discontinue (`features/forecast/discontinue/components/material-tab.tsx:136`, `discontinue.schema.ts:25`).
The Prodev tab keeps its current size. No default changes.

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `priority` (new, the three screens) | select "Priority" in the filter row | all |

All other params stay as today. The Sheet month, the Sheet tab, and the panel tab are component state.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Ajukan | the unit, `lifecycle_id`, `idempotency_key` | 409 `SIGN_OFF_STALE` → toast and reload; 409 `RECOMMENDATION_SUPPLIER_CHANGED` → `Alert` "Supplier berubah saat diproses. Muat ulang, lalu ajukan lagi."; 422 supplier → rows in the strip | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| Tolak | `reason` (the units, fingerprints, and sign-off ids come from the read), `idempotency_key` | **Request errors**: 400 or 422 → field `reason`; 409 `IDEMPOTENCY_CONFLICT` → toast and a new key at the next open; 413, 429, 503 as Setujui. **Single-unit errors**: 409 `SIGN_OFF_STALE` or `RECOMMENDATION_WRONG_STAGE` → `Alert` with "Muat Ulang". **A multi-unit run** answers 200: each refused unit is a row of "Hasil" with its `cause`, never an error toast | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| Hapus Draft | `reason`, `expected_version` | 400 → field `reason`; 409 stale version → toast and reload | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| Setujui | `grouping` (`MERGE` or `SEPARATE`), `idempotency_key`, the entries (`SIGNED` with the sign-off id, `EMPTY` with the unit) | **Request errors** (the status of the whole request, shown in the dialog, no result row): 409 grouping required → show the choice; 409 `IDEMPOTENCY_CONFLICT` → toast and a new key; 413 → `Alert` "Permintaan terlalu besar. Kurangi jumlah unit."; 422 `RECOMMENDATION_BATCH_TOO_LARGE` → `Alert` "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih." with the action "Kurangi Pilihan" (back to the scope line); 429 → toast "Terlalu sering. Coba lagi sebentar."; 503 `RECOMMENDATION_NOT_RELEASED` → `Alert` "Fitur belum aktif." **Single-unit errors**: 409 `SIGN_OFF_STALE` or `RECOMMENDATION_WRONG_STAGE` → `Alert` with "Muat Ulang"; 409 `RECOMMENDATION_SUPPLIER_CHANGED` → `Alert` "Supplier berubah saat diproses. Muat ulang, lalu setujui lagi."; 422 supplier or rate → the rows in the strip. **A multi-unit run** answers 200: each skipped unit is a result row with its `cause` in the "Hasil" dialog, never an error toast | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| Konfirmasi Kosong | the units of one month (`unit`, `fingerprint`, `lifecycle_id`), `idempotency_key` | **Request errors**: 400 several months → `Alert` "Pilih unit dalam satu bulan"; 409 `IDEMPOTENCY_CONFLICT` → toast and a new key at the next open, never a unit cause; 413, 429, 503 as Setujui. **Single-unit errors**: 422 `RECOMMENDATION_NOT_EMPTY` → `Alert` "Unit ini punya WO dengan qty. Gunakan Setujui."; 409 `SIGN_OFF_STALE` or `RECOMMENDATION_WRONG_STAGE` → `Alert` with "Muat Ulang". **A multi-unit run** answers 200: each refused unit is a row of "Hasil" with its `cause` (`NOT_EMPTY`, `SIGN_OFF_STALE`, `WRONG_STAGE`, `LEGACY`) | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| Mulai Revisi | the unit, `approver_sign_off_id`, `idempotency_key` | 409 open PO → blocking list; 409 stale → toast and reload | implemented (`docs/plans/2026-12-24-recommendation-approval.md`) |
| Batalkan qty PO (existing cancel dialog, `PATCH .../cancel`) | No change on this branch (`bugfix/po-cancel-allocation-unit`, BR29) | – | moved |

Every signed dialog makes one `idempotency_key` (a UUID) when it opens and sends it with every try of that open
(DS-M07, `frontend-forms`). "Kirim Ulang" after a lost answer keeps the key. Closing and opening the dialog makes a new
key. A replay shows the stored first result. The server also checks the sign-off id, the fingerprint, and the
`lifecycle_id` that the screen read ([flow.md](flow.md#replay-and-idempotency)).

## States

| Region | Loading | Empty | Error | Busy |
|---|---|---|---|---|
| Unit panel | skeleton of the boxes | a unit without WO: the strip "Perlu konfirmasi kosong — Manager SC" | `Alert` "Rekomendasi tidak dapat dimuat" with "Coba Lagi" | the clicked button only |
| Tab "Draft PO per WO" | skeleton rows | "Belum ada Draft PO" and the text "Draft PO dibuat saat Manager SC menyetujui" | row-level `Alert` with "Coba Lagi" | – |
| Tab "Riwayat" | skeleton rows | "Belum ada riwayat" | `Alert` with "Coba Lagi" | – |
| Sheet | skeleton rows | per tab: "Tidak ada unit siap", "Tidak ada unit kosong", "Tidak ada unit belum siap", "Belum ada unit selesai" | `Alert` "Daftar unit tidak dapat dimuat" with "Coba Lagi". A failed next page keeps the loaded rows and shows "Muat lebih banyak" again with a row-level `Alert` | the confirm button of the open dialog |
| Dialogs | the preview of Setujui: skeleton of the summary | – | see the messages of each dialog | the footer button, "Menyimpan..." |
| Kandidat WO tab | the existing skeleton | the existing empty text | the existing error | – |
