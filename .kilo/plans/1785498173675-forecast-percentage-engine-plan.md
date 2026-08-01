# Forecast Percentage Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan mode Forecast global berbasis growth percentage untuk FG, mengikuti rumus atom/distribusi referensi tetapi dengan Forecast Group eksplisit, fallback non-blocking, ACUAN/EDAR teraudit, dan UX Group Workspace.

**Architecture:** `ForecastSetting.forecast_method` memilih engine `MODEL` existing atau `PERCENTAGE`. Mode percentage memakai rata-rata issuance configurable sebagai input M1, menghitung atom per `ForecastGroup`, melakukan compounding growth global per periode, lalu menerapkan role anggota dan EDAR; konfigurasi tidak lengkap tetap dihitung dengan fallback/warning. Shared contract tetap di `@erp/shared`, backend Hono/Prisma menjadi satu-satunya pengakses DB, dan frontend memakai service/query/hook existing.

**Tech Stack:** Bun, TypeScript, Prisma/PostgreSQL, Hono, BullMQ/Redis, Zod, TanStack Start/Query/Router, React 19, Vitest/RTL.

---

## Locked Decisions

- Scope tahap ini hanya FG. RM Forecast dan konversi FG demand ke RM/BOM tidak termasuk.
- Mode global: `MODEL | PERCENTAGE`; default migrasi `MODEL`. Pergantian mode berlaku pada Run berikutnya dan tidak menghapus konfigurasi mode lain.
- `PERCENTAGE` mengikuti baseline referensi: average sales, atom group, growth global bulanan, compounding, EDAR distribution, mirror, full atom, independent, manual, safety percentage.
- Window sales base global `1..12`, default `3`. Window safety global `1..12`, default `4`; Run mensyaratkan horizon `>= safety_window_months`.
- Growth `0%` valid. Periode growth yang tidak memiliki record menolak Run sebelum DB forecast dimutasi.
- EDAR/ACUAN memakai unit API/UI `0..100`, sesuai `FinishGoodForecastParam` existing; engine membagi `100` saat kalkulasi.
- EDAR adalah nilai operasional yang dipakai Run dan modul lain. ACUAN adalah baseline Boss untuk compare.
- EDAR awal disalin dari ACUAN saat anggota baru dikonfigurasi. Perubahan ACUAN berikutnya tidak mengubah EDAR otomatis.
- ACUAN permission: `forecast:acuan-manage`. EDAR permission: `forecast:edar-manage`. Global mode/window tetap `forecast:settings`.
- Group Workspace memakai entitas `ForecastGroup`, bukan text bebas. User mencari FG dari tabel `FinishGood` berdasarkan kode/nama; UUID tidak ditampilkan.
- Role nullable agar setup bertahap dapat disimpan: `ANCHOR | MIRROR | FULL_ATOM | INDEPENDENT | MANUAL`.
- Saran role hanya preview: kategori/ukuran/nama membantu menyarankan role dan mirror source, tetapi user wajib mengonfirmasi sebelum save.
- Semua FG aktif tetap calculable pada mode percentage:
  - tanpa group/role: fallback `INDEPENDENT`;
  - `MIRROR` dengan source invalid: fallback `INDEPENDENT`;
  - sales kosong: tulis row `DRAFT` bernilai `0` dengan warning;
  - satu anchor kosong: berkontribusi `0`, tetapi tetap menerima `atom_final × EDAR`;
  - seluruh anchor kosong: hasil atom group `0`;
  - total EDAR bukan 100%: gunakan apa adanya, tanpa normalisasi, dengan under/over-allocation warning;
  - `MANUAL`: dilewati percentage Run, tetapi tidak dilewati MODEL Run.
