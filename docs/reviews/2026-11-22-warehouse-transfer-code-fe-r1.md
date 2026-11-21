# CODE review r1 — warehouse-transfer, track fe

- Reviewed commit: `ea5440590` (`feature/warehouse-transfer-fe`, range `cf0fa53d3..ea5440590`, `apps/web` without `routeTree.gen.ts`)
- Builder: `codex:gpt-6-luna`. Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), 5 slices of at most 10 files.
- Round: 1 of 5. Verdict: REVISE in every slice.
- Dispositions: every finding accepted. The orchestrator checked S1-F1, S1-F6, S3-F3, S3-F5, and S3-F6 against the code at `ea5440590` and found each one as reported. No finding is rejected. S3-F9 is accepted as: keep the available stock as information, never block a draft save on it (BR11, A6).
- Fix: one dispatch to the fe owner with every finding; then a delta round.

## Slice s1

Verdict: REVISE
Summary: Slice s1 has clean service endpoint mapping and RBAC permission scoping, but requires revision for 2 high and 4 medium findings. The main issues are contract drift and missing DTO converter in `transfer-form.schema.ts`, cross-document `idempotency_key` reuse in `use.transfer.ts`, missing RM/FG stock cache invalidation after posting mutations, missing `30 s` `staleTime` on transfer lists, wrong `"Daftar Muat"` terminology and untyped enum labels in `transfer.labels.ts`, and missing `"transfer"` in `sidebar.config.ts` `BLOCKED_SUBMODULES`.

Findings:
- id: S1-F1
  severity: high
  rule: FT02, FD01, FF02
  path: apps/web/src/features/warehouse/transfer/transfer-form.schema.ts:4-15
  evidence: "`TransferFormSchema` overwrites every field of `RequestStockTransferSchema` with local Zod declarations (`z.enum([\"RM\", \"FG\"])`, `z.enum([\"GOOD\", \"REJECT\"])`, `z.object({ ... qty: z.number().positive(...) })`, `notes: z.string().max(500).optional()`) and exports no typed DTO converter. This causes four contract drifts against `packages/shared/src/warehouse/transfer/transfer.schema.ts` and `stock-condition.schema.ts`: (1) `notes` rejects 501–2000-char notes and skips `.trim()` whereas `StockNotesSchema` allows `max(2000)` with `.trim()`; (2) `items` omits `.max(100)` (`MAX_LINES`, A1); (3) `items[].qty` omits `RMStockQuantitySchema` (2-decimal-place and upper-bound checks, A2); (4) `validateStockTransferLines` is omitted, allowing duplicate `(item_slug, stock_condition)` lines to pass client validation."
  fix: "Compose `TransferFormSchema` from the shared primitives (`MovementEntityTypeEnumSchema`, `StockSlugSchema`, `StockNotesSchema`, `StockTransferLineInputSchema`, `.max(100)`), invoke `validateStockTransferLines(value, ctx)` inside `.superRefine`, and export a typed converter `toTransferRequest(values: TransferFormValues): Omit<RequestStockTransferDTO, \"idempotency_key\">`."

- id: S1-F2
  severity: high
  rule: FS10
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:85-107, 110-111, 131-144
  evidence: "`useTransferAction` fingerprints only `JSON.stringify(variables)` (line 94) while all 16 bound hooks (`useTransferEdit(slug)`, `useTransferSubmit(slug)`, `useTransferSend(slug)`, `useTransferApproveReceipt(slug, receipt)`, `useTransferApproveLoss(slug, id)`, etc.) capture `slug`, `receipt`, or `id` outside `variables`. Scenario: a submit on `/warehouse/transfer/trf-a` (`{ expected_version: 2 }`) times out after server commit (`onSuccess` does not clear `pending.current`); navigating to `/warehouse/transfer/trf-b` (also `version: 2`, keeping the detail component mounted) and submitting produces the identical fingerprint `'{\"expected_version\":2}'`, reusing `trf-a`'s `idempotency_key` on `trf-b` (triggering `409 IDEMPOTENCY_CONFLICT` or wrong replay). In addition, dialog-bound hooks (`useTransferRejectSend`, `useTransferCancel`, `useTransferResolveDifference`, `useTransferRejectReceipt`, `useTransferRejectLoss`) expose no `resetIdempotencyKey` or `open`-driven reset, so closing and reopening a dialog after a failure does not start a new key."
  fix: "Pass a target scope key (e.g. `[slug]`, `[slug, receipt]`, `[slug, id]`) into `useTransferAction` and include it in the fingerprint (or clear `pending.current` when target identity changes), and accept an optional `open?: boolean` or expose `resetIdempotencyKey` for dialog-bound mutations."

- id: S1-F3
  severity: medium
  rule: FD05
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:100-104, 136-143
  evidence: "`useTransferAction`'s `onSuccess` only invalidates `warehouseTransferKeys.all` (line 103). The five stock-posting mutations (`useTransferSend`, `useTransferReceive`, `useTransferApproveReceipt`, `useTransferConfirmReturn`, `useTransferApproveLoss`) move RM or FG stock (BR10, BR14, BR16, BR17), but never invalidate RM/FG stock or forecast caches. With `MakeQueryClient()` setting global `staleTime: 15 * 60 * 1000` (`apps/web/src/lib/query.ts:15`), navigating to Stok RM, Stok FG, or Forecast after posting shows pre-transfer balances for up to 15 minutes (compare `apps/web/src/features/qc/handover/use.handover.ts:142`)."
  fix: "In `onSuccess(data)` for `useTransferSend`, `useTransferReceive`, `useTransferApproveReceipt`, `useTransferConfirmReturn`, and `useTransferApproveLoss`, also call `invalidateAllRMStockCaches(queryClient)` when `data.entity_type === \"RM\"` and `invalidateAllFGStockCaches(queryClient)` when `data.entity_type === \"FG\"`."

- id: S1-F4
  severity: medium
  rule: FD04
  path: apps/web/src/features/warehouse/transfer/transfer.queries.ts:17-19
  evidence: "`transferQueries.list` sets no `staleTime`, so both `/warehouse/transfer` and the Detail Gudang section inherit the 15-minute global default (`apps/web/src/lib/query.ts:15`). `docs/modules/warehouse/transfer/ui.md:240-243` explicitly mandates `staleTime: 30 s` for both screens."
  fix: "Add `staleTime: 30_000` to `transferQueries.list`."

- id: S1-F5
  severity: medium
  rule: FU07, FU08
  path: apps/web/src/features/warehouse/transfer/transfer.labels.ts:6, 27, 29
  evidence: "(1) Lines 6 and 29 map `PACKING_LIST` to `\"Daftar Muat\"` in both `transferStatusLabels` and `transferPrintLabels`, contradicting `docs/modules/warehouse/transfer/README.md:430-431` (ASSUMPTION A11: canonical UI term `\"Packing List\"`) and `ui.md:148` (`Cetak menu: Packing List, Surat Jalan Transfer, Berita Acara Selisih`). (2) Line 27 declares `transferEntityLabels = { RM: \"Raw Material\", FG: \"Finish Good\" } as const` without typing it as `Record<ResponseStockTransferDTO[\"entity_type\"], string>` (or `Record<z.infer<typeof MovementEntityTypeEnumSchema>, string>`), violating FU07 exhaustiveness. (3) `StockTransferReceiptStatusDTO` (`PENDING_APPROVAL`, `ACCEPTED`, `REJECTED`) has no label map in `transfer.labels.ts`."
  fix: "Change `PACKING_LIST` labels to `\"Packing List\"` on lines 6 and 29, type `transferEntityLabels` against the shared entity-type enum (`Record<ResponseStockTransferDTO[\"entity_type\"], string>`), and add `transferReceiptStatusLabels: Record<StockTransferReceiptStatusDTO, string>`."

