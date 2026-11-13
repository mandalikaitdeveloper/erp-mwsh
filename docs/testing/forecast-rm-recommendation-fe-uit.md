# Forecast RM Recommendation — FE verification

Scope: approved 2026-10-06 RM Recommendation specification. Backend/shared
implementation belongs to OpenCode; this checklist covers frontend consumption.
Browser verification explicitly declined by user on 2026-10-06. Items below are
manual acceptance scenarios, not claimed browser passes.

## UI and calculation corrections (2026-10-06)

- [x] Restore the ungrouped Master RM table to independent-engine columns/cells; rename its sidebar/page label to Master RM.
- [x] Align all four RM PDF layouts with Forecast FG and supported Legacy print behavior; verify distinct titles, engine/planning sources, whole-number display, overrides and horizon metadata. PDF rounding preserves underlying calculation precision.
- [x] Separate page actions from full-width responsive filters.
- [x] Use dedicated recommendation renderers and consistent semantic table cells.
- [x] Preserve fractional quantities in recommendations, override source and WO.
- [x] Compare cumulative RM coverage in exact hundredths.
- [x] Recalculate FG-active monthly buy flags from the effective source.
- [x] Read planning source/stock/overrides/pages from one bounded snapshot.
- [x] Horizon dialog identifies the material, offers quick choices, and previews the selected period range, including year rollover.
- [x] Needs Buy tooltip uses bounded width, spacing, source/status hierarchy and wrapping warning text.
- [x] Monthly Sales/Needs Buy/Open PO labels appear once in headers; body values align with their periods and keep period-specific controls.
- [x] Total Need displays amount/horizon inline; its tooltip explains the two-month comparison and recommendation horizon.
- [ ] Browser visual verification excluded by user again for this scope.

## Legacy table follow-up (2026-10-06)

- [x] Review complete legacy Recommendation page and table interactions.
- [x] Separate recommendation columns from master engine columns.
- [x] Match supported legacy column sequence and compact month tiles.
- [x] Preserve backend values; show horizon, override and cumulative Net Stock indicators.
- [x] Open override through monthly tile and initialize per-row horizon from saved value.
- [x] Scope row horizon mutation to one RM; keep bulk selection independent.
- [x] Open existing PO details for positive and zero month quantities.
- [x] Verify recommendation export consumes actual recommendation column order.
- [ ] Browser/mobile/keyboard visual verification remains excluded by user.

Evidence: [table verification](../superpowers/reviews/2026-10-06-rm-legacy-table-verification.md).

## Group navigation follow-up (2026-10-06)

Latest refinement supersedes inline tabs below: categories now live only in
sidebar navigation; the page uses a category heading. Legacy-inspired selection
actions are contextual. WO hidden view is accessed through a compact action.

- [x] Remove redundant inline group tabs and visibility dropdown.
- [x] Hide master sidebar and redirect its URL while FG Forecast is active.
- [x] Preserve FFO/FP Import/FP Local categories in active and inactive modes.
- [x] Preserve category on search reset; show bulk actions only after selection.
- [x] Verify RM-only reader can resolve FG mode without gaining write/FG-group access.

Latest evidence: [layout verification](../superpowers/reviews/2026-10-06-rm-layout-verification.md).

- [x] Replace group dropdown with Semua RM / FFO / FP Import / FP Local tabs.
- [x] Add matching permission-gated sidebar entries with exclusive active state.
- [x] Preserve RM period/filter query values and reset page on group navigation.
- [x] Apply missing additive dev migration after validated backup; counts preserved.
- [x] Verify development API returns HTTP 200 for all four group views.
- [ ] Verify browser rendering; user declined browser verification.

Evidence: [group navigation verification](../superpowers/reviews/2026-10-06-rm-group-navigation-verification.md).

| Scenario | Expected result | Browser evidence |
| --- | --- | --- |
| FG active | Source FG → BOM; server planning monthly needs and Safety displayed; engine run/reset absent | Not run |
| FG nonactive | Independent RM engine run/adjust/ratio/reset retained; planning override separate | Not run |
| Supplier grouping | All/FFO/FP Import/FP Local in URL and request; invalid priority remains in All | Not run |
| Combined filters/reload/reset | Period preserved; search/status/group/visibility reload consistently; reset clears filters | Not run |
| Bulk horizon | Selected current rows only, 1–12 months; no automatic Work Order | Not run |
| Monthly override | Zero accepted, blank/negative rejected; locked month disabled; reset restores source | Not run |
| Two-month benchmark | Server comparison shown even effective horizon is one month | Not run |
| Hide/unhide | Existing eligible Work Orders only, selected period; Purchase coverage unchanged | Not run |
| Context change | Changing period/filter/page/source clears selection and open dialogs | Not run |
| CSV/PDF | Actual visible column order, selected IDs, filters and period; full filtered dataset when none selected | Not run |
| PDF metadata | Source mode remains identified when source column hidden; user identity escaped | Not run |
| Open PO and Work Order | Existing dialogs and period semantics retained | Not run |
| Permission/error states | Read-only users cannot mutate; backend errors keep override dialog open | Not run |
| Responsive/accessibility | Mobile wrapping, keyboard/focus, light/dark contrast | Not run |