- Compare EDAR vs ACUAN bersifat in-memory dan tidak menulis forecast. Konfigurasi parsial dihitung apa adanya dengan warning, bukan silent normalization.
- Hasil Run MODEL/PERCENTAGE selalu `DRAFT`. Input awal/copy FG MANUAL juga `DRAFT`. Edit setelah itu menjadi `ADJUSTED`; finalize menjadi `FINALIZED`.
- Rerun kedua mode pada bulan berjalan/masa depan menimpa seluruh `DRAFT` dan `ADJUSTED`, membersihkan manual forecast/additional/safety adjustment, lalu mengembalikan status ke `DRAFT`. `FINALIZED` tidak pernah ditimpa.
- Run, adjust, manual seed/copy, delete period, single reset, dan bulk reset hanya boleh untuk bulan berjalan atau masa depan menurut `Asia/Jakarta`. Finalize tetap boleh untuk periode lampau. Periode lampau lainnya immutable.
- `forecast_group_id` tetap dipakai untuk default grouping tampilan Forecast pada kedua mode.

## Data Model And Migration

- Add enum `ForecastMethod { MODEL PERCENTAGE }`.
- Add enum `ForecastCalculationSource { MODEL PERCENTAGE MANUAL }`.
- Add enum `ForecastRole { ANCHOR MIRROR FULL_ATOM INDEPENDENT MANUAL }`.
- Add `ForecastGroup`: UUID `id`, unique case-insensitive-safe `name_key`, display `name`, actor/timestamps, relations to members/history.
- Extend `FinishGoodForecastParam` with nullable/indexed `forecast_group_id`, nullable `forecast_role`, nullable self-relation `mirror_source_fg_id`, and `reference_distribution_percentage Decimal(5,2) @default(0)`.
- Keep existing `distribution_percentage` as EDAR and existing `safety_percentage`.
- Add `ForecastPercentage` unique `(year, month)` with `value Decimal(7,2)` in percentage points, actor/timestamps.
- Add `ForecastPercentageHistory` and `ForecastParamHistory` containing old/new values, action, actor, optional reason, timestamp; use JSON only for typed snapshots that are validated at service boundaries.
- Extend `ForecastSetting` with `forecast_method @default(MODEL)`, `sales_history_months @default(3)`, `safety_window_months @default(4)`.
- Extend `Forecast` with `calculation_source`, nullable `forecast_percentage_id`, nullable `forecast_group_id`, and snapshot fields needed to explain historical results: growth percentage, EDAR/ACUAN used, sales window, safety window.
- Extend `FGSafetyStock` with `calculation_source`, `safety_percentage_used`, and `safety_window_months` snapshots.
- Migration leaves all FG group/role fields null so existing data remains usable via independent fallback; do not infer/persist groups during migration.
- Add indexes for `forecast_group_id`, `mirror_source_fg_id`, `(forecast_group_id, forecast_role)`, percentage `(year, month)` unique, and history foreign-key/time lookups.

## API Contract

- Extend Forecast settings request/response with method and windows.
- Add Group Workspace contracts for list/detail, aggregate create/update, delete, FG search options, suggestion preview, validation/warnings, and history.
- Add percentage contracts for range list, bulk upsert with reason, and history.
- Extend Run response/progress with `calculation_method`, warning counts, fallback counts, zero-sales counts, and structured warnings (`code`, `fg_slug?`, `group_id?`, `period?`, `details`). Keep `skipped_fgs` only for genuinely unprocessable records/races.
- Add manual seed/copy request: FG, start period, horizon, base value. It upserts current/future non-finalized rows as `DRAFT`, same value each month, and computes percentage-mode safety stock.
- Add compare query/response returning EDAR and ACUAN per FG/month, delta, totals, and warnings; no DB writes.
- Do not expose raw IDs as user input labels; DTOs carry IDs while responses always include FG code/name and group name.

## Endpoint And Permission Matrix

| Method | Path | Permission | Behavior |
|---|---|---|---|
| GET | `/forecast/settings` | `forecast:read` | Existing read plus method/windows |
| PUT | `/forecast/settings` | `forecast:settings` | Update method/windows/use-lead-time |
| GET | `/forecast/settings/groups` | `forecast:read` | Search/list groups with readiness summaries |
| POST | `/forecast/settings/groups` | any of ACUAN/EDAR manage | Create group aggregate atomically |
| PUT | `/forecast/settings/groups/:id` | field-sensitive ACUAN/EDAR permission | Update only fields actor is authorized to change |
| DELETE | `/forecast/settings/groups/:id` | `forecast:settings` | Delete group; members retain params and become ungrouped |
| GET | `/forecast/settings/fg-options` | `forecast:read` | Search active FG from DB, exclude already-grouped where needed |
| POST | `/forecast/settings/groups/suggest` | `forecast:read` | Preview role/source suggestions only |
| GET | `/forecast/percentages` | `forecast:read` | Range list |
| PUT | `/forecast/percentages/bulk` | `forecast:settings` | Atomic upsert plus history/reason |
| GET | `/forecast/percentages/history` | `forecast:read` | Audit list |
| POST | `/forecast/manual-seed` | `forecast:adjust` | Seed/copy MANUAL FG in percentage mode |
| GET | `/forecast/compare` | `forecast:read` | In-memory EDAR vs ACUAN |

