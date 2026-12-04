# Frontend security evidence — item foundation (plan 1, T19)

Skill: frontend-security-review
Scope: apps/web
Plan: docs/plans/2026-11-27-item-foundation.md, task T19 (security checkpoint, track fe)
Diff reviewed: 3a2dd7c7d..HEAD (fe paths only; apps/api and packages/shared are out of scope here)
Commit reviewed: 38b653cc0

Findings:
1. F-1 (Low, FS10 double submit) — apps/web/src/features/item/rm/components/rm-item-form-dialog.tsx:77-89 (submit) and :131 (button disabled while pending). Evidence: the item contract in packages/shared/src/item has no `idempotency_key`. The submit guard is the `pending` state, which applies only after the next render. A second submit before that render sends a second POST /api/app/item/rm with the same SKU. The second request answers 409 SKU_TAKEN, and the dialog then shows a SKU error for an item that was saved. No duplicate row results, because the SKU is unique. Confidence: [Kemungkinan Besar], not reproduced in a browser run. Proposed fix: set a ref guard at the start of onSubmit, before mutateAsync, and clear it in finally. No backend change. F-1 state: fixed in commit 598a3b6df (see Remediation).

Remediation:
- F-1: fixed in commit 598a3b6df. A shared hook, `useSingleFlight` (apps/web/src/hooks/use-single-flight.ts), runs one call at a time and clears its flag in `finally`, so a retry after an error works. Changed sites:
  - RM create and edit dialog, `onSubmit` (rm-item-form-dialog.tsx): wrapped with the hook. Test: "sends one create for two fast submits and shows no SKU error". Written RED first: it failed with 2 create calls, then passed with 1.
  - Bulk status dialog, `submit` (item-bulk-status-dialog.tsx): wrapped with the hook. Covered by the hook test only. A UI test needs the Radix Select in jsdom, so none was added.
  - Bulk Others, `setOthers` (item-list-screen.tsx): wrapped with the hook. Both buttons call it.
  - Not changed, by design: the row-action and Kosongkan Sampah confirms (Hapus, Pulihkan, Hapus Permanen, Kosongkan Sampah) use the shared `ConfirmDialog`. It sets a local `loading` state that disables both buttons (dialog.confirm.tsx:46-60, :76, :84). React applies that state before the next click event. [Kemungkinan Besar]; not tested in a browser. The import execute is idempotent by import_id, and the status and report reads need no guard.
- No High or Medium finding is open, so the status is PASS.
- Backend items, covered on the be track. They are not fe findings and were not re-verified in this launch:
  - CSV export formula escaping (api.md, AB4): T10 round-trip tests.
  - Import preview and status bound to the uploader (ownerEmail in item/import/import.service.ts, actor email in import.controller.ts:14, :24, :36): covered.
  - Upload limits, 5 MiB and 10,000 rows (S06): T11 tests return 413.
  - Bulk cap of 500 ids: shared schemas and T9/T27 tests. The fe cap is UX only.
- The FG Builder route (plan 1a) is not in this branch. Its three permission layers are checked after plan 1a merges.

Re-review:
- Scan before this evidence commit: `bun run check:security -- --base 3a2dd7c7d --head HEAD` exited 1 with `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The error was `Evidence is missing frontend-security-review`, because this file did not exist in the committed range yet.
- Scan after the T19 evidence commit 8bf53df75 (first pass): `bun run check:security -- --base 3a2dd7c7d --head HEAD` exit 0, `security-quality: PASS (128 changed files, 2 security scope(s))`.
- Continuation (F-1 fix, commit 598a3b6df). Checks run on the fix:
  - `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (check:conventions 0 error, 2 warn in forecast and integration-client files; arch 10 passed; tsc; logic 4133 tests passed in 465 files).
  - `bun run --cwd apps/web test:ui -- src/test/item`: 69 tests passed in 6 files.
  - Logic test `src/test/hooks/use.single-flight.test.tsx`: 2 passed.
  - `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, no hit (5461 added lines).
  - `bun run check:parity`: exit 0, 0 error, 0 warn.
  - `bun run check:security -- --base 3a2dd7c7d --head HEAD` on 598a3b6df: exit 0, `security-quality: PASS (130 changed files, 2 security scope(s))`.
  - The scan after this evidence commit is recorded in the worker_done report.
- Checks run by hand, with the results:
  - Route to key match: 4 fe route guards (item/fg, item/fg/import, item/rm, item/rm/import) use fgRead or rmRead. The backend item routes use requirePerm with the same key: fg.route.ts (fgRead, fgWrite, fgDelete), rm.route.ts (rmRead, rmWrite, rmDelete), import.route.ts (read, write per route). The category lookup GET / has no requirePerm (BSEC001 global lookup, A3), and it is listed in scripts/check-security-quality.ts.
  - Sidebar: "Finish Goods" uses item:fg:read and "Raw Material" uses item:rm:read (sidebar.config.ts:118-129). The scope entries in permission-scopes.ts match.
  - Added-line scan over the whole apps/web diff: no localStorage, sessionStorage, document.cookie, dangerouslySetInnerHTML, innerHTML, eval, new Function, window.open, window.location, VITE_, or console call.
  - Print: renderItemReport (item-print.ts) calls renderCanonicalPrintHtml. escapeHtml (lib/utils/print-report.ts:21-29) covers & < > " ' and is applied to the title, subtitle, headers, cells, and prepared-by fields. The only unescaped interpolations are a row counter and strings built from escaped values.
  - CSV download: filename is a constant (daftar-item-fg.csv, daftar-item-rm.csv). No user input reaches the filename.
  - Redirects: no item code navigates to a user-supplied target. import_id is validated by ParamItemImportSchema (import-search.ts). List search fields are validated field by field by QueryFgItemSchema (item-search.ts).
  - Edit body: the RM update body has no SKU (rm-item-form.schema.ts:35-38). version comes from the server copy of the item.
  - Dependencies: package.json and bun.lock are not in the diff. check:audit is not required.
  - progress.tsx: the change passes value to the Radix root for aria-valuenow. It does not affect security.

Status: PASS
