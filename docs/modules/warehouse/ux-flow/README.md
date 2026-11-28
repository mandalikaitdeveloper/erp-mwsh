# Warehouse UX and flow revision

Status: slice 1 implemented (BR1–BR12, BR23–BR25; plan slice 1, PR #532); slice 2 implemented (BR13–BR22; plan slice 2, branch `hotfix/warehouse-ux-flow-slice-2`, QA pending)
Docs: [ui.md](ui.md), [api.md](api.md), [flow.md](flow.md), [data.md](data.md)
Plans: [slice 1](../../../plans/2026-11-28-warehouse-ux-flow-slice-1.md) (BR1–BR12, BR23–BR25); [slice 2](../../../plans/2026-11-29-warehouse-ux-flow-slice-2.md) (BR13–BR22)
Owner modules: frontend `apps/web/src/features/warehouse/` and `apps/web/src/features/rbac/role/`,
backend `apps/api/src/modules/application/warehouse/` (master, transfer, stock-opname) and
`apps/api/src/modules/application/outlet/` (supply rows only), contract `packages/shared/src/warehouse/`,
`packages/shared/src/rbac/`
Branch: `feature/warehouse-ui-flow` · Tier: Full
Related: [supply](../supply/README.md), [transfer](../transfer/README.md),
[stock-opname](../stock-opname/README.md), [access-scope](../access-scope/README.md)

## Purpose

Make the Warehouse screens easy to read and to act on. One place edits each piece of Warehouse
data. A user sees what each transfer and each stock opname waits for, and who must act next.
A Role gets one Warehouse operations role instead of twelve separate keys.

## Problem and impact

- Problem: the user reports that Daftar Gudang looks odd, and that the detail and edit flow is
  unclear (user, 2026-11-28). The live walkthrough of 2026-11-28 shows the causes:
  - Daftar Gudang spends about 30 % of its width on "Dibuat" and "Diperbarui". "Alamat" is empty
    in every seeded row. The default sort `updated_at desc` looks random. No column shows the
    supply network or open transfers.
  - Warehouse data has five edit entries: the row action "Ubah Gudang", the header "Ubah", the
    link "Ubah Toleransi", and two "Ubah" buttons in "Jaringan Pasokan".
  - The edit dialog shows placeholders that look like data: "Jl. Industri No. 1, Jakarta",
    "-6.2088", "106.8456" (`warehouse-form-dialog.tsx:236`, `:249`, `:259`). "Tipe Gudang"
    (several values) and "Peran Stok" (one value) use the same toggle buttons.
  - "Dipasok dari" and "Gudang yang Dipasok" both have "Ubah", so one relation has two edit
    entries. "Outlet yang Disuplai" can change only in the Outlet form.
  - The transfer detail shows an action button only to an actor who can act. Every other reader
    sees no text about the next step or who must take it (`transfer-detail.tsx`). The approvals
    of a receipt check and of a loss sit inside the status "Dalam Perjalanan" and have no list view.
  - A Role gets eight transfer keys and four opname keys one by one (`permissions.ts:117-128`).
- Who has it: Warehouse staff and heads (makers, preparers, senders, receivers, PJ, approvers),
  the master data owner of the Warehouses, and the RBAC administrator.
- Outcome: one edit entry per piece of data; a list that answers "which Warehouse, what does it
  supply, what is open"; a "Perlu Tindakan Saya" view and a "Menunggu" card for transfers and
  stock opname; a preset "Peran Gudang" in the Role editor.
- Success signal: a Warehouse head finds every transfer and opname that waits for the head in one
  tab, without a filter. The administrator gives a Warehouse head Role with two choices (Cakupan,
  Peran Gudang). Each Warehouse field has exactly one edit button.
- Non-goals: see Scope → Out of scope.
- Affected modules and data: `warehouse` (list, detail, update), `warehouse/transfer` (list
  query, counts), `warehouse/stock-opname` (list query, counts), `outlet_warehouses` (rows written
  from Detail Gudang), `rbac` Role editor (presets only), `warehouse_supplies` (read-only side).

## Codebase findings

- Exists: Daftar Gudang columns name+slug, type, stock role, address, created, updated, actions;
  default sort `updated_at desc` (`apps/web/src/features/warehouse/components/table/columns.tsx:17-85`;
  walkthrough URL `sortBy=updated_at&sortOrder=desc`).
- Exists: the list response has no supply count and no transfer count
  (`packages/shared/src/warehouse/warehouse.schema.ts`, `ResponseWarehouseDTO`).
- Exists: the detail header holds "Ubah" and "Hapus" (or "Pulihkan"), and the key fact "Toleransi
  SO" with the link "Ubah Toleransi" (`components/detail-header.tsx:41-63`, `:90-99`).
- Exists: tabs Stok, Transfer Stok, Jaringan Pasokan, Informasi; no opname tab
  (`warehouse-detail-tabs.ts:5-16`).
- Exists: "Dipasok dari" and "Gudang yang Dipasok" each open a supply dialog; the outlet group
  has no edit (`components/warehouse-network-section.tsx:30-80`). The API takes
  `supplied_from_warehouse_slugs` and `supplies_to_warehouse_slugs` on `PUT /api/app/warehouse/:slug`
  (supply `api.md`; supply BR3).
- Exists: the Outlet request carries `supply_warehouse_slugs`, 1 to 20, no duplicates; the update
  replaces every row and sets `priority` = position + 1 (`packages/shared/src/outlet/outlet.schema.ts:21`;
  `apps/api/src/modules/application/outlet/outlet.service.ts:194-203`). A missing, trashed, or
  non-FG Warehouse is refused (`outlet.service.ts:69-90`).
- Exists: the Role editor has the Warehouse panel (Cakupan: none, all, specific; Level: view,
  stock, master) and a second step "Aksi transfer" with one checkbox per key
  (`apps/web/src/features/rbac/role/components/warehouse-access-panel.tsx:10-21`,
  `transfer-access-steps.tsx:24-40`). The twelve transfer and opname keys need Warehouse access
  (`packages/shared/src/rbac/warehouse-access.ts`, `WAREHOUSE_ACCESS_REQUIRED_KEYS`).
- Exists: transfer list query filters `status_group`, `entity_type`, `source_warehouse`,
  `destination_warehouse`; the response has `group_counts`
  (`packages/shared/src/warehouse/transfer/transfer.schema.ts:246-256`, `:317`). No filter for
  "the next step is mine".
- Exists: the transfer actor rules (BR6, BR13, BR17) and the scope per side (BR28–BR31) are in the
  service; the web hides the send decision from a preparer with `isTransferPreparer`
  (`transfer-detail.tsx`; plan `2026-11-28-warehouse-followups.md`).
- Exists: stock opname list query filters `warehouse`, `status`, `stock_period`
  (`packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:127-136`). The PJ is one
  Account per plan (stock-opname BR2); the approver is never the PJ (BR18).
- Exists: `permission-levels.ts` sets `warehouse:transfer:prepare` and `:send` to "manage", and the
  approval keys to "full" (`packages/shared/src/rbac/permission-levels.ts:17-21`).
- Not found: a preset of several keys in the Role editor for the Warehouse operations.
- Practice: standard Odoo lets every Inventory user see every warehouse; per-warehouse access
  needs an add-on module that lists allowed warehouses per user or per warehouse (Odoo Apps,
  "warehouse_user_restriction", <https://apps.odoo.com/apps/modules/18.0/warehouse_user_restriction>).
  [Likely] The ERP Cakupan (per Role) already covers this; the gap is the role per action.
- Practice: Business Central posts a transfer order in two steps, Ship at the source and Receive
  at the destination, each by its own user (Microsoft Learn, "Transfer inventory between
  locations", <https://learn.microsoft.com/en-au/dynamics365/business-central/inventory-how-transfer-between-locations>).
- Practice: SAP Fiori object pages keep edits in the sections and avoid an editable header (SAP
  Fiori design, "Object Page",
  <https://www.sap.com/design-system/fiori-design-web/v1-148/page-types/floorplans/object-page/usage>).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of a Warehouse | Read the list, the detail, the supply lists | `warehouse:read` or `warehouse:read:<slug>` | its Warehouses | exists |
| Master data owner | Edit "Data Gudang"; edit "Gudang yang Dipasok" | `warehouse:update` + `warehouse:read` | all (access-scope BR6) | exists; entry moves (BR3–BR7) |
| Master data owner of Outlets | Edit "Outlet yang Disuplai" in Detail Gudang | `warehouse:update` + `warehouse:read` + `outlet:update` | all | new (BR11) |
| Tolerance owner | Edit "Toleransi SO" | `warehouse:opname:tolerance` | its Warehouses | exists; entry moves (BR4) |
| Staf Gudang | Transfer: draft, prepare, send, receive. Opname: plan, count as PJ | preset "Staf Gudang" (BR13) | Cakupan of the Role | new preset; keys exist |
| Kepala Gudang | Staf + approve send, receipt check, loss, opname | preset "Kepala Gudang" (BR13) | Cakupan of the Role | new preset; keys exist |
| RBAC administrator | Choose Cakupan and Peran Gudang per Role | `system:role:manage` | Roles it may edit | exists; UI changes |

A system position passes every permission check. It does not pass the actor rules (transfer BR6,
BR13, BR17; opname BR18).

## Scope

In scope:
- Daftar Gudang: columns, sort, counts (BR1, BR2).
- Detail Gudang: header actions, one edit entry per data, form clarity, tab "Stock Opname"
  (BR3–BR6, BR22).
- Supply: "Dipasok dari" read only; "Outlet yang Disuplai" editable from Detail Gudang (BR7–BR12).
- Role editor: preset "Peran Gudang" (BR13–BR15).
- Transfer Stok and Stock Opname: "Perlu Tindakan Saya" tab, menu badge, stepper, and "Menunggu"
  card (BR16–BR21).

Out of scope:
- Any change of the transfer or opname statuses, keys, actor rules, approval switches, or stock
  postings (user, 2026-11-28: "UI saja, flow server tetap").
- A different Peran Gudang per Warehouse inside one Role (user chose one preset per Role).
- The Warehouse to Outlet shipment document and multi-echelon DRP (PRD `idea` rows).
- The stock adjustment with berita acara (PRD `idea` row).
- Dark mode (`AGENTS.md` → Open decisions).
- Organization or tenant isolation (S09).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Daftar Gudang sorts by name A–Z by default. Its default columns are Gudang (name and slug), Tipe, Peran Stok, Dipasok dari (count), Memasok (Warehouse count and Outlet count), and Transfer aktif (count). Alamat, Dibuat, and Diperbarui are hidden by default and can be shown through "Kolom". | user 2026-11-28 R2 (Operasional) | web, list API | implemented (slice 1) |
| BR2 | "Transfer aktif" counts the transfers of the Warehouse as source or destination whose status is not `COMPLETED` or `CANCELLED`. The column shows only to a holder of `warehouse:transfer:read`. The supply counts include partners outside the reader's scope. | BR1; transfer BR31; supply BR4 | list API, web | implemented (slice 1) |
| BR3 | The Detail Gudang header holds the title, the status, the key facts, and only "Hapus" (or "Pulihkan" in the trash). The key fact "Toleransi SO" is text only. | user 2026-11-28 R2 (Edit per section); SAP Fiori Object Page | web | implemented (slice 1) |
| BR4 | The tab "Informasi" has three sections: "Data Gudang" (name, type, stock role, address, coordinates) with "Ubah", "Stock Opname" (Toleransi SO) with "Ubah", and "Riwayat Data" (read only). Each "Ubah" shows only to a holder of its keys. | user 2026-11-28 R2; access-scope BR6; stock-opname BR24 | web | implemented (slice 1) |
| BR5 | Each piece of Warehouse data has one edit entry. Daftar Gudang has no "Ubah Gudang" row action; its row actions keep "Hapus Gudang" (active) and "Pulihkan" (trash). | user 2026-11-28 R2 ("satu tempat per data") | web | implemented (slice 1) |
| BR6 | In the "Data Gudang" form, a placeholder never looks like stored data. "Tipe Gudang" allows several values and looks like a multi-choice control; "Peran Stok" allows one value and looks like a single-choice control with one line on its effect. | walkthrough 2026-11-28 | web | implemented (slice 1) |
| BR7 | "Dipasok dari" is read only in Detail Gudang. The relation changes only from the supplying Warehouse, in "Gudang yang Dipasok". | user 2026-11-28 (request) | web, API (ASSUMPTION A1) | implemented (slice 1); changes supply BR3 |
| BR8 | Detail Gudang of a Warehouse with the type `FINISH_GOODS` is the only place that adds or removes the Outlets it supplies ("Outlet yang Disuplai"). The Outlet form no longer edits its supplying Warehouses (BR23, BR24). | user 2026-11-28 R1, revised 2026-11-28 R5 ("hapus saja dari outlet") | API, web | implemented (slice 1) |
| BR9 | An Outlet added from Detail Gudang gets this Warehouse as its last priority. A removal renumbers the remaining Warehouses of that Outlet 1..n in their old order. | user 2026-11-28 R2 | API | implemented (slice 1) |
| BR10 | A save from Detail Gudang is refused, with no row change, when it removes the only supplying Warehouse of an Outlet, or adds a twenty-first one. The Warehouse must not be in the trash and must have the type `FINISH_GOODS`. The message names each Outlet. | `outlet.schema.ts:21`; `outlet.service.ts:69-90` | API | implemented (slice 1) |
| BR11 | "Outlet yang Disuplai" changes only with `warehouse:read`, `warehouse:update`, and `outlet:update`. The "Ubah" button shows only to that holder. | user 2026-11-28 R2 | route, web | implemented (slice 1) |
| BR12 | Two writers of the Outlet supply on the same Outlet run one after the other: two Detail Gudang saves, or a Detail Gudang save and a transaction that holds the Outlet row (the Outlet update locks it, `outlet.service.ts:180`). The priorities of an Outlet stay 1..n without a gap or a duplicate. | D14; BR9; revised with BR23 (the Outlet update no longer writes the supply) | API | implemented (slice 1) |
| BR23 | "Tambah Outlet" has one required field "Gudang Pemasok Utama": one `FINISH_GOODS` Warehouse that is not in the trash. The new Outlet gets that Warehouse at priority 1. "Ubah Outlet" has no supplier field; an Outlet update never changes `outlet_warehouses`. | user 2026-11-28 R5 | shared, API, web | implemented (slice 1) |
| BR24 | The Outlet detail and the "Ubah Outlet" dialog show the supplying Warehouses with their priority as read only, each name linked to its Detail Gudang for a holder of `warehouse:read`, with one muted line that names where to change them. | user 2026-11-28 R5 | web | implemented (slice 1) |
| BR25 | In the dialog "Ubah Outlet yang Disuplai", "Jadikan utama" on an Outlet makes this Warehouse priority 1 of that Outlet; the other Warehouses of the Outlet keep their order after it. | user 2026-11-28 R5 | API, web | implemented (slice 1) |
| BR13 | The Role editor offers one "Peran Gudang" per Role: "Lihat saja", "Staf Gudang", "Kepala Gudang", or "Kustom". "Lihat saja" = transfer read and opname read. "Staf Gudang" = "Lihat saja" + transfer write, prepare, send, receive + opname write. "Kepala Gudang" = "Staf Gudang" + transfer approve-send, approve-receive, approve-loss + opname approve. `warehouse:opname:tolerance` is in no preset. | user 2026-11-28 R3, R4 | shared preset map, web | implemented (slice 2) |
| BR14 | A preset only selects keys. The keys, the server checks, and the actor rules do not change. A saved key set that equals a preset shows that preset; any other set shows "Kustom". One Role has one Peran Gudang for every Warehouse of its Cakupan. | user 2026-11-28 R1 (Preset per Role) | shared, web | implemented (slice 2) |
| BR15 | With the Cakupan "Tidak ada akses", "Peran Gudang" is disabled and can only be cleared (transfer BR32, BR33; opname BR26). | transfer BR32, BR33 | web | implemented (slice 2) |
| BR16 | Transfer Stok has a first tab "Perlu Tindakan Saya". It lists each transfer whose next step the user can take now: the user holds the key of the step, the side of the step is in the user's scope, and no actor rule bars the user. The steps are in `flow.md` (design). | user 2026-11-28 R3; transfer BR6, BR13, BR17, BR28–BR31 | list API | implemented (slice 2) |
| BR17 | The menu items "Transfer Stok" and "Stock Opname" show the count of "Perlu Tindakan Saya" as a badge. Count 0 shows no badge. | user 2026-11-28 R3, R4 | API, web | implemented (slice 2) |
| BR18 | The transfer detail shows a stepper of the lifecycle and a card "Menunggu". The card names the next step, the Peran Gudang that takes it, and its Warehouse. It shows the action button when the user can act, else the reason. | user 2026-11-28 R3 | web | implemented (slice 2) |
| BR19 | The transfer and opname server flows do not change: statuses, transitions, keys, actor rules, approval switches, and postings stay as in transfer BR1–BR35 and opname BR1–BR27. | user 2026-11-28 R1 | – | implemented (slice 2) |
| BR20 | Stock Opname has a first tab "Perlu Tindakan Saya". It lists each opname whose next step the user can take now: the PJ for "Mulai hitung" (on or after the scheduled date), counting, and posting of a `COUNTED` opname; an approver (key, scope, not the PJ) for `WAITING_APPROVAL`. | user 2026-11-28 R4; opname BR7, BR17, BR18 | list API | implemented (slice 2) |
| BR21 | The opname detail shows a stepper and a card "Menunggu" with the same parts as BR18. The PJ step names the PJ. | user 2026-11-28 R4 | web | implemented (slice 2) |
| BR22 | Detail Gudang of a `STANDARD` Warehouse that is not in the trash has a tab "Stock Opname" for a holder of `warehouse:opname:read`. It shows the active opname with its "Menunggu" card, the history of that Warehouse, and "Rencanakan Opname" for a holder of `warehouse:opname:write`. | user 2026-11-28 R4 | web | implemented (slice 2) |

## Acceptance criteria

Example data (seed): Warehouses Pusat SBY `gfg-sby`, Bandung `gfg-bdg`, Bali `gfg-bali`,
Cibubur `gfg-cbb` (FG, `STANDARD`), Kandangan `grm-kdn`, Produksi `grm-prd` (RM, `STANDARD`).
Outlet O1 is supplied from `gfg-sby` only. Outlet O2 is supplied from `gfg-bdg` (priority 1) and
`gfg-bali` (priority 2). Accounts: Admin (Cakupan all, Kelola master, `outlet:update`); Ani (Staf
Gudang, Cakupan `gfg-sby`); Budi (Kepala Gudang, Cakupan `gfg-sby`); Citra (Kepala Gudang,
Cakupan `gfg-bdg`); Dedi (Staf Gudang, Cakupan `gfg-bdg`). Both approval switches are on.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given the six Warehouses, when Admin opens Daftar Gudang, then the rows read Bali, Bandung, Cibubur, Kandangan, Produksi, Pusat SBY, and the columns Alamat, Dibuat, and Diperbarui are not shown | `/warehouse` | UI test, QA black box |
| AC2 | BR1, BR2 | Given `gfg-bdg` supplied from `gfg-sby`, O1 on `gfg-sby` and no other Outlet, transfer T1 `gfg-sby` → `gfg-bdg` in `PENDING_SEND_APPROVAL`, and T2 `gfg-sby` → `gfg-bdg` `COMPLETED`, when Admin opens the list, then Pusat SBY shows Dipasok dari 0, Memasok 1 gudang · 1 outlet, Transfer aktif 1 | `/warehouse` | route test |
| AC3 | BR2 | Given a Role with `warehouse:read` and no transfer key, when it opens the list, then the column Transfer aktif is not shown and the response holds no transfer count | `/warehouse` | route test, UI test |
| AC4 | BR3, BR4 | Given Admin on Detail Gudang Pusat SBY, then the header has "Hapus" and no "Ubah", and "Toleransi SO" has no link. When Admin opens the tab Informasi, then "Data Gudang" and "Stock Opname" each have one "Ubah" | `/warehouse/gfg-sby` | UI test |
| AC5 | BR4 | Given Ani (no `warehouse:update`, no tolerance key) on Detail Gudang Pusat SBY, when Ani opens Informasi, then no "Ubah" shows | `/warehouse/gfg-sby` | UI test |
| AC6 | BR5 | Given Admin on Daftar Gudang (Aktif), when Admin opens the row menu of Bali, then it has "Hapus Gudang" and no "Ubah Gudang" | `/warehouse` | UI test |
| AC7 | BR6 | Given Admin opens "Ubah" of "Data Gudang" for a Warehouse with no address, then the address field shows no text that looks like an address, and the coordinate fields show no number | `/warehouse/gfg-sby` | UI test |
| AC8 | BR7 | Given Admin on Detail Gudang Bandung, then "Dipasok dari" has no "Ubah". When Admin sets "Gudang yang Dipasok" of Pusat SBY to Bandung, then Bandung shows "Dipasok dari: Pusat SBY" | `/warehouse/gfg-bdg` | UI test, QA black box |
| AC9 | BR7 | Given Admin, when a request sends `supplied_from_warehouse_slugs` for Bandung, then the relation does not change (ASSUMPTION A1) | – | route test |
| AC10 | BR8, BR9 | Given O2 on `gfg-bdg` (1) and `gfg-bali` (2), when Admin adds O2 in "Outlet yang Disuplai" of Pusat SBY, then O2 has `gfg-bdg` 1, `gfg-bali` 2, `gfg-sby` 3. When Admin then removes O2 from Bali, then O2 has `gfg-bdg` 1, `gfg-sby` 2 | `/warehouse/gfg-sby` | service test |
| AC11 | BR10 | Given O1 supplied only from `gfg-sby`, when Admin removes O1 from Pusat SBY, then the save is refused, the message names O1, and O1 keeps `gfg-sby` | `/warehouse/gfg-sby` | route test |
| AC12 | BR10 | Given an Outlet with 20 supplying Warehouses, when Admin adds it from Cibubur, then the save is refused and no row changes. Given Kandangan (RM only), then "Outlet yang Disuplai" has no "Ubah" and a request for it is refused | `/warehouse/gfg-cbb` | route test |
| AC13 | BR11 | Given a Role with `warehouse:read` and `warehouse:update` and no `outlet:update`, when it saves the Outlet supply of Pusat SBY, then 403 and no row changes; the "Ubah" of "Outlet yang Disuplai" is hidden | `/warehouse/gfg-sby` | route test, UI test |
| AC14 | BR12 | Given O2 on `gfg-bdg` (1) and `gfg-bali` (2). (a) When Admin adds O2 from Pusat SBY while an Outlet update of O2 (a new name) holds the O2 lock, then both commit with no deadlock, and O2 ends as `gfg-bdg` 1, `gfg-bali` 2, `gfg-sby` 3. (b) When Admin adds O2 from Pusat SBY while a save from Cibubur that adds O2 holds the O2 lock, then both commit, and O2 ends as `gfg-bdg` 1, `gfg-bali` 2, `gfg-cbb` 3, `gfg-sby` 4. In both cases the priorities are 1..n with no gap or duplicate | – | service test (held-lock race, both cases) |
| AC15 | BR13, BR14 | Given a new Role with Cakupan `gfg-sby`, when the administrator picks "Kepala Gudang" and saves, then the Role holds `warehouse:read:gfg-sby` and the eleven keys of BR13 "Kepala Gudang", and no `warehouse:opname:tolerance` | Role editor | shared test, UI test |
| AC16 | BR14 | Given that Role, when the administrator clears `warehouse:transfer:approve-loss`, then "Peran Gudang" shows "Kustom". Given a Role with only `warehouse:transfer:read` and `warehouse:opname:read`, then it shows "Lihat saja" | Role editor | shared test |
| AC17 | BR15 | Given a Role with Cakupan "Tidak ada akses", then "Peran Gudang" is disabled. Given that Role holds transfer keys from before, then the administrator can clear them | Role editor | UI test |
| AC18 | BR16 | Given T1 prepared and submitted for approval by Ani, when Budi opens "Perlu Tindakan Saya", then T1 is listed. When Ani or Citra opens it, then T1 is not listed | `/warehouse/transfer` | route test, QA black box |
| AC19 | BR16 | Given T3 `gfg-sby` → `gfg-bdg` prepared by Budi and waiting for the send approval, when Budi opens "Perlu Tindakan Saya", then T3 is not listed (transfer BR6) | `/warehouse/transfer` | route test |
| AC20 | BR16 | Given T1 sent, when Dedi opens "Perlu Tindakan Saya", then T1 is listed. After Dedi saves a receipt check, then T1 is listed for Citra and not for Dedi | `/warehouse/transfer` | route test |
| AC21 | BR16 | Given T1 in transit with a loss recorded by Dedi, when Citra opens "Perlu Tindakan Saya", then T1 is listed; when Dedi opens it, then T1 is not listed (transfer BR17) | `/warehouse/transfer` | route test |
| AC22 | BR17 | Given Budi with T1 (AC18) and no other open step, when Budi opens any page, then "Transfer Stok" shows the badge 1. After Budi approves T1, then the badge still shows 1, because T1 now waits for "Kirim barang" and Kepala Gudang holds the send key (BR13). After Ani sends T1, then no badge shows (the receipt is at `gfg-bdg`, outside Budi's scope) | sidebar | route test, UI test, QA black box |
| AC23 | BR18 | Given T1 waiting for the send approval, when Ani opens T1, then the stepper marks "Persetujuan Kirim" as current, and the card reads that the send approval waits for Kepala Gudang of Pusat SBY, with no action button and a reason | `/warehouse/transfer/<T1>` | UI test |
| AC24 | BR18 | Given T1 waiting for the send approval, when Budi opens T1, then the card shows "Setujui" and "Tolak" | `/warehouse/transfer/<T1>` | UI test |
| AC25 | BR19 | Given any transfer or opname, when a request runs any existing action, then the status codes and the stock postings equal the transfer and opname tests before this change | – | existing route tests stay green |
| AC26 | BR20 | Given SO-1 at `gfg-sby` with PJ Ani in `WAITING_APPROVAL`, when Budi opens "Perlu Tindakan Saya" of Stock Opname, then SO-1 is listed; when Ani opens it, then SO-1 is not listed | `/warehouse/stock-opname` | route test |
| AC27 | BR20 | Given SO-2 at `gfg-sby`, PJ Ani, `PLANNED` with the scheduled date tomorrow, when Ani opens "Perlu Tindakan Saya", then SO-2 is not listed. On the scheduled date, then SO-2 is listed | `/warehouse/stock-opname` | route test |
| AC28 | BR21 | Given SO-1 (AC26), when Ani opens SO-1, then the card reads that the approval waits for Kepala Gudang of Pusat SBY, with no action button | `/warehouse/stock-opname/<SO-1>` | UI test |
| AC29 | BR22 | Given Budi on Detail Gudang Pusat SBY with SO-1 active, when Budi opens the tab Stock Opname, then SO-1 shows at the top with its card, and "Rencanakan Opname" shows. Given Kandangan in the trash, then the tab is not shown | `/warehouse/gfg-sby` | UI test |
| AC30 | BR23 | Given Admin with `outlet:create`, when Admin creates Outlet O9 with "Gudang Pemasok Utama" Pusat SBY, then O9 has `gfg-sby` priority 1 and no other Warehouse. When the request names Kandangan (RM only) or a trashed Warehouse, then 400 and no Outlet is created. When the request has no Warehouse, then 422 | `/outlet` | route test, UI test |
| AC31 | BR23 | Given O2 on `gfg-bdg` (1) and `gfg-bali` (2), when Admin saves "Ubah Outlet" of O2 with a new name, then O2 keeps `gfg-bdg` 1 and `gfg-bali` 2. A request that still sends `supply_warehouse_slugs` changes no row | `/outlet/o2` | route test |
| AC32 | BR24 | Given O2, when a reader with `warehouse:read` opens Outlet O2, then it shows Bandung (Prioritas 1) and Bali (Prioritas 2) as links, no supplier editor, and the line that supply is set in Detail Gudang. When the same reader opens "Ubah Outlet" of O2, then the dialog shows the same list read only with the same line. A reader without `warehouse:read` sees the names as text | `/outlet/o2` | UI test (detail and dialog) |
| AC33 | BR25 | Given O2 on `gfg-bdg` (1), `gfg-bali` (2), and `gfg-cbb` (3), when Admin opens "Ubah Outlet yang Disuplai" of Cibubur and picks "Jadikan utama" on O2, then O2 has `gfg-cbb` 1, `gfg-bdg` 2, `gfg-bali` 3. When the Outlet of "Jadikan utama" is not in `outlet_slugs`, then 422 | `/warehouse/gfg-cbb` | service test, UI test |

QA scope: report needed (screens and endpoints change), one report per slice (Ready stop delivery):
slice 1 → black box AC1–AC14 and AC30–AC33, white box BR1–BR12 and BR23–BR25 (`docs/qa/2026-11-28-warehouse-ux-flow-slice-1.md`);
slice 2 → black box AC15–AC29, white box BR13–BR22 (its own report with the slice 2 plan).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Scoped Outlet supply write | A Role with `warehouse:read:gfg-sby`, `warehouse:update`, and `outlet:update` saves the Outlet supply of Pusat SBY | 403; no row changes (access-scope BR6, BR17) | BR11 | route test | implemented (slice 1) |
| AB2 | Task list leak | Citra (Cakupan `gfg-bdg`) asks the transfer list with the "Perlu Tindakan Saya" filter and `source_warehouse=gfg-cbb` | Only transfers in Citra's scope; never a row of `gfg-cbb` → `gfg-sby` | BR16; transfer BR31 | route test | implemented (slice 2) |
| AB3 | Badge count leak | A user reads the badge counts | Each count uses the same filter as BR16 and BR20; no count of another scope | BR17 | route test | implemented (slice 2) |
| AB4 | Last supplier race | Admin removes O2 from `gfg-bdg` and, in parallel, from `gfg-bali` | One save commits; the other waits on the O2 lock, reads one remaining row, and is refused by BR10; O2 keeps one supplier; no deadlock (`flow.md` → Lock order) | BR10, BR12; D14 | service test (held-lock race) | implemented (slice 1) |
| AB5 | Preset bypass | A client posts a Role with a key set that no preset matches, or master keys with a specific Cakupan | The Role save rules stay as before (access-scope BR17); the editor shows "Kustom" when the held transfer and opname keys match no preset, and no Peran Gudang when it holds none of them | BR14 | existing shared and route tests | implemented (slice 2) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive response fields (C1, C4–C7), a new query value (`my_tasks`, `view`), two new endpoints (C3, C8), and one request field removal (C2) | C2 has no caller outside this web app (grep 2026-11-28); the schema strips unknown keys, so an old client gets 200 |
| S01 | `PUT /:slug/outlet-supplies` → `requirePerm` `warehouse:read`, `warehouse:update`, `outlet:update`; `GET /my-tasks/count` → `requireAnyPerm` transfer read, opname read | BR11 (user); the badge needs one call (user, design session) |
| S05 | `supply_summary`, `next_steps`, `my_tasks`, and the badge counts use `warehouseScopeOf` and the existing list scope | AB2, AB3; transfer BR28, BR31; opname BR1 |
| D11 | `outlet_warehouses` rows of a touched Outlet are replaced (hard delete of links); activity log on the Warehouse | Same as the Outlet update (`outlet.service.ts:194-203`) |
| D12, D14 | Lock the Warehouse row `FOR SHARE`, then the touched Outlet rows `FOR UPDATE` in sorted id order, then read and check (`flow.md` → Lock order) | The Outlet update locks the same Outlet row (`outlet.service.ts:180`) and its foreign key inserts take `FOR KEY SHARE` on the Warehouse; `FOR SHARE` is compatible with it, so the two writers cannot deadlock (DESIGN review r1 F1); BR12, AB4 |
| D (constraint) | No database constraint for the 1..n priorities; both writers hold the Outlet row lock and rewrite the full list | A `UNIQUE (outlet_id, priority)` index would break the documented tie-break of the integration supplier read (`data.md` → Constraints) |
| D10 | `outlet_slugs` at most 500 per request | Bounded request (S22); the option list reads at most 500 |
| P (N+1) | `supply_summary` uses one grouped query per source for the page; `my_tasks` is one SQL filter; `next_steps` of a list row is computed from rows loaded in the same query batch | No `await` in a loop over rows |
| A02 | Count and filter functions in `transfer.shared.ts` and `stock-opname.shared.ts`; the count endpoint in the `warehouse` module imports them | Same top-level feature; archunit S1 allows it |
| FS01 | `next_steps.can_act` only shows or hides buttons; every action keeps its server checks | `<Can>` and the card are UX; `requirePerm` and the actor rules are the authority |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-28; walkthrough 2026-11-28 |
| C2 | Actors, permissions, scope | Clear | user R1–R4; Actors table; BR11, BR13–BR15 |
| C3 | Scope and non-goals | Clear | user R1 (UI only, flow server tetap), R4 (opname in) |
| C4 | Rules and examples | Clear | BR1–BR22, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | No new table; `outlet_warehouses` rows replaced like the Outlet update (hard delete of a link, supply D11) |
| C6 | States and transitions | Clear | No change (BR19); next-step table per status goes to `flow.md` in design |
| C7 | UX flow and list mode | Clear | user R2–R4; list mode: every list stays paged as today (ASSUMPTION A5) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB5; BR10, BR12 |
| C9 | Integrations and background work | N/A | No job, sheet, or integration API change. DRP reads `outlet_warehouses` priorities as before (BR9 keeps them contiguous) |
| C10 | Non-functional, privacy, compliance | Clear | No personal data added; counts follow scope (AB3); activity log on every write (existing) |
| C11 | Impact on modules and the contract | Clear | Codebase findings; contract: list counts, `needs_action` filters, Outlet supply field, preset map (design `api.md`) |
| C12 | Terminology | Clear | New UI terms approved by the user: "Peran Gudang", "Perlu Tindakan Saya", "Menunggu"; added to `docs/product-context.md` in the docs task |
| C13 | Completion signal | Clear | AC1–AC29 |

## Clarifications

### Session 2026-11-28

- Q: How do we get concrete symptoms of the odd list and the unclear edit? → A: a live walkthrough
  on a local database. (user) Findings: see Problem and impact.
- Q: Where does the Outlet supply change? → A: in Detail Gudang, and the Outlet form keeps its edit.
  (user)
- Q: What does access per Warehouse mean for transfers? → A: one preset per Role: Staf Gudang,
  Kepala Gudang, and so on; the Cakupan stays the Warehouse panel. (user)
- Q: What becomes clearer in the transfer? → A: the UI only; the server flow stays. (user)
- Q: How do the edits of Detail Gudang come together? → A: edit per section; the header keeps only
  "Hapus"; one place per piece of data. (user)
- Q: Which columns does Daftar Gudang show? → A: the operational set (BR1). (user)
- Q: Which priority does an Outlet added from Detail Gudang get? → A: the last; a removal renumbers;
  the last supplier cannot be removed. (user)
- Q: Who may change "Outlet yang Disuplai"? → A: `warehouse:update` and `outlet:update`. (user)
- Q: Which presets? → A: three presets and Kustom: Lihat saja, Staf Gudang, Kepala Gudang. (user)
- Q: Where is "Perlu Tindakan Saya"? → A: the first tab of the list, computed on the server, with
  a menu badge. (user)
- Q: Is Stock Opname in scope? → A: yes. (user)
- Q: How does the detail show the next step? → A: a stepper and a card "Menunggu". (user)
- Q: Opname presets? → A: one "Peran Gudang" for transfer and opname; the tolerance key is in no
  preset. (user)
- Q: "Perlu Tindakan Saya" for opname? → A: the same as the transfer. (user)
- Q: A tab "Stock Opname" in Detail Gudang? → A: yes, like the tab Transfer Stok. (user)
- Q (Ready stop): one PR or slices? → A: one branch, two slices with a plan and a PR each. (user)

### Session 2026-11-28 (scope change during slice 1 build)

- Q (user, R5): "flow outlet untuk pengiriman gudang kan sudah di Warehouse sekarang ya, jadi hapus saja dari outlet" → A:
  the Outlet form stops editing its supplying Warehouses; Detail Gudang is the only editor (BR8 revised).
- Q: How does a new Outlet get its first supplier? → A: "Tambah Outlet" picks one required "Gudang Pemasok Utama" (BR23). (user)
- Q: Where is the priority order set? → A: read only in the Outlet; "Jadikan utama" in the Detail Gudang dialog (BR24, BR25). (user)
- Q: Which slice? → A: slice 1, before its PR. (user)

### Session 2026-11-28 (design)

- Q: API shape of the Outlet supply save? → A: a new sub-route `PUT /api/app/warehouse/:slug/outlet-supplies`
  with the three keys at the route. (user)
- Q: API of the badge? → A: one endpoint `GET /api/app/warehouse/my-tasks/count`; each list uses its own
  `my_tasks` filter. (user)
- Q: Where is Peran Gudang in the Role editor? → A: in the panel Gudang, after Cakupan and Level; the
  step "Aksi transfer" and the opname level control go away. (user)
- Decision (author, revised after the DESIGN review): no `UNIQUE (outlet_id, priority)` index and no
  migration. Reason: `apps/api/src/test/integration/outlet.routes.test.ts:79-82` writes equal priorities on
  purpose to prove the tie-break "priority, then name, then slug" of the integration supplier read; the
  index would make that order unreachable. The Outlet row lock and the full rewrite keep 1..n (AC14, AB4).
- Decision (author): the Stock Opname list gets the query value `view=active` for the tab Stock Opname
  of Detail Gudang. Reason: the existing `status` filter takes one status; the active state has three.
- ASSUMPTION A1: the Warehouse update request drops `supplied_from_warehouse_slugs`. The schema is a
  `z.object`, so a request that still sends it answers 200 and changes no relation (design session:
  `UpdateWarehouseSchema` is not strict). Reason: BR7 needs one write path. No caller outside this web
  app sends it (grep 2026-11-28).
- ASSUMPTION A2: a transfer in `DRAFT` counts in "Perlu Tindakan Saya" only for its creator; other
  holders of `warehouse:transfer:write` at the source do not see it there.
- ASSUMPTION A3: the badge counts refresh when a page opens, after the user's own action, and when
  the browser tab gets focus. No timer polling.
- ASSUMPTION A4: the stepper shows "Persetujuan Kirim" as skipped when the transfer stored the send
  switch off; a cancelled transfer shows the step where it stopped and the label "Dibatalkan".
- ASSUMPTION A5: every list on these screens stays paged, as today: Daftar Gudang, Transfer Stok
  (each tab), Stock Opname (each tab), and the tabs Transfer Stok and Stock Opname of Detail Gudang.
- ASSUMPTION A6: the Peran Gudang labels in the card "Menunggu" come from the key of the step:
  a step with an approval key names "Kepala Gudang", every other step names "Staf Gudang".

### Session 2026-11-29 (slice 2 build)

- Precision (whole-branch CODE review br-3 F1): AB5 "Kustom" applies to the twelve transfer and opname keys only
  (`warehouseRoleOf`, plan N2); a Role with master keys and none of the twelve has no Peran Gudang. No behavior changes.
- Correction (orchestrator, T9 worker question): AC22 said that no badge shows after Budi approves T1. BR13 gives Kepala Gudang
  every Staf Gudang key and flow.md T5 `SEND` has no actor rule, so T1 then waits for Budi's "Kirim barang". AC22 now follows
  BR13 and flow.md: the badge stays 1 after the approval and shows nothing after Ani sends. No business rule changes.

## Ready

Ready: 2026-11-28, user (answers in session). The Definition of Ready holds. The ASSUMPTION rows
A1–A6 apply as written and the start bundle shows them.

Delivery (user, Ready stop): one branch, two slices, each with its own plan and PR in order.
Slice 1: Warehouse master and supply (BR1–BR12). Slice 2: Peran Gudang, "Perlu Tindakan Saya",
and the stepper for transfer and opname (BR13–BR22). The design covers both slices.

Next: SA (the `ui.md` requirements, `feature-design` step 6 part A).

## Open questions

- None. Open items are the ASSUMPTION rows A1–A6.
