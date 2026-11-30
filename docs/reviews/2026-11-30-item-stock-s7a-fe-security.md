# Frontend security evidence — item stock S7a (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/item-stock, apps/web/src/app/(application)/warehouse/item-stock, apps/web/src/features/warehouse/components/detail.tsx (Stok tab), apps/web/src/features/warehouse/item-stock/tab, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts, apps/web/src/lib/clean-trash-message.ts, apps/web/src/features/item/fg/use.fg.ts, apps/web/src/features/item/rm/use.rm.ts, apps/web/src/features/item/item-messages.ts
Findings:
1. F1 [FS10, FS12, Medium] `apps/web/src/features/warehouse/item-stock/stock/components/stock-list-screen.tsx:57` unmounted the Adjust panel on close, and `stock-adjust-panel.tsx:61,64,202` kept the pending attempt only inside that panel. After a lost answer, a reopen created a new key (`stock-adjust-form.tsx:39`), so a committed first request could be adjusted twice. Fixed in `df192a70d`.
2. F2 [FS01, Low] `apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-panel.tsx:97` submitted without a write-key check. The only gate was the action column in `stock-daftar.tsx`. Fixed in `6913b1dcd`, typed in `d29f7e8cf`.
3. F3 [FS03, Low, L057] `apps/web/src/features/warehouse/item-stock/stock/components/stock-report-buttons.tsx:17-31` used the default `printTableReport` popup, not `printTableReportInHost`. The HTML values were already escaped (`apps/web/src/lib/utils/print-report.ts:21`, `:231-232`, `:339-343`), so no XSS path existed. Fixed in `326937d3b`.
Remediation:
1. F1: fixed in `df192a70d`. `StockListScreen` holds the attempt of a lost answer per type and item (`stock-list-screen.tsx`). A reopened panel starts uncertain with the same values and key, and Kirim Ulang resends them. A saved adjust or a refused resend clears the attempt. Tests: "Adjust after a lost answer (FS10, FS12)" in `stock-list.test.tsx` (2 tests). The uncertain texts are the existing wording of `item-messages.ts` and the panel: title "Status penyimpanan belum pasti"; message "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali."; close title "Tutup tanpa memastikan status?"; close description "Periksa daftar stok sebelum mengadjust lagi agar tidak ganda." The orchestrator adds these to ui.md in T28. Known limit: the held attempt lives in the list screen, so leaving the route clears it.
2. F2: fixed in `6913b1dcd`, with the type fix in `d29f7e8cf`. `itemStockWriteKeyOf(type)` in `stock-state.ts` gives the write key of the type; the Daftar action and the panel use it. Without the key the panel hides Simpan and Kirim Ulang, and `onSubmit` returns without a request. Tests: "stock adjust panel: the write key (FS01)" in `stock-adjust-panel.test.tsx` (3 tests). The API `requirePerm` stays the authority.
3. F3: fixed in `326937d3b`. Both report hooks pass `print: printTableReportInHost` (`stock-report-buttons.tsx`), as the item and forecast reports do. Test: "prints through the host print path, and the cells stay escaped (FS03)" in `stock-report-buttons.test.tsx`. The spy hands the call to the popup stand-in, because jsdom has the host APIs; the escaped HTML is checked in the popup.
Re-review:
- RED and GREEN per finding:
  - F1: RED with the attempt not passed to the panel: 2 of 2 new tests failed (the reopened panel showed no uncertain notice). GREEN: `test:ui src/test/warehouse/item-stock/stock/stock-list.test.tsx src/test/warehouse/item-stock/stock/stock-adjust-panel.test.tsx`: 2 files, 36 tests passed.
  - F2: RED: 3 of 3 new tests failed (Simpan shown to a reader; one save request sent from a reader). GREEN: the same two files, 39 tests passed.
  - F3: RED: `printTableReportInHost` called 0 times. GREEN: `test:ui src/test/warehouse/item-stock/stock/stock-report-buttons.test.tsx`: 1 file, 11 tests passed.
- `bun run --cwd apps/web test:logic src/test/warehouse`: 32 files, 246 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse`: 31 files, 366 tests passed.
- `bun run --cwd apps/web typecheck:heap` (`tsc --noEmit`): no error output after `d29f7e8cf`. Before that commit it failed on two `PermissionKey` callers.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts`: `verify-greps: no hit (6a-6i, 10634 added line(s))`.
- Not run here: `bun run check:security`. The O7 scan runs after the commit (flow §7).
- Verify after the `be` merge: (a) the adjust route returns 403 without `warehouse:item-stock:{fg,rm}:write`; (b) the report routes accept the read key (api.md); (c) the CSV route escapes formulas on the server; (d) a 4xx answer of the adjust route is not cached under the key, so a changed payload is not replayed as an old error ([Guessing]).
Status: PASS