- id: S1-F6
  severity: medium
  rule: "-"
  path: apps/web/src/components/layout/sidebar.config.ts:111-118, 600-644
  evidence: "The `"Gudang"` group now has sibling entries `\"Daftar Gudang\"` (`url: \"/warehouse\"`, line 115) and `\"Transfer Stok\"` (`url: \"/warehouse/transfer\"`, line 116), but `\"transfer\"` is missing from `BLOCKED_SUBMODULES` (lines 600–644). Scenario: on `pathname = \"/warehouse/transfer\"` (or `/warehouse/transfer/new`, `/warehouse/transfer/:slug/*`), `isPathActive(pathname, \"/warehouse\")` extracts `segment = \"transfer\"` and returns `!BLOCKED_SUBMODULES.has(\"transfer\")` === `true`, marking both `\"Daftar Gudang\"` and `\"Transfer Stok\"` active simultaneously."
  fix: "Add `\"transfer\"` to `BLOCKED_SUBMODULES` with an explanatory comment (matching `\"fragrance\"`, `\"approvals\"`, and `\"deleted-drafts\"`)."

- id: S1-F7
  severity: low
  rule: "-"
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:45, 52-62
  evidence: "Line 45 calls `QueryStockTransferSchema.parse(useSearch({ from: TRANSFER_ROUTE_ID }))`, creating a new `search` object every render, and line 62 passes `[search]` as the sole `useMemo` dependency for `queryParams`. Memoization is defeated on every render."
  fix: "Use the already-validated `useSearch({ from: TRANSFER_ROUTE_ID })` directly without re-parsing, or list the primitive fields (`search.page`, `search.take`, etc.) in the `useMemo` dependency array."

- id: S1-F8
  severity: low
  rule: FD03, FF06
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:105; apps/web/src/features/warehouse/transfer/policy/use.policy.ts:23
  evidence: "`useTransferAction` and `useUpdateTransferPolicy` unconditionally call `setError(...)` in `onError` for every error status. When form mutations return `400`/`422` validation details (mapped onto fields per FF06) or `409` conflicts (rendered as inline Alerts, e.g. `STOCK_TRANSFER_POLICY_STALE`), users also receive a redundant global error toast."
  fix: "Skip the global `errorAtom` toast in form/policy mutation `onError` when errors are handled inline (e.g. `400`/`422`, or `409` on policy update), letting the caller map details with `handleApiFormError` and toast only unmapped/unexpected errors."

- id: S1-F9
  severity: low
  rule: FD10
  path: apps/web/src/features/warehouse/transfer/use.transfer.ts:109-144; apps/web/src/features/warehouse/transfer/policy/use.policy.ts:11
  evidence: "Mutation hooks are named `useTransferCreate`, `useTransferEdit`, `useTransferSend`, ..., and `useUpdateTransferPolicy` rather than the `useForm*` / `useAction*` prefixes stated in `rules.md` FD10 (they do satisfy machine rule F002 by not mixing `useQuery` and `useMutation`, and mirror `qc/handover/use.handover.ts`)."
  fix: "Optionally align names to `useForm*` / `useAction*` per FD10, or document the domain-verb naming convention consistently with `f002-mutation-hook-naming.ts`."

Coverage:
- apps/web/src/features/warehouse/transfer/transfer.service.ts
- apps/web/src/features/warehouse/transfer/transfer.queries.ts
- apps/web/src/features/warehouse/transfer/use.transfer.ts
- apps/web/src/features/warehouse/transfer/transfer.labels.ts
- apps/web/src/features/warehouse/transfer/transfer-form.schema.ts
- apps/web/src/features/warehouse/transfer/policy/policy.service.ts
- apps/web/src/features/warehouse/transfer/policy/policy.queries.ts
- apps/web/src/features/warehouse/transfer/policy/use.policy.ts
- apps/web/src/features/rbac/permission/permission-scopes.ts
- apps/web/src/components/layout/sidebar.config.ts
- Context and contract neighbors read: docs/modules/warehouse/transfer/{README,ui,api}.md, docs/plans/2026-11-21-warehouse-transfer.md (lines 1-150), packages/shared/src/warehouse/transfer/transfer.schema.ts, packages/shared/src/warehouse/transfer/policy/policy.schema.ts, packages/shared/src/inventory/stock-condition/stock-condition.schema.ts (lines 1-100), packages/shared/src/enums.ts, packages/shared/src/rbac/permissions.ts, apps/web/src/lib/api.ts, apps/web/src/lib/query.ts, apps/web/src/shared/hooks.ts, apps/web/src/shared/permissions.ts, apps/web/scripts/conventions/{index,f002-mutation-hook-naming,f005-no-schema-mirror,f006-no-unknown-return}.ts.

Limitations:
- Read-only review with no shell access: could not execute `bun run --cwd apps/web check`, `verify-greps.ts`, `check:parity`, typecheck, or Vitest suites.
- Scope restricted to slice s1: routes, UI components, print builder, security evidence file, and tests belong to other slices and were not audited as review targets (select components were read only to trace callers of slice s1 hooks/schemas).
- Backend transfer routes are not present in this worktree; service paths and permissions were checked against `docs/modules/warehouse/transfer/api.md` and `@erp/shared` schemas, with real route verification deferred to post-merge integration.

## Slice s2

Verdict: REVISE
Summary: All 10 slice files were reviewed against the module docs, frontend rules, and design rules. One high finding (`$slug/edit.tsx` calls `useTransferDetail` inside the route without loading/error guards and silently falls back to Create mode when `transfer.data` is undefined) and four medium findings (list `validateSearch` on four `$slug/*` routes, shared `page` state causing extra requests on the inactive tab in `WarehouseTransferSection`, missing skeleton/retry error states, and a second primary button on status tabs in `TransferList`) require fixes before approval.

Findings:
- id: S2-F1
  severity: high
  rule: FA01, FU04, FD06
  path: apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx:7,12,16-20
  evidence: `EditTransferPage` calls `useTransferDetail(slug)` directly in the route file (`FA01`) and passes `transfer={transfer.data}` unconditionally to `<TransferForm>`. When `transfer.data` is `undefined` (for example after cache invalidation, during refetch, or on query error), `TransferForm` (`transfer-form.tsx:25,49-55,69`) enters Create mode (`"Transfer Stok Baru"`) with empty defaults and dispatches `create.mutateAsync` (`POST /warehouse/transfer`) instead of editing `$slug`, with no loading skeleton or error state (`FU04`). In addition, `loader` at line 12 prefetches only `transferQueries.detail(params.slug)` and omits `transferQueries.warehouses()` in `Promise.all` (`FD06`).
  fix: Move `useTransferDetail(slug)` into a feature wrapper under `apps/web/src/features/warehouse/transfer/components/` (passing only `slug` from `EditTransferPage`, matching `$slug/prepare.tsx` and `$slug/receive.tsx`). Render a `Skeleton` while pending and an error alert with retry when `isError` or `!data`, mounting `TransferForm` only with a loaded draft transfer. Prefetch `transferQueries.detail(params.slug)` and `transferQueries.warehouses()` in parallel via `Promise.all` in `edit.tsx`'s `loader`.

- id: S2-F2
  severity: medium
  rule: FD04, FA01
  path: apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx:12
  evidence: All four non-list `$slug/*` routes (`$slug/index.tsx:12`, `$slug/edit.tsx:11`, `$slug/prepare.tsx:10`, `$slug/receive.tsx:10`) declare `validateSearch: (search) => QueryStockTransferSchema.parse(search)`. None of these screens is a list screen or reads `useSearch()` (`ui.md` → List state in the URL assigns list params to `/warehouse/transfer` only). Because `QueryStockTransferSchema` (`transfer.schema.ts:252-255`) applies defaults (`page: 1`, `take: 20`, `sortBy: "created_at"`, `sortOrder: "desc"`), navigating to `/warehouse/transfer/$slug` or its child routes injects list pagination/sort defaults into the detail/action route search state and fails validation on unrelated query params.
  fix: Remove `validateSearch` and the unused `QueryStockTransferSchema` import from `$slug/index.tsx`, `$slug/edit.tsx`, `$slug/prepare.tsx`, and `$slug/receive.tsx`, then regenerate `routeTree.gen.ts`.

