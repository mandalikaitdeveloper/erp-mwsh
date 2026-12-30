# Purchasing review · round 1

Reviewed commit: f895d1d8621f088fb6519e34d1cece34eae660cf
Reviewer: Claude Code · Opus · high

Verdict: REVISE

Summary: Three medium defects are open, all in the new PO draft editor: two in the sticky header's scroll handling and one stale-data notice hidden behind that header. I found no high-severity issue, and no permission, unsaved-edit or payment-filter regression. F1–F3 come from reading the code and CSS; none was reproduced in a browser.

Findings:

**Medium**

- id: F1
  severity: medium
  rule: FU05, DS-A02
  path: `apps/web/src/features/purchase/po/components/po-detail-navigation.tsx:52-56, 67-70, 93` (with `:37-50`)
  evidence:
  - **Trigger:** open a saved draft with the summary unpinned. Scroll down, focus a field such as qty, then scroll to the top without leaving the field.
  - **Cause:** at `scrollTop < 12`, `setCompact(false)` re-runs the layout effect. `resize()` then calls `keepFieldVisible()`, and `main.scrollBy` jumps back to the focused field, which is now off screen. The first scroll past 112 px does the same in the other direction when a field near the top has focus.
  - **Impact:** the buyer cannot stay at the top of the form to check the header or supplier while a lower field keeps focus.

  fix: Call `keepFieldVisible` only on `focusin` and on a real `main` or visual viewport resize. A header height or `compact` change should only update `--object-page-header-h`.

  **Author disposition — accepted.** R4 separates header measurement from visibility checks. Chromium now stays at offset zero with the third payment field focused.

- id: F2
  severity: medium
  rule: FU05
  path: `apps/web/src/features/purchase/po/components/po-detail-navigation.tsx:39, 48-50, 62`
  evidence:
  - **Trigger:** press the mouse on an unfocused section button or combobox that is partly behind, or within 12 px of, the sticky header or footer. "Tambah Item" is one example.
  - **Cause:** in browsers that focus buttons on mousedown (Chrome, Firefox), `focusin` runs `scrollBy` before mouseup. The control moves from under the pointer, so mouseup lands on another element.
  - **Impact:** the click does nothing and the page jumps. The reviewed PO tests have no case for `focusin` or `scrollBy`.

  fix: Skip the scroll for pointer-initiated focus (a pointerdown flag or `:focus-visible`), or limit it to text inputs. Add a regression test for F1 and F2.

  **Author disposition — accepted.** R4 suppresses scrolling while pressing a control. One click on the partially visible add action changed the row count from one to two.

- id: F3
  severity: medium
  rule: FU04
  path: `apps/web/src/features/purchase/po/components/po-form-page.tsx:82-90`
  evidence:
  - **Trigger:** a background refresh of the draft fails while cached data exists.
  - **Cause:** the notice "Data terbaru gagal dimuat..." sits directly above `FormBody`, and the capability guard adds no wrapper. The new header there is opaque and has `z-20 -mt-4 md:-mt-6` (`po-detail-navigation.tsx:135`). It covers the lower 24 px of a one-line, roughly 32 px notice on md and up, and 16 px on mobile. The base page had no negative margin here.
  - **Impact:** the notice text and most of "Coba lagi" are hidden, so the buyer may edit stale data without knowing.

  fix: Render the notice below `PoDetailNavigation`, as the approval-policy error already does at line 159.

  **Author disposition — accepted.** R4 places retry after navigation. A simulated HTTP 429 left the button accessible at 390 and 1440 px.

**Low**

- id: F4
  severity: low
  rule: DS-G06, FU04
  path: `apps/web/src/features/purchase/po/components/po-approval-table.tsx:196-206`; `approval-route.tsx:36, 52-53`
  evidence: The page number is not clamped. On a page past the end (an old URL, or after approving the last row), the unfiltered list says "Tidak ada PO yang menunggu keputusan Anda." while the title count shows pending POs.
  fix: Go to the last valid page, or show the "Tidak ada catatan di halaman ini." style of message that `po-deletion-audit-page.tsx` uses.

  **Author disposition — accepted.** R5 distinguishes out-of-range pages from empty queues with and without filters. Paging remains available.

- id: F5
  severity: low
  rule: -
  path: `apps/web/src/features/purchase/po/components/po-list-table.tsx:23-25, 198`; `apps/web/src/components/ui/table/data.tsx:426`
  evidence: The draft list hides four columns by default through `state`. "Reset ke Default" calls `table.resetColumnVisibility()`, which falls back to `{}` because no `initialState` is set. Reset therefore shows all four columns. The Warehouse list already uses the same pattern, so this is a shared-table limitation that the draft list now has too.
  fix: Pass the default visibility as `initialState.columnVisibility` in `DataTable`.

  **Author disposition — accepted.** R5 resets uncontrolled visibility to the supplied defaults. The draft test checks all four columns after remount.

- id: F6
  severity: low
  rule: AGENTS.md Coding guideline 3 (reuse)
  path: `payment/components/payment-results.tsx:8,47`; `po/components/po-approval-table.tsx:36,123`; `po/components/po-deletion-audit-page.tsx:106,125`; `tracking/components/tracking-results.tsx:13,33` (all under `apps/web/src/features/purchase/`)
  evidence: The same `useSyncExternalStore` check for `innerWidth < 1024` is copied four times. It also exists in `features/forecast/rm/components/rm-recommendation-cards.tsx:14-20`.
  fix: Move it to one hook in `apps/web/src/hooks/`.

  **Author disposition — accepted.** R5 uses one viewport subscription hook for the four purchasing results views.

