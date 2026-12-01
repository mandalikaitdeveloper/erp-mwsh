# Frontend security evidence — item stock live (track fe, T13–T16)

Skill: frontend-security-review
Scope: apps/web
Diff: `git diff 81744a049..HEAD -- apps/web` (HEAD 9c6881dc9 at review time; 55 files, source and tests)
Plan: `docs/plans/2026-12-01-item-stock-live.md`, task T17 (checkpoint; no fix in this review)

Section result: Authorization (FS01) — pass, with one item "verify after merge" (V1).
Section result: Tokens, transport, env, redirects (FS02, FS04, FS05, FS07) — pass, no change in the diff.
Section result: Rendering and print (FS03) — pass.
Section result: Errors (FS06) — pass.
Section result: Client trust, URL state, idempotency (FS09–FS12) — pass, one low finding (F1) and one info note (I1).

Entry points reviewed: 8

| Entry point | Hook / service | Backend route and key | UI layers |
|---|---|---|---|
| `/warehouse/item-stock/fg/` and `/rm/` (Daftar, Ringkasan) | `use.stock.ts` → `stock.service.ts` | `GET /{T}`, `/{T}/summary`, `/{T}/locations`: `requirePerm(keys.itemStock{Fg,Rm}Read)` (`stock.route.ts:56-62`) | menu `perm` (`sidebar.config.ts:162,168`), `beforeLoad` `requirePermission`, reader gate in `useItemStockReader` |
| `/warehouse/item-stock/{fg,rm}/$itemId/kartu-stok` (new) | `use.card.ts` → `card.service.ts` | `GET /{T}/:itemId/card`: planned key `read` of the type (`item-stock-live/api.md` line 20); the route is not in this worktree yet | `beforeLoad` `requirePermission` with `itemStock{Fg,Rm}Read` (both routes), reader gate in `useItemStockCard`; no menu entry by design (opened by the SKU link) |
| Adjust panel (`stock-adjust-panel.tsx`) | `useFormItemStockAdjust` → `useCommandOutcome` → `stockService.adjust` | `POST /{T}/adjust`: `requirePerm(keys.itemStock{Fg,Rm}Write)` + `limitWrites` + 16 KB body limit (`stock.route.ts:64-65`) | row button only with `has(itemStockWriteKeyOf(type))` (`stock-daftar.tsx:36-37`); the "Simpan" and "Kirim Ulang" buttons need `canSave` (`stock-adjust-panel.tsx:87`) |
| Reports CSV and print of Daftar and Ringkasan | `useActionItemStockReport`, `useActionItemStockSummaryReport` | `POST /{T}/report/*` and `/{T}/summary/report/*`: read key (`stock.route.ts:67-75`) | `<Can>` around the buttons (`stock-report-buttons.tsx`) |
| SKU link in Daftar and Ringkasan | `ItemStockSkuLink` (`stock-columns.tsx:22`) | same route as the Kartu Stok | the list already needs the read key of the type |
| SKU link in the Detail Gudang tab | `tab-columns.tsx:88` | `GET /:slug/item-stock`: `warehouse:stock:read` + Warehouse scope (`tab.route.ts:23`) | link only when `canOpenCard` (`tab-section.tsx:61`); else plain text |
| Navigation search (sidebar entries) | `navigation-search.ts` | none | built from the permission-filtered sidebar (`navigation-search.test.ts` covers it) |
| URL state of the Kartu Stok page | `validateItemStockCardSearch` (`card-state.ts:31`) | `QueryItemStockCardSchema` (shared) | field-by-field fallback; unknown keys are dropped |

Findings:

1. **F1 — Low — `apps/web/src/app/(application)/warehouse/item-stock/fg/$itemId/kartu-stok.tsx:21` and `.../rm/$itemId/kartu-stok.tsx:21` (FD03, FS11).** The `$itemId` path param goes to the request without the shared `ParamItemStockCardSchema` (`packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:100`, `z.guid`). The path is encoded with `encodeURIComponent` (`card.service.ts:15`), so there is no path injection or traversal. A typed or pasted link with a bad id costs one request per read, the API answers 422, and the page shows "Kartu stok gagal dimuat. Coba lagi." with a "Coba Lagi" button that can never succeed.
2. **I1 — Info — `apps/web/src/features/warehouse/item-stock/card/components/card-columns.tsx:52` (FS11, data exposure).** The "Oleh" column shows the `actor` email of each movement, and the Kartu Stok has no Warehouse scope (README BR18). A user with only `warehouse:item-stock:{fg,rm}:read` sees the posting account of every Warehouse. This follows the design (`item-stock-live/api.md` line 57 and the opname `created_by`). The email goes only into the rendered text, never into a URL, a query key, or a log. No fix in `apps/web`.
3. **V1 — verify after merge — Kartu Stok backend route.** The `be` track has no route `GET /{T}/:itemId/card` in this worktree (`grep` of `apps/api/src` and `packages/shared/src` for `itemId/card` finds nothing). The check "the backend `requirePerm` matches the UI key" is not done for this route. After the `be` merge, confirm: `requirePerm(keys.itemStockFgRead)` on `/fg/:itemId/card` and `requirePerm(keys.itemStockRmRead)` on `/rm/:itemId/card`, `limitReads`, `validate("param", ParamItemStockCardSchema)`, and the route placed after the static paths. The whole-branch CODE review checks it against the real route (`feature-execute` §4).

Checked, no issue:

