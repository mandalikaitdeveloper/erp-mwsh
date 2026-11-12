# CODE review r1 — Master Trash port

- Reviewed commit: `3d13231418de6f10ab0512cd6c7bb1b5efa32333`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: REVISE

## Summary

The RM port is clean. It changes only Trash behavior and keeps the current-main refresh wiring. FG pair options and permissions are not affected. One finding remains: the four Trash views that were not migrated still use "Bersihkan Trash", but the new DS-B06 rule requires "Kosongkan Sampah". I found no blocking defects in the code. I ran nothing, as instructed.

## Findings

**1. Medium, [Certain]: DS-B06 wording does not match four of the six lists.**
- `docs/DESIGN.md` DS-B06 is a MUST rule. It says to show "Kosongkan Sampah" on the right of the toolbar. `list-and-table.md` repeats this in the Trash views section.
- Only FG and RM follow it: `fg/components/index.tsx:158` and `rm/components/index.tsx:121`.
- Supplier, Fragrance, Outlet and Warehouse still render "Bersihkan Trash". See `suppliers/components/index.tsx:224` and `:227`, `outlet/components/index.tsx:180` and `:183`, and `warehouse/components/index.tsx:198` and `:201`. The toast title in each `use.*.ts` also says "Bersihkan Trash".
- `master-trash-tools.test.tsx` asserts "Bersihkan Trash" (new file, lines 664 and 681). That locks in the mismatch.
- The cleanup control sits in the card header there, not the toolbar. That may be a deliberate layout choice, but the rule text says "right of the toolbar".
- `docs/DESIGN.md` has a Known Deviations table, and I found no entry for this.
- The r1 and r2 approval records use "Bersihkan Trash" as the accepted label. They do not discuss the mismatch.
- Fix: either rename the label and confirm text in those four lists and the test, or reword DS-B06 and the skill text. The text could say that header-hosted cleanup keeps the legacy label, or add a Known Deviation row. The rule and the app need to agree.

**2. Low, [Likely]: RM test mock changed the non-Trash state.**
- The mock now returns `queryParams: { trash: rmView.trash }`. Before, it returned `queryParams: {}`.
- `trash: false` is present instead of absent. This probably has no effect on the existing RM tests. But the review asked that the mock keep current-main behavior outside Trash.
- Prefer `trash: rmView.trash || undefined`, or spread the property only when true. Then the non-Trash case stays identical to main.

**3. Low, [Likely]: two sources for "Trash mode" in RM and FG.**
- The list uses `table.isTrashMode`. The toolbar (`rm-toolbar.tsx:192` and the FG equivalent) uses `queryParams.trash === true`.
- They agree today. A future change to one could make the other drift. The rm-toolbar hunk only zeroes `selectedCount` and hides the table tools from `queryParams`.
- This is advisory. Passing `isTrashMode` as a prop would remove the duplication.

## Coverage

- **RM port:**
  - The `rm-port.diff` hunks change only Trash behavior: `hasSelected`, the create button, `tableId`, and the selection props.
  - `onRefresh={() => void refetch()}`, `isFetching`, the sheet sync, and the report options are unchanged.
  - The `othersAction` simplification is equivalent, because `hasSelected` now includes `!isTrashMode`.
  - The mock keeps the same `useInventoryRMQuery` data and report/bulk mocks, and adds only the `delete` permission and the `rmView.trash` toggle.
- **FG:**
  - The FG changes are limited to hiding the create button and `tableId`. FG already had a `hasSelected` guard.
  - `trashPairedRm` in `onDelete` and the `canWrite` / `canDelete` split for restore and hard-delete are untouched.
  - The FG test adds `tableId` and create-button assertions only.
- **Supplier, Fragrance, Outlet, Warehouse:**
  - The Trash guards are consistent: `renderToolbar={() => null}`, trash-specific `tableId`, and selection props removed.
  - Refresh is shown when `isError`, which gives a retry path. The tests cover it.
  - Selection should clear on view switch. `useTableReportSelection` is keyed by `queryParams`, which includes `trash`, but I did not read the hook.
- **Skills and design docs:**
  - The `DESIGN.md`, `frontend-design`, and `frontend-ui` text matches the code. This covers `showTableTools`, `trashAction`, distinct `tableId` values, `renderToolbar={() => null}`, and including `trash` in the selection query. Finding 1 is the exception.
  - The `data-table.md` index entries are updated.
- **Review, security, and UIT docs:** I only confirmed they exist and that the label is not covered. I did not audit their contents.

## Limitations

- I did not run tests or gates, as instructed. I could not independently verify the 66 UI tests, parity, or security checks.
- I read diff slices, not whole files. I did not open `use-table-report-selection.ts`, `DataTable`, or the Trash row-action column definitions.
- I did not check whether DS-B06's "Pulihkan" and "Hapus Permanen" per-row requirement holds for every list.
- I did not compare against `origin/main` at 356357f1 directly. The "current main retained" conclusion rests on the diffs I was given.

## Disposition

- Finding 1 is closed. The four lists use “Kosongkan Sampah” in their button, dialog, and notification. The rule places cleanup on the right with the list controls.
- Finding 2 is closed. The RM test leaves the Trash filter absent in the active view.
- Finding 3 is advisory. Both checks derive from the same validated search field. The UI tests cover switching views.
