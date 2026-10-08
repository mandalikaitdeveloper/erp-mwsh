# Outlet Sales/BARDAT Read-only Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `executing-plans` for inline execution, or `subagent-driven-development` for delegated execution after executor selection. Track steps with checkboxes. Do not restart approved design.

**Goal:** Show uploaded monthly Sales/BARDAT JSON as read-only FG × outlet/date grids with URL filters and separate read permissions.

**Architecture:** Backend reads one atomic file snapshot, joins master names in batches and returns a paginated sparse pivot. Shared Zod contracts gate backend/frontend consumers. Frontend uses account-scoped TanStack Query factories, URL state and shared grid components; existing upload remains the only write path.

**Tech Stack:** Bun 1.3.14, Hono, Prisma/PostgreSQL, existing Redis/auth, Zod shared package, TanStack Start/Query/Router, React, shadcn.

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected `1`, 2026-10-08 20:10 WIB)
- Executor: `/root`, inline; current branch explicitly selected by user
- Root owner: `/root`; cwd: repository root.
- Branch: `feature/outlet-data-view`; base/PR target: `main`.
- Approved spec: `docs/superpowers/specs/2026-10-08-outlet-data-view-design.md`.
- Design commit: `4b6674df`; written spec approved by user `setuu`.
- Plan approval: approved by user execution selection.
- Delivery scope: implementation/local verification; push/PR only if requested.

## Global Constraints

- View only; no quantity edit/create/delete, export, Cycle, inventory sync or Forecast dependency.
- FG code ascending approved. Preserve blank vs explicit zero. Footer is total page; summary is all filtered rows.
- Follow approved spec sections 9–10 SOP compliance in full: R001/R005/R008/R009, CS1, D1, L1–L3/N1/N2/B1/C1/C2/S1 and F001/F003/F005/F006/F007/FS1/FL1–FL3/FN1.
- Query/Response schemas only for query-only GET; Request/Param N/A. Do not fabricate mutation/resource contracts.
- No new Prisma model/index/migration; verify existing Outlet/FinishGood unique codes first.
- No cross-feature service imports, local wire mirrors, coerce, unchecked casts or raw path input.
- One file handle and one byte buffer for rows/hash. ENOENT only means missing. Corrupt file fails closed.
- Bound file bytes to valid sanitizer output, not upload input cap. No silent truncation/pagination of source before filtering.
- Master soft-deletion/missing names cannot remove history. No FG lifecycle eligibility filter.
- GET no-store; no Redis view cache. Upload mutation/locks retain behavior.
- BE/shared/FE logic TDD; presentation browser verification without mandatory new component tests.
- Use scoped runners first, broad gates once stable. Serialize heavy gates and DB/Redis pair ownership.
- Test target/backup/restore controller `/root`; record lease before each DB runner. No development reset/seed.
- Security/quality review fixed checkpoints follow selected execution mode and repository flow.
- Do not infer execution mode/executor from approval of design or spec.
- Browser skipped by explicit user `no` (2026-10-08 20:19 WIB); do not start servers/browser. Record visual behavior unverified.

## File and dependency map

| Task | Owner/files | Depends |
| --- | --- | --- |
| T1 | Root: legacy/baseline evidence; no production edit | Approved plan + mode |
| T2 | Shared view schemas, permissions and tests | T1 |
| T3 | BE storage helper/snapshot reader; upload helper imports | T2 tested commit |
| T4 | BE view service/pivot and tests | T3 |
| T5 | BE controller/routes/mounts/integration tests | T4 |
| T6 | FE transport/query/state logic and upload invalidation | T2 tested commit |
| T7 | FE pages/grid/filter/sidebar and UIT | T6; T5 for live verification |
| T8 | API docs/Postman/UIT/CHANGELOG | T5 + T7 |
| T9 | Security/quality reviews and integration verification | T3–T8 |

After T2, BE T3–T5 and FE T6–T7 are independent consumer tracks. FE does not wait for running API. Executor selection determines inline/delegated scheduling; do not dispatch agents during planning. Root owns integration, approvals and evidence ledger.

### TASK 1: Verify legacy delta, database prerequisite and baseline

**REQUIRED SKILL:** `feature-context-load`, `backend-database`, `backend-testing`, `verification-before-completion`.

**Files:** Read legacy `api/src/module/application/outlet/{issuance,bardat}/`, existing upload, `apps/api/prisma/schema.prisma`, test setup and package scripts. Update this plan evidence only.

**Verification:** `bun --version`, `git status --short --branch`, package-scoped baseline checks below; all exits recorded before implementation.

