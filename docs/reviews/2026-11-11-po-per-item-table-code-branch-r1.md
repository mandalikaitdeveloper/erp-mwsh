# CODE review branch r1 — PO Per Item table

- Reviewed commit: `6964c588e08c7796e58c743da86d941f8f1f5f9d` on `bugfix/po-per-item-table`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Transport probe: Read, Grep, and Glob were available. Write and shell tools were unavailable.

## Reviewer response

Verdict: APPROVED
Summary: The fix removes the `[&>div>div:last-child]:hidden` selector that hid the whole DataTable root. A `showPagination` prop now controls the built-in footer instead. The only callers of both PO tables are the two infinite lists, so no paged screen loses its pagination. I found no high or medium findings, and two low test-coverage gaps.

Findings:
- id: F1
  severity: low
  rule: testing-policy (every bug fix is test-first)
  path: apps/web/src/test/purchase/po/components/index.test.tsx:199
  evidence: The new test covers only Per Item (`PurchaseOrderItemViewTable`). `po-list-table.tsx:159` also gets `showPagination={false}`. The old selector `[&>div>div:last-child]:hidden` hid the footer in Per PO mode too, and no test asserts that `Baris` is absent there. If the prop were dropped from `po-list-table.tsx`, the page-size footer would appear below "Muat lagi" and nothing would fail. `showPagination` is also not tested on `DataTable` itself. In `data-table-pagination.test.tsx`, only `DataTablePagination` is tested.
  fix: Add a Per PO assertion with `rows` in the `usePurchaseOrderInfinite` mock and `queryByText("Baris")` null. Optionally add a `DataTable` unit test for `showPagination={false}`. Both tests are small.

- id: F2
  severity: low
  rule: -
  path: apps/web/src/test/purchase/po/components/index.test.tsx:227
  evidence: `container.querySelector('[aria-live="polite"]')` matches the first live region in the page. The test passes only while no earlier element carries `aria-live="polite"`. `queryByText("Baris")` is also an exact string match on one label. A reworded footer would pass this check without testing anything.
  fix: Scope the lookup, for example with `screen.getByText(/Menampilkan/)`. Also assert the page-size control by role if `DataTablePagination` exposes one.

Coverage:
- Read the bug report and the saved diff in full.
- Read the changed code in `data.tsx` (lines 100–250 plus the diff), `index.tsx` (lines 225–370), `po-item-view-table.tsx` (lines 170–201), and `index.test.tsx` (lines 60–159, plus the new test from the diff). I read `po-list-table.tsx` and the security evidence file only through the diff.
- Grepped all usages of `PurchaseOrderListTable`, `PurchaseOrderItemViewTable`, `DataTablePagination`, and the removed selector. The two tables are used only in `index.tsx` infinite lists, so hardcoding `showPagination={false}` is safe. No other file uses the removed selector.
- `docs/modules/purchase/simplify/ui.md:82,147`: the PO list uses infinite + virtual loading with "Muat lagi", which matches the change.
- Frontend rules:
  - No wire-schema copy. The test imports a DTO type from `@erp/shared`.
  - No `any`.
  - The change uses shadcn components only.
  - Component size is fine.
  - The `showPagination` default of true keeps existing callers unchanged (backward compatible).
- OWASP Top 10:2025 and API Top 10:2023:
  - Not found: the diff only removes a CSS selector, adds a boolean render flag, and changes a test.
  - n/a: it adds no endpoint, mutation, request, storage, redirect, dependency, or environment variable. Authorization is unchanged, with the `purchase:po:*:read` guards and `requirePerm` untouched. Access control, injection, SSRF, and unrestricted resource consumption therefore have nothing new to check.
- Integrity classes:
  - Idempotency: n/a, no POST or mutation.
  - Race: n/a, no state change.
  - N+1: not found. No per-row queries or calls are added. `usePurchaseOrderLinesInfinite` is unchanged and still called with one query object.
- The security evidence file's format and claims match the diff. It is docs only.

Limitations:
- I did not run tests, gates, or a browser, as instructed. The claims of 48 focused tests, 2557 logic tests, and the 1659-test UI run are unverified by me.
- I did not read `docs/product-context.md`, `docs/DESIGN.md`, or the rule catalog files line by line. I applied the rules from the summaries in `AGENTS.md` and the task prompt.
- I did not verify the jsdom CSS probe that confirmed the root cause. The diff is consistent with it.
- I did not read the security evidence file or `po-list-table.tsx` in full. I relied on the diff for both.

## Dispositions

- F1: Accepted as a low-risk coverage gap. The Per Item regression test covers the reported failure. Per PO lacks a direct assertion for the absent page-size control. Defer the test change for this review of the fixed commit.
- F2: Accepted as a low-risk test maintenance gap. The count assertion selects the first live region. The page-size assertion depends on the current label. Defer the locator changes for this review of the fixed commit.
- Coverage: Request a supplemental read-only review of the same commit. Round 1 read two files only through the diff.