- id: S2-F3
  severity: medium
  rule: FD06
  path: apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx:21,27-30
  evidence: `TransferSection` passes the same `page` state to both `outgoing` (`source_warehouse: warehouse.slug, page`) and `incoming` (`destination_warehouse: warehouse.slug, page`). Scenario: on tab `Keluar`, clicking "Berikutnya" (`page: 2`) changes both query keys and fires an unnecessary `GET /warehouse/transfer?destination_warehouse=<slug>&page=2&take=10...` request for the hidden `Masuk` tab on every page change. Also, `<TransferSection warehouse={warehouse} />` at line 21 has no `key={warehouse.slug}`, so navigating directly from one warehouse detail page to another retains stale `direction` and `page` state.
  fix: Pass `page: direction === "outgoing" ? page : 1` to `outgoing` and `page: direction === "incoming" ? page : 1` to `incoming` so paginating the active tab does not re-fetch the inactive tab, and add `key={warehouse.slug}` to `<TransferSection>` at line 21.

- id: S2-F4
  severity: medium
  rule: FU04, DS-W03
  path: apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx:54-55
  evidence: `warehouse-transfer-section.tsx:54` renders plain text `<p className="text-xs text-muted-foreground">Memuat transfer...</p>` instead of `Skeleton`/`TableSkeleton` (`FU04`). Line 55 renders `<p role="alert" className="text-xs text-destructive">Gagal memuat transfer. Coba lagi.</p>` with no retry button despite instructing the user to retry. Similarly, `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:64` renders `<p role="alert" className="text-sm text-destructive">Gagal memuat transfer stok.</p>` with neither recovery guidance (`DS-W03`) nor a retry button.
  fix: Replace the loading `<p>` in `warehouse-transfer-section.tsx` with `Skeleton` or `TableSkeleton`, and add a retry `Button` (`variant="outline" size="sm"`) calling `result.refetch()` in `warehouse-transfer-section.tsx` and `list.refetch()` in `transfer-list.tsx`.

- id: S2-F5
  severity: medium
  rule: FU10, DS-B01
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:36,46
  evidence: `TransferList` renders two primary (`variant="default"`) buttons on the same page: `<Button asChild><Link to="/warehouse/transfer/new">Buat Transfer Stok</Link></Button>` (line 36) and the active status tab `<Button ... variant={table.statusGroup === group ? "default" : "outline"} ...>` (line 46). This violates `DS-B01` (at most one primary action per page) and the lifecycle status tab pattern in `docs/DESIGN.md:476-478` (flat tab row with `text-primary` and primary underline, as used in `warehouse-transfer-section.tsx:46-53`).
  fix: Style the status tabs in `transfer-list.tsx` using `Tabs`/`TabsList`/`TabsTrigger` or flat `variant="ghost"` buttons with `border-b-2 border-transparent aria-selected:border-primary aria-selected:text-primary` so `Buat Transfer Stok` is the sole primary button.

- id: S2-F6
  severity: low
  rule: FU05, FU03
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:32
  evidence: `TransferList` renders `<main className="flex w-full flex-col gap-5">` inside `(application)/route.tsx:147-149`, which already wraps `<Outlet />` in `<main className="flex-1 overflow-auto p-4 md:p-6">`, creating nested `<main>` landmarks.
  fix: Change the root element of `TransferList` from `<main>` to `<div className="flex w-full flex-col gap-5">`.

- id: S2-F7
  severity: low
  rule: FD04, DS-G06
  path: apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:60,66
  evidence: Both the `Reset` button visibility (`filtered || table.search`, line 60) and `emptyMessage` (`hasSearch: Boolean(table.search)`, line 66) check the raw un-debounced input string instead of the trimmed/active URL search param. Scenario: entering spaces `"   "` (trimmed to `undefined` by `commitSearch` in `use.transfer.ts:50`) still shows `Reset` and switches the empty state to `"Tidak ada transfer yang sesuai dengan pencarian."` even though no search filter is active; non-empty text also switches the empty message before the 500 ms debounce fires.
  fix: Pass `hasSearch: Boolean(table.queryParams.search)` to `emptyMessage` and gate `Reset` with `filtered || Boolean(table.search.trim())`.

- id: S2-F8
  severity: low
  rule: FT06, DS-C08, DS-A03, FU07
  path: apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx:17,26,39,67
  evidence: `WarehouseTransferSection` and `TransferSection` (lines 17, 26) use inline `{ warehouse: ResponseWarehouseDTO }` prop types instead of a named `Props` type/interface (`FT06`). Line 67 renders `<StatusPill>{transferStatusLabels[transfer.status]}</StatusPill>` without semantic status color classes (`StatusPill` has no default color; `DS-C08`). Line 39 renders decorative `<ArrowRightLeft>` without `aria-hidden` (`DS-A03`). Additionally, `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx:52` hardcodes `"Raw Material"` and `"Finish Good"` instead of `transferEntityLabels.RM` / `transferEntityLabels.FG` (`FU07`).
  fix: Declare a named `interface Props { warehouse: ResponseWarehouseDTO }`, add `aria-hidden` on `<ArrowRightLeft>`, apply semantic status classes to `StatusPill` from a shared map in `transfer.labels.ts`, and use `transferEntityLabels` in `transfer-list.tsx:52`.

Coverage:
- Slice files read in full:
  - `apps/web/src/app/(application)/warehouse/transfer/index.tsx`
  - `apps/web/src/app/(application)/warehouse/transfer/new.tsx`
  - `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx`
  - `apps/web/src/app/(application)/warehouse/transfer/$slug/edit.tsx`
  - `apps/web/src/app/(application)/warehouse/transfer/$slug/prepare.tsx`
  - `apps/web/src/app/(application)/warehouse/transfer/$slug/receive.tsx`
  - `apps/web/src/app/(application)/system-settings.tsx`
  - `apps/web/src/features/warehouse/components/detail.tsx`
  - `apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx`
  - `apps/web/src/features/warehouse/transfer/components/transfer-list.tsx`