- [ ] Read execution prompt and selected mode; inspect branch/status without discarding unrelated files.
- [ ] Compare legacy GitHub HEAD with local `6477b0ae` for issuance/bardat source in an isolated temporary read-only clone; never pull/change original legacy checkout. Report material behavior delta; preserve approved view-only scope.
- [ ] Confirm Outlet.code and FinishGood.code unique indexes; record no migration decision.
- [ ] Inspect current test env through safe helpers without printing credentials. Validate test DB/Redis identities; backup both before destructive suite setup, and reserve exclusive slot.
- [ ] Run shared `bun run check`/`bun run test`, web `bun run check` and focused upload logic suite, API `bun run gate` plus focused upload suite with explicit validated test child env. Failed baseline → diagnose before code.
- [ ] Release slot/restore data after all runner children exit. Record commands, SHA, target identities and logs.

### TASK 2: Shared pivot contract and read permissions

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `rbac-permissions`.

**Files:** Create `packages/shared/src/outlet/view/view.schema.ts` and `view.schema.test.ts`; modify `packages/shared/src/rbac/permissions.ts` and `permissions.test.ts`. Add shared barrel export only if existing export convention requires it.

**Verification:** From shared: `bun test src/outlet/view/view.schema.test.ts src/rbac/permissions.test.ts` then `bun run check`.

- [ ] RED: query accepts URL month/year/page/take, rejects impossible calendar dates, mismatched periods, missing period, invalid code lengths and take >100. Response rejects negative/nonfinite values, unknown cell keys, duplicate columns/FG and inconsistent has_data/revision.
- [ ] Define QueryOutletViewSchema/DTO, ResponseOutletViewSchema/DTO and supporting column/row/option pairs; reuse upload kind and shared numeric boundaries.

```ts
const queryFields = {
    month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
    year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
    search: z.string().trim().max(100).optional(),
    outlet_code: z.string().trim().min(1).max(50).optional(),
    product_code: z.string().trim().min(1).max(100).optional(),
    date: OutletUploadRowSchema.shape.date.optional(),
};
export const QueryOutletViewSchema = z.object(queryFields).superRefine((query, ctx) => {
    if (query.date && query.date.slice(0, 7) !== `${query.year}-${String(query.month).padStart(2, "0")}`) {
        ctx.addIssue({ code: "custom", path: ["date"], message: "Tanggal harus sesuai bulan dan tahun yang dipilih" });
    }
});
export type QueryOutletViewDTO = z.infer<typeof QueryOutletViewSchema>;
```

- [ ] Response fields exactly spec §5; values/page_column_totals finite nonnegative records; superRefine verifies column membership, unique keys, period/query alignment and revision/null invariants.
- [ ] Register `salesRead: outlet:sales:read`, `bardatRead: outlet:bardat:read` with Indonesian descriptions; tests prove registered and independent from upload. Do not seed non-system roles.
- [ ] GREEN, refactor, commit tested shared contract; record SHA as consumer fork gate.

### TASK 3: Shared storage path helper and bounded snapshot reader

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** Create `apps/api/src/modules/application/outlet/outlet.shared.ts`; modify upload/upload.shared.ts only to consume/re-export compatible storage helpers. Extend `apps/api/src/lib/atomic-json-file.ts` with business-agnostic bounded buffer read; create `apps/api/src/test/outlet/view/view.snapshot.test.ts`; create view/view.shared.ts for row/period integrity.

**Verification:** API `NODE_ENV=test bun test --serial src/test/outlet/view/view.snapshot.test.ts src/test/outlet/upload/` with controller-approved test env; `bun run check`.

- [ ] RED: absent path null; read error/corrupt/empty/wrong-period/duplicate rows fail; concurrent atomic replacement returns complete old/new bytes with matching revision; valid maximum escaped codes accepted.
- [ ] Extract only getOutletStorageRoot/periodStamp/resolveOutletPeriodPath and dependencies; preserve upload imports through re-export where useful. No execute algorithm changes.
- [ ] Use open → bounded read → finally close; ENOENT maps null, other I/O errors StorageError. Conservative cap proof: 50,000 rows × (150 code UTF-16 units × max six JSON-escape bytes + date/keys/max numeric overhead) fits 64 MiB; enforce 64 MiB active-file cap. Document proof and test worst-case serializer output.
- [ ] Parse same buffer used for hash through OutletUploadRowSchema.array(); require 1–50,000 rows, correct period, unique tuple [outlet_code,product_code,date]. No filtering invalid source rows.