- id: F7
  severity: low
  rule: FA10, FD09
  path: `apps/web/src/features/purchase/tracking/components/tracking-delivery-qc-section.tsx:161-168`
  evidence: `OrderSummary` adds `ordered_qty` and `cancelled_qty` per unit in the browser. Net totals still come from the server.
  fix: Return the per-unit totals from the API, or record this as an accepted display-only sum.

  **Author disposition — accepted.** R6 documents the display-only cancellation explanation and tests multiple units. Server totals remain authoritative.

- id: F8
  severity: low
  rule: FD08
  path: `apps/web/src/features/purchase/po/components/form/po-payment-terms-editor.tsx:19`; `po-approval-table.tsx:90`; `po-detail-summary.tsx:51`
  evidence: Rendered values use ad-hoc `toLocaleString("id-ID")` calls.
  fix: Use the `@/lib/utils` formatters.

  **Author disposition — accepted.** R5 uses formatPercent, formatQuantity and formatWib. The requester time test checks Jakarta time explicitly.

- id: F9
  severity: low
  rule: FT05
  path: `apps/web/src/features/purchase/payment/components/payment-filters.tsx:164-166`
  evidence: A `useEffect` clears the panel draft when the search props change. The behavior is tested, so this is a pattern issue only.
  fix: Reset with a `key`, or compare the search values during render.

  **Author disposition — accepted.** R5 compares the applied filter values during render. Search and the live order set stay independent.

- id: F10
  severity: low
  rule: AGENTS.md Coding guidelines 5 and 6
  path: `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:240`
  evidence: The only production caller of `TrackingChangesSection` passes `compact`. The other branch, `tracking-change-timeline.tsx`, `tracking-change-item.tsx` and `describeTrackingChange` are reachable only from tests. `TrackingTotalsTiles` and `TrackingProgressBar` also always receive `compact`.
  fix: Remove the unused branches and their tests, or state why they stay.

  **Author disposition — accepted.** R6 removes the unused timeline and layout branches. The journal tests now exercise structured fields, both values and the active filter menu.

- id: F11
  severity: low
  rule: FA08 (F003 warning)
  path: `apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx`
  evidence: The file has 453 lines against the advisory limit of 400. It had about 438 at base, so most of the excess is older.
  fix: Extract one section, or record a reason.

  **Author disposition — accepted.** R6 extracts shipment fields and notes. The main component has 390 lines and retains all access and submission checks.

- id: F12
  severity: low
  rule: -
  path: `docs/modules/purchase/draft-po-management/ui.md:190`
  evidence: The "Item PO" row names the action "Tambah Baris", but the UI and line 177 say "Tambah Item". The row also lists `expected_delivery_date` twice.
  fix: Correct the label and remove the duplicate field.

  **Author disposition — accepted.** R5 corrects the item action label and removes the duplicate date in the draft UI table.

Coverage: I read the full saved diff (lines 1–14962, all 157 files), including tests, module docs, plans and security evidence. I opened the main changed PO, payment and tracking components in the working tree for context. I also read `AGENTS.md`, `CLAUDE.md`, product context, testing policy, the frontend rule catalog, the review skill, the gate protocol and the OWASP checklist.

### Coverage (owasp.md)
- Idempotency: not found. The editor blocks leaving and disables its fields while a save is pending; server idempotency is outside this diff.
- Race conditions: not found. I checked leave-during-save, first-save navigation and background refresh failure. F3 hides the refresh warning but does not lose edits.
- N+1: n/a, no database query changed.
- A01 Access control / API1 / API5 / API7: not found. I checked the capability guards, `DRAFT` status check, 401/403/404 handling and action gating. The backend stays the authority. Tenant isolation: n/a (S09). API7: n/a, no server-side fetch.
- A02 Misconfiguration / API8: n/a, no configuration change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no crypto or token code.
- A05 Injection: not found. Values render through React and search params are parsed by schema.
- A06 Insecure design / API6: not found. I checked the submit, approve, amend and leave flows.
- A07 Authentication / API2: n/a, session code is unchanged. Lost access on the draft page removes the form.
- A08 Data integrity: not found for writes. F7 is a display-only sum.
- A09 Logging and alerting: n/a, no handler changed.
- A10 Exceptional conditions: found, F3 and F4.
- API3 Object properties: not found. Wire types come from `@erp/shared`; the `PUT` draft response was not fully checked (see Limitations).
- API4 Resource consumption: not found. The lists stay paged.
- API9 Inventory: n/a, no endpoint added or removed.
- API10 Third-party APIs: n/a, none used.

Limitations:
- I ran no tests, gates, scans or browser. The passing results are the author's and coordinator's evidence, not mine.
- F1–F3 need a browser check, both before and after the fix.
- I did not confirm that the `PUT` draft response has every detail field before it is written to the detail cache.
- One possible issue is not filed as a finding: `po-editor.tsx:329` disables the whole form during a save, so saving with Enter may drop keyboard focus. I did not check the behavior at base.
- `docs/DESIGN.md` was read only in part: a search of the DS rules plus lines 560–714. Its Known Deviations table was not checked against the findings.
- I did not read the unchanged `ui.md` files of `tracking-simplify`, `simplify` and `draft-flexibility`.
