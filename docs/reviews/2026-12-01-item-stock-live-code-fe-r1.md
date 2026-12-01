# CODE review r1 — item stock live, track fe

Reviewed SHA: dfdb17266 (feature/live-stock-fe) · Diff: 81744a049..dfdb17266 -- apps/web (55 files; routeTree.gen.ts generated, not reviewed) · Reviewer: codex:gpt-6-luna, effort high (Orca workers, 11 slices of 5 files, detached review worktree) · Builder: claude:sonnet (T13–T17; codex:gpt-6.1-terra failed T13 twice, no code) · Round: 1
Review worktree `git status --short` before and after: clean.

Verdict (round): REVISE — 2 medium before dispositions; 1 open after dispositions.

| Slice | Dispatch | Files | Verdict |
|---|---|---|---|
| 1 | ctx_2a4e82be927d | kartu-stok routes (fg, rm), card-state, card.queries, card.service | APPROVED |
| 2 | ctx_99d780763397 | card components (columns, filter-row, screen, states, summary) | APPROVED |
| 3 | ctx_7d67890b7ebd | use.card, card-invalid-id, card-screen, card-state, card.queries tests | APPROVED |
| 4 | ctx_32b942f757c1 | card.service.test, link-mock, sku-link.test, use.card.test, item-stock-routes.test | APPROVED |
| 5 | ctx_a1ad94435cab | stock-adjust-form, stock-adjust-panel (+test), stock.schema (+test) | REVISE |
| 6 | ctx_a86cbcf9cc75 | stock-columns (+test), stock-daftar, stock-filter-dialog, stock-list.test | APPROVED |
| 7 | ctx_0849744d081f | stock-empty-state, stock-load-error.test, stock-ringkasan, use.month-range (+test) | APPROVED |
| 8 | ctx_889ec6da1d5e | stock-report-buttons (+test), stock-report (+test), stock-state | APPROVED |
| 9 | ctx_d389a4ba1262 | stock-state.test, stock.queries.test, stock.service.test, use.stock (+test) | APPROVED |
| 10 | ctx_a60d6772b1ac | tab-columns, tab-section (+test), tab.service.test, use.tab.test | REVISE |
| 11 | ctx_96a611f7f957 | sidebar.config + 4 layout tests | APPROVED |

## Findings

- id: S10-F1
  severity: medium
  rule: FU10 / DS-B02 / frontend-design Lists
  path: apps/web/src/features/warehouse/item-stock/tab/components/tab-section.tsx:103
  evidence: DataTable renders at line 103 with no toolbar/title/count/reload/column controls, while ui.md Screen design decisions says "one table toolbar for counts, column settings, and export" and Fiori list toolbar behavior is explicitly required in the reviewed design.
  fix: Add the standard table toolbar with item count, reload, and column settings; omit export only if this read-only tab's contract excludes it.
  disposition: accepted. `.agents/skills/frontend-design/references/list-and-table.md` → "Table toolbar and title": one toolbar immediately above the column headings (DS-B02, DS-B04); the user required the Fiori behavior at the start bundle (plan N6). The tab gets the shared toolbar (title "Item FG (n)" or "Item RM (n)", reload, column settings), no export (the tab has no report endpoint). The records task updates ui.md (the tab decision said "unchanged floorplan").

- id: S5-F1
  severity: medium
  rule: DS-M07 / DS-W03
  path: apps/web/src/features/warehouse/item-stock/stock/components/stock-adjust-form.tsx:21
  evidence: UNCERTAIN_MESSAGE says "Pilih Kirim Ulang untuk memastikan," but the panel renders "Kirim Ulang" only when outcome.canResend (stock-adjust-panel.tsx:186-193, 268-272). If resend is unavailable, the instruction offers no actionable next step.
  fix: Make the uncertain description match the available action and conditional state.
  disposition: rejected with evidence. The text is the DS-M07 standard wording (`docs/DESIGN.md:699`), used by the item and purchase modules (`features/item/item-messages.ts`, `features/purchase/tracking/components/tracking-shipment-outcome.tsx`). This diff does not change it (`git diff 81744a049..dfdb17266 -- stock-adjust-form.tsx` has no UNCERTAIN_MESSAGE line). When resend is not possible (409, 429, a changed session), the parent ui.md "Adjust panel texts" shows the server message or "Sesi berubah. Muat ulang halaman." instead. A wording change belongs to DESIGN.md for every module, not to this change.

Candidate lessons: none (S10-F1 is the N6 checklist item 4 "one toolbar" missed for the tab in T14; L390 already holds the rule that the fe spec quotes the checklist).