```ts
const revision = createHash("sha256").update(bytes).digest("hex");
const rows = OutletUploadRowSchema.array().min(1).max(OUTLET_UPLOAD_MAX_ROWS).parse(JSON.parse(bytes.toString("utf8")));
const seen = new Set<string>();
for (const row of rows) {
    const key = JSON.stringify([row.outlet_code, row.product_code, row.date]);
    if (seen.has(key) || row.date.slice(0, 7) !== periodStamp(year, month)) {
        throw new StorageError("Integritas file JSON aktif tidak valid");
    }
    seen.add(key);
}
```

- [ ] Catch validation/parse exceptions into sanitized storage error, preserve configured read errors; GREEN and upload regressions; commit.

### TASK 4: Master enrichment, filtering and paginated pivot

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** Create `apps/api/src/modules/application/outlet/view/view.schema.ts` (shared re-export), view.service.ts and view.utils.ts; create `apps/api/src/test/outlet/view/view.service.test.ts` and view.pivot.test.ts.

**Verification:** API `NODE_ENV=test bun test --serial src/test/outlet/view/view.pivot.test.ts src/test/outlet/view/view.service.test.ts` with approved targets; `bun run gate`.

- [ ] RED fixtures: two products, two outlets, zero/missing, filtered date, deleted/missing master, page 1/2/out-of-range. Expected header same across pages; filtered total sums all filtered records; footer sums selected FG only.
- [ ] Functional `grid(kind, query): Promise<ResponseOutletViewDTO>` reads snapshot, batches unique Outlet/FinishGood codes without deleted_at/status exclusion; missing names null. Use existing Prisma singleton only in service.
- [ ] Build options from entire period. Case-insensitive name/code search OR; exact outlet/product/date filters AND. Sort unique FG code ascending, columns outlet/date ascending, then GetPagination and slice FG.

```ts
const columnKey = (outletCode: string, date: string): string => JSON.stringify([outletCode, date]);
const { skip, take } = GetPagination(query.page, query.take);
const pageCodes = orderedProductCodes.slice(skip, skip + take);
const pageCodeSet = new Set(pageCodes);
const pageRows = filteredRows.filter((row) => pageCodeSet.has(row.product_code));
```

- [ ] Build maps with collision-safe keys, finite summation guards (source values finite alone do not prove aggregate finite), empty response semantics per spec. Return shared schema-valid payload. No DB/file mutation.
- [ ] GREEN real master lookup tests and pure pivot regressions; commit.

### TASK 5: HTTP adapters and permission gates

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `rbac-permissions`, `backend-testing`.

**Files:** Create view/view.controller.ts and view/view.route.ts; modify outlet/outlet.route.ts; create `apps/api/src/test/outlet/view/view.routes.test.ts`.

**Verification:** API `NODE_ENV=test bun test --serial src/test/outlet/view/view.routes.test.ts` with isolated targets; `bun run gate`.

- [ ] RED real authenticated tests: both grids 200/parsed shared response; no token 401; non-system upload-only/wrong-kind/no-read 403; invalid query 422; missing file empty 200; corrupt/read failure sanitized 5xx. Assert no path leak and no mutation endpoint.
- [ ] Controller getValidated → grid → Cache-Control no-store → sendSuccess 200. Route requirePerm before validate query; default-export Hono builder. Mount sales/bardat specific paths before master /:slug.

```ts
export const createGridHandler = (kind: OutletUploadKindDTO) => async (c: Context) => {
    const query = getValidated<QueryOutletViewDTO>(c, "query");
    const data = await viewService.grid(kind, query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
```

- [ ] GREEN serialized response schema parse, unchanged upload/master route regression, commit.

### TASK 6: Frontend transport, query and URL state

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`.

**Files:** Create `apps/web/src/features/outlet/view/view.service.ts`, view.queries.ts, view-state.ts, use.view.ts; create `apps/web/src/test/outlet/view/view.service.test.ts`, view.queries.test.ts, view-state.test.ts and use.view.test.tsx; modify upload/use.upload.ts and existing `src/test/outlet/upload/use.upload.test.tsx`.

**Verification:** Web `bun run test:logic src/test/outlet/view/ src/test/outlet/upload/` then `bun run check`.

- [ ] RED: API path/query mapping, shared response parsing, account/kind/filter-separated keys, stale mount/focus, URL reset/debounce/back state and upload success-only invalidation. Upload-only token never fetches view automatically.
- [ ] Transport apiFetch + shared response parse; factory receives account scope from authenticated state already used by repository. Read hooks consume factory; no local mirrors, duplicate query functions or persisted rows.

```ts
export const VIEW_QUERY_ROOT = ["outlet-view"] as const;
export const viewQueries = {
    grid: (accountScope: string, kind: OutletUploadKindDTO, query: QueryOutletViewDTO) => queryOptions({
        queryKey: [...VIEW_QUERY_ROOT, accountScope, kind, query],
        queryFn: () => viewService.grid(kind, query),
        staleTime: 0,
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
    }),
};
```

- [ ] Normalize empty filters, Jakarta current period, page/take reset and date clearing in view-state.ts; retain fractional source quantity and avoid previous-period placeholder data. Clamp out-of-range page once after successful response.
- [ ] Upload onSuccess invalidate view queries by kind predicate with `refetchType: "none"`; next authorized mount/focus refreshes. Active permitted views can refresh through their existing factory. Do not invalidate on preview/error or change upload mutation semantics.
- [ ] GREEN logic regressions, account logout/login isolation and no unauthorized refetch; commit.

### TASK 7: Read-only pages, grid and navigation

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-query-hooks`, `frontend-type-safety`, `rbac-permissions`, `webapp-testing`.