- Context and neighbor files read in full: `docs/modules/warehouse/transfer/{README,ui,api}.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, `docs/design.rules.json`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `packages/shared/src/rbac/permissions.ts`, `apps/web/src/features/warehouse/transfer/{transfer.service,transfer.queries,use.transfer,transfer.labels}.ts`, `apps/web/src/features/warehouse/transfer/components/{transfer-list-table,transfer-form,transfer-prepare,transfer-receive,transfer-detail}.tsx`, `apps/web/src/features/warehouse/transfer/policy/{policy.queries.ts,components/policy-card.tsx}`, `apps/web/src/features/auth/require-permission.ts`, `apps/web/src/components/auth/can.tsx`, `apps/web/src/components/ui/{status-pill,table}.tsx`, `apps/web/src/router.tsx`, `apps/web/src/lib/query.ts`, `apps/web/src/lib/utils/index.ts`, `docs/reviews/2026-11-21-warehouse-transfer-fe-security.md`.

Limitations:
- Read-only review under the NO-SHELL rule: could not run `bun run --cwd apps/web check`, `verify-greps.ts`, Vitest suites, or `routeTree.gen.ts` verification.
- Backend routes are absent from this worktree (deferred to integration, as noted in the prompt and `docs/reviews/2026-11-21-warehouse-transfer-fe-security.md` F4).
- Files outside slice s2 (tests, `transfer-form.tsx`, `transfer-prepare.tsx`, `transfer-receive.tsx`, `transfer-detail.tsx`, `transfer.queries.ts`, `use.transfer.ts`, `policy-card.tsx`, `sidebar.config.ts`) were inspected only as context for slice s2 interactions and are left to their respective slice reviewers.

## Slice s3

Verdict: REVISE
Summary: Slice 3 has 8 high and 10 medium findings across form error handling, dialog lifecycles, BR22/AC30 print rules, missing confirmation dialogs, and runtime date formatting bugs. Key defects include an empty-slug edit on retry in `TransferForm`, four forms bypassing `react-hook-form` and `handleApiFormError` with unhandled rejections, dialogs that never close on success, unconditional print menu items, and incomplete `RECEIPT_PROOF`/`DIFFERENCE_REPORT` printouts.

Findings:
- id: S3-F1
  severity: high
  rule: "-"
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:21
  evidence: On `/warehouse/transfer/new` (`transfer` is `undefined`), `useTransferEdit(transfer?.slug ?? "")` binds `slug` to `""`. If `create` succeeds (`setCreatedTransfer({ transfer: saved, fingerprint })`), `submitCreated` fails, and the user modifies the form and retries, lines 53-54 call `edit.mutateAsync(...)`, sending `PUT /warehouse/transfer/` with an empty slug.
  fix: Bind the edit hook to the created slug when present: `const edit = useTransferEdit(transfer?.slug ?? createdTransfer?.transfer.slug ?? "");`.

- id: S3-F2
  severity: high
  rule: FF06, FD03, DS-N02
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:62-64
  evidence: The `catch` block sets only `root.server` and never calls `handleApiFormError(error, form.setError)` for 400/422 `details` (`ui.md` Forms table requires 400/422 mapped to fields and 409 `STALE_VERSION` as a page message). Furthermore, `SelectForm` (`select.tsx:183`) and `TextareaForm` (`text.area.tsx:62`) only render errors passed via their `error` prop, yet lines 72-82 omit `error` on every `SelectForm`/`TextareaForm` and never render `form.formState.errors.items?.message`, making validation errors invisible. Line 70 also omits `noValidate` on `<Form>`, exposing native browser validation bubbles from `min`/`max`/`step` at line 83.
  fix: Add `noValidate` to `<Form>`, call `handleApiFormError(error, form.setError)` in `catch` (falling back to a page message for 409 `STALE_VERSION` or unmapped errors), pass `error={form.formState.errors...}` to every `SelectForm` and `TextareaForm`, and render `form.formState.errors.items?.message`.

- id: S3-F3
  severity: high
  rule: FF01, FF02, FF06, FD03, DS-O04
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:17-25
  evidence: Four form components—`transfer-prepare.tsx:17-25`, `transfer-receive.tsx:16-22`, `transfer-resolution-dialog.tsx:12-17`, and `transfer-decision-dialog.tsx:11-14`—manage inputs with raw `useState` instead of `react-hook-form` + `zodResolver` + `<Form methods={form}>` + `*Form` wrappers (`FF01`, `FF02`). None wrap `mutateAsync`/`onSave`/`onConfirm` in `try/catch` or call `handleApiFormError`, causing unhandled promise rejections on API failures and omitting 400/422 field error mapping and 409 page/dialog messages (`ui.md` Forms table). `transfer-resolution-dialog.tsx:17` and `transfer-decision-dialog.tsx:14` also disable `Simpan` when inputs are invalid (`DS-O04`).
  fix: Refactor all four forms to `useForm` + `zodResolver` derived from the shared request schemas with `<Form methods={form} noValidate>` and `*Form` wrappers, catch submission errors with `handleApiFormError` (plus page/dialog `Alert` on 409), and disable submit buttons only while pending or loading.

- id: S3-F4
  severity: high
  rule: "-"
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:65
  evidence: Dialogs fail to close after successful mutations and leak stale input across opens: `transfer-detail.tsx:65` passes `onSave={(body) => resolveDifference.mutateAsync(...)}` without calling `setResolution(null)` on success; `transfer-detail-sections.tsx:29` and `:43` pass `onConfirm={(body) => reject.mutateAsync(...)}` without calling `setRejectOpen(false)` on success; and `transfer-decision-dialog.tsx:11` never resets `reason` when `open` changes, so opening "Batalkan Transfer Stok" after "Tolak Transfer Stok" prefills the previous reason.
  fix: Close each dialog after `await ...mutateAsync(...)` resolves (`setResolution(null)` / `setRejectOpen(false)`), and reset form state whenever `TransferDecisionDialog` or `TransferResolutionDialog` opens or closes.

- id: S3-F5
  severity: high
  rule: BR22, AC29, AC30, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:54
  evidence: `(["PACKING_LIST", "DELIVERY_NOTE", "DIFFERENCE_REPORT"] as const).map(...)` renders all three print items in the `Cetak` menu at every status, including `DRAFT` (before submit/send) and transfers with no differences or resolutions. This violates BR22, AC29 ("the surat jalan is not offered before send"), AC30, and `ui.md` ("An action that the status does not allow is hidden, not disabled").
  fix: Gate each menu item by step: show `PACKING_LIST` only after draft submission (not `DRAFT`, and not a draft cancelled before submit), `DELIVERY_NOTE` only after send (`transfer.sent_at !== null` or status `IN_TRANSIT`/`COMPLETED`), and `DIFFERENCE_REPORT` only when any line has a difference (`sent_qty > received_qty` / `summary.total_open > 0`) or `(transfer.resolutions?.length ?? 0) > 0`.

- id: S3-F6
  severity: high
  rule: FF08, FD03, DS-M03, DS-W04
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:59
  evidence: `Kirim` (`transfer-detail.tsx:59`), loss `Setujui` (`transfer-detail-sections.tsx:41`), and resolution `Batalkan` (`transfer-detail-sections.tsx:42`) fire mutations immediately on click with no confirmation dialog, violating `ui.md` ("Kirim, Batalkan, and a loss decision confirm with a dialog that names the document and the quantity") and `FF08`. `transfer-detail.tsx` also lacks the `STOCK_INSUFFICIENT` `Alert` listing short lines when `Kirim` fails (`ui.md` States). In addition, direct `onClick={() => void ...mutateAsync(...)}` calls at `transfer-detail.tsx:55,57,58,59` and `transfer-detail-sections.tsx:28,40,41,42` omit `try/catch`, producing unhandled promise rejections on failure.
  fix: Wrap `Kirim`, loss `Setujui`, and resolution `Batalkan` in `ConfirmDialog` naming `transfer.document_number` and the quantity (and show document/quantity plus action-verb buttons on `TransferDecisionDialog` for `Batalkan` per `DS-W04`). Handle `send` errors in `try/catch` to render a destructive `Alert` with short lines on `STOCK_INSUFFICIENT`, and catch errors (or use `.mutate`) on all direct action clicks.

- id: S3-F7
  severity: high
  rule: BR22, AC30
  path: apps/web/src/features/warehouse/transfer/transfer-print.ts:25-45
  evidence: For `RECEIPT_PROOF` (lines 25-35), `columns` only outputs `Kode`, `Barang`, `Kondisi`, and `Jumlah diterima`, omitting `Dikirim` (`sent_qty`) and `Selisih` required by AC30 ("the bukti penerimaan shows sent 35, received 30, difference 5"). For `DIFFERENCE_REPORT` (lines 37-45), `printRows` maps only `data.resolutions`; under BR22 and AC30 a Berita Acara Selisih is printed when an open difference exists before any return/loss resolution is recorded, resulting in a blank table with 0 rows.
  fix: Add `Dikirim` and `Selisih` columns to `RECEIPT_PROOF` rows derived from the matching transfer line. For `DIFFERENCE_REPORT`, include transfer lines with differences (sent, received, returned, lost, open difference) when `data.resolutions` is empty or alongside the resolution rows.

- id: S3-F8
  severity: high
  rule: FF06, FD03
  path: apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx:45-50
  evidence: `catch (error)` checks only `status === 409` via an ad-hoc `"status" in error` guard and discards 400/422 validation `details` without calling `handleApiFormError(error, form.setError)`, violating `FF06` and `ui.md` ("422 → field"). The 409 conflict `Alert` at line 50 tells the user to reload policy settings but provides no reload button and never triggers `policy.refetch()`.
  fix: Check `error instanceof ApiClientError && error.status === 409` (or `apiErrorCode(error) === "STOCK_TRANSFER_POLICY_STALE"`), add a "Muat ulang" button calling `policy.refetch()` in the conflict `Alert` (matching `ui.md` wording), and call `handleApiFormError(error, form.setError)` for 400/422 errors.

- id: S3-F9
  severity: medium
  rule: BR11, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:36-44
  evidence: `save()` blocks draft creation/edit whenever `maximum === undefined || item.qty > maximum` against client-loaded `itemOptions`, contradicting BR11 and ASSUMPTION A6 ("No stock is reserved before send. The stock is checked at send only") and blocking saves if `itemOptions` is still loading or capped. In addition, line 28 calls `useTransferItemOptions` without forwarding a search query (`onSearchChange`, `ui.md` `item-options?entity_type&source_warehouse&search`), and line 72 clears `items` on `entity_type` change without clearing `source_warehouse_slug` and `destination_warehouse_slug`, leaving RM warehouses selected when switching to FG.
  fix: Remove the hard client-side stock block on draft save (show available stock as informational text only), wire server search via `onSearchChange` on the item `SelectForm`, and clear `source_warehouse_slug` and `destination_warehouse_slug` when `entity_type` changes.

- id: S3-F10
  severity: medium
  rule: ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx:17
  evidence: `reason` state (`:17`) is bound to the editable `Catatan pemeriksaan` `<Textarea>` (`:26`), but `save()` (`:20`) never sends it (and `RequestStockTransferReceiptSchema` is a `z.strictObject` without a `notes` field), silently discarding user input. The screen also omits `Tanggal kirim` in the header (`:23`) and the `Sudah diterima` (`item.received_qty`) column (`:24-25`) required by `ui.md` Receive wireframe and elements table.
  fix: Remove the unsaved `Catatan pemeriksaan` textarea unless the shared contract adds a notes field; display `Tanggal kirim` (`transfer.sent_at ? formatWib(transfer.sent_at) : "—"`) in the header and add the `Sudah diterima` (`item.received_qty`) column to the receive line table.

- id: S3-F11
  severity: medium
  rule: FD08
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:62
  evidence: `apiFetch` (`apps/web/src/lib/api.ts:237`) returns raw JSON without reviving ISO date strings into `Date` objects. `transfer-detail.tsx:62` (`transfer.created_at.toLocaleString("id-ID")`) and `policy-card.tsx:62` (`entry.created_at.toLocaleString("id-ID")`) violate `FD08` and return raw ISO strings at runtime. Likewise `transfer-print.ts:34,50` passes raw `data.generated_at` to `renderDocumentPrintHtml`, whose `generatedAt.toLocaleString("id-ID", ...)` (`print-report.ts:336`) prints an unformatted ISO string followed by `" WIB"`.
  fix: Format timestamps with `formatWib(transfer.created_at)` in `transfer-detail.tsx:62` and `formatWib(entry.created_at)` in `policy-card.tsx:62`, and pass `generatedAt: new Date(data.generated_at)` in `transfer-print.ts:34,50`.

- id: S3-F12
  severity: medium
  rule: DS-B01, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:57
  evidence: On `PREPARED` status, `transfer-detail.tsx:57` renders both `Ubah Persiapan` and `Ajukan Persetujuan` with the default primary `<Button>` variant (`ui.md` requires one primary action per status; `DS-B01` allows at most one primary action per page). Similarly, `transfer-resolution-dialog.tsx:16-17` uses `variant="default"` on both the active `Penyelesaian` toggle button and the `Simpan` submit button in the same dialog.
  fix: Use `variant="outline"` on `Ubah Persiapan` (keeping `Ajukan Persetujuan` as the sole primary button), and use a non-primary selection control (e.g., `RadioGroup` or `variant="secondary"`/`outline`) for the resolution kind selector in `TransferResolutionDialog`.

- id: S3-F13
  severity: medium
  rule: AC11, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx:27-29
  evidence: `transfer.timeline?.find((event) => event.action.includes("REJECT"))` selects the first matching reject event of any kind (which can be an older cycle's rejection or a non-send rejection) instead of the latest send-approval rejection, and line 29 displays only `rejected.reason`, omitting the approver name and timestamp required by `ui.md` ("Alert (after a reject) | reject reason, approver, time").
  fix: Show the `Alert` only when `transfer.status === "PREPARED"` and the latest send-approval decision in `timeline` is a rejection, rendering `rejected.reason`, `rejected.actor.name`, and `formatWib(rejected.created_at)`.

- id: S3-F14
  severity: medium
  rule: FU04
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:36
  evidence: `transfer-detail.tsx:36`, `transfer-prepare.tsx:26`, and `transfer-receive.tsx:18` each return `<p>Memuat ...</p>` whenever `!transfer`, without checking `isError` or rendering a `Skeleton`. If the detail request fails, all three screens stay permanently stuck on the loading text with no error feedback or retry action.
  fix: Branch on `isPending` (render `Skeleton`/`TableSkeleton`) and `isError || !transfer` (render a `role="alert"` error block with a "Coba lagi" button calling `refetch()`).

- id: S3-F15
  severity: medium
  rule: FU07, FU08
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:19
  evidence: User-facing views render raw English enum/action codes: `transfer-detail-sections.tsx:27` renders `{receipt.status}` (`PENDING_APPROVAL`/`ACCEPTED`/`REJECTED`), `transfer-detail-sections.tsx:39` and `transfer-print.ts:43` render `{resolution.status}` (`PENDING`/`DONE`/`REJECTED`/`CANCELLED`) instead of `transferResolutionStatusLabels`, and `transfer-detail-sections.tsx:19` renders raw `{event.action}`. Four places also inline condition/kind ternaries (`transfer-prepare.tsx:31`, `transfer-receive.tsx:25`, `transfer-detail-sections.tsx:39`, `transfer-print.ts:40`) instead of importing `transferConditionLabels` and `transferResolutionKindLabels`.
  fix: Use `transferConditionLabels`, `transferResolutionKindLabels`, and `transferResolutionStatusLabels` at every call site, and add typed Indonesian label maps in `transfer.labels.ts` for `StockTransferReceiptStatusDTO` and timeline event actions.

- id: S3-F16
  severity: medium
  rule: DS-G03, ui.md
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx:16
  evidence: In `transfer-detail-sections.tsx:16`, the `Barang` table shows only `item.free_qty` under `Selisih` (hiding open difference vs waiting quantity `item.pending_qty` required by `ui.md`, so a line with a pending receipt/return appears as `0`) and leaves all numeric headers/cells left-aligned (`DS-G03`). `ReceiptRow` (`:27`) omits received item quantities (`ui.md`) and a per-row `Cetak Bukti Penerimaan` button for accepted receipts (`ui.md`). `ResolutionRow` (`:39`) and `TransferResolutionDialog` (`transfer-resolution-dialog.tsx:16`) omit the item name, and `TransferResolutionDialog` hardcodes `step="0.01"` even for `FG` items (whole numbers per ASSUMPTION A2).
  fix: Show open difference (`sent_qty - received_qty - returned_qty - lost_qty`) alongside `pending_qty` in the `Barang` table and right-align all numeric headers and cells (`text-right tabular-nums`). Show receipt item quantities and a `Cetak Bukti Penerimaan` button on accepted `ReceiptRow` items; display the item name in `ResolutionRow` and `TransferResolutionDialog` and pass `entity_type` to enforce integer step/validation for `FG`.

- id: S3-F17
  severity: medium
  rule: DS-G02, FU10
  path: apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx:10-15
  evidence: The identifier column `document_number` omits `enableHiding: false`. Because `ColumnSettings` (`column-settings.tsx:58,92`) checks `column.getCanHide()`, users can hide the first identifier column, violating `DS-G02` ("The identifier MUST be the first data column, in bold... The user cannot hide it.").
  fix: Add `enableHiding: false` to the `document_number` column definition.

- id: S3-F18
  severity: medium
  rule: FT08
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:80
  evidence: `transfer-form.tsx:80` sets `key={`${row.item_slug}-${index}`}`, which violates `FT08` (array index in key) and changes the key when a user picks an item, unmounting and remounting the row controls. `transfer-detail-sections.tsx:19` also keys timeline entries with `key={`${event.action}-${index}`}`.
  fix: Use `useFieldArray` from `react-hook-form` in `TransferForm` with `key={field.id}`, and key timeline events in `TransferDetailSections` by stable event fields (e.g., `${event.action}-${String(event.created_at)}-${event.actor.id}`).

- id: S3-F19
  severity: low
  rule: DS-W03
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:45
  evidence: `} catch { setError({ message: "Gagal memuat dokumen cetak. Coba lagi." }); }` discards the error thrown by `printHtmlInHost`, hiding actionable messages such as popup-blocked instructions even though `printFailureMessage(error)` already exists in `@/lib/utils/print-host`.
  fix: Import `printFailureMessage` from `@/lib/utils/print-host` and call `setError({ message: printFailureMessage(error) })`.

- id: S3-F20
  severity: low
  rule: FT06
  path: apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx:24
  evidence: Components across the slice use anonymous inline prop types instead of named `Props` types or interfaces (`transfer-list-table.tsx:24`, `transfer-form.tsx:17`, `transfer-prepare.tsx:11`, `transfer-receive.tsx:11`, `transfer-resolution-dialog.tsx:8`, `transfer-decision-dialog.tsx:7`, `transfer-detail.tsx:21`, `transfer-detail-sections.tsx:14,23,33`, `policy-card.tsx:29,33,61`), violating `FT06`.
  fix: Define a named `Props` type or interface for each component in its file.

Coverage:
- Slice files (all read in full):
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-list-table.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-form.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-prepare.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-receive.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-resolution-dialog.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-decision-dialog.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/transfer-detail-sections.tsx`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/transfer-print.ts`
  - `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx`
- Context and neighbor files read in full:
  - `transaction/docs/modules/warehouse/transfer/README.md`, `ui.md`, `api.md`
  - `transaction/docs/plans/2026-11-21-warehouse-transfer.md`
  - `transaction/.agents/skills/frontend-dev-flow/references/rules.md`
  - `ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts`, `policy/policy.schema.ts`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/{use.transfer.ts,transfer-form.schema.ts,transfer.labels.ts,transfer.queries.ts,transfer.service.ts,components/transfer-list.tsx,policy/use.policy.ts}`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/{api.ts,utils/index.ts,utils/error.ts,utils/print-host.ts}`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/{form/input.tsx,form/main.tsx,form/text.area.tsx,dialog/dialog.confirm.tsx,status-pill.tsx,table/column-settings.tsx}`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/app/(application)/system-settings.tsx`
  - `ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx`
  - `ERP-FLAMBOYAN-whtransfer-fe/docs/reviews/2026-11-21-warehouse-transfer-fe-security.md`

Limitations:
- No shell access (`NO-SHELL RULE`): did not run `bun run --cwd apps/web check`, `verify-greps.ts`, `test:logic`, or `test:ui`.
- Backend routes are absent from this worktree (known and accepted; F4 of the FE security review is deferred to integration).
- Other slices (routes, services, hooks, schemas, tests, sidebar) were not audited for findings because they are assigned to other reviewers.

## Slice s4

Verdict: REVISE
Summary: [Certain] Slice s4 (`transfer.service.test.ts`, `policy.service.test.ts`, and `permission-scopes.test.ts`) verifies service transport calls and permission scope grouping, but the remaining five test files have significant gaps. Specifically, `transfer.routes.test.ts` mocks `requirePermission` instead of testing real denial/allow/bootstrap behavior, `transfer-print.test.ts` skips escaping on two print kinds and misses AC30 quantities, and the hook/schema tests leave core idempotency reset, READ/`skipToken`, and negative/message checks uncovered.

Findings:
- id: S4-F1
  severity: high
  rule: FQ04, FQ03, FS01
  path: apps/web/src/test/warehouse/transfer/transfer.routes.test.ts:1-40
  evidence: Line 3 mocks `@/features/auth/require-permission` with `{ requirePermission: vi.fn() }` and the file omits `/** @vitest-environment jsdom */`. Lines 22-40 pass `{ store: {} }` into `beforeLoad` and only assert `expect(guard).toHaveBeenCalledWith(context.store, permission)`. Real permission denial (non-super-admin without the key throws redirect), allow (with the required key, or any single action key such as `warehouse:transfer:send` on `$slug`), and unloaded-user bootstrap behavior are never exercised.
  fix: Add `/** @vitest-environment jsdom */`, remove the `requirePermission` mock, seed a fresh Jotai `createStore()` with `currentUserAtom`, and assert for all six routes that `beforeLoad` throws for a non-super-admin lacking the permission, passes with the required key (including an action-only key on `$slug`), and does not throw when no user is loaded.

- id: S4-F2
  severity: high
  rule: FS10, FQ07, FD05, FQ03
  path: apps/web/src/test/warehouse/transfer/use.transfer.test.tsx:11,44-83
  evidence: (1) Lines 60 and 77 only assert `expect(firstKey).toEqual(expect.any(String))`, which passes even for `""` or non-UUID strings instead of validating UUID format. (2) In `useTransferSubmitCreated` (lines 68-82), the third call changes the payload (`expected_version: 3` vs `2`), so post-success key reset (`pending.current = null`) for an identical payload is never proven; `useTransferRequestSend` (lines 45-64) tests neither payload change nor post-success reset, and `useTransferSubmitCreated` never asserts `invalidateQueries`. (3) Neither mutation test checks `notificationAtom` on success or `errorAtom` (and no invalidation) on failure. (4) 16 of the 18 exported mutation hooks in `use.transfer.ts` (`useTransferCreate`, `useTransferEdit`, `useTransferSubmit`, `useTransferApproveSend`, `useTransferRejectSend`, `useTransferCancel`, `useTransferPrepare`, `useTransferSend`, `useTransferReceive`, `useTransferApproveReceipt`, `useTransferRejectReceipt`, `useTransferResolveDifference`, `useTransferConfirmReturn`, `useTransferApproveLoss`, `useTransferRejectLoss`, `useTransferCancelResolution`) have zero tests despite plan T17 Verification requiring invalidation after each mutation. (5) Line 11 mocks `@/lib/api` and spies on `transferService` instead of mocking the service boundary `@/features/warehouse/transfer/transfer.service` (FQ03).
  fix: Mock `@/features/warehouse/transfer/transfer.service` directly; assert UUID format on `idempotency_key`; verify retry reuse, payload-change replacement, post-success reset on an identical payload, `invalidateQueries({ queryKey: warehouseTransferKeys.all, type: "all" })`, `notificationAtom`, and `errorAtom` on failure; add a parameterized test covering service wiring and invalidation for all exported mutation hooks.

- id: S4-F3
  severity: high
  rule: FS03, FQ01
  path: apps/web/src/test/warehouse/transfer/transfer-print.test.ts:17-32
  evidence: Plan T21 Verification requires testing all four printouts with escaped values, and AC29/AC30 specify printed quantities. Lines 18-25 only check escaping on `PACKING_LIST` and `DELIVERY_NOTE` (omitting `notes` `"Catatan &amp; bukti"` and `sent_by.name` `"Petugas &lt;A&gt;"`, and not checking distinct titles or AC29 requested quantity). Lines 26-31 test `RECEIPT_PROOF` and `DIFFERENCE_REPORT` with safe `actor` names and `resolutions: []` (leaving the `resolutions.map(...)` path and user-entered `resolution.reason` escaping completely untested), and line 27 uses `sent_qty: 3, received_qty: 3, qty: 3` while asserting only the static header `"Jumlah diterima"` rather than AC30 values (sent 35, received 30, difference 5).
  fix: Include HTML metacharacters in `checked_by.name`, `notes`, `sent_by.name`, and both `RETURN` and `LOSS` resolution `reason` entries, and assert escaped output (`&lt;`, `&gt;`, `&amp;`, `&quot;`) and absence of raw tags across all four print kinds; assert AC29 requested quantity/titles and AC30 partial-receipt sent, received, and difference values.

- id: S4-F4
  severity: medium
  rule: FQ01, FD04, FD05
  path: apps/web/src/test/warehouse/transfer/transfer.routes.test.ts:42-61
  evidence: Lines 57-59 assert only `expect(query).toHaveBeenCalledOnce()` and `expect(query.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ staleTime: "static" }))`, without verifying `queryKey` or that each route prefetches its own query (`list` with `deps.search`, `warehouses` on `new`, `detail("trf-1")` on `$slug`/`edit`/`prepare`/`receive`). `listRoute.options.loaderDeps` and `newRoute.options.validateSearch({ source: "gudang-a" })` (AC34) are untested, no invalid search input (such as invalid `status_group` or `page: 0`) is tested, and line 55 checks only `expect(options.component).toBeTypeOf("function")`.
  fix: Assert the exact `queryKey` prefetched by each route loader, test `listRoute.options.loaderDeps`, test `newRoute.options.validateSearch({ source: "gudang-a" })`, and add negative `validateSearch` cases for invalid `status_group` and out-of-range `page`.

- id: S4-F5
  severity: medium
  rule: FQ01, FD04, FD05, FD10
  path: apps/web/src/test/warehouse/transfer/use.transfer.test.tsx:26-42
  evidence: None of the four READ hooks (`useTransferList`, `useTransferDetail`, `useTransferWarehouses`, `useTransferItemOptions`), the `skipToken` guards (`useTransferDetail(undefined)` and `useTransferItemOptions(undefined)`), or the query factory (`warehouseTransferKeys` / `transferQueries`) are tested. In `useTransferTableState` (lines 26-42), only `setStatusGroup("in_transit")` is covered; `setStatusGroup("all")` (clearing `status_group`), `setEntityType`, `setSourceWarehouse`, `setDestinationWarehouse`, `setPage`, `setPageSize` (resetting `page: 1`), `reset`, and debounced `setSearch` are untested.
  fix: Add tests for `warehouseTransferKeys` / `transferQueries` (nesting under `warehouseTransferKeys.all` and param key splitting), all four READ hooks including `skipToken` suppression when params are `undefined`, and the remaining `useTransferTableState` transitions.

- id: S4-F6
  severity: medium
  rule: FQ01, FF02
  path: apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts:6-15
  evidence: Lines 11-13 assert only `.success === false` without verifying error paths or Indonesian messages (such as `"Gudang asal dan tujuan harus berbeda"` for AC2 or `"Jumlah Finish Good harus bilangan bulat"`), so an unrelated schema error would still pass. The suite also omits positive tests for `entity_type: "RM"` accepting fractional quantities and `stock_condition: "REJECT"` (BR4/AC4), and negative/boundary tests for `stock_condition: "HOLD"` (AC5), `qty <= 0`, `notes` exceeding 500 characters, and empty required slugs.
  fix: Assert exact issue paths and Indonesian error messages for each invalid case, add positive tests for RM fractional `qty` and `REJECT` condition, and add negative tests for `HOLD`, `qty <= 0`, `notes.length > 500`, and empty required slugs.

- id: S4-F7
  severity: medium
  rule: FS10, FQ07, FQ01, FD05
  path: apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx:16-27
  evidence: Line 25 asserts only `idempotency_key: expect.any(String)` on a single successful mutation, missing UUID validation, retry key reuse after failure, key replacement on payload change, and key reset after success on an identical payload. Line 21 calls `createStore()` inside `Wrapper`, recreating the Jotai store on every render and preventing assertions on `notificationAtom` and `errorAtom`; mutation failure handling and the `useTransferPolicy` / `transferPolicyQuery` read layer are untested.
  fix: Create `store = createStore()` outside `Wrapper`; add tests for `useTransferPolicy` and `transferPolicyQuery`; assert UUID format, retry key reuse on failure, new key on payload change, new key on identical payload after success, `notificationAtom` on success, and `errorAtom` without invalidation on failure (wrapping `mutateAsync` in `act`).

- id: S4-F8
  severity: low
  rule: FQ07
  path: apps/web/src/test/warehouse/transfer/transfer.service.test.ts:63-66,153-159
  evidence: Line 64 passes unencoded `"trf-1"` instead of `slug` (`"trf/1"`) and omits the `RECEIPT_PROOF` query shape (`{ kind: "RECEIPT_PROOF", receipt }`); line 154 passes `reasonBody` to `cancelResolution` even though `api.md` outcome cancel does not require a reason; line 159 writes `afterEach(() => apiFetchMock.mockReset())`, returning the mock function instead of using a block body.
  fix: Use `slug` in `printData` and add a `RECEIPT_PROOF` case with `receipt`, pass `actionBody` to `cancelResolution`, and wrap the `afterEach` body in braces (`afterEach(() => { apiFetchMock.mockReset(); })`).

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer.service.test.ts` (lines 1-169)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/use.transfer.test.tsx` (lines 1-83)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer.routes.test.ts` (lines 1-62)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (lines 1-32)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/transfer-form.schema.test.ts` (lines 1-15)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/policy.service.test.ts` (lines 1-18)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx` (lines 1-27)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/rbac/permission-scopes.test.ts` (lines 1-161)

