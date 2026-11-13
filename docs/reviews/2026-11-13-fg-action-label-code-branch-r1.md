# CODE review — FG action label

- Reviewed commit: `6d5b5632` for PR #293.
- Reviewer: Claude Code 2.1.322, Claude Opus 5.5, high effort, read-only.

**Verdict: APPROVED**

**Findings**

No high, medium, or low findings.

- **[Certain] The accessible name still matches the visible text.** The visible text changes from `Aksi` to `Pilih Aksi` at `apps/web/src/features/inventory/fg/components/table/row-actions.tsx:46`. The `aria-label` at line 45 is `` `Pilih Aksi untuk ${code}` ``, so the visible label is now the exact start of the accessible name. This satisfies WCAG 2.5.3 (Label in Name) better than before: a voice-control user who says "Pilih Aksi" now matches the label, which `Aksi` alone did not fully do. `ChevronDown` stays `aria-hidden`, so the icon adds nothing to the name.
- **[Certain] Handlers, permissions, and the dropdown are unchanged.** The diff changes one text node. The `DropdownMenuTrigger asChild` / `Button` (`id`, `ref`, `variant`, `size`) is the same. So are the `onCloseAutoFocus` deferred-dialog logic, each item's `onEdit` / `onStatus` / `onResync` / `onDelete` presence check, the separator rule, and the `ConfirmDialog` focus return. `columns.tsx:272-304` still decides which callbacks get passed in, so the permission gating is untouched.
- **[Certain] The existing tests do not break.** `fg-row-actions.test.tsx:65,81,103` and `fg-trash-dialog.test.tsx:45` find the trigger by its `aria-label` (`"Pilih Aksi untuk FG-001"` / `/^Pilih Aksi untuk /`), not by its visible text. No FG test asserts `getByText("Aksi")` for this button.
- **[Certain] The wording matches the RM screen.** The RM row trigger (`inventory/rm/components/table/row-actions.tsx:53`) uses the same `Pilih Aksi untuk …` accessible name. The column header stays `Aksi` (`columns.tsx:275`), which is consistent with the other tables.
- **Observation, not a finding:** no test checks the new visible text. That is acceptable for a presentation-only label under the testing policy, but the PR should include visual evidence.
- **Observation:** the security evidence file `docs/reviews/2026-11-13-fg-action-label-fe-security.md` is accurate for this diff: static text, no new data flow.

**Coverage**

- `/tmp/erp-pr293-label.MweCoP/label-review.diff` (both hunks).
- `row-actions.tsx` (full file).
- `columns.tsx:265-307` (the actions column and how callbacks are passed in).
- `test/inventory/fg/fg-row-actions.test.tsx` (full file).
- A search of `apps/web/src` for `Aksi` / `Pilih Aksi` across tests and features.

**Limitations**

- I ran no tests, typecheck, or gates, as instructed. Test compatibility is based on reading the code only.
- I made no visual check of the button width in the actions column. **[Likely]** it fits: it is an `xs` button and the column has no fixed `size`.
- I did not review the note and Trash changes from earlier commits, as scoped.
- Anything outside the files listed above (for example the `Button` size variants) I did not read.

## Author verification

- Chrome confirmed that the visible **Pilih Aksi** button opens the product row menu. The integrated row action source matches the source used in Chrome.
- Web verification passed type checking, 10 architecture tests, 2,616 logic tests, and 1,777 UI tests.
- Backend architecture passed 23 tests. Security, strict parity, and workflow checks passed.
- Migration tests on PostgreSQL 16 returned 238 passes, 3 skips, and 2 failures. Both failures reproduced on main at `f813b050` with SQLSTATE 23503 instead of 23001.
