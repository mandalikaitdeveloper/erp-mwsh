# RM Recommendation — FE impact and draft work order

This is a discovery artifact for [Responsive V2](README.md). It does not authorize execution.
The user selected [option A](README.md#selection-decision). The formal plan supersedes the preliminary task numbers below.

## Baseline and scope

- Use `origin/staging` at `e9a3cf334f0a8a61f8ad16cb8c590a3223528efd`. Refresh and compare the affected paths again before execution.
- Reuse the existing List Report, route loader, authorized data, server paging and dialogs. Keep the production shell and design tokens.
- Capture the same user, permissions, group, period, data and selection before and after each layout change.
- Bind Total Pembelian to the PU1 approved-or-allocated records. Never restore the removed Purchase route.
- Review the V2 desktop, tablet and phone renders before locking the visual target. Compare interactions against the live contracts.
- Check default preferences and restored preferences separately. Never reset a user's saved table configuration during a rollout.
- Do not copy fixture data, calculations, fake signers, local status mutations or HTML controls into ERP.

## Mockup parity inventory

| Reference | Preserve | Integration check |
|---|---|---|
| Desktop, ≥1024 px | Select, SKU and name on the left. Qty WO, Priority and detail on the right. One bottom scrollbar under the center. | Check visual seams, focus, native scrolling, keyboard, reorder, pin, unpin and reset. No second rail, group tabs or “Semua kolom” switch. |
| Tablet, 768–1023 px | Two cards per row at default density. Keep three aligned quantities and direct item actions. | Check portrait, landscape and split windows. Test an odd last item and long names. |
| Phone, <768 px | One card per row. Sticky search, filter, download and settings. Keep the gear last. | Verify icon labels and focus. The up arrow belongs beside pagination. Leave the bottom submit action full width when eligible. |
| Selection | X to clear, count, download and right-aligned Aksi. Keep interactive children independent of detail navigation. | Distinguish the entire unit, filtered results, selected materials and writable WOs. Recheck scope at action time. |
| Material detail | SKU, name, type, unit, status, Priority, Net Stock, recommendation, Qty WO, monthly Needs Buy and Total Need. | Retain manual zero overrides, horizon edits, supplier warnings, model states, WO operations and their permission checks. |
| Evidence | Stock, Safety Stock, stock with open PO, conditional Prodev reservation, MOQ, LT, Sales History, Open PO, Total Open PO, corrections and notes. | Keep formulas, history and edit entry points. Preserve service values, conditional columns and period anchors. |
| Filter and settings | Live search, draft filters, apply, reset, cancel, period, V2 display mode, hidden RM, group horizons and reload. | Preserve existing status choices, category data, shared horizon writes, role-specific period commands and legacy actions. |
| Unit panel | Actual stage, WO totals, three signature roles, expandable Draft PO and Riwayat. | Keep rejection notes, loading, blockers and signed dialogs. Show allocation totals only when known. Do not infer a distinct PO count. |
| Total Pembelian | Expand within the unit panel on demand for submit or approve holders. | Use PU1 data for WO, SKU, name, status, quantity, allocated, remaining and unit. Retain the server summary, retry and load more. Never total mixed units. |
| Persetujuan Bulan | Open the monthly sheet from the desktop toolbar or mobile period menu. | Keep existing unit links, filters, permissions and signed commands. The prototype only previews these flows. |
| Unduh | Group CSV and Print PDF before settings across widths. | Apply the authorized DS-B02 exception only to the four included views. Keep existing report contents and guards. |
| Pinning | Drag a whole series to either edge or use its menu. | Preserve one ID per series. Reject a pin that would remove usable center space. |
| Cross-page review | Keep the split visible under the selected count. | Verify the count, single removal, page jump, all-off-page selection and X. Verify option A before sign-off. |

## Candidate FE sequence

Paths use the [discovery abbreviations](README.md#codebase-findings). Every step belongs to FE after approval. Write failing behavior tests before logic changes.

| Step | Depends on | Change boundary and reuse | Required skill and rules | Verification |
|---|---|---|---|---|
| T1 | Decisions | Capture V2 and staging fixtures. Inventory every column, menu, grant and report field. Include both legacy and current flows. | frontend-design, frontend-testing · DS-F02, FU10 | AC1, AC8–9. Flag each unrepresented state. Resolve any visual difference before continuing. |
| T2 | T1 | Keep `ForecastRmList` as the shared state owner. Scope new presentation to included groups. Preserve `useForecastRmTableState` and `useTableReportSelection`. | frontend-route, frontend-testing · FD04–06, FT05, FU06 | AC1–3, AB3. Change page, sort, filters, user, period and group. Resize with unsaved changes. |
| T3 | T2 | Reuse `priorityGate` and `useActionRecommendationPriority` for row, card, detail and selection. Isolate bulk eligibility from report IDs. | frontend-auth, frontend-forms · FS01, FD03, FD05 | AC4–7, AC17. Assert exact IDs, expected versions, pending lock, failure and recovery. |
| T4 | T2, T3 | Compose the scoped toolbar from `RmFilterRow`, `PlanningToolbar` and existing settings. Preserve report helpers and period actions. | frontend-ui, export-csv, print-report · DS-B02, DS-G01, FD04, FU05 | AC3, AC6–7, AC12, AC18, AC23–24. Submit one URL change per apply. Test empty, selected and filtered exports. |
| T5 | T2, T3 | Adapt `getRmRecommendationColumns` and the existing grid. Keep any shared capability opt-in. Retain the existing monthly series IDs. | frontend-ui, frontend-testing · FU03, FU05, FU09 | AC8–13, AC25. Test one and twelve months, calendar rollover, preference restore, reduced width and unrelated tables. |
| T6 | T2, T3 | Render cards and detail from the same rows. Use existing WO, override, note and PO dialogs. Preserve draft and return focus by item ID. | frontend-ui, frontend-forms · FU01–05, FS01 | AC2, AC5, AC8–9, AC17–18. Check nested controls, touch, Back and keyboard. |
| T7 | T2, T3 | Scope the compact panel to RM. Reuse the monthly sheet, BlockerStrip, signers, allocation, history and PU1 totals reads. | frontend-ui, frontend-auth · FS01, FD05, FU04, DS-B01 | AC14–19, AC21–22, AC26. Check submit, reject, approve, revise, confirmed empty, act-as, stale reads and legacy fallback. |
| T8 | T4–T7 | Integrate and compare the complete workflow. Review the final FE diff and test excluded hosts. | frontend-testing, frontend-security-review, frontend-verify · FU03–06, FS01 | AC1–26 and AB1–5. Run focused Vitest cases, FE gate, UI suite and required security checks. Build if route, config or dependency changes. |

T4 through T7 have distinct presentation work after T2 and T3. This run remains inline.
Keep integration changes to `R/index.tsx` with one owner. Test T4 and T5 together before accepting report parity.

## Evidence required before implementation sign-off

1. Compare widths 320, 390, 767, 768, 820, 1023, 1024, 1440 and 1920 px. Include 200% zoom and a short viewport.
2. Select a non-first item, open detail, resize both ways and return. Check focus, scroll, filters, item ID and selection.
3. Repeat with a pending write and with validation errors. Verify one request and one result announcement.
4. Test inaccessible controls, missing grants, disabled reasons, empty results, pending reads, server errors and a version conflict.
5. Match CSV and print content to existing column IDs, query, selected IDs, Sales History periods and signature behavior.
6. Record each mismatch with the reference, staging behavior, affected role and proposed resolution. Wait for user agreement before a visible deviation.
7. Keep screenshots outside the repository. Use matched before-and-after pairs for desktop, tablet and mobile when a PR is authorized.

Runtime verification is pending. No implementation, review launch, push or issue creation belongs to this discovery artifact.