## Ordered Implementation Tasks

### Task 1: Shared Enums, DTOs, And RBAC

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/forecast/forecast.schema.ts`
- Modify: `packages/shared/src/forecast/forecast.schema.test.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/rbac/permissions.test.ts`
- Modify: `apps/web/src/shared/permissions.ts` only if its mapping is not generated/re-exported

- [ ] Add shared method/source/role constants and schemas.
- [ ] Add settings, group aggregate, suggestion, percentage/history, manual-seed, compare, and warning DTO contracts.
- [ ] Preserve current base Forecast 4-pair exports; action-specific schemas may be named sub-action contracts without local mirrors.
- [ ] Add `forecast:acuan-manage` and `forecast:edar-manage` to the permission registry and tests.
- [ ] Run `bun test packages/shared/src/forecast/forecast.schema.test.ts packages/shared/src/rbac/permissions.test.ts`; expect PASS.
- [ ] Commit `feat(forecast): define percentage forecasting contracts`.

### Task 2: Prisma Models And Migration

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<timestamp>_forecast_percentage_engine/migration.sql`
- Modify: `apps/api/prisma/seed.ts` only where representative seeded FG params/settings need deterministic defaults

- [ ] Write a migration test/setup check proving existing Forecast/FG rows survive with default `MODEL` and nullable group/role.
- [ ] Add the models, relations, enums, snapshot columns, unique constraints, and indexes listed above.
- [ ] Use FK actions deliberately: group deletion sets member `forecast_group_id` null; mirror source deletion sets `mirror_source_fg_id` null; history remains auditable.
- [ ] Generate Prisma client and deploy migration to test DB with `bun run test:setup` from `apps/api`; expect successful migration.
- [ ] Run `bunx prisma validate` from `apps/api`; expect valid schema.
- [ ] Commit `feat(forecast): add percentage forecasting data model`.

