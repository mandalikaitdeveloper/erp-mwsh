# CODE review branch r2 — Master list Trash tests

- Reviewed commit: `6f7ccce162b6102e4b1e26dd7d528dde2895685d`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: APPROVED

Review of commit `6f7ccce162b6102e4b1e26dd7d528dde2895685d`, a test-only follow-up to `d3b7bca3`. I could not save this as a file because I am read-only. Save the text below as the review record, for example `docs/reviews/2026-11-12-master-trash-tools-code-branch-r2.md`.

**Summary**

F1 and F2 from r1 are closed. The new assertions pin the behavior that r1 said was unpinned, and I found no concrete defect in the test changes. The only gap is one weak assertion, listed below as a low observation. It does not block approval. The commit touches only test files, so no production code or permission logic changed.

**Findings**

- **F1 — closed.**
  - The RM mock in `master-reports.test.tsx` now captures `tableId` as `data-table-id` on a `rm-data-table` wrapper.
    - It asserts `rm-table` in the active view and `rm-trash-table` in Trash.
    - Both assertions sit inside the `it.each([true, false])` delete permission cases, so they run for both permission states.
    - The wrapper `<div>` replaces a fragment, but no other assertion depends on that structure.
  - The FG mock in `fg-bulk-permissions.test.tsx` exposes `data-table-id` on the existing `datatable` button. It asserts `fg-table` when active and `fg-trash-table` in Trash.
  - The Trash assertion comes after `multiSelectState.enabled` is checked false, and the active assertion comes after render.
  - A revert of either `tableId` change would now fail a test.

- **F2 — closed.**
  - `master-trash-tools.test.tsx` adds `view.canDelete`, reset to `true` in `beforeEach`.
  - The permission mock returns false for any key ending in `:delete`. I checked `packages/shared/src/rbac/permissions.ts`. The relevant keys are `supplier:delete`, `supplier:fragrance:delete`, `outlet:delete` and `warehouse:delete`, so the mock really removes them.
  - With `canDelete=false` in Trash, the test asserts that "Bersihkan Trash" is absent and "Lihat Aktif" is present. This runs for Supplier, Fragrance, Outlet and Gudang.
  - The test then returns to the active view. It asserts that `Tambah <name>` is back and that the AKSI column header is absent when a `tableId` exists.
  - The earlier Trash step already asserts that the stored `${tableId}-visibility` is unchanged, so the round trip is covered.
  - The `:delete` suffix mock is a convention-based shortcut. It would silently stop working if a list switched to a delete key that does not end in `:delete`. The Trash assertion that "Bersihkan Trash" is present with `canDelete=true` would then still pass, but the `canDelete=false` assertion would fail loudly. So the mock cannot hide that drift.

- **O1 — low, observation, no action required for approval.**
  - The final `AKSI` null assertion would also pass if the column were hidden for another reason, because the saved preference is `actions:false` in both views.
  - I checked the Supplier and Fragrance `columns.tsx`. The AKSI column is not permission-conditional, so `canDelete=false` cannot hide it. The assertion is therefore valid today.
  - It is not a defect.
  - A stronger version would also assert the `${tableId}-visibility` value after the return to the active view.

**Coverage**

- I read the r1 record and the full diff.
- I read the whole `master-trash-tools.test.tsx` to confirm the order of the `rerender` steps, the state resets and the permission mock.
- I grepped the permission registry for the delete keys.
- I grepped the Supplier and Fragrance column definitions for the AKSI column.
- I grepped the Warehouse components for the "Bersihkan Trash" label.
- Checks:
  - State is reset in `beforeEach`, so `canDelete=false` cannot leak into other cases.
  - `view.isError` is set back to false before the permission step, so the error-recovery button does not confuse the cleanup assertion.
  - Both the FG and RM mocks type `tableId` as `string`, which matches the real `DataTable` prop.
- OWASP and integrity classes are not applicable: the change is test-only, with no endpoint, input, secret or dependency.

**Limitations**

- I did not run tests or gates, as instructed. The 51 targeted tests, and the earlier full web and UI gates, come from your message and are unverified by me.
- I did not open `rm/components/index.tsx`, `fg-toolbar.tsx` or the Outlet and Warehouse list files again. I relied on the r1 reading of the app code, which did not change.
- I did not check that the real `DataTable` reads `tableId` for its preference key. I took that from the r1 record.
- I checked the Warehouse list only for the cleanup label. I did not read the rest of the file. The Gudang case has no `tableId`, so the column and preference assertions are skipped for it.
- I did not check browser or visual behavior.
- Because the commit only changes tests, rule-ID and design-rule checks (`rules.md`, `DESIGN.md`) are not applicable.

## Disposition

- F1 and F2 are closed.
- O1 is informational. The test asserts the saved preference and verifies the visible column after each view change.
