# CODE review branch r3 — PO Per Item table

- Reviewed commit: `688f73a4d3588ef67b25074cbf506f617fc8dff9` on `bugfix/po-per-item-table`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Scope: Test follow-up for the two round 1 findings.

## Reviewer response

Verdict: APPROVED

Summary: Both round 1 findings are closed. The new tests show that the page-size combobox is absent in Per PO and Per Item, and that the Per Item count is checked in a scoped way. I found no actionable new findings. I did not run any tests, so the RED and GREEN results below come from the saved logs.

Findings: none.

Coverage:
- **R1 F1 (Per PO had no pagination assertion): closed.**
  - The new test at `index.test.tsx:167-176` sets `mockHasNextPage`, switches to Per PO, and asserts three things inside the results card. The `PO-a` cell is present, `Muat lagi` is present, and no combobox exists (`hidden: true`).
  - `red.out` shows the test fails when `showPagination={false}` is removed. The failure output shows the Radix `select-trigger` page-size control with `role="combobox"`.
- **R1 F2 (first live region and the `Baris` label): closed.**
  - The `container.querySelector('[aria-live="polite"]')` lookup and the `queryByText("Baris")` check are gone (`index.test.tsx:243-250`).
  - The count is now found by exact `textContent` `"Menampilkan 1 dari 1"`, restricted to `p` elements inside the card. It asserts `aria-live="polite"` on that element.
  - The page-size check uses the combobox role instead of a label, so rewording the footer no longer hides a regression.
- **False passes: none found.**
  - The mock now returns the row with `query?.status`. This is harmless and keeps the row consistent with the tab.
  - The function matcher is exact. The JSX `Menampilkan <span>1</span> dari <span>1</span>` produces that string. The `selector: "p"` limit means only the `<p>` at `features/purchase/po/components/index.tsx:289` and `:353` can match.
  - `getListResults()` throws a clear error if `data-slot="card-content"` is missing. `card.tsx:65` sets that slot. The count and `Muat lagi` sit in the same `space-y-4` block as the table (`index.tsx:271-303` and `:342-364`), so the card scope holds. GREEN passed with 49 of 49 tests.
- **Regressions: none.**
  - Only the two touched tests and the `within` import changed. The `usePurchaseOrderInfinite` mock type now derives from `actual` and typechecks.
  - Other tests are unaffected: `mockHasNextPage` and the other mock state reset in `beforeEach`.
- **Relevant rules:** testing-policy (bug fixes are test-first, never weaken a test), and the frontend rules for no `any`, no wire-schema copy, and shadcn only. All pass. The DTO type import comes from `@erp/shared`, the mock cast is typed, and `docs/modules/purchase/simplify/ui.md` infinite behavior (`Muat lagi`, feed count) matches the asserted behavior.
- **Security and integrity:** nothing to check. The diff only changes tests, with no endpoint, mutation, request, or permission change. Idempotency, race, and N+1 are not applicable.
- **Paths and ranges checked:**
  - `index.test.tsx` lines 1-252, in two reads.
  - The diff, `verification.md`, and the round 1 and 2 reviews.
  - `red.out` lines 1-100 and `green.out`.
  - `features/purchase/po/components/index.tsx:225-365`, plus targeted greps of `card.tsx` and `data-table-pagination.tsx`.

Limitations:
- I did not run the tests. The RED and GREEN results come from the saved logs. `red.out` was read only to line 100, which covers both failures, and I did not read `typecheck.out`.
- jsdom has no Tailwind CSS, so these tests detect the footer through the combobox. They would not detect a reintroduced CSS-hiding selector like the original bug. The approved production fix removed that selector, and the round 1 jsdom probe covers that cause. I do not count this as a finding.
- I did not re-read `po-list-table.tsx` or `po-item-view-table.tsx` in this round. The RED log shows both `showPagination` flags are what the tests guard.
- The optional permission fallback note from round 2 (`po-list-table.tsx:91-93`) is outside this diff and I did not look at it.

## Dispositions

- Round 1 F1: Closed. The Per PO test detects the built-in page-size control.
- Round 1 F2: Closed. The Per Item test identifies the announcement by its full text and checks pagination by role.
- Result: Approved for `688f73a4d3588ef67b25074cbf506f617fc8dff9`. No new findings remain.