### Task 3: Asia/Jakarta Period Policy And Destructive Rerun Semantics

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.period.utils.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.run.worker.test.ts`

- [ ] Add pure `currentBusinessPeriod(now)` and `assertMutableForecastPeriod(year, month, now)` using `Asia/Jakarta` calendar parts.
- [ ] Add tests around UTC/WIB month rollover, rejecting past Run/adjust/reset/delete while allowing current/future.
- [ ] Keep finalize exempt so historical DRAFT/ADJUSTED can still become FINALIZED.
- [ ] Change MODEL persistence conflict-update to set `status = DRAFT`, clear `adjusted_at`, clear manual `additional_ratio`, and regenerate related safety adjustments for affected current/future rows.
- [ ] Prove rerun overwrites DRAFT/ADJUSTED for both targeted/global runs, never touches FINALIZED, and never mutates past rows.
- [ ] Run targeted backend tests; expect PASS.
- [ ] Commit `fix(forecast): align rerun and period mutation policy`.

### Task 4: Global Settings Service

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.settings.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.controller.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] Extend singleton upsert/read/update with method and validated windows while preserving concurrent-first-create handling.
- [ ] Require horizon `>= safety_window_months` only for percentage Run.
- [ ] Add route/service tests for defaults, update, actor metadata, permissions, and concurrent creation.
- [ ] Run targeted tests; expect PASS.
- [ ] Commit `feat(forecast): extend global forecasting settings`.

### Task 5: Forecast Group Workspace Backend

**Files:**
- Create: `apps/api/src/modules/application/forecast/group/group.schema.ts` (shared re-export only)
- Create: `apps/api/src/modules/application/forecast/group/group.service.ts`
- Create: `apps/api/src/modules/application/forecast/group/group.controller.ts`
- Create: `apps/api/src/modules/application/forecast/group/group.route.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`
- Test: `apps/api/src/test/forecast/forecast.group.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.group.routes.test.ts`

- [ ] Implement paginated group list/detail and FG option search from `FinishGood` by code/name.
- [ ] Implement aggregate create/update transaction: group, member params, self mirror relation, history, and activity log.
- [ ] Enforce field-sensitive authorization: ACUAN cannot be changed without ACUAN permission; EDAR cannot be changed without EDAR permission; role/group/source changes require either manage permission; global settings permission controls delete.
- [ ] On first member setup, default EDAR to submitted ACUAN only when EDAR was not explicitly supplied; later ACUAN edits never synchronize EDAR.
- [ ] Return computed diagnostics rather than blocking save: EDAR/ACUAN totals, missing role/source, mirror cycles, and Run/Compare warning state.
- [ ] Implement best-effort suggestion preview using normalized category/size/name rules; never persist suggestions automatically.
- [ ] Restrict suggested/selected mirror sources to non-MIRROR members of the same group, but permit incomplete saves and report invalid source diagnostics.
- [ ] Test duplicate membership races, group-name uniqueness, permission field stripping/rejection, partial setup, mirror invalidation, and audit rows.
- [ ] Run targeted tests; expect PASS.
- [ ] Commit `feat(forecast): add configurable forecast groups`.

### Task 6: Growth Percentage Backend

**Files:**
- Create: `apps/api/src/modules/application/forecast/percentage/percentage.schema.ts`
- Create: `apps/api/src/modules/application/forecast/percentage/percentage.service.ts`
- Create: `apps/api/src/modules/application/forecast/percentage/percentage.controller.ts`
- Create: `apps/api/src/modules/application/forecast/percentage/percentage.route.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`
- Test: `apps/api/src/test/forecast/forecast.percentage.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.percentage.routes.test.ts`

- [ ] Implement range list and atomic bulk upsert keyed by `(year, month)`.
- [ ] Accept negative and zero percentage values within the shared bound; zero must remain distinguishable from missing.
- [ ] Write one history row per changed period with old/new value, actor, reason, and action; unchanged items produce no history row.
- [ ] Add mutation activity logging and permission tests.
- [ ] Run targeted tests; expect PASS.
- [ ] Commit `feat(forecast): manage monthly growth percentages`.

### Task 7: Pure Percentage Calculation Engine

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.percentage.engine.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`
- Test: `apps/api/src/test/forecast/forecast.percentage.engine.test.ts`

- [ ] Define a pure typed input/output boundary independent of Prisma.
- [ ] Implement average sales across configured window with missing months counted as zero.
- [ ] Implement M1 atom base from ANCHOR members, monthly global growth compounding, and role application:
  - `ANCHOR = atomFinal × EDAR/100`;
  - `FULL_ATOM = atomFinal`;
  - `MIRROR = source final`;
  - `INDEPENDENT/fallback = own previous input × (1 + growth/100)`;
  - `MANUAL = no automatic candidate`.
- [ ] Preserve rows with zero sales/result instead of skipping.
- [ ] Emit typed warnings for missing group/role, invalid mirror, no sales, EDAR under/over-allocation, and partial ACUAN.
- [ ] Reject missing growth periods before calculation; prove `0%` produces flat compounding.
- [ ] Implement percentage safety stock as average of first/configured sliding window final values times `safety_percentage/100`; no lead-time/z-value formula in this mode.
- [ ] Cover reference scenarios plus improvements: one/all anchors empty, 85%/115% EDAR, mirror fallback, full atom, independent, manual exclusion, negative growth, cross-year horizon, and non-finite guard.
- [ ] Run `bun test src/test/forecast/forecast.percentage.engine.test.ts` from `apps/api`; expect PASS.
- [ ] Commit `feat(forecast): implement percentage calculation engine`.

