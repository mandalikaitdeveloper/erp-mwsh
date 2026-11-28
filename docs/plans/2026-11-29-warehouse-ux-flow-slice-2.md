# Plan: warehouse ux-flow, slice 2 (Peran Gudang, Perlu Tindakan Saya, Menunggu)

Date: 2026-11-29 · Branch: `hotfix/warehouse-ux-flow-slice-2` (flow §2.0.2, from `origin/main`, PR into `main`) · Tier: Full
Urgent: continuation of slice 1, which is on `main` (PR #532); slice 2 follows it to production before the next `staging` release (user, 2026-11-29)
Modules: [warehouse/ux-flow](../modules/warehouse/ux-flow/README.md) (also [transfer](../modules/warehouse/transfer/README.md), [stock-opname](../modules/warehouse/stock-opname/README.md), [access-scope](../modules/warehouse/access-scope/README.md))

## Change brief

- What: the Role editor gets one "Peran Gudang" per Role (Lihat saja, Staf Gudang, Kepala Gudang,
  Kustom) in the panel Gudang; the step "Aksi transfer" and the opname level control go away (BR13–BR15).
  Transfer Stok and Stock Opname get a first tab "Perlu Tindakan Saya" computed on the server, a
  column "Langkah Berikutnya", and a menu badge (BR16, BR17, BR20). The transfer and opname detail
  pages get a stepper and a card "Menunggu" (BR18, BR21). Detail Gudang gets a tab "Stock Opname" (BR22).
- Why: README → Problem and impact (walkthrough 2026-11-28) and the user answers R1–R4.
- Docs: [ui.md](../modules/warehouse/ux-flow/ui.md) slice 2 sections (tab Stock Opname, Transfer Stok,
  Transfer detail, Stock Opname and detail, Menu badge, Role editor), [api.md](../modules/warehouse/ux-flow/api.md)
  C4–C9, [flow.md](../modules/warehouse/ux-flow/flow.md) → Next steps (transfer, stock opname) and Badge count.
- No schema change and no migration (§2.0.2 item 8): the inspected models are `StockTransfer`
  (`created_by_id`, `status`, `send_approval_required`), `StockTransferEvent` (`action`, `actor_id`),
  `StockTransferReceipt` (`status`, `checked_by_id`), `StockTransferResolution` (`kind`, `status`,
  `recorded_by_id`), and `StockOpname` (`status`, `scheduled_on`, `pj_account_id`) in `apps/api/prisma/schema.prisma`.
- No new permission key; the transfer and opname keys, statuses, actor rules, and postings do not change (BR19).
- Non-goals: README → Scope → Out of scope. Slice 1 (BR1–BR12, BR23–BR25) is on `main`.

## Codebase findings

- Transfer list query: `status_group` is `StockTransferStatusGroupEnumSchema` of seven groups
  (`packages/shared/src/warehouse/transfer/transfer.schema.ts:32-42`, `:248`); `group_counts` is a strict
  object of exactly those seven keys (`:317-325`). The service builds a Prisma `where`
  (`apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:57-79`) and counts with one
  `groupBy` on the base filter (`:88`). Scope: `transferScopeWhere` (`transfer/internal/transfer.shared.ts:51-52`).
- Transfer actor rules: preparer refused at approve-send through `preparerIds` (`internal/transfer.shared.ts:557-563`,
  service `:460-472`); receipt checker refused at `:577`; loss recorder and any receipt checker refused at
  `:641` (`receiptCheckerIds`, shared `:566-569`). None exempts `is_system`.
- Opname list: `plan/plan.service.ts:120-143`, filter on `warehouse`, one `status`, `stock_period`; no counts
  object, envelope `PaginatedResponse` (`:123`). PJ check `assertPj` (`stock-opname.shared.ts:68-70`, lets
  `is_system` through); start refuses before `scheduled_on` with `jakartaToday` (`count/count.service.ts:23-30`);
  approver is never the PJ (`decision/decision.service.ts:31-35`).
- Route order: `warehouse.route.ts` mounts `/transfer` (`:22`), `/stock-opname` (`:38`), then the `/:slug`
  routes (`:64-78`). `requireAnyPerm` exists (`apps/api/src/middleware/permission.ts:33`).
- Role editor: `permissions-dialog.tsx:24-33` maps the scopes `warehouse-transfer` ("Aksi transfer") and
  `warehouse-stock-opname` ("Level Stock Opname") to `TransferAccessSteps` plus `PermissionScopePanel`
  (`:147-163`); the Gudang panel is `warehouse-access-panel.tsx` (`:167-178`). State: `use.permission-editor.ts`
  (a `Set` of keys, no react-hook-form).
- Web transfer list: tabs hard-coded at `transfer-list.tsx:21`; "Semua" sums every `group_counts` value
  (`:87-89`). Detail actions sit in the header (`transfer-detail.tsx:116-127`); receipt, loss, and return
  decisions sit in `transfer-detail-sections.tsx` (`:71`, `:99`, `:123-125`).
- Web opname: no list tabs (`stock-opname/components/list/index.tsx:81-139`); step buttons in
  `components/detail/header.tsx:100-227`; the plan dialog has no Warehouse preset prop
  (`components/plan-dialog/index.tsx:33-37`, `:68`, `:203-217`).
- Detail Gudang tabs: `warehouse-detail-tabs.ts:5-42`; the tab Transfer Stok is Keluar/Masuk tabs over a table
  (`transfer/components/warehouse-transfer-section.tsx`), not an active card plus history.
- Sidebar badge: `applyApprovalInbox` maps only top-level items (`components/layout/sidebar.config.ts:767-781`);
  "Transfer Stok" and "Stock Opname" are nested (`:122-129`). The PO hook is `usePendingApprovalCount`
  (`features/purchase/po/use.po.ts:112-115`) called in `components/layout/use.navigation.ts:20`. Global
  `refetchOnWindowFocus: false` (`lib/query.ts:7`).
- Stepper: `components/ui/stepper.tsx` (states done, current, next; callers prodev projection form, PO wizard).
- Back-merge overlap: `origin/staging` also changes `sidebar.config.ts`, `permission-scopes.ts`, and
  `docs/product-context.md` (git diff 2026-11-29). The back-merge PR resolves them.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo: one holder in every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-28), ui.md requirements written, DESIGN review APPROVED r2 | ARC |
