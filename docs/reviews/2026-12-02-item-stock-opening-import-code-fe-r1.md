# CODE review fe r1 — item stock opening import (S7d)

Reviewed SHA: 3039f9b31 (track `feature/item-stock-opening-import-fe`, diff `e29d616db..3039f9b31 -- apps/web`, routeTree.gen.ts excluded)
Reviewer: agy:gemini-4-neon-high (Orca workers, detached review worktree ERP-FLAMBOYAN-s7d-review-fe, `git status` clean before and after; user choice: the fe track mixes codex terra and claude sonnet authors)
Stage: CODE (fe track) · Round: 1 · 7 slices of at most 5 files

## Slice 1

Verdict: REVISE
Summary: Reviewed all 5 files of FE slice 1 at 3039f9b31 (import.service.ts, import.queries.ts, use.import.ts, and the service and query tests). Found 3 medium issues (missing Detail Gudang tab cache invalidation on import completion, missing per-account cache scoping on owner-only preview/status queries, and missing skipToken/polling test cases in import.queries.test.ts) plus 3 low issues (weak call-count/reset/schema-rejection assertions in import.service.test.ts, redundant GET /preview round-trip after upload, and long lines over 120 chars across four files).

Findings:
- id: S1-F1
  severity: medium
  rule: FD05
  path: apps/web/src/features/warehouse/item-stock/import/use.import.ts:69-73
  evidence: useItemStockImportStatus only invalidates { queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" } ("warehouse.item-stock"). The Detail Gudang "Stok" tab uses a separate root key ITEM_STOCK_TAB_QUERY_ROOT ("warehouse.item-stock.tab" in apps/web/src/features/warehouse/item-stock/tab/tab.queries.ts:6), which useFormItemStockAdjust explicitly invalidates (apps/web/src/features/warehouse/item-stock/stock/use.stock.ts:124) because it displays the same live balances. Because TanStack Query prefix-matches array elements, ["warehouse.item-stock"] does not match ["warehouse.item-stock.tab", ...]. With MakeQueryClient() setting staleTime to 15 minutes (apps/web/src/lib/query.ts:15), visiting /warehouse/$slug tab "Stok" after an opening import shows stale pre-import balances. Plan T16 Verification also requires invalidating "the keys of the item stock queries" after DONE or FAILED.
  fix: Import ITEM_STOCK_TAB_QUERY_ROOT from "../tab/tab.queries" and also call void qc.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" }) inside the terminal-state effect of useItemStockImportStatus (and assert both keys in use.import.test.tsx).

- id: S1-F2
  severity: medium
  rule: -
  path: apps/web/src/features/warehouse/item-stock/import/import.queries.ts:8-9
  evidence: preview and status are strictly owner-scoped endpoints (BR47, AC72, api.md:44,46,118-119), yet itemStockImportQueries keys them only as [ITEM_STOCK_IMPORT_KEY, type, "preview" | "status", id] without accountScope. MakeQueryClient() sets staleTime to 15 min and gcTime to 5 min (apps/web/src/lib/query.ts:15-16); logout and login use SPA navigation and only call removePersonalCaches(qc) (apps/web/src/features/auth/use.auth.ts:70,146,155), which does not clear ITEM_STOCK_IMPORT_KEY (apps/web/src/features/auth/auth.cross-tab.ts:27-36). Every sibling query factory in warehouse/item-stock (stock.queries.ts:9-25, tab.queries.ts:9-13, card.queries.ts:10-14) includes accountScope (user?.id ?? "") for this exact reason. Scenario: User A views /warehouse/item-stock/fg/import?import_id=<uuid>, logs out (or switches act-as), and User B opens the same URL within 5 minutes; TanStack Query serves User A's cached preview rows (or terminal DONE/FAILED status with refetchInterval returning false) without hitting the server's 404 owner check.
  fix: Add accountScope: string to itemStockImportQueries.preview(accountScope, type, id) and status(accountScope, type, id) (queryKey [ITEM_STOCK_IMPORT_KEY, accountScope, type, "preview" | "status", id], gated by accountScope && id ? ... : skipToken), and pass useAtomValue(currentUserAtom)?.id ?? "" from useItemStockImportPreview and useItemStockImportStatus in use.import.ts.

- id: S1-F3
  severity: medium
  rule: FQ01, FD10, FS08
  path: apps/web/src/test/warehouse/item-stock/import/import.queries.test.ts:7-28
  evidence: import.queries.test.ts omits key checks required by import-pipeline §5, FD10, and FS08, allowing regressions to pass undetected: (1) skipToken gating for empty id ("") on preview and status (import.queries.ts:8-9) is never asserted; (2) non-terminal states "QUEUED" and "RUNNING" are never tested in refetchInterval (line 18 only checks undefined data, so returning false for any truthy data would pass); (3) 401 and 403 auth stops (import.queries.ts:11, FS08) are not tested (line 23 checks only [404, 429]); (4) transient errors (ApiClientError(500, ...) or generic Error) continuing to poll at 1000 ms are not tested (stopping on any error would pass); (5) a 404/429 occurring while query.state.data still holds { state: "RUNNING" } is not tested (line 24 clears data: undefined).
  fix: Add tests in import.queries.test.ts asserting preview/status with "" use skipToken, refetchInterval returns 1000 for "QUEUED", "RUNNING", ApiClientError(500, ...), and plain Error, and returns false for 401, 403, 404, and 429 (including when query.state.data is in state "RUNNING").

- id: S1-F4
  severity: low
  rule: FQ07, FQ01, FD03
  path: apps/web/src/test/warehouse/item-stock/import/import.service.test.ts:8-41
  evidence: (1) The preview test (lines 8-17) inspects vi.mocked(apiFetch).mock.calls[0]! without asserting expect(vi.mocked(apiFetch).mock.calls).toHaveLength(1) (FQ07), so a duplicate apiFetch call inside preview() would pass. (2) No afterEach/beforeEach resets apiFetch and apiFetchBlob: line 20 manually resets only apiFetch, apiFetchBlob is never reset, and line 37 leaves apiFetch set to mockResolvedValue({ invalid: true }) after the suite ends. (3) Schema-rejection checks (lines 37-40) omit service.preview() response parsing and request validation (blank location_slug in preview, invalid UUID in execute), and no test verifies ApiClientError passes through unchanged (FD03).
  fix: Add afterEach(() => { vi.mocked(apiFetch).mockReset(); vi.mocked(apiFetchBlob).mockReset(); }), assert exact call count (toHaveLength(1)) in the preview test, test invalid response and invalid request rejection for preview and execute, and assert ApiClientError propagates unchanged.

- id: S1-F5
  severity: low
  rule: FD06
  path: apps/web/src/features/warehouse/item-stock/import/use.import.ts:33-39
  evidence: The preview mutation in useActionItemStockImport does not seed the itemStockImportQueries.preview cache on success. Because ItemStockImportPage (apps/web/src/features/warehouse/item-stock/import/components/item-stock-import-page.tsx:61,74-75) keeps no local upload result and reads exclusively via useItemStockImportPreview(type, importId), every successful upload immediately triggers a second full-payload GET /warehouse/item-stock/{type}/import/preview/{import_id} (up to 10,000 rows) right after POST /preview returned the identical ResponseItemStockImportPreviewDTO, flashing a loading skeleton and spending an extra reload request.
  fix: In useActionItemStockImport, call qc.setQueryData(itemStockImportQueries.preview(scope, type, data.import_id).queryKey, data) in preview.onSuccess so step 2 renders immediately from the upload response while full page reloads still fetch GET /preview/:import_id.

- id: S1-F6
  severity: low
  rule: -
  path: apps/web/src/features/warehouse/item-stock/import/import.service.ts:1,7,11,13-15
  evidence: Lines well over ~120 characters reduce readability across four files in this slice: import.service.ts lines 1 (416 chars), 7 (151), 11 (132), 13 (212), 14 (291), 15 (208); import.queries.ts lines 8 (197), 9 (221), 11 (125); import.service.test.ts lines 10 (164), 22 (128), 23 (141), 24 (143); and import.queries.test.ts lines 15 (149), 20 (196).
  fix: Wrap multi-symbol imports, service arrow functions, queryOptions literals, and test fixtures across multiple lines to stay within ~120 characters (matching use.import.ts).

Coverage: Checked all 5 slice files in full at 3039f9b31 (import.service.ts, import.queries.ts, use.import.ts, import.service.test.ts, import.queries.test.ts) and /tmp/item-stock-s7d/code-fe-r1/s1.diff against packages/shared/src/warehouse/item-stock/import/import.schema.ts, docs/plans/2026-12-02-item-stock-opening-import.md (T16–T22, N1–N7), docs/modules/warehouse/item-stock/{README,ui,api,flow}.md (S7d sections), .agents/skills/frontend-dev-flow/references/rules.md, frontend-code-review, frontend-security-review, import-pipeline, frontend-api-client, apps/web/src/lib/{api,query,import-status-poll}.ts, sibling item-stock queries/hooks (stock, tab, card), auth cache clearing (use.auth.ts, auth.cross-tab.ts), and item-stock-import-page.tsx for consumer wiring.
Limitations: Read-only review; did not run tests, typecheck, convention/arch gates, or verify-greps as instructed. Backend import routes are not present in this FE track worktree, so endpoint paths, methods, and status codes were verified against packages/shared/src/warehouse/item-stock/import/import.schema.ts and docs/modules/warehouse/item-stock/api.md rather than live backend route files. use.import.test.tsx is outside slice 1 and was read for context only.

## Slice 2

Verdict: REVISE
Summary: Both production files (import-search.ts and use.import-search.ts) comply with FD04, FA04, FT01-FT05, and FS04/FS11 with no runtime defects. However, the slice's unit tests have three medium gaps where swapped route selection, untested action mutations, and missing non-terminal/per-id status invalidation checks would pass undetected, plus one low assertion-strength gap in import-search.test.ts.

Findings:
- id: S2-F1
  severity: medium
  rule: FQ01
  path: apps/web/src/test/warehouse/item-stock/import/use.import-search.test.tsx:24-28
  evidence: setup() sets `router.useNavigate.mockReturnValue(router.navigate)` (one shared spy for both calls), while `useItemStockImportSearch` (apps/web/src/features/warehouse/item-stock/import/use.import-search.ts:17-19) unconditionally calls both `useNavigate({ from: "/warehouse/item-stock/fg/import" })` and `useNavigate({ from: "/warehouse/item-stock/rm/import" })` on every render. Consequently, `expect(useNavigate).toHaveBeenCalledWith({ from: path })` at line 61 always passes for both `"fg"` and `"rm"`, and `writtenSearch` reads the shared spy; inverting line 19 (`type === "fg" ? navigateRm : navigateFg`) or hardcoding one route would still pass every test.
  fix: Return distinct navigator spies keyed by `from` in setup (e.g., `navigateFg` for `"/warehouse/item-stock/fg/import"` and `navigateRm` for `"/warehouse/item-stock/rm/import"`), assert that `setImportId` calls only the navigator matching `type` (and the other spy has zero calls), and read the `search` updater from that specific spy.
- id: S2-F2
  severity: medium
  rule: FQ01, FQ07
  path: apps/web/src/test/warehouse/item-stock/import/use.import.test.tsx:55-62
  evidence: `useActionItemStockImport` (apps/web/src/features/warehouse/item-stock/import/use.import.ts:30-52) exposes three mutations (`preview`, `execute`, `template`), and `import-page.test.tsx:26-34` mocks the entire `use.import` module. In `use.import.test.tsx`, `preview` and `execute` are never invoked or asserted, `service.template` call arguments are never asserted at lines 102-109 (hardcoding `"fg"` in `use.import.ts:46` would still pass because only `downloadBlob` is checked at line 108), and lines 82-94 do not assert that `downloadBlob` is not called on template errors.
  fix: Add tests for `preview.mutateAsync({ file, request })` and `execute.mutateAsync(id)` asserting exact service calls (`expect(vi.mocked(service.preview).mock.calls).toEqual([[type, file, request]])` and `expect(vi.mocked(service.execute).mock.calls).toEqual([[type, id]])`), assert `expect(vi.mocked(service.template).mock.calls).toEqual([["rm"]])` in the template success test, and assert `expect(downloadBlob).not.toHaveBeenCalled()` on template failure.
- id: S2-F3
  severity: medium
  rule: FQ01, FD05, FQ07
  path: apps/web/src/test/warehouse/item-stock/import/use.import.test.tsx:64-80
  evidence: The `useItemStockImportStatus` test checks only terminal states (`DONE`, `FAILED`) for one `import_id`, asserting only `result.current.isSuccess` and `invalidate.mock.calls`. It does not test that `QUEUED` or `RUNNING` skips invalidation (removing `!(done || failed)` in `use.import.ts:70` would still pass), never asserts the returned `done` and `failed` flags (`use.import.ts:64-65,75`) or `service.getStatus` call arguments, and never tests switching to a second `import_id` to prove Plan T16 Verification ("invalidated once per `import_id` after `DONE` or `FAILED`").
  fix: Assert `result.current.done`, `result.current.failed`, and `expect(vi.mocked(service.getStatus).mock.calls).toEqual([["fg", id]])` for `DONE`/`FAILED`; add a test that `QUEUED` and `RUNNING` return `done: false, failed: false` with zero `invalidateQueries` calls; and rerender the mounted hook with a second `import_id` to verify `[ITEM_STOCK_QUERY_ROOT]` is invalidated once per distinct `import_id`.
- id: S2-F4
  severity: low
  rule: FD04, FQ01
  path: apps/web/src/test/warehouse/item-stock/import/import-search.test.ts:4-8
  evidence: Line 7 asserts `expect(validateItemStockImportSearch({ import_id: "bad" })).toEqual({ import_id: undefined })`. Because Vitest `toEqual` ignores object keys whose value is `undefined`, returning `{}` instead of `{ import_id: undefined }` would still pass, leaving the FD04 / L324 parent-route raw search override unguarded; empty input `{}` is also untested.
  fix: Use `toStrictEqual({ import_id: undefined })` (or assert `Object.hasOwn(result, "import_id")`) for both `{ import_id: "bad" }` and `{}`.

Coverage: Checked all 5 slice files in full at HEAD (3039f9b31) and /tmp/item-stock-s7d/code-fe-r1/s2.diff: apps/web/src/features/warehouse/item-stock/import/import-search.ts, apps/web/src/features/warehouse/item-stock/import/use.import-search.ts, apps/web/src/test/warehouse/item-stock/import/import-search.test.ts, apps/web/src/test/warehouse/item-stock/import/use.import-search.test.tsx, and apps/web/src/test/warehouse/item-stock/import/use.import.test.tsx. Cross-checked against use.import.ts, import.service.ts, import.queries.ts, import-view.ts, item-stock-import-page.tsx, fg/import.tsx, rm/import.tsx, routeTree.gen.ts, import-route.test.ts, import-page.test.tsx, packages/shared/src/warehouse/item-stock/import/import.schema.ts, docs/plans/2026-12-02-item-stock-opening-import.md (T16-T22, N4-N7), docs/modules/warehouse/item-stock/{README,ui,api}.md, AGENTS.md, frontend-dev-flow/references/rules.md, frontend-code-review/SKILL.md, frontend-security-review/SKILL.md, frontend-testing/SKILL.md, and verify-greps.ts.
Limitations: Read-only review per task instructions; did not execute Vitest, typecheck, convention/arch gates, or verify-greps, and node_modules is not present in this worktree for inspecting installed TanStack Router source directly.

## Slice 3

Verdict: REVISE
Summary: Reviewed all five files of FE slice 3 at 3039f9b31 against the frontend rule catalog, DESIGN.md Screen Patterns, the S7d plan, and the item-stock module docs. Wordings, fixed-width layout, hidden file picker, error-hiding for 5xx/unknown faults, and layer/token rules match the spec, but two medium findings and three low findings need fixes: a false empty state when the Warehouse lookup fails, missing behavioral tests for the Warehouse-selection-to-upload and busy flows, an inline props type in ImportSteps, untested error-code branches in import-view.test.ts, and an inline location DTO type.

Findings:
- id: S3-F1
  severity: medium
  rule: DS-G06, FU04
  path: apps/web/src/features/warehouse/item-stock/import/components/import-upload-section.tsx:36
  evidence: `const noLocation = !locationsLoading && locations.length === 0;` sets placeholder `"Belum ada gudang untuk stok"` (line 53) whenever `locations` is empty and not loading. When `useItemStockLocations` fails in `ItemStockImportPage` (`item-stock-import-page.tsx:137-152`), it passes `locations={[]}` and `locationsLoading={false}`, so the page shows both the load-failed alert `"Daftar gudang tidak dapat dimuat"` and the empty-state text `"Belum ada gudang untuk stok"`, conflating load failure with "no Warehouse exists".
  fix: Add `locationsError?: boolean` to `Props` (lines 12-19) and pass `locationsError={locations.isError}` from `ItemStockImportPage`. Compute `const noLocation = !locationsLoading && !locationsError && locations.length === 0;`, keep placeholder `"Pilih Gudang"` during an error, and disable `SelectForm` and `"Pilih File"` when `locationsError` is true. Add a unit test in `import-upload-section.test.tsx` for `locationsError: true`.
- id: S3-F2
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/item-stock/import/import-upload-section.test.tsx:66-69
  evidence: `"keeps file selection disabled until a Warehouse is selected"` only checks that `"Pilih File"` starts disabled. No test in `import-upload-section.test.tsx` (nor `import-page.test.tsx:55-58`, which fires `change` directly on the hidden `<input>` with no Warehouse selected) ever selects a Warehouse, verifies `"Pilih File"` becomes enabled, clicks it, or checks that picking a file invokes `onFile(file, "a")` and resets `input.value`. Likewise, `pending: true` (`"Memproses file..."` and disabled controls at `import-upload-section.tsx:57,60,64,86`) is not tested anywhere in `apps/web/src/test/`. Hardcoding `disabled={true}` on `"Pilih File"` or breaking `openFilePicker` would leave all tests green.
  fix: Expand `import-upload-section.test.tsx` to (1) pick `"Gudang A"`, verify `"Pilih File"` becomes enabled, click it and select a CSV file, and assert `onFile` is called with `(file, "a")` (and can fire again for the same file), and (2) render with `pending: true` and assert `"Memproses file..."` renders while the combobox, `"Unduh Template"`, and `"Pilih File"` are disabled.
- id: S3-F3
  severity: low
  rule: FT06
  path: apps/web/src/features/warehouse/item-stock/import/components/import-steps.tsx:6
  evidence: `export function ImportSteps({ current = 1 }: { current?: number })` declares an inline props type. FT06 requires typing component props with a named `Props` type or interface in the component file.
  fix: Define `interface Props { current?: number; }` above `ImportSteps` and type the parameter as `{ current = 1 }: Props`.
- id: S3-F4
  severity: low
  rule: FQ01
  path: apps/web/src/test/warehouse/item-stock/import/import-view.test.ts:29-37
  evidence: `importUploadErrorMessage` in `import-view.ts:33` maps `IMPORT_FILE_INVALID` to `FILE_INVALID_MESSAGE`, while `IMPORT_FILE_EMPTY` must pass through the server message verbatim (`api.md:211-212`, `ui.md:445,447`). Neither case is covered in `import-view.test.ts`, so `test:logic` does not guard that branch (only `import-page.test.tsx:166-170` exercises `IMPORT_FILE_INVALID`).
  fix: Add assertions in `import-view.test.ts` for `new ApiClientError(400, "Format CSV tidak valid", { code: "IMPORT_FILE_INVALID" })` returning `FILE_INVALID_MESSAGE`, and `new ApiClientError(400, "File kosong atau hanya berisi header", { code: "IMPORT_FILE_EMPTY" })` returning `"File kosong atau hanya berisi header"`.
- id: S3-F5
  severity: low
  rule: FT02
  path: apps/web/src/features/warehouse/item-stock/import/components/import-upload-section.tsx:13
  evidence: `locations: { slug: string; name: string }[];` repeats the wire element shape of `GET /warehouse/item-stock/{fg,rm}/locations` inline instead of deriving it from `@erp/shared/warehouse/item-stock/stock/stock.schema` (`ResponseItemStockLocationsDTO["locations"]`, as sibling `stock-filter-dialog.tsx:9,16` does).
  fix: Import `type { ResponseItemStockLocationsDTO }` from `@erp/shared/warehouse/item-stock/stock/stock.schema` and type the prop as `locations: ResponseItemStockLocationsDTO["locations"];`.

Coverage: Read in full at HEAD 3039f9b31 and diff `/tmp/item-stock-s7d/code-fe-r1/s3.diff`: `apps/web/src/features/warehouse/item-stock/import/import-view.ts`, `apps/web/src/test/warehouse/item-stock/import/import-view.test.ts`, `apps/web/src/features/warehouse/item-stock/import/components/import-upload-section.tsx`, `apps/web/src/test/warehouse/item-stock/import/import-upload-section.test.tsx`, `apps/web/src/features/warehouse/item-stock/import/components/import-steps.tsx`. Cross-checked against `packages/shared/src/warehouse/item-stock/import/import.schema.ts`, `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts`, `docs/plans/2026-12-02-item-stock-opening-import.md` (T16-T22, N4-N7), `docs/modules/warehouse/item-stock/{README,ui,api,flow}.md`, `docs/DESIGN.md` (Screen Patterns DS-F05, DS-G, DS-B, DS-M, DS-W, DS-N), `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-security-review/SKILL.md`, `.agents/skills/frontend-verify/scripts/verify-greps.ts`, `apps/web/src/components/ui/{stepper,form/select,form/main}.tsx`, `apps/web/src/lib/api.ts`, `apps/web/src/features/warehouse/item-stock/import/{use.import.ts,import.service.ts,import.queries.ts,components/item-stock-import-page.tsx}`, and `apps/web/src/test/warehouse/item-stock/import/import-page.test.tsx`.
Limitations: Per read-only review instructions, no tests, typecheck, convention scripts, or browser visual checks were executed. Browser layout at 390 px and 1280 px (FQ06) and backend route parity remain outside this static slice review.

## Slice 4

Verdict: REVISE
Summary: Reviewed slice 4 (`item-stock-import-page.tsx`, `import-load-failed-alert.tsx`, `import-page.test.tsx`) at `3039f9b31`. `import-load-failed-alert.tsx` is clean, but `item-stock-import-page.tsx` has three medium issues (broken `Alert` grid placement for retry buttons and missing `warning` variant, a step-state corruption race around `"Unggah file lain"` and `executeState`, and a redundant `GET /preview/:import_id` refetch after `POST /preview`), and `import-page.test.tsx` misses key error and reset paths.

Findings:
- id: S4-F1
  severity: medium
  rule: FU01, FU10, DS-M07, DS-C08
  path: apps/web/src/features/warehouse/item-stock/import/components/item-stock-import-page.tsx:116-128,160-163
  evidence: `Alert` (`apps/web/src/components/ui/alert.tsx:7,54`) uses `grid grid-cols-[0_1fr]`, where only `AlertTitle` and `AlertDescription` have `col-start-2`. At lines 116-117, 123-128, and 160-163, `<Button variant="outline" onClick={...}>Coba Lagi</Button>` is rendered as a direct child of `<Alert>` outside `<AlertDescription>` (and omits `type="button"` and `size="sm"`), so CSS grid places the button into the `0px` first column instead of column 2 (unlike `import-load-failed-alert.tsx:15-20`). In addition, the uncertain-outcome status poll alert at lines 123-128 uses default `<Alert>` (neutral `bg-card`) instead of `<Alert variant="warning">` required for an uncertain/warning strip (DS-M07, DS-C08).
  fix: Place each retry `<Button type="button" variant="outline" size="sm" className="shrink-0">` inside `<AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">` (matching `ImportLoadFailedAlert`), and set `variant="warning"` on the uncertain status-poll `<Alert>` at line 123.
- id: S4-F2
  severity: medium
  rule: FU04, DS-F05
  path: apps/web/src/features/warehouse/item-stock/import/components/item-stock-import-page.tsx:62-63,108-110,145,171-175
  evidence: `"Unggah file lain"` at lines 171-175 is not disabled while `execute.isPending` is true, and `executeState` at lines 62-63 is not scoped to the current URL `importId`. If a user clicks `"Unggah file lain"` while `execute.mutateAsync(importId)` is in-flight (or navigates to the import URL without `import_id` after starting), `importId` becomes `""` while `executeState` remains non-null (or resolves afterwards), causing Step 1 (`{!importId && <ImportUploadSection .../>}` at line 145) and Step 3/4 (`{executeState && ...}` at lines 111-136) to render simultaneously. Lines 108 and 110 also check `statusQuery.done`/`statusQuery.failed` without gating on `executeState`, unlike lines 131 and 134.
  fix: Disable `"Unggah file lain"` with `disabled={execute.isPending}`. Derive `const activeExecute = executeState && executeState.import_id === importId ? executeState : null;`, pass `activeExecute?.import_id ?? ""` to `useItemStockImportStatus`, and gate lines 108, 110, 111-136, and 153-175 on `activeExecute` (with `statusDone` and `statusFailed` gated by `Boolean(activeExecute && ...)`).
- id: S4-F3
  severity: medium
  rule: FD05, FD06
  path: apps/web/src/features/warehouse/item-stock/import/components/item-stock-import-page.tsx:60-61,74-75
  evidence: At lines 74-75, `const result = await preview.mutateAsync(...)` receives the full `ResponseItemStockImportPreviewDTO` (up to 10,000 rows), discards all rows, and writes only `result.import_id` to the URL. Because neither `ItemStockImportPage` nor `useActionItemStockImport` (`use.import.ts:33-39`) retains `result` or seeds the query cache, `useItemStockImportPreview(type, importId)` at line 61 immediately fires a redundant `GET /warehouse/item-stock/{type}/import/preview/{import_id}` for the same payload, flashing `<Skeleton aria-label="Memuat pratinjau" />`, doubling bandwidth, and turning a succeeded upload into an error if that immediate GET hits 429 or fails. This contradicts `ui.md:374` ("the preview of one `import_id` does not change, so no refetch is needed; the reload reads it again from Redis") and the reference `apps/web/src/features/item/import/components/item-import-page.tsx:25-28`.
  fix: Keep the uploaded preview in state keyed by `import_id` (cleared on new upload and `"Unggah file lain"`), pass `uploaded?.import_id === importId ? "" : importId` to `useItemStockImportPreview`, and read `uploaded?.import_id === importId ? uploaded : previewQuery.data` so `GET /preview/:import_id` runs only on reload.
- id: S4-F4
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/item-stock/import/import-page.test.tsx:60-260
  evidence: Several behavior-risk UI paths implemented in `item-stock-import-page.tsx` and specified in `ui.md` States/Messages and plan T19/T20 have zero test coverage in `import-page.test.tsx` (or any other test under `src/test/warehouse/item-stock/import/`): (1) all three `previewQuery.isError` branches at lines 156-167 (`404` `"Pratinjau tidak ditemukan. Unggah file lagi."`, `429` rate-limit alert with `"Coba Lagi"` calling `previewQuery.refetch`, and `500`/network `ImportLoadFailedAlert` `"Pratinjau tidak dapat dimuat"` with retry); (2) clicking `"Unggah file lain"` at lines 171-175 (clears `message` and calls `setImportId(undefined)`); (3) execute `429` toast (`errorAtom`) and execute `500`/unknown fallback (`"Import gagal dijalankan. Coba lagi."`) at lines 90-91, 98-99; and (4) the step 3 loading skeleton (`"Memuat status impor"`, lines 111-113). In addition, the test at lines 234-245 (`"executes the preview once and advances to step three"`) only asserts `"Jalankan Import"` disappears without verifying `useItemStockImportStatus` receives `NEW_IMPORT_ID` or that `ImportProgressSection` renders.
  fix: Add RTL tests in `import-page.test.tsx` for `previewQuery.isError` (404, 429 + refetch, 500/network + refetch), `"Unggah file lain"` clearing the alert and URL `import_id`, execute 429 toast and 500 fallback alert, step 3 loading skeleton, and step 3 `ImportProgressSection` rendering with `useItemStockImportStatus` called with `NEW_IMPORT_ID`.
- id: S4-F5
  severity: low
  rule: FU03
  path: apps/web/src/features/warehouse/item-stock/import/components/item-stock-import-page.tsx:52,116-117,135,158,169,172
  evidence: Readability and layout polish issues in `item-stock-import-page.tsx`: (1) stale JSDoc at line 52 still says `"This part holds the header and step 1."` after T20 wired steps 2-4; (2) lines 135 (126 chars), 158 (128 chars), and 169 (123 chars) exceed 120 characters; (3) lines 116-117 and 158 pack multiple JSX elements onto single lines, and line 172 puts two statements on one line (`onClick={() => { setMessage(null); setImportId(undefined); }}`); (4) the `"Unggah file lain"` `<Button>` at line 172 is a direct child of `<section className="flex w-full flex-col gap-5">` without `self-start`, stretching full width across the page (unlike `BackLink` at line 36).
  fix: Update the JSDoc at line 52 to describe all four wizard steps, wrap lines 116-117, 135, 158, and 169 under 120 characters, extract a small `resetPreview` handler for line 172, and add `className="self-start"` to the `"Unggah file lain"` `<Button>`.
- id: S4-F6
  severity: low
  rule: -
  path: apps/web/src/test/warehouse/item-stock/import/import-page.test.tsx:198-199
  evidence: `const NEW_IMPORT_ID` and `const COUNTS` are declared at lines 198-199, 130 lines below their first references at lines 68, 84, 87, 97, 100, 139, and 152 (avoiding a TDZ error only because the references are inside test callbacks).
  fix: Move `NEW_IMPORT_ID` and `COUNTS` up beside `LOCATIONS_OK` and `UPLOAD_FAILED` around line 43.

Coverage: Checked in full at HEAD `3039f9b31`: `apps/web/src/features/warehouse/item-stock/import/components/item-stock-import-page.tsx` (lines 1-178), `apps/web/src/features/warehouse/item-stock/import/components/import-load-failed-alert.tsx` (lines 1-23), `apps/web/src/test/warehouse/item-stock/import/import-page.test.tsx` (lines 1-260), and `/tmp/item-stock-s7d/code-fe-r1/s4.diff`. Cross-checked against `docs/plans/2026-12-02-item-stock-opening-import.md` (T16-T22, N4-N7), `docs/modules/warehouse/item-stock/{README,ui,api,flow}.md` (S7d sections), `packages/shared/src/warehouse/item-stock/import/import.schema.ts`, `docs/DESIGN.md` (Screen Patterns), `.agents/skills/frontend-dev-flow/references/rules.md`, `frontend-code-review`, `frontend-security-review`, `verify-greps.ts`, sibling import components/hooks/tests, `components/ui/{alert,button}.tsx`, `lib/query.ts`, and `features/item/import/components/item-import-page.tsx`.
Limitations: Did not run tests, typecheck, or convention/grep gates (read-only code review per instructions); backend routes do not exist in this FE worktree; visual browser verification is pending user approval (FQ06).

## Slice 5

Verdict: REVISE
Summary: Slice 5 (preview table, preview columns, progress section, and their two UI tests) has 1 high, 7 medium, and 2 low findings. The highest-severity issue is that ImportProgressSection renders the raw English API enum status.state directly instead of Indonesian labels from import.labels.ts (FU07, FU08, DS-T03). Other key issues include stacked Alert strips on all-empty previews, numeric column alignment/tabular-nums and hideable identifier column violations (DS-G02, DS-G03, DS-T02), inline Props type (FT06), and weak/missing UI test coverage.

Findings:
- id: S5-F1
  severity: high
  rule: FU07, FU08, DS-T03
  path: apps/web/src/features/warehouse/item-stock/import/components/import-progress-section.tsx:10
  evidence: `<p>{status.state}</p>` renders raw screaming-case English API enum values (`"QUEUED"`, `"RUNNING"`, `"DONE"`, `"FAILED"`) directly to Indonesian users, and `apps/web/src/test/warehouse/item-stock/import/import-progress-section.test.tsx:9` asserts `screen.getByText('RUNNING')`. FU07 requires mapping enum values in `<feature>.labels.ts` typed `Record<XEnumDTO, ...>`, and FU08 / DS-T03 require Indonesian UI text.
  fix: Create `apps/web/src/features/warehouse/item-stock/import/import.labels.ts` exporting `ITEM_STOCK_IMPORT_STATE_LABEL: Record<ResponseItemStockImportStatusDTO["state"], string>` (e.g. `QUEUED: "Menunggu"`, `RUNNING: "Berjalan"`, `DONE: "Selesai"`, `FAILED: "Gagal"`), render `ITEM_STOCK_IMPORT_STATE_LABEL[status.state]` in `ImportProgressSection`, and update `import-progress-section.test.tsx` to assert the Indonesian labels.
- id: S5-F2
  severity: medium
  rule: DS-G06, DS-M01, FU10
  path: apps/web/src/features/warehouse/item-stock/import/components/import-preview-section.tsx:22-23
  evidence: Line 22 renders `<Alert>Semua baris kosong. Isi kolom QTY lalu unggah lagi.</Alert>` when `allEmpty` is true, and line 23 independently renders `<Alert>Tidak ada baris yang valid. Perbaiki file lalu unggah lagi.</Alert>` whenever `counts.valid === 0`. Because `allEmpty` implies `counts.valid === 0`, every all-empty file stacks two `Alert` strips in one section, violating `actions-and-messages.md:87` ("Show one strip per page or section. Do not stack strips.") and DS-G06 (`ui.md:414` defines two distinct empty cases). `apps/web/src/test/warehouse/item-stock/import/import-preview-section.test.tsx:33-39` asserts both stacked alerts on the `allEmpty` fixture and never tests the separate `counts.valid === 0 && !allEmpty` (error-only) case.
  fix: Make the two alerts mutually exclusive (`allEmpty ? <Alert>...</Alert> : counts.valid === 0 && <Alert>...</Alert>`). Split the test into two cases: all-empty QTY rows show only the all-empty alert, and non-empty rows with `counts.valid === 0` show only the no-valid-rows alert, with "Jalankan Import" disabled in both.
- id: S5-F3
  severity: medium
  rule: DS-G03, DS-T02, FU10
  path: apps/web/src/features/warehouse/item-stock/import/components/import-preview-columns.tsx:10,13-15
  evidence: Numeric columns `row_number` ("Baris") and `qty` ("Jumlah") set `getCellClassName: () => "text-right"` without `tabular-nums` (violating DS-T02) and use plain string headers `"Baris"` and `"Jumlah"`. In `DataTableGrid` (`apps/web/src/components/ui/table/data-table-grid.tsx:217, 239`), string headers render left-aligned inside `flex flex-1 items-center gap-1` while their cells align right, violating DS-G03 ("A header aligns like its cells").
  fix: Use `getCellClassName: () => "text-right tabular-nums"` on both numeric columns and provide right-aligned header renderers (e.g. `() => <span className="ml-auto text-right">Baris</span>` and `Jumlah`, keeping `meta.label` per FU09, matching `apps/web/src/features/item/import/components/import-preview-section.tsx:7-9`).
- id: S5-F4
  severity: medium
  rule: DS-G02, FU10
  path: apps/web/src/features/warehouse/item-stock/import/components/import-preview-columns.tsx:10-11
  evidence: `DataTable` renders `ColumnSettings` whenever `renderToolbar` is omitted (`apps/web/src/components/ui/table/data.tsx:379-382`), so users can open "Kolom" and uncheck any column without `enableHiding: false`. Neither `sku` (the bold identifier) nor `row_number` sets `enableHiding: false`, violating DS-G02 ("The user cannot hide it"; compare `stock-columns.tsx:74`).
  fix: Add `enableHiding: false` to the `sku` column (and `row_number` if the file row number must also remain visible).
- id: S5-F5
  severity: medium
  rule: FU07
  path: apps/web/src/features/warehouse/item-stock/import/components/import-preview-columns.tsx:7
  evidence: `const labels = { VALID: "Valid", SKIPPED: "Dilewati", ERROR: "Error" } as const;` is defined inline in the columns file with `as const` instead of in `import.labels.ts` typed `Record<ResponseItemStockImportPreviewRowDTO["result"], string>` as required by FU07.
  fix: Move the preview result label map to `apps/web/src/features/warehouse/item-stock/import/import.labels.ts` typed `Record<ResponseItemStockImportPreviewRowDTO["result"], string>` and import it in `import-preview-columns.tsx`.
- id: S5-F6
  severity: medium
  rule: FT06
  path: apps/web/src/features/warehouse/item-stock/import/components/import-progress-section.tsx:5
  evidence: `export function ImportProgressSection({ status }: { status: ResponseItemStockImportStatusDTO })` uses an inline anonymous props type instead of a named `Props` type or interface in the component file, violating FT06.
  fix: Declare `interface Props { status: ResponseItemStockImportStatusDTO; }` in `import-progress-section.tsx` and type the component parameter as `({ status }: Props)`.
- id: S5-F7
  severity: medium
  rule: FQ02, FU04
  path: apps/web/src/test/warehouse/item-stock/import/import-preview-section.test.tsx:41-56
  evidence: (1) Line 52 only asserts `expect(container.querySelectorAll("tbody tr").length).toBeLessThan(10000)`, which passes even if 0 rows render. (2) Lines 53-55 restore `HTMLElement.prototype` spies after `expect(...)` without `try/finally`, so a failed assertion leaks patched prototype methods/getters to subsequent tests. (3) The `pending={true}` busy state ("Menjalankan..." and disabled submit button, FU04 / FQ02) is not tested.
  fix: Wrap the virtualization render/assertions in `try { ... } finally { size.mockRestore(); height.mockRestore(); width.mockRestore(); }`, assert both a lower bound (`toBeGreaterThan(0)` and `screen.getByText("SKU-0")`) and `< 10000`, and add a test for `pending={true}`.
- id: S5-F8
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/item-stock/import/import-progress-section.test.tsx:6-11
  evidence: The single test passes a non-UUID `import_id: 'id'` without parsing through `ResponseItemStockImportStatusSchema`, only covers `RUNNING`, and never asserts the `progressbar` (`aria-label="Progres import"`, `aria-valuenow="20"`) or the counts breakdown line (`"2 diposting, 0 dilewati, 0 gagal."`).
  fix: Build test status objects through `ResponseItemStockImportStatusSchema.parse(...)`, cover both `QUEUED` and `RUNNING` (asserting the localized Indonesian labels from S5-F1), and assert the progressbar role/value and posted/skipped/failed count text.
- id: S5-F9
  severity: low
  rule: DS-B02
  path: apps/web/src/features/warehouse/item-stock/import/components/import-preview-section.tsx:19,28-30
  evidence: `<Button>` ("Jalankan Import") is a direct child of `<section className="grid gap-3 ...">`, whose default `justify-items: stretch` stretches the primary button across the full container width at desktop widths (1280 px). In addition, `import-progress-section.tsx:8` uses `<h2 className="font-semibold">` without `text-sm`, inconsistent with `import-preview-section.tsx:20` (`text-sm font-semibold`).
  fix: Wrap the primary button in a footer wrapper (e.g. `<div className="flex justify-start">` or `className="justify-self-start"`) so it keeps natural button width, and align `import-progress-section.tsx:8` to `text-sm font-semibold text-foreground` with `tabular-nums` on the counters.
- id: S5-F10
  severity: low
  rule: -
  path: apps/web/src/features/warehouse/item-stock/import/components/import-preview-section.tsx:1,22,23
  evidence: Five lines across the slice exceed 120 characters: `import-preview-section.tsx` line 1 (149 chars), line 22 (123 chars), line 23 (141 chars), and `import-preview-columns.tsx` line 11 (121 chars), line 16 (121 chars).
  fix: Wrap the long type import, Alert JSX blocks, and column object definitions across multiple lines within ~100-120 characters.

Coverage: Checked HEAD SHA (3039f9b31), `/tmp/item-stock-s7d/code-fe-r1/s5.diff`, and read in full all five slice files (`import-preview-section.tsx`, `import-preview-columns.tsx`, `import-preview-section.test.tsx`, `import-progress-section.tsx`, `import-progress-section.test.tsx`) against `AGENTS.md`, `frontend-dev-flow/references/rules.md`, `frontend-code-review/SKILL.md`, `frontend-security-review/SKILL.md`, `docs/DESIGN.md`, `frontend-design` references (`floorplans.md`, `actions-and-messages.md`, `list-and-table.md`, `ux-writing.md`), `docs/plans/2026-12-02-item-stock-opening-import.md` (T16-T22, N4-N7), `docs/modules/warehouse/item-stock/{README,ui,api,flow}.md`, `packages/shared/src/warehouse/item-stock/import/import.schema.ts`, and supporting UI/test files (`DataTable`, `DataTableGrid`, `Progress`, `Alert`, `item-stock-import-page.tsx`, `import-page.test.tsx`, `src/test/setup.ts`, `docs/reviews/2026-12-02-item-stock-opening-import-fe-security.md`).
Limitations: Did not run tests, typecheck, convention/arch gates, or verify-greps (read-only code review per instructions); visual rendering at 390 px and 1280 px was not inspected in a browser (pending user approval per FQ06).

## Slice 6

Verdict: REVISE
Summary: Reviewed all five files of FE slice 6 at HEAD 3039f9b31. Found 1 high issue (raw English enum `SKIPPED`/`FAILED` rendered to users in `ImportResultSection`), 4 medium issues (unvirtualized 10,000-row result list, cross-feature `../../` imports creating a `stock` <-> `import` folder cycle, inline anonymous prop types violating FT06, and missed Plan T20 test cases including AC70 retry and `backLink`), and 1 low readability/state-guard issue. Permission gating on `StockDaftar` and `StockRingkasan` matches `ui.md` and `ListReportToolbar` visibility rules.

Findings:
- id: S6-F1
  severity: high
  rule: FU07, FU08, DS-T03
  path: apps/web/src/features/warehouse/item-stock/import/components/import-result-section.tsx:25
  evidence: Line 25 renders `<span>Baris {row.row_number} · {row.sku} · {row.result}</span>`, where `row.result` is the wire enum `"SKIPPED" | "FAILED"` (`ITEM_STOCK_IMPORT_STATUS_ROW_RESULT` in `packages/shared/src/warehouse/item-stock/import/import.schema.ts:15`). No `import.labels.ts` exists in `features/warehouse/item-stock/import/`, so users see raw English enum keys (`SKIPPED`, `FAILED`) instead of mapped Indonesian labels.
  fix: Add `apps/web/src/features/warehouse/item-stock/import/import.labels.ts` exporting `IMPORT_STATUS_ROW_RESULT_LABELS: Record<ResponseItemStockImportStatusRowDTO["result"], string> = { SKIPPED: "Dilewati", FAILED: "Gagal" }`, and render `IMPORT_STATUS_ROW_RESULT_LABELS[row.result]` in `import-result-section.tsx:25`.

- id: S6-F2
  severity: medium
  rule: FU01
  path: apps/web/src/features/warehouse/item-stock/import/components/import-result-section.tsx:23-28
  evidence: `status.rows.map((row) => ...)` renders every status row directly as DOM nodes without virtualization. `ResponseItemStockImportStatusSchema` (`import.schema.ts:129`) caps `rows` at `ITEM_STOCK_IMPORT_MAX_ROWS` (10,000), and AC86 specifically expects every row to fail when the Warehouse is trashed before execute; rendering 10,000 rows directly violates FU01 ("Long lists use `@tanstack/react-virtual`") and risks freezing the browser tab.
  fix: When `status.rows.length > 0`, render the rows with `DataTable` (`virtualize` enabled, matching `import-preview-section.tsx`) or a `@tanstack/react-virtual` virtualized list inside a bounded scroll container.

- id: S6-F3
  severity: medium
  rule: FA05, FA03
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-daftar.tsx:9
  evidence: Both `stock-daftar.tsx:9` and `stock-ringkasan.tsx:10` use `import { ImportEntryLink } from "../../import/components/import-entry-link";`. This uses a `../../` relative import across feature folders (violating FA05) and introduces a bidirectional sub-feature dependency cycle (`stock/` -> `import/` here, while `import/use.import.ts:12` and `import/components/item-stock-import-page.tsx:12-13` import from `stock/`, violating FA03 "Keep feature dependencies acyclic").
  fix: Replace the `../../` imports in `stock-daftar.tsx:9` and `stock-ringkasan.tsx:10` with the `@/` alias (`@/features/warehouse/item-stock/import/components/import-entry-link`) to satisfy FA05, or move the small entry link helper into `stock/` (or a shared parent helper under `warehouse/item-stock/` if plan ownership allows) so `stock/` has no dependency on `import/` and the sub-feature graph stays strictly acyclic.

- id: S6-F4
  severity: medium
  rule: FT06
  path: apps/web/src/features/warehouse/item-stock/import/components/import-result-section.tsx:6
  evidence: `import-result-section.tsx:6` (`export function ImportResultSection({ status, backLink }: { status: ResponseItemStockImportStatusDTO; backLink?: ReactNode })`) and `import-entry-link.tsx:10` (`export function ImportEntryLink({ type }: { type: ItemStockType })`) both use inline anonymous object types instead of a named `Props` type or interface in the component file. `import-result-section.tsx:6` is also 127 characters long.
  fix: Define named `interface Props` (or `ImportResultSectionProps` / `ImportEntryLinkProps`) in both files and reference them in the component parameter types.

- id: S6-F5
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/item-stock/import/import-result-section.test.tsx:8-38
  evidence: Plan T20 Verification requires testing the retry result of AC70 (`501 diposting, 0 dilewati, 0 gagal.`) as one sentence and the "Kembali ke Daftar" link (`backLink`), but `501` appears nowhere in `apps/web/src/test/warehouse/item-stock/import/` and none of the three tests passes `backLink` to `ImportResultSection`. In addition, the tests never assert the rendered row result label (allowing raw `SKIPPED`/`FAILED` to pass), never assert `"Alasan pergerakan: Impor saldo awal"`, and lack negative assertions (e.g., that the failed-row note is absent when `failed === 0` and `"Saldo awal selesai..."` is absent when `state === "FAILED"`).
  fix: Add test cases and assertions in `import-result-section.test.tsx` covering: (1) AC70 retry counts (`501 diposting, 0 dilewati, 0 gagal.`, 0 rows) with no failed-row note, (2) passing `backLink` and asserting it renders inside the `FAILED` alert while the completion sentence is absent, (3) Indonesian row result labels (`Dilewati`, `Gagal`) and `"Alasan pergerakan: Impor saldo awal"`, and (4) using a realistic BR43 skip message for `SKIPPED` rows (not the AC86 `FAILED` message `'Item ada di Sampah.'`).

- id: S6-F6
  severity: low
  rule: -
  path: apps/web/src/features/warehouse/item-stock/import/components/import-result-section.tsx:11
  evidence: Lines 11 (`<Alert variant="destructive"><AlertTitle>Import gagal</AlertTitle>`) and 16 (`</AlertDescription></Alert>`) pack multiple JSX tags on one line; line 18 uses `status.state !== "FAILED"` instead of `status.state === "DONE"` (inconsistent with line 20 and would render `"Saldo awal selesai..."` if `QUEUED`/`RUNNING` were ever passed). Minor formatting issues also appear in `import-result-section.test.tsx:9-11,17-19,28-29` (dense multi-property literals, single quotes vs repo double quotes) and `stock-ringkasan.tsx:63` (121-char comment).
  fix: Put `<Alert>`, `<AlertTitle>`, and `</AlertDescription>`/`</Alert>` on separate indented lines, guard line 18 with `status.state === "DONE"`, wrap the long comment in `stock-ringkasan.tsx:63`, and format `import-result-section.test.tsx` to match the repo style.

Coverage: Read `/tmp/item-stock-s7d/code-fe-r1/s6.diff` and all 5 slice files in full at HEAD `3039f9b31` (`import-result-section.tsx`, `import-result-section.test.tsx`, `import-entry-link.tsx`, `stock-daftar.tsx`, `stock-ringkasan.tsx`); cross-checked against `packages/shared/src/warehouse/item-stock/import/import.schema.ts`, `import-view.ts`, `item-stock-import-page.tsx`, `import-preview-section.tsx`, `import-preview-columns.tsx`, `import-search.ts`, `use.import.ts`, `stock-state.ts`, `list-report-toolbar.tsx`, `alert.tsx`, `stock-import-entry.test.tsx`, `import-page.test.tsx`, `docs/plans/2026-12-02-item-stock-opening-import.md` (T16-T22, N4-N7), `docs/modules/warehouse/item-stock/{README,ui,api}.md`, `docs/DESIGN.md`, `docs/reviews/2026-12-02-item-stock-opening-import-fe-security.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, and the `frontend-code-review`, `frontend-security-review`, `frontend-auth`, and `frontend-ui` checklists.
Limitations: Did not execute tests, typecheck, convention/arch gates, or verify-greps (forbidden by read-only review instructions); backend import routes are not present in this FE worktree (`check:parity --strict` and BE `requirePerm` verification await the BE merge); visual browser rendering at 390px and 1280px is pending user approval (FQ06).

## Slice 7

Verdict: APPROVED
Summary: Both import routes are thin, follow FA01/FD04/FS01, and match the documented write permission keys and UUID search contract. The route and entry test suites cover AC72, AC76, AC85, and FQ04 without mocking the units under test, with three low-severity test hygiene findings and no high or medium issues.

Findings:
- id: S7-F1
  severity: low
  rule: FS01
  path: apps/web/src/test/warehouse/item-stock/stock/stock-import-entry.test.tsx:199
  evidence: Line 199 grants the raw string `"warehouse:stock:read"` instead of using `PERMISSIONS.warehouse.stockRead`, even though `PERMISSIONS.warehouse` is already imported (line 17) and destructured (line 57).
  fix: Destructure `stockRead` from `PERMISSIONS.warehouse` on line 57 and replace `"warehouse:stock:read"` with `stockRead` on line 199.
- id: S7-F2
  severity: low
  rule: FD04
  path: apps/web/src/test/warehouse/item-stock/import/import-route.test.ts:115-117,141-154
  evidence: `validateSearchOf` only checks `.import_id` is `undefined` (which still passes if the key is omitted from the returned object), and `loadAt` over the real `routeTree` only loads a valid UUID (`${url}?import_id=${IMPORT_ID}`) or an empty query, never an invalid `import_id`. If `validateItemStockImportSearch` regressed to returning `{}`, TanStack Router would merge the parent route's raw `?import_id=abc` into `leaf.search` (L324) without failing these tests.
  fix: Assert `toStrictEqual({ import_id: undefined })` in the invalid `validateSearchOf` test and add a `loadAt(`${url}?import_id=abc`, [readKey, writeKey])` case verifying `leaf?.routeId === route.id` and `(leaf?.search as Record<string, unknown>).import_id === undefined`.
- id: S7-F3
  severity: low
  rule: -
  path: apps/web/src/test/warehouse/item-stock/stock/stock-import-entry.test.tsx:202-215
  evidence: Both negative tests for `KartuStokScreen` and `WarehouseItemStockTabSection` iterate `screen.queryAllByRole("button", { name: "Lainnya" })` without asserting that the screen or its `"Aksi Lainnya"` menu rendered. If either screen broke into a loading/error/empty-toolbar render, the loop would run zero times and both `.toBeNull()` checks would pass vacuously.
  fix: Assert that each screen renders its `"Lainnya"` toolbar menu via `openLainnya()` (or assert the screen heading/tab landmark and opened dialog) before checking that `"Import Saldo Awal"` and `"Kelola Data"` are absent.

Coverage: Read HEAD (3039f9b31) and /tmp/item-stock-s7d/code-fe-r1/s7.diff in full for all 4 slice files: apps/web/src/app/(application)/warehouse/item-stock/fg/import.tsx, apps/web/src/app/(application)/warehouse/item-stock/rm/import.tsx, apps/web/src/test/warehouse/item-stock/import/import-route.test.ts, and apps/web/src/test/warehouse/item-stock/stock/stock-import-entry.test.tsx. Cross-checked against AGENTS.md, .agents/skills/frontend-dev-flow/references/rules.md, frontend-code-review, frontend-security-review, frontend-route, docs/DESIGN.md, docs/plans/2026-12-02-item-stock-opening-import.md (T16-T22, N4-N7), docs/modules/warehouse/item-stock/{README,ui,api,flow}.md, packages/shared/src/warehouse/item-stock/import/import.schema.ts, docs/reviews/2026-12-02-item-stock-opening-import-fe-security.md, routeTree.gen.ts, sidebar.config.ts, and referenced components/helpers (import-search.ts, use.import-search.ts, item-stock-import-page.tsx, stock-daftar.tsx, stock-ringkasan.tsx, card-screen.tsx, tab-section.tsx, list-report-toolbar.tsx, require-permission.ts).
Limitations: Read-only CODE review; did not execute tests, typecheck, build, convention/arch gates, or verify-greps (disallowed by task). Backend import routes are not present in this FE worktree, so backend `requirePerm` parity awaits post-merge review. Browser visual checks are pending per known orchestrator decision (FQ06).

## Dispositions (orchestrator)

Every finding of every slice is ACCEPTED (high, medium, and low; the user wants lows fixed on the branch). Notes:
- S5-F1 and S6-F1 (high, raw enums): one `import.labels.ts` with typed `Record` maps for the status state, the preview row result, and the status row result (FU07).
- S1-F5 and S4-F3 (same defect): seed the preview query cache from the upload response; one fix.
- S6-F3: use the `@/` alias, and move `ImportEntryLink` to `features/warehouse/item-stock/stock/components/` so `stock/` no longer imports `import/` (acyclic). Scope note: one new file under `stock/components/`, same fe owner.
- S1-F2: the preview and status query keys carry the account scope, like the sibling item stock queries.
- No finding conflicts with an approved BR or AC.

Fix owner: fe track, claude:sonnet high (one fix dispatch). Next: CODE fe r2 (delta) with the same reviewer.
