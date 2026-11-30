# Frontend security evidence — item stock S7a (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/item-stock, apps/web/src/app/(application)/warehouse/item-stock, apps/web/src/features/warehouse/components/detail.tsx (Stok tab), apps/web/src/features/warehouse/item-stock/tab, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/lib/clean-trash-message.ts, apps/web/src/features/item/fg/use.fg.ts, apps/web/src/features/item/rm/use.rm.ts, apps/web/src/features/item/item-messages.ts
Findings:
1. F1 [FS10, FS12, Medium] `apps/web/src/features/warehouse/item-stock/stock/components/stock-list-screen.tsx:57` unmounts the Adjust panel on close (`setAdjusting(null)`), and `stock-adjust-panel.tsx:61,64,202` keeps the pending attempt (`attemptRef`) only inside that panel. After a lost answer, the user confirms "Tutup", then opens Adjust again for the same row with the same values. `stock-adjust-form.tsx:39` then creates a new key through `crypto.randomUUID()`. If the first request committed, the stock is adjusted twice. FS10 says the key must not renew on a reopen while the outcome is uncertain. The texts of this path ("Status penyimpanan belum pasti", "Tutup tanpa memastikan status?", "Periksa daftar stok ...", `stock-adjust-panel.tsx:26-31`) are not in `docs/modules/warehouse/item-stock/ui.md`.
2. F2 [FS01, Low] `apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-panel.tsx:97` submits without a write-key check. The only gate is `has(ADJUST_KEY[type])` in `stock-daftar.tsx:51-52`, which hides the action column. The API still answers 403, so no data leaks. The recipe track fixed the same gap in its sheet (F3 of `docs/reviews/2026-11-30-production-recipe-fe-security.md`).
3. F3 [FS03, Low, L057] `apps/web/src/features/warehouse/item-stock/stock/components/stock-report-buttons.tsx:17-31` passes no `print` option. `use-table-report-actions.ts:10` then uses the default `printTableReport` (`apps/web/src/lib/utils/table-report.ts:23-24`, `window.open("", "_blank")` with `document.write`). The item, forecast, and recipe reports pass `printTableReportInHost`. The HTML values are escaped (`apps/web/src/lib/utils/print-report.ts:21`, `:231-232`, `:339-343`), so no XSS path was found.
Remediation:
1. F1: open. Recommended fix for the continuation: keep the pending attempt in `StockListScreen` per row until the outcome resolves, so a reopen of the same row and payload reuses the key. Add a test for "reopen after a lost answer sends the same key". The alternative, blocking close while uncertain, changes ui.md and needs the SA and ARC positions. The orchestrator decides.
2. F2: open. Add `if (!has(ADJUST_KEY[type])) return;` in `onSubmit`, with a test that a user without the write key sends no request.
3. F3: open. Pass `print: printTableReportInHost` in `useDaftarReport` and `useRingkasanReport`, with a test on the print host call.
Re-review:
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts` before the fix: 1 hit, FD05 `client.fetchQuery(` at `apps/web/src/test/warehouse/item-stock/stock/stock.queries.test.ts:47`. After the fix: `verify-greps: no hit (6a-6i, 10443 added line(s))`.
- `bun run --cwd apps/web test:logic src/test/warehouse/item-stock/stock/stock.queries.test.ts`: 1 file, 4 tests passed.
- `bun run --cwd apps/web test:logic src/test/warehouse/item-stock`: 8 files, 63 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse/item-stock`: 4 files, 54 tests passed.
- `bun run --cwd apps/web typecheck:heap` (`tsc --noEmit`): no error output.
- Grep of the scope for `dangerouslySetInnerHTML`, `innerHTML`, `document.write` (outside the print builder), `localStorage`, `sessionStorage`, `console.`, `import.meta.env`, `window.location`, `href=`, `target=`, `eval(`: no hit.
- Not run here: `bun run check:security`. The O7 scan runs after the commit (flow §7). This file has no `Status: PASS` until F1 to F3 close.
- Verify after the `be` merge: (a) the adjust route returns 403 without `warehouse:item-stock:{fg,rm}:write`; (b) the report routes accept the read key (api.md); (c) the CSV route escapes formulas on the server; (d) a 4xx answer of the adjust route is not cached under the key, so a changed payload is not replayed as an old error ([Guessing]).
Status: OPEN