- **Authorization.** Both Kartu Stok routes and both list routes call `requirePermission(context.store, PERMISSIONS.warehouse.itemStock{Fg,Rm}Read)`. Keys come from `PERMISSIONS` (no raw string). The key names and the backend list routes match (`permissions.ts:151,155`; `stock.route.ts:56-62`). The Adjust control has two layers (row button and panel buttons) with the write key of the type. The tab SKU link has the read key of the item type, and `itemType` (`FG` or `RM`) selects the key and the route together. No inline super-admin logic.
- **FA02, no local wire schema.** The added source has one `z.object`: `ItemStockCardSearchSchema` (`card-state.ts:14`). It is URL state built from the `shape` fields of the shared `QueryItemStockCardSchema` and the shared `PeriodMonthSchema`. `ItemStockRouteSearchSchema` extends the shared query. `card.service.ts` and `stock.service.ts` parse every answer with a shared schema. No `z.coerce`.
- **Item id and path.** `encodeURIComponent(itemId)` in `card.service.ts:15`. The SKU link puts the item id in the path, not the SKU (`stock-columns.tsx:22-25`).
- **URL search params.** `validateSearch` falls back field by field (`parseSearchFieldByField`). Keys are Warehouse slug, condition, month range, page, take, sort, and the SKU or name search. No personal data. The range rule is the shared one (`checkMonthRangeSearch`). An old Daftar link with `period_month` still loads and the Daftar query no longer sends it (`toDaftarQuery`).
- **Idempotency (FS10, FS12).** The Adjust panel never creates a key. `useFormItemStockAdjust` passes the key from `useCommandOutcome` into `stockService.adjust` (`use.stock.ts:128`), which sets `throwOnUnknownOutcome` and the `isCurrent` identity guard (`stock.service.ts:44-54`). The diff removes the month field only. The body has `item_id`, `location_slug`, `mode`, `qty`, `reason` (`toItemStockAdjustCommand`), with no month and no `stock_condition`. A reopened panel restores the sent values (`attemptFormValues`), so a resend keeps the payload. The panel is read-only while the outcome is uncertain (`fieldsDisabled`). `useSingleFlight` and the outcome layer refuse a second send in flight. No `new Date()` in the body.
- **XSS.** No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `window.location`, `localStorage`, `sessionStorage`, `import.meta.env`, or `console.*` on the added lines (grep of the source diff, 0 hits). The Kartu Stok renders `reason`, `actor`, `sku`, and `name` as React text. The page has no CSV or print path (ui.md A4), so a typed `reason` never reaches a spreadsheet or a print window. The Daftar and Ringkasan print path goes through `printTableReportInHost` (`print-report.ts`), which calls `escapeHtml` on every interpolated value, including column labels and cell values.
- **Errors.** `StockLoadError` shows a fixed Indonesian text (a 429 has its own text), never `error.message`, `error.stack`, or a body. A Zod parse failure in a service shows the same generic text. The Adjust panel shows `ApiClientError.message` (backend text) or `FAILED_SAVE_MESSAGE`. Report 429 uses `REPORT_RATE_LIMIT_MESSAGE`.
- **Client trust.** The Kartu Stok summary (`opening_qty`, `in_qty`, `out_qty`, `closing_qty`) and each `balance_qty` come from the response and are only formatted (`CardSummary`, `stockQtyText`). The Adjust panel computes no balance. The Ringkasan columns read `opening_qty`, `in_qty`, `out_qty`, `closing_qty`, `available_qty` from the response. The report body carries filters and column keys only.
- **Tokens, redirects, env.** No change to auth, token, redirect, or env files. No new `fetch`; all calls use `apiFetch` or `apiFetchBlob` inside a service. The loader prefetch ignores a failure (`.catch`) and the page reads again.
- **Dependencies.** No change to `package.json` in `apps/web`, so `check:audit` does not apply.

Coverage (owasp.md):

- Access control: three layers on every screen; backend keys match for the list, Adjust, and report routes; the Kartu Stok route is V1.
- Injection: no raw SQL or HTML on the web side; path encoded; print escaped.
- Idempotency and race conditions: one key per attempt from `useCommandOutcome`; lost-answer path keeps key and payload; `useSingleFlight` guards the click.
- N+1: one request per read; the Kartu Stok runs one extra read only on a 404 for the Warehouse (`MissingLocation`); no request per row or in a loop.
- Sensitive data: the `actor` email is rendered text only (I1); no personal data in URLs or query keys (the query key holds the account id, as in the other item stock reads).
- Error handling: generic Alerts; backend text only in the Adjust field or message line.

Remediation: (planned, not applied in this checkpoint)

- F1: in `card-screen.tsx`, test `ParamItemStockCardSchema.safeParse({ itemId }).success` before the read. For an invalid id keep the query idle (`skipToken`) and show the existing "Item tidak ditemukan." state. Add one UI test for a non-GUID id and assert that `apiFetch` is not called.
- I1: no change in `apps/web`. The `be` review confirms that the key without Warehouse scope is the accepted design (README BR18). If the product owner wants scope, the backend adds it and the web code stays as it is.
- V1: after the `be` merge, the whole-branch CODE review checks the route, the key, the rate limit, and the param validation listed above. Record the result in the review file of that gate.

Re-review: pending (no fix applied yet; the scan `bun run check:security -- --base <merge-base> --head HEAD` runs after the fixes are committed). Gate and tests at review time: `apps/web gate` exit 0 (0 error, 1 warn in `integration-client-form.schema.ts`, not in this diff; 529 files and 5047 logic tests passed), `test:ui src/test/warehouse src/test/layout` exit 0 (41 files, 534 tests passed).

Status: PASS