**Files:** Create route `apps/web/src/app/(application)/outlet/{sales,bardat}/index.tsx`; create view/components/index.tsx, grid-columns.tsx and view-filters.tsx; modify `apps/web/src/components/layout/sidebar.config.ts` and generated route tree through normal generator; extend `apps/web/src/test/layout/sidebar.permissions.test.ts`. Existing DataTable lacks footer/default sticky FG support: add optional `showFooter`/`stickyFirstColumn` props in `components/ui/table/data.tsx` and `data-table-grid.tsx`, defaults false, leaving other tables' behavior intact. Baseline UI correction: two `sidebar-nav.test.tsx` selectors updated from obsolete `Forecast FG` to actual `Forecast`, preserving all horizon assertions; baseline reproduction recorded.

**Verification:** Web `bun run check`, `bun run test:logic src/test/layout/sidebar.permissions.test.ts`, `bun run build`; browser evidence ledger.

- [ ] Guard each route by matching read permission. Canonicalize missing period via redirect before query parse; shared validateSearch and loaderDeps. Loader uses same account-scoped factory and revalidates stale ensureQueryData; pending/error UI and retry remain accessible.
- [ ] Render shared read-only grid with semantic DataTable; grouped outlet/date header, sticky FG, horizontal scroll, page/take controls and Total halaman footer. Values undefined → empty string; zero → 0. Nullable names → Nama tidak tersedia.
- [ ] Render filters bound to URL, full-period/tanggal choice, summary filtered total, refresh, and Upload link inside Can matching upload kind. Sidebar parent union includes both read/upload keys. No write handlers, edit buttons or interactive quantity cells.
- [ ] Check palette/layout, keyboard/focus, 375px mobile and desktop. Live flow URL → Network request → parsed JSON → rendered quantity; combined filters/page/reload/reset, missing/corrupt states, reupload return/focus refresh and read/upload permission matrix.
- [ ] Record screenshots/request paths without tokens. Unavailable browser cannot be claimed pass. Commit UI only after scoped gates.

### TASK 8: Contract docs, Postman, UIT and changelog

**REQUIRED SKILL:** `module-documentation`, `postman:api-documentation`, `verification-before-completion`.

**Files:** Create `apps/api/docs/application/outlet/view/README.md` and frontend-integration.md; create `docs/testing/outlet-data-view-fe-uit.md`; modify `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, outlet documentation cross-links and CHANGELOG.md. Update this plan task states/evidence.

**Verification:** API `bun run postman:validate`; root `bun run check:workflow`, `bun run check:parity`, `git diff --check` and reference scan.

- [ ] Document actual shared schemas, both GETs/auth/query/response/errors, snapshot consistency, total semantics, sorting, absent/corrupt file distinction and master-name fallback. No fabricated status/fields.
- [ ] Upsert Sales/BARDAT grid requests under existing Outlet collection folder; Bearer variable, query defaults, schema/status assertions. No cloud push or external messages.
- [ ] UIT covers account/RBAC, URL/request/render proof, refresh, loading/error/empty/0, responsive and accessibility with real sign-off status.
- [ ] CHANGELOG Added read-only grids and permissions; no new env/script README requirement. Mark completed task checklist without creating unrelated TODO/architecture rewrites. Commit docs.

### TASK 9: Security, quality and final verification

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`, `verification-before-completion`.

**Files:** Create `docs/superpowers/reviews/2026-10-08-outlet-data-view-be-security-evidence.md`, fe-security-evidence.md and verification.md; update this plan evidence ledger. Fix only verified scoped review findings after required checkpoint.

**Verification:** Stable-content shared/API/web gates/tests/build and root workflow/parity/security checks; actual exits/logs separately from browser and remote CI.

