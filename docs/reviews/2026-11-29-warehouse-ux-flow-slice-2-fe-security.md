# Frontend security evidence — warehouse ux-flow slice 2

Skill: frontend-security-review
Scope: apps/web (diff `cfd9e2d19..HEAD`: features/rbac/role, features/warehouse, features/auth, components/layout, components/ui/stepper.tsx)
Outcome: succeeded. The checkpoint launch (T20) found F1–F6. The continuation launch applied the accepted fixes F2, F3, F4, F6, the cleanup C1–C3, and the evidence. F1 is rejected with evidence. F5 is a docs correction in task T21.

## Result

Findings:
1. **F1 · Medium · L230 mismatch (not security) · default tab rule.** Rule: ui.md → Transfer Stok and Stock Opname (BR16, BR20), plan N7, AC18–AC20, AC26. `apps/web/src/features/warehouse/transfer/use.transfer.ts:75` maps no `status_group` to "Semua". The default hook that picked "Perlu Tindakan Saya" was removed in `bec0c0cd3`. `apps/web/src/features/warehouse/stock-opname/components/list/index.tsx:63,86-101` and `use.stock-opname.ts:435,458` have no default rule at all. Risk: a user with open work opens the list and sees "Semua" first. The docs and the plan say otherwise.
2. **F2 · Low · badge state.** `apps/web/src/features/warehouse/my-tasks/use.my-tasks.ts:12-13` reads `query.data`. TanStack Query keeps the last `data` after a failed refetch. `apps/web/src/components/layout/use.navigation.ts:23` and `sidebar.config.ts:805` then show the old count. ui.md → States says "failed: no badge". Also [Kemungkinan Besar]: "refreshes when a page opens" (ui.md, A3) is not wired. The observer lives in the shell and does not remount per page. Risk: stale count shown, no authority impact.
3. **F3 · Low · preset ignores delegation (UX, BR15).** `apps/web/src/features/rbac/role/permission-selection.ts:204-208` (`applyWarehouseRole`) adds all twelve preset keys. It does not check `delegable`. `apps/web/src/features/rbac/role/use.permission-editor.ts:130-133` (`setWarehouseRole`) passes them through. Kustom locks the same keys (`warehouse-role-control.tsx:74`). The backend refuses the save: `assertPermissionsDelegable` in `apps/api/src/lib/rbac/role-assignment.ts:122` (branch `hotfix/warehouse-ux-flow-slice-2-be`). Risk: an administrator clicks a preset, the save fails, and the screen gives no key-level hint. No escalation.
4. **F4 · Low · per-user cache not cleared.** `apps/web/src/features/auth/auth.cross-tab.ts:24-29` (`removePersonalCaches`) does not remove the key `["warehouse.my-tasks"]` (`my-tasks.queries.ts:6`). Risk: on a shared browser, account B can see account A's badge until the refetch returns. Same gap for the transfer and stock-opname list keys, which predates this slice [Kemungkinan Besar].
5. **F5 · Low · L230 mismatch.** ui.md → Transfer detail, Stepper row lists `timeline[]` dates as shown data. `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:37-45` (`TRANSFER_STEPS`) and `apps/web/src/features/warehouse/stock-opname/components/detail/header.tsx:171` (`OPNAME_STEPS`) show labels only. No dates. Risk: none; the row promises data the screen does not show.
6. **F6 · Low · silent error on the Stock Opname tab.** `apps/web/src/features/warehouse/stock-opname/components/warehouse-opname-section.tsx:43-44` reads `active.opnames`. There is no error branch for the active read. A failed read hides the "Opname aktif" card with no text and no retry. The history error branch (lines 91-99) is correct. Risk: the user thinks no opname is active.