### Task 8: Integrate Mode-Aware Async Run And Persistence

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/run/run.schema.ts`
- Modify: `apps/api/src/modules/application/forecast/run/run.service.ts`
- Modify: `apps/api/src/modules/application/forecast/run/queue/run.worker.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.run.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.run.worker.test.ts`

- [ ] Load mode/settings once per job; MODEL follows existing candidate engine, PERCENTAGE bulk-loads groups/params/growth/issuance/stock without per-FG queries.
- [ ] Preflight all required percentage periods and horizon/window before any forecast mutation.
- [ ] Persist calculation source and parameter snapshots in batch with parameterized SQL/Prisma; no unsafe interpolation and no `any`.
- [ ] On conflict, overwrite current/future DRAFT/ADJUSTED, clear adjustment fields, set DRAFT, and leave FINALIZED/past untouched.
- [ ] Recompute/delete stale safety rows consistently for every overwritten row.
- [ ] Keep existing global lock, targeted run behavior, deleted/status revalidation, progress polling, and race-safe skipped reporting.
- [ ] Return structured warnings/fallback/zero counts through worker result/status.
- [ ] Test mode switching, global/targeted runs, incomplete group fallback, zero sales rows, EDAR partial allocation, MANUAL exclusion only in percentage mode, MODEL inclusion of MANUAL-role FG, rerun overwrite, and FINALIZED/past protection.
- [ ] Run targeted service/worker tests; expect PASS.
- [ ] Commit `feat(forecast): integrate mode-aware forecast runs`.

### Task 9: Manual Seed/Copy And EDAR-vs-ACUAN Compare

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.compare.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.controller.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] Implement manual seed/copy only for percentage mode + role MANUAL, current/future periods, with FINALIZED preservation and DRAFT status/source MANUAL.
- [ ] Copy the same input value through the requested horizon; a later manual edit uses existing endpoint and marks only edited row ADJUSTED.
- [ ] Compute safety snapshots for manual rows with percentage formula/window.
- [ ] Implement compare by running the pure percentage engine twice in-memory with EDAR then ACUAN; return per-period/total delta and warnings, never write Forecast/SafetyStock.
- [ ] Add authorization, immutable-period, transaction, activity-log, and no-write compare tests.
- [ ] Run targeted tests; expect PASS.
- [ ] Commit `feat(forecast): add manual seed and distribution compare`.

### Task 10: Frontend Data Layer

**Files:**
- Modify: `apps/web/src/features/forecast/forecast.service.ts`
- Modify: `apps/web/src/features/forecast/forecast.queries.ts`
- Modify: `apps/web/src/features/forecast/use.forecast.ts`
- Test: `apps/web/src/test/forecast/forecast.service.test.ts`
- Test: `apps/web/src/test/forecast/forecast.queries.test.ts`
- Test: `apps/web/src/test/forecast/use.forecast.test.tsx`

- [ ] Add typed services/queryOptions for groups, FG options, suggestions, percentages/history, compare, and manual seed using shared DTOs directly.
- [ ] Add query keys scoped by search/range/group and explicit mutation generics with `ApiClientError`.
- [ ] Invalidate only affected settings/group/percentage/list queries after mutations.
- [ ] Surface structured Run warnings in hook success state/notifications without collapsing them into generic errors.
- [ ] Run frontend data-layer tests; expect PASS.
- [ ] Commit `feat(web): add percentage forecast data layer`.

### Task 11: Forecast Settings Group Workspace UI

**Files:**
- Refactor: `apps/web/src/features/forecast/components/settings-page.tsx`
- Create: `apps/web/src/features/forecast/components/settings-global-card.tsx`
- Create: `apps/web/src/features/forecast/components/settings-group-workspace.tsx`
- Create: `apps/web/src/features/forecast/components/settings-group-list.tsx`
- Create: `apps/web/src/features/forecast/components/settings-group-members.tsx`
- Create: `apps/web/src/features/forecast/components/settings-percentage-grid.tsx`
- Create: `apps/web/src/features/forecast/components/settings-history-dialog.tsx`
- Modify: `apps/web/src/app/(application)/forecast/settings.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Test: `apps/web/src/test/forecast/components/settings-page.test.tsx`
- Test: `apps/web/src/test/forecast/rbac.test.ts`

