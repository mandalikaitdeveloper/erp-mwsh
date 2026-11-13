# CODE review branch r1 — Master list Trash tools

- Reviewed commit: `d3b7bca300b925a8f78b4aa7e67ac19e073bdeeb`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.

Verdict: APPROVED

Summary: The commit hides create, import, sync, report, column and normal-reload tools in the Trash views of RM, Supplier, Fragrance, Outlet and Warehouse, and hides create in FG Trash. Selection is off in Trash, and each table has its own preference key. Active views, row actions, cleanup dialogs and permission checks are unchanged. I found no high or medium issues, only two low test gaps.

Findings:
- id: F1
  severity: low
  rule: docs/conventions/testing-policy.md (a regression test must pin the behavior of its fix)
  path: apps/web/src/test/reports/master-reports.test.tsx:98 (the `DataTable` mock), apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx
  evidence: The RM and FG tests mock `DataTable` and never read `tableId`. The diff changes `rm-table` to `rm-trash-table` and `fg-table` to `fg-trash-table`, and no test asserts those keys or the saved Action preference. Only `master-trash-tools.test.tsx` checks preferences, and only for Supplier, Fragrance and Outlet (the Gudang case passes `tableId: undefined`).
  fix: Capture the `tableId` prop in the mocks and assert it is `rm-trash-table` or `fg-trash-table` in Trash and `rm-table` or `fg-table` when active. Alternatively, add a case with the real `DataTable` that hides `actions` in the active key.

- id: F2
  severity: low
  rule: docs/conventions/testing-policy.md
  path: apps/web/src/test/reports/master-trash-tools.test.tsx:732 and :778-814
  evidence: `usePermissions` returns `has: () => true`, so the cleanup button is only checked for a user who holds every permission. Hiding the create and sync controls in Trash does not change that button's `Can` check. The RM test does cover delete=true and delete=false.
  fix: Add a delete=false variant for Supplier, Fragrance, Outlet and Warehouse. Assert that "Bersihkan Trash" is absent and "Lihat Aktif" is still present. Also add a check that going back to the active view restores the saved Action visibility, to match "preserve both views' column preferences".

Coverage:
- I read the bug report, `.agents/prompt-review.md`, the full diff, and the full test diffs.
- I opened `rm/components/index.tsx` (40-256), the Supplier, FG and Warehouse list files, `data.tsx` (84-183), `use-table-report-selection.ts` and `list-report-toolbar.tsx`.
- Active and Trash rendering:
  - Header tools are gated by `!isTrashMode`. The Refresh button is kept when `isError`, which gives error recovery in Supplier, Fragrance, Outlet and Warehouse.
  - RM and FG keep their existing "Muat Ulang Daftar" alert.
  - Supplier and Fragrance pass `renderToolbar={() => null}` in Trash.
  - RM passes `showTableTools={!isTrashMode}` and a zero `selectedCount`.
  - The Trash toggle ("Lihat Aktif") and "Bersihkan Trash" live in the card header, so they stay.
- Row actions and permissions: `columns` and `onDelete`, `onRestore` and `onHardDelete` are unchanged. The `trashAction` still requires `canDelete`, and `Can` wrappers are intact. No new request or permission key.
- Selection: `enableMultiSelect` is false and `rowSelection` is undefined in Trash, so stale selection cannot reach the table. The selection hook also resets when the query changes, and the query includes `trash`.
- Column preferences: `DataTable` is keyed by `tableId`, so it remounts and reads its own `${tableId}-visibility`. This fixes the hidden Action column in Trash. Existing saved active preferences are untouched.
- Regression assertions: I checked the assertions in `master-trash-tools.test.tsx`, the RM cases and the FG case against the diff. They match the changes, and a failing `refetch` call count would catch a removed error-recovery button.
- OWASP Top 10:2025 and API Top 10:2023: not found. This is a UI-only change that adds no endpoints, requests, inputs, secrets or dependencies, and the authorization checks stay in the backend. Items that relate only to the backend, such as injection and SSRF, are n/a. I did not fill the per-line report block from `owasp.md`.
- Integrity classes: idempotency is n/a because there is no new POST. Race conditions are n/a because there is no check-then-act. N+1 is not found because no per-row call was added.
- The security evidence file `docs/reviews/2026-11-12-master-trash-tools-fe-security.md` is present and consistent with the diff scope.

Limitations:
- I did not run tests or gates, as instructed. The 69, 2,595 and 1,673 test counts come from the bug report and are unverified.
- I did not open `frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, the `frontend-code-review` skill, `docs/product-context.md` or the owasp checklist file. I applied the rule summary in `AGENTS.md` instead, so rule IDs are not cited and DS-xxx wording and layout are not checked.
- I did not read `fg-toolbar.tsx`, the Outlet file in full, or the `RMToolbar` body beyond the diff. For FG I relied on the existing Trash test and on `selectedCount` being reset through the selection fingerprint.
- Visual and browser behavior were not checked.

## Disposition

- F1 accepted. The FG and RM tests now assert the table ID in both views.
- F2 accepted. The other lists now check cleanup without delete permission and saved visibility after leaving Trash.
- All 51 tests in the three changed files passed.