Automated results and outstanding quality gates are recorded in
[`rm-recommendation-fe-verification`](../superpowers/reviews/2026-10-06-rm-recommendation-fe-verification.md).
- [x] Master RM omits Total Need, recommendation, WO, Net Stock and every Open PO column/filter/action; grouped recommendations retain them. Stale PDF/CSV preferences cannot restore removed columns.
- [x] Align RM page heading/actions, filter card spacing and table density with Forecast FG; retain responsive wrapping and Master/group-specific controls. Browser verification remains declined.
- [x] Remove RM list-count banner; expose bulk material picker without table selection, retain selected actions and verify exact-period Hide RM payload and preservation of table selection after bulk horizon.
- [x] Place bulk controls inside the filter panel, right-aligned on desktop; keep visibility navigation left and selected actions above the table. Verify export actions remain in the page heading.
- [x] Round the displayed recommendation quantity to whole numbers, matching RM PDF formatting; retain backend precision and raw-quantity purchase status.

## WO approval in Recommendation (2026-10-23)

Plan: [`2026-10-23-recommendation-approval`](../plans/2026-10-23-recommendation-approval.md).

| Scenario | Expected | Result |
|---|---|---|
| Columns | Qty WO, Koreksi (quantity + reason), Status WO replace the single Work Order column, under one "Work Order" group header (colspan 3; other headers span both rows); export keeps the leaf ids; Material cell has no correction badge | Automated (`recommendation-columns.test.tsx`, `index.test.tsx`); visual not run |
| Row color | Approved: green left strip + light tint; Koreksi: red strip + tint; Pending and Belum ada: no color | Automated (class names); visual not run |
| Review action | DRAFT row with a purchase category shows Review for a user with the category approve or correction key | Automated |
| Hidden action | No category key, no purchase category ("Supplier prioritas belum valid"), APPROVED, or read-only archive: no Review button | Automated |
| Approve | Calls the candidate approve endpoint of the row category with the Work Order version and the start period | Automated (`recommendation-work-order-dialog.test.tsx`) |
| Correction | Saves with the correction version; delete asks for confirmation (same panel as Purchase Draft) | Automated (save); delete covered by `candidate-work-order-panel.test.tsx` |
| After approve | Dialog shows APPROVED without actions; row turns green after the list refetch | Automated (dialog); visual not run |
| Purchase Draft | Panel unchanged for rows with a Work Order | Existing tests |
| Correction without WO | A row without a Work Order shows Review for the correction key; the dialog "Koreksi Rekomendasi" has no Approve; a saved correction turns the row red (Koreksi) | Automated (`recommendation-columns.test.tsx`, `recommendation-work-order-dialog.test.tsx`); backend `buckets.routes.test.ts`, `rm-forecast.work-order-correction.service.test.ts` |
| Status WO filter | Semua / Kosong / Pending / Koreksi / Approved; sends `work_order_review`, resets page and with Reset | Automated (`index.test.tsx`, `planning-state.test.ts`); backend `rm-planning.scope.test.ts` |
| Header drag | Drag the "Work Order" group header (moves its 3 columns), a leaf inside the group, and other headers; pinned headers do not drag | Automated (`column-order.test.ts`, `data-table-grid.test.tsx`); visual not run |
| PDF columns | Recommendation PDF leaves out Koreksi (`recommendation_correction`); CSV keeps it; physical stock stays after Net Stock | Automated (`index.test.tsx`) |
| Layout | No Needs Buy legend line above the table; the filter card has no bottom padding, so the table sits closer to the filters | Automated (legend absent); visual not run |


## Work Order quantity entry (2026-11-13)

Route: `/forecast/rm?group=FFO&start_month=11&start_year=2026`.
Account: isolated planner with `forecast:rm:read` and `forecast:rm:workorder-write`.
Viewport: Chrome desktop at 1440 × 900. Three synthetic materials in a disposable database.

| Case | Result |
| --- | --- |
| Open Buat WO | The quantity field has focus. Typing `12345` replaces the prefilled `0`. |
| Enter a quantity with a leading zero | Typing `0123` displays `123`. Typing `0.75` preserves the fractional quantity. |
| Save by Enter and click | Both sent one PUT each with the same payload shape. Both returned a `DRAFT` with quantity `123.45`. |
| Reload and reopen | The saved value was present after reload. A separate Enter run verified `12345`. |
| Clear the quantity | Enter and click showed the field error and sent no save request. The existing draft retained its quantity. |
| Clear the initial zero on a new Work Order | Enter showed the field error. The material had no Work Order after reload. |