- [ ] Keep mode selector/global cards always visible; show Group Workspace, growth grid, role/source, ACUAN/EDAR, and windows only when PERCENTAGE is selected.
- [ ] Implement selected design A: searchable groups left, selected group/member table right, add-FG search from DB, preview suggestion review, inline role-dependent fields, and atomic Save.
- [ ] Show labels/code/name, never raw UUID. MIRROR shows a source combobox restricted to same-group eligible members.
- [ ] Show EDAR/ACUAN totals and explicit warning badges without disabling Save or Run solely for incomplete configuration.
- [ ] Gate editable fields independently with `<Can>`/permission checks: Boss edits ACUAN, PPIC edits EDAR, settings manager edits mode/windows. Read-only users can inspect.
- [ ] Update route/sidebar guard to allow any relevant Forecast settings permission while preserving GET read semantics.
- [ ] Keep every component below 400 lines and responsive on desktop/mobile; member table becomes stacked cards on narrow screens.
- [ ] Test loading/error/empty, partial groups, role-based controls, suggestion confirmation, mirror selection, totals, and mutation pending/error states.
- [ ] Run targeted RTL/RBAC tests; expect PASS.
- [ ] Commit `feat(web): build forecast group settings workspace`.

### Task 12: Run, List Grouping, Compare, And Manual UX

**Files:**
- Modify: `apps/web/src/features/forecast/components/run-dialog.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`
- Modify: `apps/web/src/features/forecast/components/columns.tsx`
- Create: `apps/web/src/features/forecast/components/run-warning-dialog.tsx`
- Create: `apps/web/src/features/forecast/components/compare-dialog.tsx`
- Create: `apps/web/src/features/forecast/components/manual-seed-dialog.tsx`
- Test: `apps/web/src/test/forecast/components/forecast-list.test.tsx`
- Test: `apps/web/src/test/forecast/components/forecast-components.test.tsx`

- [ ] Read global setting before Run; show model selector only for MODEL and percentage readiness/growth/window summary for PERCENTAGE.
- [ ] Block missing growth/horizon-window preflight in UI while backend remains authoritative.
- [ ] Present completed Run warnings with counts and downloadable/copyable detail; zero forecasts remain visible as results, not failures.
- [ ] Group Forecast rows by persisted Forecast Group by default in both modes; ungrouped FG appear under `Belum Dikelompokkan`.
- [ ] Add manual seed/copy action only for percentage-mode MANUAL members and compare action for grouped percentage configuration.
- [ ] Disable Run/adjust/reset for past WIB periods; keep finalize available subject to permission/status.
- [ ] Test mode-specific controls, grouped/ungrouped view, warning rendering, manual seed, compare, and past-period restrictions.
- [ ] Run targeted frontend tests; expect PASS.
- [ ] Commit `feat(web): integrate percentage forecasting workflow`.

### Task 13: Security, Documentation, And Full Verification

**Files:**
- Modify: `apps/api/docs/application/forecast/README.md` if present; otherwise update the existing Forecast module documentation location
- Modify: project Postman collection/source used by `apps/api/scripts/sync-postman.ts`
- Modify: tests impacted by new permissions/sidebar/route contracts

- [ ] Run backend security review: field-level ACUAN/EDAR authorization, IDOR on group/member/source, mutation activity logging, SQL parameterization, queue ownership, and no partial cross-table writes.
- [ ] Run frontend security review: permission-gated controls are UX only; backend remains authoritative; no unsafe rendering or exposed credentials.
- [ ] Document formulas, role/fallback matrix, warning semantics, period policy, endpoint contract, ACUAN/EDAR authority, and migration defaults.
- [ ] Validate Postman contract with `bun run postman:validate` from `apps/api`.
- [ ] Run `bun test packages/shared/src/forecast/forecast.schema.test.ts packages/shared/src/rbac/permissions.test.ts` from repo root.
- [ ] Run `bun test src/test/forecast` from `apps/api`; expect PASS with real test PostgreSQL/Redis.
- [ ] Run `bun test src/test/forecast` from `apps/web`; expect PASS.
- [ ] Run `bun run check` from repo root; expect all affected package convention/architecture/type checks PASS.
- [ ] Run `bun run gate` from repo root before review; expect PASS.
- [ ] Request backend and frontend code review, fix findings with new commits, then commit documentation as `docs(forecast): document percentage forecasting workflow`.