| ARC | Mikael Aditya N | T4–T6, T21–T22 | Start bundle approved; contract SHA with the shared gate and both app type checks green; records committed | BE, FE; after T21: QA |
| BE | Mikael Aditya N | T7–T11 | be tasks in the ledger, affected tests and API type check green, security evidence, CODE track review APPROVED, merged | ARC (records) |
| FE | Mikael Aditya N | T12–T20, T27 | fe tasks in the ledger, affected tests and web type check green, security evidence, CODE track review APPROVED, merged | ARC (records) |
| QA | Mikael Aditya N | T23–T26 | CODE branch review APPROVED, QA report PASS (live QA in the Orca browser), sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/ux-flow/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-28 (commit `7f816dd97`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR13–BR22 has an AC (AC15–AC29), rejecting rules have a negative AC (AC17, AC19, AC21, AC27), every slice 2 ui.md element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Design commits `962817b88`, `715a1e89d`; DESIGN review APPROVED r2 (`docs/reviews/2026-11-28-warehouse-ux-flow-design-r2.md`); next ARC | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/rbac/warehouse-roles.ts` (new), `packages/shared/src/rbac/warehouse-roles.test.ts` (new), `packages/shared/src/warehouse/next-step.schema.ts` (new), `packages/shared/src/warehouse/next-step.schema.test.ts` (new), `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `transfer.schema.test.ts`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts`, `stock-opname.schema.test.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/src/warehouse/warehouse.my-tasks.schema.test.ts` (new); the web callers that the type check names (N2) | `backend-endpoint`, `backend-auth`, `backend-testing` | H01, H06, H07, L212, L115 | One contract-lock commit, no migration (N1, N2). `cd packages/shared && bun test src/rbac/warehouse-roles.test.ts src/warehouse/next-step.schema.test.ts src/warehouse/warehouse.my-tasks.schema.test.ts src/warehouse/transfer/transfer.schema.test.ts src/warehouse/stock-opname/stock-opname.schema.test.ts` (fails first): AC15 the eleven keys of "Kepala Gudang" and no `warehouse:opname:tolerance`; AC16 a cleared `warehouse:transfer:approve-loss` gives "custom", read-only keys give "view"; AB5 an unmatched set gives "custom"; `status_group=my_tasks` parses, `group_counts` without `my_tasks` still parses; `view` takes `my_tasks` and `active`; `QueryStockOpnameSchema.parse({})` keeps its exact default object (`stock-opname.schema.test.ts:104`); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (heap 8 GB, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every endpoint and field has a consumer in ui.md, every AC15–AC29 and BR13–BR22 maps to a Verification | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE | T4, T5 |
| T7 | be | BE | service, endpoint | `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts` (new), `transfer.service.ts`, `transfer.controller.ts` (only when the actor must pass), `apps/api/src/test/warehouse/transfer/transfer.my-tasks.service.test.ts` (new), `apps/api/src/test/warehouse/transfer/transfer.my-tasks.routes.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A04, D09, S05, P (N+1), H06, FS01 | `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.my-tasks.service.test.ts src/test/warehouse/transfer/transfer.my-tasks.routes.test.ts` (fails first): AC18 Budi sees T1, Ani and Citra do not; AC19 the preparer Budi does not see T3; AC20 Dedi sees T1 in transit, after his receipt check Citra sees it and Dedi does not; AC21 Citra sees the loss, Dedi does not; AB2 Citra with `source_warehouse=gfg-cbb` gets no row outside her scope; A2 a `DRAFT` only for its creator; a system position passes key and scope and not the actor rule; `group_counts.my_tasks` equals the tab total; detail `next_steps` holds every open step with `reason` in the order of flow.md; the filter and the function agree on the same fixtures (N3); `bun run --cwd apps/api test src/test/warehouse/transfer/` (AC25 transfer part); `bun run --cwd apps/api typecheck` (heap) | T6 |
| T8 | be | BE | service, endpoint | `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts`, `plan/plan.service.ts`, `plan/plan.controller.ts` (only when the actor must pass), `apps/api/src/test/warehouse/stock-opname/my-tasks.service.test.ts` (new), `apps/api/src/test/warehouse/stock-opname/my-tasks.routes.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | A04, S05, P (N+1), H06 | `bun run --cwd apps/api test src/test/warehouse/stock-opname/my-tasks.service.test.ts src/test/warehouse/stock-opname/my-tasks.routes.test.ts` (fails first): AC26 Budi sees SO-1 in `WAITING_APPROVAL`, the PJ Ani does not; AC27 SO-2 `PLANNED` tomorrow is not listed for Ani and is listed on its date (N4); `view=active` returns `COUNTING`, `COUNTED`, `WAITING_APPROVAL` only; `view_counts.my_tasks` equals the tab total; a system position that is not the PJ gets only S4 rows; detail `next_steps` with `pj_name` and `NOT_YET`; filter and function agree (N3); `bun run --cwd apps/api test src/test/warehouse/stock-opname/` (AC25 opname part); `bun run --cwd apps/api typecheck` (heap) | T6 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/my-tasks/my-tasks.{schema,service,controller,route}.ts` (new), `apps/api/src/modules/application/warehouse/warehouse.route.ts` (mount before `/:slug`), `apps/api/src/test/warehouse/my-tasks/my-tasks.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, S05, A02, A04 | `bun run --cwd apps/api test src/test/warehouse/my-tasks/` (fails first): 401; 403 without a transfer or opname read key; AC22 Budi gets `transfer: 1`, then 0 after his approval; AB3 each count equals the total of its list tab for the same actor and holds nothing of another scope; `opname` absent without `warehouse:opname:read`, `transfer` absent without `warehouse:transfer:read`; `GET /my-tasks/count` does not reach `GET /:slug`; `bun run --cwd apps/api typecheck` (heap) | T7, T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api test src/test/warehouse/` and the role route tests `bun run --cwd apps/api test src/test/rbac/` green (AC25, AB5); `bun run --cwd apps/api typecheck`; evidence file `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-be-security.md`; ledger row `self-review BE` | T7, T8, T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | CODE track review APPROVED (codex gpt-6-luna medium; fallback agy); merged into `hotfix/warehouse-ux-flow-slice-2`; next ARC | T10 |
| T12 | fe | FE | ui | `apps/web/src/features/rbac/role/components/warehouse-access-panel.tsx`, `warehouse-role-control.tsx` (new), `permissions-dialog.tsx`, `transfer-access-steps.tsx` (remove when unused), `apps/web/src/features/rbac/role/use.permission-editor.ts`, `permission-selection.ts`, `apps/web/src/test/rbac/` (`warehouse-access-panel.test.tsx`, `transfer-access-steps.test.tsx`, `permissions-dialog.test.tsx`, `permission-scope-panel.test.tsx`, `use.permission-editor.test.tsx`, `permission-selection.test.ts`), `apps/web/src/test/rbac/warehouse-role-control.test.tsx` (new) | `frontend-design`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-O02, DS-B01, FS01, FD04 | `bun run --cwd apps/web test:ui src/test/rbac/` and `test:logic src/test/rbac/use.permission-editor.test.tsx src/test/rbac/permission-selection.test.ts` (fail first): AC15 picking "Kepala Gudang" with Cakupan `gfg-sby` saves `warehouse:read:gfg-sby` and the eleven keys, no tolerance key; AC16 the radio shows "Kustom" after one key is cleared, "Lihat saja" for the two read keys; AC17 the radio is disabled with "Tidak ada akses" and a held key can still be cleared; "Aksi transfer" and "Level Stock Opname" no longer render (N5); each removed test's rule moves to a new case (L234); `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe | FE | ui | `apps/web/src/components/ui/stepper.tsx`, `apps/web/src/test/components/ui/stepper.test.tsx`, `apps/web/src/features/warehouse/components/next-step-card.tsx` (new), `apps/web/src/features/warehouse/next-step.labels.ts` (new), `apps/web/src/test/warehouse/components/next-step-card.test.tsx` (new) | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-W01, DS-M01, FS01 | `bun run --cwd apps/web test:ui src/test/components/ui/stepper.test.tsx src/test/warehouse/components/next-step-card.test.tsx` (fail first): a skipped step renders "dilewati" and a stopped step renders "Dibatalkan" (A4, N6); the existing stepper cases stay green; the card renders one line per step with label, Peran Gudang, Warehouse, the action slot when `can_act`, else the reason text of ui.md per `reason`; the final-status texts of ui.md → States; `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | ui, route | `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`, `transfer-list-table.tsx`, `apps/web/src/features/warehouse/transfer/use.transfer.ts`, `transfer.labels.ts`, `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx`, `apps/web/src/test/warehouse/transfer/use.transfer.test.tsx`, `apps/web/src/test/warehouse/components/detail.test.tsx` (`group_counts` literals) | `frontend-ui`, `frontend-route`, `frontend-testing` | DS-G02, DS-G06, FD04, FQ02 | `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-list.test.tsx` and `test:logic src/test/warehouse/transfer/use.transfer.test.tsx` (fail first): AC18 the first tab "Perlu Tindakan Saya (n)" lists the rows and the column "Langkah Berikutnya" shows `next_steps[].label`; AC19–AC21 each mocked `my_tasks` page renders its step label ("Setujui kirim", "Catat penerimaan", "Setujui penerimaan", "Setujui kehilangan") and an empty page renders the empty text; the tab is the default when its count is above 0, else "Semua" (N7); "Semua" excludes `my_tasks` from its sum; the empty text of ui.md → States; `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`, `transfer-detail-sections.tsx` (only the step line link), `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-O02, DS-B01, FS01 | `bun run --cwd apps/web test:ui src/test/warehouse/transfer/components/transfer-detail.test.tsx` (fails first): AC23 Ani sees "Persetujuan Kirim" current, the card names Kepala Gudang of Pusat SBY, no button and the reason; AC24 Budi sees "Setujui" and "Tolak" in the card; the header keeps only Cetak, Ubah (draft), Batalkan; send approval off shows "dilewati" (A4); every existing action case keeps its endpoint (N8); `bun run --cwd apps/web typecheck` | T13 |
| T16 | fe | FE | ui, route | `apps/web/src/features/warehouse/stock-opname/components/list/index.tsx`, `components/list/columns.tsx`, `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts`, `stock-opname.service.ts`, `apps/web/src/test/warehouse/stock-opname/list.test.tsx`, `use.stock-opname.test.tsx`, `stock-opname.queries.test.ts` | `frontend-ui`, `frontend-route`, `frontend-api-client`, `frontend-testing` | DS-G02, DS-G06, FD04, FA02 | `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname/list.test.tsx` and `test:logic src/test/warehouse/stock-opname/use.stock-opname.test.tsx src/test/warehouse/stock-opname/stock-opname.queries.test.ts` (fail first): AC26 the tabs "Perlu Tindakan Saya (n)" and "Semua" above the filters, the column "Langkah Berikutnya"; AC27 a mocked `PLANNED` row with the S1 step renders "Mulai hitung" and an empty page renders the empty text; the default tab rule (N7); the button reads "Rencanakan Opname" (ui.md, L055 grep); the empty text; `bun run --cwd apps/web typecheck` | T6 |
| T17 | fe | FE | ui | `apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx`, `components/detail/header.tsx`, `apps/web/src/test/warehouse/stock-opname/detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-O02, DS-B01, FS01 | `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname/detail.test.tsx` (fails first): AC28 Ani sees the card "Approval oleh Kepala Gudang · Pusat SBY" with no button; the stepper Direncanakan, Penghitungan, Persetujuan (dilewati on the `COUNTED` path), Diposting; the step buttons move into the card and keep their endpoints; Edit plan and Batalkan stay in the header (N8); `PLANNED` before its date shows "Dijadwalkan <tanggal>, PJ <nama>"; `bun run --cwd apps/web typecheck` | T13 |
| T18 | fe | FE | ui, route | `apps/web/src/features/warehouse/warehouse-detail-tabs.ts`, `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/features/warehouse/stock-opname/components/warehouse-opname-section.tsx` (new), `apps/web/src/features/warehouse/stock-opname/components/plan-dialog/index.tsx` (Warehouse preset prop), `apps/web/src/test/warehouse/warehouse-detail-tabs.test.ts`, `apps/web/src/test/warehouse/components/detail.test.tsx`, `apps/web/src/test/warehouse/stock-opname/warehouse-opname-section.test.tsx` (new), `apps/web/src/test/warehouse/stock-opname/plan-dialog.test.tsx` | `frontend-ui`, `frontend-route`, `frontend-forms`, `frontend-testing` | DS-F01, DS-G06, FD04, FS01 | `bun run --cwd apps/web test:ui src/test/warehouse/components/detail.test.tsx src/test/warehouse/stock-opname/warehouse-opname-section.test.tsx src/test/warehouse/stock-opname/plan-dialog.test.tsx` and `test:logic src/test/warehouse/warehouse-detail-tabs.test.ts` (fail first): AC29 Budi sees the tab between Transfer Stok and Jaringan Pasokan, SO-1 on top with its card, and "Rencanakan Opname"; no tab for a trashed or non-`STANDARD` Warehouse or without `warehouse:opname:read`; "Rencanakan Opname" opens the plan dialog with the Warehouse fixed (N9); the empty text; `bun run --cwd apps/web typecheck` | T13, T16 |
| T19 | fe | FE | api-client, ui | `apps/web/src/features/warehouse/my-tasks/my-tasks.service.ts`, `my-tasks.queries.ts`, `use.my-tasks.ts` (all new), `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/use.navigation.ts`, `apps/web/src/features/warehouse/transfer/use.transfer.ts` and `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts` (invalidation only), `apps/web/src/test/warehouse/my-tasks/` (new: service, queries, hook), `apps/web/src/test/layout/use.navigation.test.tsx`, `sidebar-nav.test.tsx`, `topbar.test.tsx`, `menu-search.test.tsx`, `sidebar.act-as.test.ts`, `warehouse-sidebar.test.ts` | `frontend-api-client`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FA02, FQ02, FT02, FS01, DS-M01 | `bun run --cwd apps/web test:logic src/test/warehouse/my-tasks/ src/test/layout/` (fails first, exact `apiFetch` call list) and `test:ui src/test/layout/`: AC22 "Transfer Stok" shows badge 1, no badge at 0, at loading, or at error; "Stock Opname" shows its count; the query is off when the actor holds neither read key (either key turns it on, api.md C8); a transfer or opname mutation invalidates the count; window focus refetches it (A3, N10); `bun run --cwd apps/web typecheck`; `bun run check:parity` (warnings only; BE folder `my-tasks` on the be track) | T6, T14, T16 |
| T20 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web test:ui src/test/warehouse src/test/rbac src/test/layout`; `bun run --cwd apps/web test:logic src/test/warehouse src/test/rbac`; `bun run --cwd apps/web typecheck`; each slice 2 ui.md `Elements` row and each permission matrix line checked against the components (L230); evidence file `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-fe-security.md`; ledger row `self-review FE` | T12, T13, T14, T15, T16, T17, T18, T19 |
| T27 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review APPROVED (codex gpt-6-luna medium; fallback agy); merged into `hotfix/warehouse-ux-flow-slice-2`; next ARC | T20 |
| T21 | docs | ARC | docs | `docs/modules/warehouse/ux-flow/` (BR13–BR22, AC15–AC29, AB2, AB3, AB5, C4–C9 `implemented`), `docs/modules/warehouse/transfer/ui.md` and `docs/modules/warehouse/stock-opname/ui.md` (pointer to the card and the tab), `docs/modules/warehouse/access-scope/ui.md` (Role editor: Peran Gudang replaces "Aksi transfer"), `docs/product-context.md` (terms "Peran Gudang", "Perlu Tindakan Saya", "Menunggu"), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (`status_group=my_tasks`, `view`, `GET /my-tasks/count`) | `module-documentation` | – | links resolve; slice 2 statuses `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T27 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-11-29-warehouse-ux-flow-slice-2.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC15–AC29 with negative, boundary, and permission cases (the README accounts Ani, Budi, Citra, Dedi); live QA in the Orca browser split pane on a seeded local database; every row PASS | T22 |
| T24 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR13–BR22 with `path:line` and its test, AB2, AB3, AB5 rows; both evidence files PASS; CODE branch review APPROVED | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round APPROVED | T23, T24 |
| T26 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (PR into `main`, Urgent line in the PR body), end stop; after the merge, the back-merge PR `main` → `staging` on the same day (§2.0.2 item 7) | T25 |

Notes (decisions a skill template cannot show):

- N1 (T4): additive only (L212). New `next-step.schema.ts`: `WarehouseNextStepSchema` = `code` (enum of the
  transfer codes T1–T9 and the opname codes S1–S4 of flow.md), `label`, `peran` ("Staf Gudang", "Kepala Gudang",
  "PJ"), optional `pj_name`, `warehouse` `{ slug, name }`, `can_act`, `reason` (`NO_PERMISSION`, `OUT_OF_SCOPE`,
  `ACTOR_RULE`, `NOT_YET`, or null). `ResponseStockTransferSchema` and the opname list row and detail gain an
  optional `next_steps` array. Transfer query: a new `StockTransferListViewEnumSchema` = the seven groups plus
  `my_tasks` for `status_group`; `STOCK_TRANSFER_STATUS_GROUPS` and `StockTransferStatusGroupEnumDTO` stay as they
  are (exact list test `transfer.schema.test.ts:224`); `group_counts` gains an optional `my_tasks`. Opname query:
  optional `view` (`my_tasks`, `active`) with no default (`stock-opname.schema.test.ts:104` keeps its exact object);
  a new `ResponseStockOpnameListSchema` envelope with an optional `view_counts.my_tasks`. `warehouse.schema.ts`:
  `ResponseWarehouseMyTasksCountSchema` = optional `transfer` and `opname`, integers ≥ 0.
- N2 (T4): `warehouse-roles.ts` (C9) exports `WAREHOUSE_ROLE_PRESETS` (`view`, `staff`, `head`), the Indonesian
  labels, `warehouseRoleOf(keys)` (`view`, `staff`, `head`, `custom`, or null when the set holds none of the twelve
  `WAREHOUSE_ACCESS_REQUIRED_KEYS`), and `warehouseRoleKeys(role)`. It reads only the twelve keys; Cakupan and
  Level keys do not change the result. Before the commit, grep `apps/web` for `StockTransferStatusGroupEnumDTO`,
  `status_group`, and `group_counts` (L115); the contract commit fixes each web type error it causes and lists the
  files in the ledger.
- N3 (T7, T8): one function per feature gives the steps of one document for one actor
  (`transfer-next-steps.shared.ts`, `stock-opname.shared.ts`); the list filter applies the same conditions in one
  query (Prisma `where`, or one tagged `$queryRaw` id filter for the free-difference condition of T6 RECEIVE), never
  a loop per row. A test builds the flow.md fixtures, runs the filter, and compares its ids with the rows whose
  function result has a step with `can_act` true. List rows carry only `can_act` steps; the detail carries every open
  step. `reason` takes the first failing check: `NO_PERMISSION`, `OUT_OF_SCOPE`, `ACTOR_RULE`.
- N4 (T8): S1 uses `jakartaToday` (`stock-opname.shared.ts:39-42`), the same clock as `count.service.ts:23-30`.
  The test writes `scheduled_on` as today and tomorrow of `jakartaToday(new Date())` through `createPlanRow`
  (`apps/api/src/test/warehouse/stock-opname/fixtures.ts:70`). A system position that is not the PJ: the list
  filter excludes S1–S3, and the detail gives S1–S3 `can_act` true because `assertPj` lets it through (flow.md).
- N5 (T12): present code `permissions-dialog.tsx:24-33`, `:147-163` renders the scopes `warehouse-transfer` and
  `warehouse-stock-opname` with `TransferAccessSteps` and a level control. After T12 both scopes open the Gudang
  panel at "Peran Gudang"; the radio writes `warehouseRoleKeys` through `use.permission-editor.ts`; "Kustom" expands
  the twelve checkboxes in two groups. `normalizeWarehouseAccess` stays the save path (access-scope BR17, AB5).
  `permission-scopes.ts` does not change (the prefixes stay classified, `:65-66`).
- N6 (T13): `components/ui/stepper.tsx` gets additive optional props (a skipped step set and a stopped label);
  its callers `features/prodev/components/projection-modal/form-dialog.tsx` and
  `features/purchase/po/components/form/po-wizard-chrome.tsx` do not change. The card and the reason texts live in
  `features/warehouse/` (one place for transfer, opname, and the Detail Gudang tab).
- N7 (T14, T16): present code `use.transfer.ts:74-75` maps no `status_group` to "Semua". The default tab is
  "Perlu Tindakan Saya" only when the URL has no `status_group` (or `view`) and the count is above 0; a chosen tab
  stays in the URL. "Semua" sums the seven group keys only.
- N8 (T15, T17): the card holds the step buttons of the header steps (transfer: Ajukan, Siapkan, Ajukan Persetujuan,
  Setujui, Tolak, Kirim, Catat Penerimaan; opname: Mulai hitung, Selesai hitung, Posting, Approve, Kembalikan) and
  shows them by `can_act`. The receipt, loss, and return decisions stay in `transfer-detail-sections.tsx`; their
  card line names the step and links to its section, so no decision has two buttons. Every mutation keeps its hook
  and endpoint.
- N9 (T18): present code `plan-dialog/index.tsx:33-37`, `:68`, `:203-217` has no Warehouse preset. Add an optional
  fixed Warehouse slug: it sets the default value and disables the select. The tab reads the active opname with
  `view=active&take=1` and the history with `warehouse=<slug>` (ui.md); both are paged reads (A5).
- N10 (T19): the count query key sits under its own prefix `warehouse.my-tasks`; the transfer and opname mutation
  helpers (`use.transfer.ts:116`, `use.stock-opname.ts:169`, `:220`, `:235`, `:238`) also invalidate it. The query
  sets `refetchOnWindowFocus: true` (global default false, `lib/query.ts:7`). A new nested-item badge function
  next to `applyApprovalInbox` (`sidebar.config.ts:767-781`); the PO badge does not change. The five layout tests
  that mock `usePendingApprovalCount` also mock the new hook.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (ARC) | `hotfix/warehouse-ux-flow-slice-2` | `packages/shared/src/rbac/warehouse-roles.ts` and its test, `packages/shared/src/warehouse/` (next-step, transfer, stock-opname, warehouse schemas and tests); the web type-error fixes of N2, listed in the ledger | `apps/api/src/`, `apps/api/prisma/`, other `packages/shared/src/rbac/` files |
| be | claude:haiku (BE) | `hotfix/warehouse-ux-flow-slice-2-be` | `apps/api/src/modules/application/warehouse/transfer/`, `apps/api/src/modules/application/warehouse/stock-opname/`, `apps/api/src/modules/application/warehouse/my-tasks/`, the mount in `warehouse.route.ts`, `apps/api/src/test/warehouse/`, `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:haiku (FE) | `hotfix/warehouse-ux-flow-slice-2-fe` | `apps/web/src/features/rbac/role/`, `apps/web/src/features/warehouse/` (transfer, stock-opname, components, `my-tasks/`, `warehouse-detail-tabs.ts`, `next-step.labels.ts`), `apps/web/src/components/ui/stepper.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `use.navigation.ts`, `apps/web/src/test/rbac/`, `apps/web/src/test/warehouse/`, `apps/web/src/test/layout/`, `apps/web/src/test/components/ui/stepper.test.tsx`, `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-fe-security.md` | `apps/api/`, `packages/`, other `apps/web/src/components/ui/` files |
| docs | orchestrator (ARC) | `hotfix/warehouse-ux-flow-slice-2`, after the merges | `docs/modules/warehouse/`, `docs/product-context.md`, `docs/prd/README.md`, the Postman collection, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session (QA) | `hotfix/warehouse-ux-flow-slice-2`, after the records commit | `docs/qa/2026-11-29-warehouse-ux-flow-slice-2.md`, its review records, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

§6.3 wiring: the be track owns the mount in `warehouse.route.ts` (no change in `app.routes.ts`). No new web
route and no route tree change. No new permission key, so `permission-scopes.ts` does not change.

## Execution Context

- Plan approved: user, 2026-11-29 (start bundle: module docs and plan slice 2, N8 included; executors kept; ask-list commands approved for the session)
- Execution mode: 1 (Full execution)
- Transport: orca (Orca 1.4.279; this session is an Orca chat, parent `orca-provider-exec`)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5
- Doc reviewer: codex:gpt-6-luna, effort high
- Main executor (contract): claude:sonnet
- Parallel executors: be = claude:haiku; fe = claude:haiku (user choice 2026-11-29; risk noted: Haiku FE 2026-10-19 wrote placeholder tests and slice 1 needed many fix dispatches; the orchestrator reads every test file)
- Code reviewer: codex:gpt-6-luna, effort medium; fallback agy:gemini-4-hydrogen-high (probe in O3; L333: two unread stops → cli row with a saved diff)
- Review cap: 5 per stage (Full)
- Finish: push + draft PR + CI check (PR into `main`, Urgent line in the PR body; CI is blocked by billing since 2026-11-11, read the annotation first)
- GitHub tracking: yes
- Team mode: solo (`origin/main`, `bun run team:whoami` 2026-11-29)
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N
- QA report: `docs/qa/2026-11-29-warehouse-ux-flow-slice-2.md` (README → Acceptance criteria → QA scope, slice 2: black box AC15–AC29, white box BR13–BR22)
- Urgent path checks (§2.0.2 item 4, 2026-11-29): same commits 0, same patches 0
- Back-merge: PR `main` → `staging` on the merge day; expected overlap in `sidebar.config.ts`, `permission-scopes.ts` (not touched here), and `docs/product-context.md`
- Contract SHA: cfd9e2d19
- Fork SHA (track worktrees start here): cfd9e2d19
- Base commit: 6d555b99d (`origin/main`)
- Environment per track:

  | Owner | Worktree | Dev database | Test database | Redis | Command scope |
  |---|---|---|---|---|---|
  | contract | `Fix-UI-Flow-Warehouse` (plan branch) | – | – | – | shared tests, typecheck |
  | be | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/warehouse-ux-flow-s2-be` | `flamboyan_whs2_be` | `flamboyan_whs2_be_test` | 127.0.0.1:6391 (private, no persistence), dev 6, test 5 (both 0 keys at assign) | scoped `bun run --cwd apps/api test src/test/warehouse/...` and `src/test/rbac/` only |
  | fe | `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/warehouse-ux-flow-s2-fe` | – | – | – | Vitest only |
  | QA live | plan branch worktree | `flamboyan_whs2` (seed before QA) | – | 127.0.0.1:6391 db 0 | `bun run dev` on 3000/3001 |

## GitHub

- Milestone: #47
- Issues: contract #538, be #539, fe #540, docs #541, qa #542
- Branch cleanup: ask after merge (repo keeps merged branches, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 6d555b99d | `start-feature` step 4, orchestrator O0 | – | transport orca (Orca 1.4.279); CLIs claude 2.1.326, codex 0.172.0, agy 1.5.18, opencode 2.4.2; urgent path chosen by the user (base `main`, PR `main`) |
| self-review SA | – | claude:claude-opus-5-5 | 7f816dd97 | `feature-discovery` Definition of Ready, `feature-design` part A | – | every BR13–BR22 has an AC; AC17, AC19, AC21, AC27 are negative cases; every slice 2 ui.md element names its source |
| PLAN r1 | – | codex:gpt-6-luna high | 10b62dccc | Orca worker, review worktree | 0 | REVISE: F1 medium (UI tests for AC21, AC27) accepted, also AC19, AC20; fixed in bb23f9544; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-plan-r1.md` |
| PLAN r2 | – | codex:gpt-6-luna high | bb23f9544 | Orca worker, delta | 0 | APPROVED; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-plan-r2.md` |
| self-review ARC | – | claude:claude-opus-5-5 | bb23f9544 | `feature-plan` Checklist | – | every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows (fe hand-off T27); QA group has BB, WB, sign-off; AC15–AC29, BR13–BR22, AB2, AB3, AB5 map to Verifications; screen ACs have UI cases; test paths match the Vitest globs; no path owned by two tracks; no fe task before T6; no migration; Execution mode PENDING |
| start bundle | – | user | 28d3b1a7f | AskUserQuestion | – | docs + plan approved, mode 1, executors contract=claude:sonnet, be=claude:haiku, fe=claude:haiku kept; GitHub milestone #47, issues #538–#542 |
| O3 probe | – | claude:sonnet, claude:haiku, antigravity:gemini-4-hydrogen-high | – | reused | – | same Orca 1.4.279, Claude 2.1.326, AGY 1.5.18 as the slice 1 probes of 2026-11-28 (all pass); codex gpt-6-luna on orca: PLAN r1 and r2 of this run |
| contract | T4 | claude:sonnet | 980be936e → (none) | bun test 5 shared files; shared gate; check:parity; turbo typecheck api+web | 1 / 0 / 0 / 0 / 2 | failed as designed: TS7053 `transfer.service.ts:79` (plan gap N2, L348); no commit; ownership extension approved (one file, fail-closed `my_tasks` interim until T7) |
| contract | T4 | claude:sonnet | 980be936e → cfd9e2d19 | same + api typecheck; `transfer.routes.test.ts` | 0 | RED 5 files fail (missing modules and exports), GREEN 117 pass; orchestrator rerun 117 pass and read `warehouse-roles.ts`, `next-step.schema.ts`, the schema diffs; web files changed: none; issue #538 T4 ticked |
| impl | T12 | claude:haiku | cfd9e2d19 → 7df2db396 | test:ui rbac; test:logic rbac; typecheck; check:conventions; check:arch | 0 | RED logic 10 fail, UI import missing + 10 fail; GREEN UI 62, logic 199; orchestrator rerun UI 62 pass and read `warehouse-role-control.test.tsx` (behavior asserts, AC15 save of eleven keys in hook and dialog tests); decision b rejected: the AC51 warning (transfer README AC51) was removed → fix dispatch; decision e (unused props) → same fix |
| impl | T7 | claude:haiku | cfd9e2d19 → cfdc4fb0e | scoped test transfer.my-tasks (service, routes); api typecheck (heap); transfer folder 370; api gate (heap) | 0 | RED 19 fail, GREEN 20 pass; orchestrator rerun 20 pass; read `transfer-next-steps.shared.ts` (one step table, Prisma where per step, side scope per branch) and the tests (AC18–AC21, AB2, A2, system, N3 agreement for every actor); interim line replaced. Notes for the CODE review: the free-difference id query is not scoped; a non-creator submit of a DRAFT stays allowed on the server (A2 is UI only, BR19) |
| fix | T12 | claude:haiku | 7df2db396 → 8b2f89648 | test:ui rbac 66; test:logic rbac 199; typecheck; check:conventions; verify-greps | 0 | F1 AC51 warning restored (held keys listed, no-key warning), RED 4 fail then GREEN; F2 unused props removed; orchestrator rerun UI 66 pass |
| impl | T8 | claude:haiku | cfdc4fb0e → 470ea8be0 | scoped test stock-opname my-tasks (service, routes); stock-opname folder 167; api typecheck (heap) | 0 | RED 19 fail, GREEN 23 pass; orchestrator rerun 23 pass; read the S1–S4 table in `stock-opname.shared.ts` (BR18 for a system position too; N4: detail lets a system position act on S1–S3, the list filter does not); N3 agreement test on non-system actors; `plan.service.test.ts` wrapper passes an actor, no assertion changed |
| impl | T13 | claude:haiku | 8b2f89648 → edffa8c8e | test:ui stepper + card 19; stepper callers 67; typecheck; check:conventions; verify-greps | 0 | RED 2 stepper fail + card import missing, GREEN 19; orchestrator rerun 19 pass; read `next-step.labels.ts`: card line used the action label (ui.md shows a noun phrase), APPROVE_LOSS rule text partial, opname cancel read "Transfer dibatalkan" → fix dispatch |
| fix | T13 | claude:haiku | edffa8c8e → a1a6abd80 | test:ui card + stepper 23; typecheck; check:conventions; verify-greps | 0 | F1 step phrases (AC23, AC28 texts), F2 APPROVE_LOSS text, F3 cancel text per document kind; RED 5 fail then GREEN; orchestrator rerun card 16 pass |
| design correction | – | claude:claude-opus-5-5 | – | T9 worker question | – | AC22 second clause contradicted BR13 and flow.md T5 (Kepala Gudang holds the send key): AC22 corrected (badge 1 after the approval, none after Ani sends); README Clarifications 2026-11-29; no BR change; to the CODE branch review as a docs delta |
| impl | T9 | claude:haiku | 470ea8be0 → dc7a66914 | scoped test my-tasks; api typecheck (heap); check:conventions (R002 rename); check:arch 74; check:parity | 0 | RED 9 fail (404), GREEN 12 pass incl. AC22 three clauses (corrected AC22) and AB3 per actor; orchestrator rerun 12 pass; read service (same where as the list), route (requireAnyPerm), controller (field per key); note: two intermediate test runs piped (L110), final unpiped |
| impl | T14 | claude:haiku | a1a6abd80 → 43742b823 | test:ui transfer-list 21; test:logic use.transfer 27; typecheck; check:conventions; verify-greps; detail.test 26 | 0 | RED 8 UI + 5 logic fail, GREEN; orchestrator rerun 21 pass; AC18–AC21 rendered labels, Semua sum without my_tasks; worker question on N7 (no "all" value in the locked contract) |
| design correction | T14 | claude:claude-opus-5-5 | – | N7 decision | – | default tab comes from the entry link (`?status_group=my_tasks`, `?view=my_tasks` when the count is above 0, built in T19); no list effect; "Semua" = no parameter, reload keeps it; ui.md Transfer Stok and Stock Opname text updated; no contract change; fix dispatch T14 and T16 spec follow it |
| fix | T14 | claude:haiku | 43742b823 → bec0c0cd3 | test:ui transfer-list 23; test:logic use.transfer 22; typecheck; check:conventions; verify-greps | 0 | effect removed (N7 decision); RED then GREEN; orchestrator rerun 23 pass |
| security | be checkpoint | claude:haiku | dc7a66914 → c554a714d | backend-security-review; warehouse tests 749; rbac tests 158; api typecheck; check:security exit 1 (Status OPEN expected) | 1 | SEC-1 medium (unscoped free-difference query) accepted; SEC-2 low (count rate limit) accepted; SEC-3 low (opname list row PJ step for a system non-PJ) accepted; SEC-4 low (A2 UI only) accepted as recorded risk; continuation dispatched |
| impl | T15 | claude:haiku | bec0c0cd3 → 5efd03199 | test:ui transfer-detail 49; transfer folder 118; typecheck; check:conventions; verify-greps | 0 | RED 20 of 49 fail, GREEN 49; orchestrator rerun 49 pass; AC23 card line and reason, AC24 Setujui and Tolak in the card, A4 dilewati and Dibatalkan, N8 endpoints kept; header keeps Cetak, Ubah, Ubah Persiapan, Batalkan; open: `isTransferPreparer` now unused → fe continuation |
| continuation | be | claude:haiku | c554a714d → dae531642 | api gate (heap); warehouse tests 754; rbac tests 158; check:parity; check:security PASS | 0 | SEC-1 764a2bf94 (free-difference ids scoped to destination Warehouses, parallel batch), SEC-2 0a7db38ff (rate limit 30/60 s), SEC-3 55ac35a25 (PJ step on a list row only for the PJ); RED then GREEN each; SEC-4 recorded risk (A2, BR19); residual low: an all-scope actor still reads every IN_TRANSIT transfer (bounded by operations); orchestrator rerun 46 pass; one piped run (L110), rerun unpiped; track settled |
| CODE be r1 | – | codex:gpt-6-luna medium | dae531642 | Orca workers, review worktree, slices be-1 transfer, be-2 stock-opname, be-3 my-tasks | 0 | be-1 REVISE: F1 medium self-retracted ("No finding"), rejected with evidence (`myTasksWhere` side scope per branch), truncated read → r2; be-2 APPROVED; be-3 APPROVED; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-be-r1.md` |
| CODE be r2 | – | codex:gpt-6-luna medium | dae531642 | Orca worker, slice be-1 | 0 | unusable: self-retracted finding (APPROVE_RECEIPT), incomplete read, verdict REVISE with "BLOCKED pending full read"; second unread stop → L333: be-1 reruns on the cli reviewer row (`codex exec -s read-only`, same model and effort, saved diff) |
| impl | T16 | claude:haiku | 5efd03199 → a9a5bd7b3 | test:ui list 11; test:logic use.stock-opname + queries 14; stock-opname folder 28 + 39; typecheck; check:conventions; verify-greps | 0 | RED 6 UI + 3 logic fail, GREEN; orchestrator rerun 11 pass; AC26 tabs and column, AC27 Mulai hitung row and empty text, view via the tab (no effect), "Rencanakan Opname"; open: empty-state title still says "Buat plan" → fe continuation; some runs piped (L110), final unpiped |
| CODE be r3 | – | codex:gpt-6-luna medium (cli) | dae531642 | `codex exec -s read-only`, slice be-1, saved diff | 0 | REVISE: F1 medium (S22, unbounded free-difference ids for an all-scope actor) accepted → fix dispatch; F2 low (AC22) rejected, fixed in 899f61ef0; retracted r1 and r2 claims confirmed as no defect; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-be-r3.md` |
| impl | T17 | claude:haiku | a9a5bd7b3 → bdef999a7 | test:ui opname detail 24; opname folder 49; typecheck; check:conventions; verify-greps | 0 | RED 9 of 24 fail, GREEN 24; orchestrator rerun folder 49 pass; AC28 card line, stepper dilewati and stop, step buttons in the card by can_act, header keeps Edit plan and Batalkan, Dijadwalkan reason; header.tsx 331 lines |
| fix | be | claude:haiku | dae531642 → a66618007 | transfer + my-tasks tests 387; api gate (heap); check:parity; check:security PASS | 0 | CODE r3 F1: 3eaec1a1e bounded free-difference ids (FREE_DIFFERENCE_ID_LIMIT 5000, LIMIT as a bound parameter, one logged warning, 200 above the bound), RED then GREEN; evidence 7c1eed7a1, a66618007; orchestrator rerun 17 pass |
| CODE be r4 | – | codex:gpt-6-luna medium (cli) | a66618007 | `codex exec -s read-only`, slice be-1 delta | 0 | APPROVED; be CODE loop closed (be-1 r4, be-2 r1, be-3 r1); `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-be-r4.md` |
| merge | be | claude:claude-opus-5-5 | → fd7b0ae3e | `git merge --no-ff hotfix/warehouse-ux-flow-slice-2-be` | 0 | no conflict; API dist rebuilt; #539 T10, T11, G2 ticked |
| impl | T18 | claude:haiku | bdef999a7 → 1fae1c0ab | test:logic tabs 11; test:ui detail + section + plan-dialog 45; typecheck (heap); check:conventions; verify-greps | 0 | RED then GREEN; orchestrator rerun 45 pass; AC29 tab order, trash and non-STANDARD and no-key hidden, active card then history, Rencanakan Opname with the Warehouse fixed (N9); FD04 deviation: history paging in local state like the transfer section; open: "dd MMM yyyy" formatter now in three files → fe continuation |
| impl | T19 | claude:haiku | 1fae1c0ab → 82bab9556 | test:logic my-tasks + layout 237; test:ui layout 64; typecheck; check:arch | 2 | outcome failed as designed: badge, count query, invalidation done; entry link not done (navigation-target.ts outside the write set); gate read as AND from the ambiguous plan wording → continuation: OR gate (api.md C8 requireAnyPerm), ownership extension navigation-target.ts + test |
| continuation | T19 | claude:haiku | 82bab9556 → 888abf8d5 | test:logic my-tasks + layout 247; test:ui layout 68; typecheck; check:conventions; verify-greps; check:parity | 0 | OR gate (either read key), entry links via `badgeSearch` (`?status_group=my_tasks`, `?view=my_tasks` only while the badge shows); RED then GREEN; orchestrator rerun 247 + 68 pass; plan T19 wording clarified ("off when the actor holds neither read key") |
| security | fe checkpoint | claude:haiku | 888abf8d5 → d2f4a53c9 | frontend-security-review; web gate 4093; test:ui 439; verify-greps; check:parity; check:security exit 1 (Status OPEN, be evidence not in the fe worktree) | 1 | F1 medium (default tab) rejected: entry-link decision ec4f40d89; F2 (stale badge, page-open refresh), F3 (preset with a non-delegable key), F4 (per-user caches), F6 (active opname error) accepted; F5 accepted as a ui.md correction in T21; L230 16 of 21 Elements rows and 10 of 10 matrix lines matched (mismatches = F1, F2, F5); continuation also carries cleanup C1 isTransferPreparer, C2 empty title, C3 date formatter |
| continuation | fe | claude:haiku | d2f4a53c9 → a8a6fb37d | web gate (heap); test:ui warehouse, rbac, layout, auth, stepper; verify-greps; check:parity; check:security exit 1 (be evidence not on the fe branch) | 0 | F2 36d70b1b7, F3 0b26386f2, F4 0703e58b1, F6 c2422e878 (RED then GREEN each); C1 f2d9268f5, C2 823b6f5b5, C3 d20570274; evidence f893b5bee, a8a6fb37d Status PASS; orchestrator rerun UI 436 pass; track settled |
| CODE fe r1 | – | codex:gpt-6-luna medium (cli) | a8a6fb37d | `codex exec -s read-only`, slices fe-1, fe-2, fe-3a, fe-3b, fe-4 | 0 | fe-1, fe-2, fe-3a APPROVED (fe-2 F1 low → ui.md in T21); fe-3b unusable (no file read) → r1b; fe-4 REVISE: F1 medium FT05 accepted → fix dispatch, F2 medium rejected (service test :22 exact call list), F3 low rejected (outside diff); `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r1.md` |
| fix | fe | claude:haiku | a8a6fb37d → 08f2c0e87 | test:logic my-tasks + layout 253; test:ui layout 68; web gate (heap) 4098; verify-greps | 0 | CODE fe r1 F1 (FT05): effect removed, pathname in the count key, keepPreviousData; RED 3 fail then GREEN; orchestrator rerun 17 pass; delta review fe-4 r2 in a second review worktree (`warehouse-ux-flow-s2-review2`) while fe-3b r1b runs in the first |
| CODE fe r2 | – | codex:gpt-6-luna medium (cli) | 08f2c0e87, a8a6fb37d | fe-4 delta (review worktree 2), fe-3b retry (review worktree 1) | 0 | fe-4 APPROVED; fe-3b REVISE: F1 medium (active detail error) and F2 medium (history page in local state, FD04) accepted → fix dispatch; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r2.md` |
| docs | T21 | claude:claude-opus-5-5 | – | records on the plan branch | 0 | ux-flow README BR13–BR22, AB2, AB3, AB5 `implemented (slice 2)`; api, data, flow, ui headers; ui.md Screens rows, stepper row (F5), States (card phrases, opname cancel text, tab errors, opname_page), Role editor rows (AC51 warning, non-delegable preset); flow.md file and SEC-1 bound; api.md 429; transfer, stock-opname, access-scope ui pointers; product-context terms Peran Gudang, Perlu Tindakan Saya, Menunggu; PRD Next QA; Postman +4 requests (additive, `postman:validate` OK) |
| fix | fe | claude:haiku | 08f2c0e87 → cd7b222b0 | test:ui section + detail 43; web gate (heap); verify-greps; web build | 0 | CODE fe r1b F1 (active detail error, Coba Lagi) and F2 (`opname_page` in the Detail Gudang URL, invalid → 1); RED 5 then GREEN; orchestrator rerun 43 pass; out-of-range page not clamped (low, history shows its empty page) |
| CODE fe r3 | – | codex:gpt-6-luna medium (cli) | cd7b222b0 | fe-3b delta | 0 | REVISE: F1 fixed; F2 medium (history paging replaces the browser entry, Back lost) accepted; the orchestrator spec had allowed replace → fix dispatch; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r3.md` |
| CODE fe r4 | – | codex:gpt-6-luna medium (cli) | 4055a7fa4 | fe-3b delta | 0 | REVISE: route push confirmed; F1 medium (route test reuses props of the previous router) accepted → test fix dispatch; `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r4.md` |
| baseline | be | claude:claude-opus-5-5 | abdba6695 | `check:bun`; api gate (heap); shared gate; `bun run --cwd apps/api test` (parallel, run locks) | 0 | Bun 1.4.5 pin OK; api gate exit 0; shared 2079 pass; API 8439 pass, 0 fail across 561 files (218 s); logs /tmp/warehouse-ux-flow-slice-2/baseline-be-*.log |
| fix | fe | claude:haiku | cd7b222b0 → 4055a7fa4 | test:logic route 5; test:ui detail + section 43; web gate | 0 | CODE fe r3 F2: history paging pushes (no replace); RED Back test then GREEN |
| fix | fe | claude:haiku | 4055a7fa4 → 1b16e524e | test:logic route 5; web typecheck | 0 | CODE fe r4 F1: route test props reset per test and per render; Back asserted on the local router |
| CODE fe r5 | – | codex:gpt-6-luna medium (cli) | 1b16e524e | fe-3b delta | 0 | APPROVED; fe CODE loop closed (fe-1, fe-2, fe-3a r1; fe-4 r2; fe-3b r4); `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-fe-r5.md` |
| merge | fe | claude:claude-opus-5-5 | → 629b1b42e | `git merge --no-ff hotfix/warehouse-ux-flow-slice-2-fe` | 0 | no conflict; #540 T20, T27, G2 ticked |
| baseline | fe + branch | claude:claude-opus-5-5 | 629b1b42e | api build; web gate (heap); test:ui; web build; verify-greps; `check-parity --strict`; check:security (base 6d555b99d) | 0 | web gate 4103 logic tests + arch 10; test:ui all pass; build OK; greps no hit (3406 added lines); parity 0 error 0 warn; security-quality PASS (119 changed files, 2 scopes); logs /tmp/warehouse-ux-flow-slice-2/baseline-fe-*.log |
| CODE branch r1 | – | codex:gpt-6-luna medium (cli) | 34dbd022d | `codex exec -s read-only`, slices br-1 contract, br-2 step codes and card, br-3 records | 0 | APPROVED (all three); br-3 lows F1 AB5 wording, F2 URL state table, F3 Forms statuses fixed in this commit (docs only); `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-code-branch-r1.md` |