Remediation:
- F1 (medium) rejected with evidence: the orchestrator decided on 2026-11-29 that the entry link sets the default tab (plan ledger "design correction T14", commit `ec4f40d89` on the plan branch updates ui.md Transfer Stok and Stock Opname; this worktree holds the fork state of ui.md). AC18–AC20 and AC26 name the tab content, not a default; T19 continuation `888abf8d5` builds the link. No code change in this track.
- F2 (low) accepted and fixed in `36d70b1b7`: `useMyTasksCount` returns `null` when the query is in error. The hook refetches the count when the route pathname changes (A3); no timer polling. Tests: `apps/web/src/test/warehouse/my-tasks/use.my-tasks.test.tsx` (error after a success gives no badge; a pathname change triggers one refetch).
- F3 (low) accepted and fixed in `0b26386f2`: a Peran Gudang preset with a key the actor cannot delegate is disabled. It shows the note "<preset>: Tidak bisa didelegasikan". No partial preset is applied. Test: `apps/web/src/test/rbac/warehouse-role-control.test.tsx`.
- F4 (low) accepted and fixed in `0703e58b1`: `removePersonalCaches` also removes `["warehouse.my-tasks"]`, the transfer prefix `["warehouse.transfer"]`, and the opname prefix `["warehouse.stock-opname"]`. Test: `apps/web/src/test/auth/remove-personal-caches.test.ts`.
- F5 (low) accepted as a docs correction: the orchestrator drops "timeline[] dates" from the ui.md stepper row in the records task T21. No code change.
- F6 (low) accepted and fixed in `c2422e878`: the active read and the history read share one error branch (`OpnameLoadError`: the generic Alert and "Coba Lagi"). Tests: `apps/web/src/test/warehouse/stock-opname/warehouse-opname-section.test.tsx` (error text and retry; retry reads the active opname again).
- C1 (cleanup) in `f2d9268f5`: removes `features/warehouse/transfer/transfer-preparer.ts` and its test. No production caller existed.
- C2 (cleanup) in `823b6f5b5`: the stock opname empty-state title is "Belum ada stock opname. Rencanakan opname pertama." The test is updated. The title before the fix read "Buat plan pertama.".
- C3 (cleanup) in `d20570274`: the "dd MMM yyyy" formatter is one helper, `formatOpnameDate`, in `apps/web/src/features/warehouse/stock-opname/stock-opname.format.ts`. The three former copies use it. No helper in `apps/web/src/lib/` formats this way.