Limitations: Did not execute Vitest, typecheck, convention/arch checks, or git commands due to the read-only no-shell rule; findings are scoped strictly to the 8 test files in slice s4 (issues observed in neighbor production files outside s4, such as `transfer-print.ts` or `use.transfer.ts`, are left to their respective slices).

## Slice s5

Verdict: REVISE
Summary: Slice s5 has high- and medium-severity test coverage and assertion defects across six of its eight test files (`transfer-list.test.tsx` and `warehouse-sidebar.test.ts` are clean). Multiple explicit plan Verification requirements (T19–T22) are omitted or tested weakly—most critically step-gated printing in `transfer-detail.test.tsx`, field-level server errors, submit states, the reject `Alert`, and `free_qty` receive limits in the T20 UI tests, and key-blind/non-awaited assertions in `policy-card.test.tsx`—allowing real UI/contract defects to pass undetected.

Findings:
- id: S5-F1
  severity: high
  rule: FQ02, FS01
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:28-78
  evidence: T21 Verification requires testing "the action per status and key, hidden when not allowed, the print menu per step, the print action per accepted receipt" (BR22, AC29, AC30, `ui.md:133-148`). Lines 49-67 only open `Cetak` on `COMPLETED` to check `Cetak Bukti Penerimaan #1` and read-key gating; step-gating of Packing List (hidden on `DRAFT`, shown after submit), Surat Jalan Transfer (hidden before send, AC29), and Berita Acara Selisih (shown only with a difference or resolution, AC30) is never tested—which masked that `TransferDetail` renders all three items on every status including `DRAFT`. Action gating also omits `PACKING_LIST` (`Siapkan`), `IN_TRANSIT` (`Catat Penerimaan`), `Batalkan` before send vs hidden after send (`IN_TRANSIT`/`COMPLETED`/`CANCELLED`, BR5/AC7), terminal statuses having no mutating actions (BR18/AC24), `READY_TO_SEND` with `send`, negative checks for `DRAFT`/`PENDING_SEND_APPROVAL`, and all `Penerimaan`/`Selisih` row actions (`approve-receive`, `receive`, `send`, `approve-loss`).
  fix: Expand `transfer-detail.test.tsx` with a matrix covering all 8 statuses (with and without each action's `PERMISSIONS.warehouse.*` key), `Penerimaan` and `Selisih` row actions, and `Cetak` menu visibility per step (`DRAFT`, `PACKING_LIST`, `IN_TRANSIT` without/with difference or resolution, `COMPLETED`).

- id: S5-F2
  severity: high
  rule: FQ02, FF06, FU04
  path: apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx:1-37
  evidence: Plan T20 Verification assigns `transfer-form.test.tsx` to cover "server errors on the fields, the free difference as the limit, submit state; the prepare page 'Simpan dan Ajukan' sends one request-send with the prepared quantities; the reject reason Alert". The file only renders `TransferPrepare` with two tests (`Simpan dan Ajukan` happy path and hiding buttons without prepare permission). Line 13 hardcodes `timeline: []` (never testing the reject reason `Alert`, `ui.md:153,166`, AC11), lines 14-15 hardcode `isPending: false` (never testing disabled submit state, FU04), and no test checks 400/422 server field errors (FF06), `Simpan Persiapan`, or prepare quantity bounds (AC12, AC14).
  fix: Add tests in `transfer-form.test.tsx` (or a dedicated `transfer-prepare.test.tsx`) for the reject reason `Alert` (present after rejection, absent otherwise), `Simpan Persiapan` calling `prepare.mutateAsync`, disabled buttons when `prepare.isPending` or `requestSend.isPending` is true, 400/422 field-error display, and prepare bound/zero-total negative cases.

- id: S5-F3
  severity: high
  rule: FQ02, FF06, FU04
  path: apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx:1-22
  evidence: This file only has one test hiding `Simpan Draft` and `Simpan dan Ajukan` when unauthorized; `permissions` (line 6) is never populated to test the positive `PERMISSIONS.warehouse.transferWrite` case. It does not test draft submission (`Simpan Draft` / `Simpan dan Ajukan`), mapping server 400/422 validation errors onto fields (FF06, T20 Verification "server errors on the fields"), stock-limit rejection, or disabled submit buttons while `isPending: true` (FU04, T20 Verification "submit state").
  fix: Add tests for `TransferForm` covering positive `PERMISSIONS.warehouse.transferWrite` visibility, `Simpan Draft` and `Simpan dan Ajukan` submission (including create-then-submit retry), 400/422 field error mapping onto form fields, client stock-limit error display, and pending submit-button disabled state.

- id: S5-F4
  severity: high
  rule: FQ02, FF06, FU04
  path: apps/web/src/test/warehouse/transfer/components/transfer-receive.test.tsx:1-20
  evidence: This file has only one test hiding `Simpan Penerimaan` without receive permission with `items: []` (line 10) and an unused `permissions` set (line 6). It never tests the free difference (`free_qty`) as the receive upper limit (explicitly required by T20 Verification, BR12, AC16, `ui.md:183`), positive submission payload (`{ items: [{ line_id, qty }], expected_version }`), server 400/422 field error mapping (FF06, `ui.md:262`), or disabled submit state while `receive.isPending` is true (FU04). In addition, `TransferResolutionDialog` (`free_qty` limit and required reason, AC21–AC23, AC36) and `TransferDecisionDialog` (required reason for reject/cancel, AC6, AC11) have no UI tests in the slice.
  fix: Add tests in `transfer-receive.test.tsx` with non-empty lines (`sent_qty`, `received_qty`, `free_qty`) asserting `free_qty` as the input/validation limit, positive submit payload with `PERMISSIONS.warehouse.transferReceive`, 400/422 field error mapping, and `isPending` disabled state; add focused UI tests for `TransferResolutionDialog` and `TransferDecisionDialog` reason/limit enforcement.

- id: S5-F5
  severity: medium
  rule: FQ02, FQ04, FD03, FF06
  path: apps/web/src/test/warehouse/transfer/policy/components/policy-card.test.tsx:10-38
  evidence: Four issues weaken or drift this test: (1) Line 10 mocks `usePermissions` as `has: () => permission.allowed`, ignoring the permission key argument, so a wrong key on `<Can perm={...}>` still passes instead of verifying `PERMISSIONS.system.settingsManage`. (2) Lines 25-26 run `fireEvent.click(Terapkan)` followed immediately by synchronous `expect(update).not.toHaveBeenCalled()` without awaiting async `react-hook-form` + `zodResolver` validation or asserting a rendered validation error message on `reason` (AC39), making the assertion pass even if validation failed to block submit. (3) Line 20 constructs a plain `Error` with `{ status: 409 }` instead of `new ApiClientError(409, ..., { code: "STOCK_TRANSFER_POLICY_STALE" })` (FD03), and line 29 asserts `/sudah diubah pengguna lain/i`, locking in drifted copy instead of `ui.md:265` `"Pengaturan sudah berubah. Muat ulang halaman."`. (4) Neither the submitted `update` payload nor 422 field-error mapping (`ui.md:265`, FF06) is asserted.
  fix: Seed `currentUserAtom` in a fresh Jotai store with `PERMISSIONS.system.settingsManage` (or check the exact `key` in `has`), await the rendered required-reason validation error after clicking `Terapkan`, assert the exact `update` payload (`send_approval_enabled`, `receive_approval_enabled`, `reason`, `expected_revision`), throw a real `ApiClientError(409, ..., { code: "STOCK_TRANSFER_POLICY_STALE" })` asserting the `ui.md:265` message, and add a 422 field-error test.

- id: S5-F6
  severity: medium
  rule: FQ02, FQ03, FQ07
  path: apps/web/src/test/warehouse/components/detail.test.tsx:112-141
  evidence: (1) T19 Verification requires "a trashed Warehouse and a QC_INCOMING Warehouse show none", but the trashed Warehouse test (lines 112-116, `deleted_at` set) never asserts `expect(screen.queryByText("Transfer Stok")).toBeNull()` or `expect(apiFetch).not.toHaveBeenCalled()`. (2) Lines 15-17 mock `Link` as `<a href={to} {...props}>` (dropping `search` from `href` and forwarding a raw `search` object prop to the DOM), so line 91 never verifies AC34 that `"Buat Transfer Stok"` links to `/warehouse/transfer/new` with `search={{ source: "gudang-pusat" }}`. (3) Line 140 only checks `expect(apiFetch).toHaveBeenCalledTimes(2)` without verifying the paths/searchParams (`source_warehouse`/`destination_warehouse` and `take: 10`, FQ07), and never tests listing a transfer row in `Keluar` or switching to `Masuk` (`"Belum ada transfer masuk ke gudang ini."`, `ui.md:271-272`). (4) Line 35 mocks `@/lib/api` directly inside a component test (two layers below `WarehouseTransferSection`) instead of mocking the feature hook or service boundary (FQ03).
  fix: Assert in the trashed Warehouse test that `"Transfer Stok"` is absent and no transfer request runs; capture/assert `to` and `search={{ source: "gudang-pusat" }}` on the `Buat Transfer Stok` link without spreading `search` onto `<a>`; mock `@/features/warehouse/transfer/transfer.service` (or `use.transfer`) and assert the exact `source_warehouse`/`destination_warehouse` + `take: 10` arguments plus `Keluar`/`Masuk` tab rendering.

- id: S5-F7
  severity: low
  rule: FS01, FQ03
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:13
  evidence: `transfer-detail.test.tsx` (lines 13, 30, 44, 51, 74) and `transfer-form.test.tsx` (line 22) hardcode raw permission string literals (`"warehouse:transfer:write"`, `"warehouse:transfer:prepare"`, etc.) instead of `PERMISSIONS.warehouse.*`, and mock `@/features/auth/use.permissions` directly (in `transfer-detail.test.tsx:13` omitting `hasAny` and `hasAll` while still creating an unused Jotai `createStore()` on line 22) instead of seeding `currentUserAtom` as specified in `frontend-testing/SKILL.md:80` and done in `transfer-list.test.tsx:27-37`.
  fix: Replace raw permission strings with `PERMISSIONS.warehouse.*` and seed `currentUserAtom` in a fresh Jotai `createStore()` via `Provider` so tests exercise the real `usePermissions` and `<Can>` path.

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` (1-87)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (1-78)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form.test.tsx` (1-37)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx` (1-22)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/components/transfer-receive.test.tsx` (1-20)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/policy/components/policy-card.test.tsx` (1-39)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/components/detail.test.tsx` (1-142)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/layout/warehouse-sidebar.test.ts` (1-22)
- Context and neighbors read in full: `docs/modules/warehouse/transfer/README.md`, `ui.md`, `api.md`, `docs/plans/2026-11-21-warehouse-transfer.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/conventions/testing-policy.md`, `packages/shared/src/warehouse/transfer/transfer.schema.ts`, `policy/policy.schema.ts`, `apps/web/src/features/warehouse/transfer/components/{transfer-list,transfer-detail,transfer-detail-sections,transfer-form,transfer-prepare,transfer-receive,transfer-decision-dialog,transfer-resolution-dialog,warehouse-transfer-section}.tsx`, `apps/web/src/features/warehouse/transfer/policy/components/policy-card.tsx`, `apps/web/src/features/warehouse/components/detail.tsx`, `apps/web/src/features/warehouse/transfer/{use.transfer.ts,transfer.service.ts,transfer-form.schema.ts,transfer.labels.ts}`, `apps/web/src/features/warehouse/transfer/policy/policy.service.ts`, `apps/web/src/components/auth/can.tsx`, `apps/web/src/features/auth/use.permissions.ts`, `apps/web/src/test/warehouse/transfer/{transfer-form.schema.test.ts,transfer.routes.test.ts,use.transfer.test.tsx}`, `apps/web/src/test/warehouse/transfer/policy/use.policy.test.tsx`, `apps/web/src/test/setup.ts`, `apps/web/vitest.{logic,ui}.config.ts`, `docs/reviews/2026-11-21-warehouse-transfer-fe-security.md`.

Limitations:
- Read-only review without shell access: could not execute Vitest, typecheck, `check:conventions`, `check:arch`, or `verify-greps`.
- Scoped strictly to slice s5 test files; production defects observed in neighbor components (such as unconditional print menu items in `transfer-detail.tsx`, missing `handleApiFormError` in forms, and drifted stale-revision copy in `policy-card.tsx`) are left to their owning slices and only cited where s5 tests failed to catch or locked in the defect.
- Backend routes are absent from this worktree and deferred to post-merge integration per the review brief.