- [ ] Review BE path safety/read bounds/auth/error leakage/master history and no mutation; FE cache/account separation, gates, escaped cells and upload invalidation. Present findings and honor fixed checkpoint before fixes/next phase.
- [ ] Spec-compliance then quality review; whole branch base-to-HEAD review. Correct verified findings; rerun only affected evidence before final broad gates.
- [ ] Run shared `bun run gate`; API `bun run gate`, `bun run test`, `bun run build`; web `bun run gate`, `bun run test:ui`, `bun run build`; root `bun run check:workflow`, `bun run check:parity`, `bun run check:security`, `git diff --check`. Explicit test env and exclusive DB slot remain mandatory; serial heavy gates.
- [ ] Restore test backups after runners/children exit, mark lease released, retain clean intended Git diff and no credentials. Publish no artifacts externally without scope authorization.
- [ ] Report implementation/local/browser/docs status separately; remote CI pending unless delivery authorized and current workflow inspected. Do not equate build with UI verification.

## Verification ledger

| Scope | Owner | Command/target | Status/evidence |
| --- | --- | --- | --- |
| Planning | Root | workflow/diff/parity | PASS |
| Legacy HEAD delta | Root | isolated read-only inspection | Relevant grids unchanged; Cycle delta out of scope |
| DB prerequisite | Root | schema code indexes | Unique codes verified; no migration for view |
| Test lease | Root | test PostgreSQL/Redis identity + backups | All runs restored/released; full suite required two existing migrations within test session |
| Shared contract SHA | Root | T2 tests/check | a348d5dd; 23 focused and 583 full pass; Indonesian message follow-up check pass |
| Backend | Root | T3–T5 + T9 | Implemented; full 2943 pass; gate/build pass |
| Frontend | Root | T6–T7 + T9 | Implemented; gate 1059 logic pass; UI baseline 907/4 then stale selector correction 8 pass |
| Browser | Root | URL/request/render/UIT | Explicit user no; skipped/unverified |
| Reviews/docs | Root | T8–T9 | Both checkpoints approved; backend clean; both P2 fixed; independent FE re-review clean; docs/security evidence clean |
| Remote CI | Root | Exact branch workflow | Outside current delivery scope |

## Plan self-review

- Spec §1–3 → T1/T3/T4; §4 → T2/T4/T6/T7; §5 → T2/T5/T8.
- Spec §6 → T2/T6/T7; §7 → all task regressions + T9; §8 → T8.
- SOP §9–10 → Global Constraints and annotated tasks; read-only Request/Param N/A retained.
- Shared tested commit required before either consumer; real API only required for integration/browser.
- Mode/executor intentionally PENDING until user selection. No implementation started by plan authoring.

## Execution progress

T1/T2 prerequisites completed. T3–T8 implementation and applicable checks completed;
consumer source committed locally with hooks active; final ledger/schema-message
inclusion is recorded with the local finalization commit. Browser steps superseded
by explicit user skip. T9: local broad verification and both builds completed;
security reviews PASS and user checkpoint approved; independent quality review
completed, both P2 fixes approved/resolved and independent re-review clean. See
`docs/superpowers/reviews/2026-10-08-outlet-data-view-verification.md` for failed
attempts, fixes, exact commands/logs and limits; do not label baseline-red runs PASS.

## Completion checklist

- [x] T1 legacy comparison, baseline and existing index prerequisite.
- [x] T2 canonical shared contract/read registry and tested fork commit.
- [x] T3 bounded same-handle snapshot reader and unchanged upload regressions.
- [x] T4 master enrichment/filter/pivot/totals and historical row preservation.
- [x] T5 GET adapters/registration/auth/query/response integration evidence.
- [x] T6 FE transport/account-kind-query cache/URL state/upload invalidation.
- [x] T7 read-only routes, grouped headers, sticky FG, footer and URL filter controls.
- [x] Browser verification intentionally skipped by explicit user instruction.
- [x] T8 API/frontend docs, local Postman, UIT, CHANGELOG and product status.
- [x] T9 security/code review checkpoints approved; both P2 fixes RED/GREEN and re-review clean.
- [x] Fresh affected frontend typecheck/check and tests; unchanged broader evidence retained.
- [x] Final frontend build and local consumer commit with hooks active.
- [ ] Push/PR/remote CI (not requested; outside current delivery scope).

Local finalization: final web build exit 0; committed branch security-quality gate
PASS with both BE/FE scopes. No push/merge performed. Source validation messages
localized in shared; focused shared/RBAC regression remains 23 pass. Final Git
status and SHA are reported by the executor after the final commit succeeds.