Re-review:
- Fixes F2, F3, F4, F6 and cleanup C1–C3 changed code and tests. Each has a commit (see Remediation). F1 stays rejected with evidence. F5 is a docs correction in T21.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. 459 test files, 4095 tests passed (`vitest run --config vitest.logic.config.ts`; `tsc --noEmit`; arch 4 files, 10 tests; conventions 0 error, 2 warn: F003 `features/forecast/components/columns.tsx` 414 lines, F005 `integration-client-form.schema.ts`, both outside this slice).
- `bun run --cwd apps/web test:ui src/test/warehouse src/test/rbac src/test/layout src/test/auth src/test/components/ui/stepper.test.tsx`: exit 0. 41 test files, 448 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0. "no hit (6a-6i, 3127 added line(s))".
- `bun run check:parity`: exit 0. enum-parity 0 errors. module-parity 1 warning: `features/warehouse/my-tasks — no BE module`. Expected, because the BE track is not merged into this branch.
- `git fetch origin main`: exit 0.
- `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD`, run before the evidence commit: exit 1. `EVIDENCE Evidence is missing backend-security-review`; `EVIDENCE Evidence must contain exact Status: PASS`. Result: `security-quality: FAIL (0 finding(s), 2 evidence error(s))`.
- Same scan after the evidence commit `f893b5bee`: exit 1. `EVIDENCE Evidence is missing backend-security-review`. Result: `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The `Status: PASS` error is gone. The remaining error is the BE evidence file above.
- Open item for the scan: `check:security` in this worktree also needs the BE evidence file `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-be-security.md`. That file is on the plan branch after the BE merge (`fd7b0ae3e`). This branch does not hold it yet. The scan result is reported as it is; no file was copied here.
- Browser verification: skipped — not requested (task constraint: no browser run). Timing claims in F2 are verified by Vitest with fake route and query state, not by a browser.

Status: PASS

## L230 check: slice 2 ui.md Elements and Permission matrix

Rule L230: each row of the slice 2 Elements tables and each Permission matrix line is compared with the components. A mismatch is a finding. Result legend: **matched** = the row holds. **not matched** = a part differs (see the finding).

### Elements (21 rows)

| # | ui.md section → row | Component (file:line) | Result |
|---|---|---|---|
| E1 | Detail Gudang, tab Stock Opname → Opname aktif | `stock-opname/components/warehouse-opname-section.tsx:43-44,50-58` (`view=active`, `take=1`) | matched (error branch added: F6, `c2422e878`) |
| E2 | Detail Gudang, tab Stock Opname → Riwayat table (paged) | `warehouse-opname-section.tsx:47,114-124` (six columns as ui.md) | matched |
| E3 | Detail Gudang, tab Stock Opname → Rencanakan Opname | `warehouse-opname-section.tsx:73-79` inside `Can opnameWrite`; `plan-dialog/index.tsx:67,215` (fixed Warehouse) | matched |
| E4 | Transfer Stok → Tab Perlu Tindakan Saya (count) | `transfer/components/transfer-list.tsx:23,28-32,95-100`; `use.transfer.ts:75` | not matched: default rule above the wireframe is absent (F1) |
| E5 | Transfer Stok → Column Langkah Berikutnya | `transfer/components/transfer-list-table.tsx:23` (`next_steps[].label`) | matched |
| E6 | Transfer Stok → Other tabs unchanged | `transfer-list.tsx:23` (the existing seven groups) | matched |
| E7 | Transfer detail → Stepper (status, send_approval_required, timeline dates) | `transfer-detail.tsx:37-50` (no dates) | not matched: timeline dates not shown (F5) |
| E8 | Transfer detail → Card Menunggu, one line per open step | `components/next-step-card.tsx:23-50`; `next-step.labels.ts:54-55` (label, peran, warehouse.name) | matched |
| E9 | Transfer detail → Step buttons (can_act, same endpoints) | `transfer-detail.tsx:131-144,167`; hooks unchanged (see Checked) | matched |
| E10 | Transfer detail → Reason line (three texts) | `next-step.labels.ts:61-75` (ACTOR_RULE APPROVE_SEND, OUT_OF_SCOPE, NO_PERMISSION) | matched |
| E11 | Stock Opname → Tab Perlu Tindakan Saya (count) | `stock-opname/components/list/index.tsx:63,86-92` | not matched: no default rule (F1) |
| E12 | Stock Opname → Column Langkah Berikutnya | `stock-opname/components/list/columns.tsx:84-88` | matched |
| E13 | Stock Opname → Detail stepper (Persetujuan dilewati on COUNTED) | `stock-opname/components/detail/header.tsx:195-212` | matched |
| E14 | Stock Opname → Detail card Menunggu (PJ step, Kepala Gudang) | `header.tsx:323-328`; `next-step.labels.ts:50-51` (text reads "oleh PJ: <nama>", same data) | matched |
| E15 | Menu badge → Badge on "Transfer Stok" | `components/layout/sidebar.config.ts:129,805-815`; `use.navigation.ts:23`; `my-tasks/use.my-tasks.ts:12` | matched after F2 (`36d70b1b7`): no badge after a failed refetch; refetch on pathname change |
| E16 | Menu badge → Badge on "Stock Opname" | same as E15, `opname` field | matched after F2 (`36d70b1b7`) |
| E17 | Role editor → Peran Gudang radio | `rbac/role/components/warehouse-role-control.tsx:94-110`; `use.permission-editor.ts:111` (`warehouseRoleOf`) | matched |
| E18 | Role editor → Preset line | `warehouse-role-control.tsx:23-28` (`PRESET_LINES`) | matched |
| E19 | Role editor → Kustom (twelve checkboxes, two groups) | `warehouse-role-control.tsx:18-20,65-80,124-125` | matched |
| E20 | Role editor → Disabled state (Cakupan none) | `warehouse-role-control.tsx:74` (a held key stays clearable); `warehouse-access-panel.tsx` (`roleDisabled`) | matched |
| E21 | Role editor → Simpan (existing Role update endpoint) | `use.permission-editor.ts:179-180` (`normalizeWarehouseAccess`, `updatePermissions`) | matched |

### Permission matrix (10 lines)

| # | Action (matrix line) | Component and backend key | Result |
|---|---|---|---|
| P1 | See Daftar Gudang | `app/(application)/warehouse/index.tsx:15` `requirePermission(warehouse.read, orScoped)`; slice 1 code, unchanged | matched |
| P2 | See column Transfer aktif | `warehouse/components/index.tsx:43` and `table/columns.tsx:13` (column only when the API sends the count) | matched |
| P3 | Edit Data Gudang | `warehouse/components/warehouse-info-section.tsx:31` `allOf [read, update]` | matched |
| P4 | Edit Toleransi SO | `warehouse-info-section.tsx:53` `opnameTolerance`; no matrix role holds it | matched |
| P5 | Edit Gudang yang Dipasok | `warehouse/components/warehouse-network-section.tsx:30` `allOf [read, update]` | matched |
| P6 | Edit Outlet yang Disuplai | `warehouse-network-section.tsx:32` `allOf [read, update, outlet.update, outlet.read]` | matched |
| P7 | See tab Stock Opname | `warehouse/components/detail.tsx:51`; `warehouse-detail-tabs.ts:34`; BE `plan.route.ts:20,45` `requirePerm(opnameRead)` | matched |
| P8 | See "Perlu Tindakan Saya" (transfer, opname) | `use.navigation.ts:23` `hasAny([transferRead, opnameRead])`; BE `my-tasks.route.ts:18` `requireAnyPerm` | matched |
| P9 | Approve send, receipt, loss, opname | Card: `transfer-detail.tsx` shows by `can_act`; opname `header.tsx:284` `Can opnameApprove`; BE `transfer.route.ts:59,64,69`, `decision.route.ts:23,30` | matched |
| P10 | Change Peran Gudang of a Role | `rbac/role/components/role-sheet.tsx:90,118` `Can system:role:manage`; `permissions-dialog.tsx:50`; BE `role.route.ts:22` | matched |

## Checked, no issue

- **Permission layers, backend side** (branch `hotfix/warehouse-ux-flow-slice-2-be`, read with `git show`): transfer list `transfer.route.ts:48` requires `transferRead`. Transfer detail `:51` requires any transfer key. Transfer actions `:55-71` require their step key. Opname list and detail `plan.route.ts:20,45,51` require `opnameRead`. Plan create and edit require `opnameWrite`. Start, counts, and finish `count.route.ts:22-52` require `opnameWrite`. Post `decision.route.ts:16` requires `opnameWrite`. Approve and return `:23,30` require `opnameApprove`. Cancel `:39` accepts either key. Count `my-tasks.route.ts:18` requires either read key. The controller leaves a count out of the body when its key is missing (`my-tasks.controller.ts`). Role save `role.route.ts:22` requires `system:role:manage`.
- **Count gate and badge fields:** `use.navigation.ts:23` gates the query with either read key. Each badge reads only its own field. The menu filter runs before the badge (`applyMyTasksBadges` after `filterSidebarGroups`), so a hidden item gets no badge.
- **Card step buttons:** `next-step-card.tsx:37` calls `renderAction` only when `can_act` is true. No new client authority check was added. Transfer buttons (`transfer-detail.tsx:131-144`) have no `Can` wrapper, so they rely on `can_act` as the spec says. Opname buttons (`header.tsx:233-305`) add a `Can` wrapper. Both mean the server answer and the key must hold. The header gates in `transfer-detail.tsx:119-120,159-163` (`sourceInScope`) predate this slice and stay UX only.
- **Same requests as before:** transfer `submit`, `requestSend`, `approve`, `reject`, `send`, `cancel`, `resolveDifference` keep their hooks and endpoints (diff of `transfer-detail.tsx` checked by grep). Opname `start`, `finish`, `post`, `approve`, `return`, `cancel` keep their modal keys (`header.tsx` maps to `onOpen`, `index.tsx` passes `setActiveModal`). `stock-opname.service.ts` changes only the list return type.
- **Idempotency:** no new mutation. The hooks only add query invalidations (`use.stock-opname.ts:170-175,241-257`; `use.transfer.ts:117-118,155`). The plan dialog reuses its key (`plan-dialog/index.tsx:67,215` change only the warehouse field).
- **Client trust:** the badge count comes from the server (`my-tasks/my-tasks.service.ts` in the BE branch reads the same `where` as the list). No status, owner, or total from the client goes into a request. `warehouse_slug` in the plan dialog comes from route data, and the server checks scope.
- **Role editor:** the entry needs `system:role:manage` (`role-sheet.tsx:90,118`). The save path is unchanged: `normalizeWarehouseAccess` (`use.permission-editor.ts:179`). Presets change only the client selection. Cakupan "Tidak ada akses" disables the preset and locks new key grants (`warehouse-role-control.tsx:74`). That replaces the removed `blockNewSelection` (BR32 UX).
- **XSS:** no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` in the added lines. The next-step label, PJ name, Warehouse name, and cancel reasons render as React text (`next-step.labels.ts`, `next-step-card.tsx`). The only `href` values are constants (`#penerimaan`, `#selisih`). Other links use TanStack `Link` with route params.
- **URLs:** new search keys are `status_group=my_tasks` (`sidebar.config.ts:129`), `view=my_tasks` (`sidebar.config.ts:137`), and `tab=opname` (`warehouse-detail-tabs.ts:5`). `view` is an enum (`stock-opname.schema.ts:138`). `status_group` is an enum (`transfer.schema.ts:257`). No names, emails, or addresses go into a URL.
- **Web Storage and tokens:** no `localStorage`, `sessionStorage`, `document.cookie`, or token in the added lines. `verify-greps --include-ui` found no hit on 6a–6i.
- **Env:** no `import.meta.env` in the added lines.
- **Error and loading states:** the transfer list shows the generic Alert (`transfer-list.tsx:125-129`). The stock-opname list shows the generic Alert (`list/index.tsx:165-172`). The history tab shows the generic Alert (`warehouse-opname-section.tsx:91-99`). The badge shows no value while loading or after an error on first load (`null`, F2 covers refetch). No raw error text is rendered.
- **Dependencies:** `apps/web/package.json` and the lockfile are not in the diff. No new package.
- **Browser run:** not done (task constraint). Timing claims in F2 are from code reading.