## Failure Modes And Safeguards

- Missing growth period: reject before forecast writes; zero growth is not missing.
- Partial/malformed group: fallback and structured warning; never silently normalize EDAR/ACUAN.
- Invalid mirror: independent calculation + warning; never chained/circular runtime recursion.
- Empty sales: persist zero DRAFT + warning, matching reference behavior.
- Concurrent global Run: existing Redis lock remains authoritative.
- Concurrent config edits: aggregate transaction plus updated timestamp/version conflict; return 409 rather than last-write-wins across Boss/PPIC.
- Mode changes during queued Run: snapshot mode/settings into validated job payload at enqueue time so queued behavior is deterministic.
- Past period: Asia/Jakarta guard prevents Run/adjust/reset/manual seed/delete; finalize remains allowed.
- Rerun: current/future DRAFT/ADJUSTED intentionally lose all adjustments in both modes; UI confirmation must state this destructive effect.
- FINALIZED: all run/reset/manual paths revalidate inside transaction and preserve it.

## Rollout

1. Deploy migration and shared/backend contracts with default MODEL; existing behavior remains active except the explicitly approved rerun/past-period policy.
2. Deploy Group/Percentage APIs and Settings UI; configure groups, ACUAN, EDAR, and growth while still in MODEL.
3. Review warnings and percentage compare in staging.
4. Switch global setting to PERCENTAGE only after required growth periods exist; incomplete FG still calculate through defined fallback.
5. Monitor Run warning counts, zero-sales counts, allocation deltas, and skipped race records before production adoption.

## SOP Compliance

### Backend

| Rule | Compliance |
|---|---|
| Shared schema only (R005/CS1) | Yes; wire contracts live in `packages/shared`, backend subfeature schema files only re-export. |
| Four-pair/Iron Law (R005) | Yes; existing base pairs retained, named action schemas do not create forbidden create/update mirrors. |
| Activity logging (R002) | Yes; every config/percentage/manual mutation logs actor/action. |
| Transactions (R003) | Yes; aggregate group/history, percentage/history, run persistence, manual seed, and safety writes are atomic. |
| Single mutation mapping (R007) | Yes; P2002/P2025 mapped with project helpers. |
| ApiResponse (R004) | Yes; controllers remain thin and use project response helper. |
| Route default export (R006) | Yes; each mounted Hono route defaults exports its instance. |
| DB isolation (D1) | Yes; only services/internal service units receive/import Prisma clients. |
| Layer/structure rules | Yes; subfeatures follow route/controller/service/schema and no cross-feature service imports. |
| Index design | Yes; group/member/source/period/history lookup columns indexed. |
| Raw SQL safety | Yes; typed parameterized SQL only; no unsafe interpolation. |
| HTTP statuses | Yes; 200 reads/updates, 201 group create, 202 async run, 400 validation, 403 permission, 409 conflicts. |
| Type safety (R001/R008) | Yes; concrete DTO/row types, no `any` or exported `unknown`. |
| Testing | Yes; pure engine, service/race, route/RBAC, worker/integration coverage. |
| Import/export pipeline | N/A; no file import/export added. |

### Frontend

| Rule | Compliance |
|---|---|
| Type safety (F001/F006) | Yes; shared DTOs and concrete mutation/query types, no `any`. |
| Hook naming/generics (F002/F004) | Yes; `useForm*`/`useAction*` with explicit response/error/request generics. |
| Component size (F003) | Yes; Settings workspace split into focused components below 400 lines. |
| No schema mirror (F005) | Yes; direct imports from `@erp/shared`. |
| Cross-feature service (FS1) | Yes; Forecast remains self-contained. |
| Layer direction/naming | Yes; service → queries → hooks → components and leaf-focused filenames. |

## Out Of Scope

- RM forecasting, BOM explosion, purchase planning, and RM Forecast Params.
- Accuracy/WMAPE/Bias and EDAR-vs-actual-sales reports.
- Automatic promotion/synchronization from ACUAN to EDAR after initial member setup.
- File import/export for group or percentages.
- Multiple simultaneous forecast scenarios/versions; one global active method remains authoritative.
