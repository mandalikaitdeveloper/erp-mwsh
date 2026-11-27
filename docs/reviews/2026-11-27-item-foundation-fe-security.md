# Frontend security evidence — item foundation (plan 1, T19)

Skill: frontend-security-review
Scope: apps/web
Plan: docs/plans/2026-11-27-item-foundation.md, task T19 (security checkpoint, track fe)
Diff reviewed: 3a2dd7c7d..HEAD (fe paths only; apps/api and packages/shared are out of scope here)
Commit reviewed: 38b653cc0

Findings:
1. F-1 (Low, FS10 double submit) — apps/web/src/features/item/rm/components/rm-item-form-dialog.tsx:77-89 (submit) and :131 (button disabled while pending). Evidence: the item contract in packages/shared/src/item has no `idempotency_key`. The submit guard is the `pending` state, which applies only after the next render. A second submit before that render sends a second POST /api/app/item/rm with the same SKU. The second request answers 409 SKU_TAKEN, and the dialog then shows a SKU error for an item that was saved. No duplicate row results, because the SKU is unique. Confidence: [Kemungkinan Besar], not reproduced in a browser run. Proposed fix: set a ref guard at the start of onSubmit, before mutateAsync, and clear it in finally. No backend change.

Remediation:
- F-1: accepted as Low. Not fixed in this launch (T19 is read-only on code). Fix in the continuation launch, or record as a known Low finding.
- No High or Medium finding is open, so the status is PASS.
- Items for the backend review (verify after the be merge, not an fe finding):
  - CSV export formula escaping (api.md, AB4): the fe code does not escape. The backend must.
  - Import preview and status are keyed to the actor email (apps/api/src/modules/application/item/import/import.controller.ts:14, :24, :36). Confirm the service checks ownership.
  - Upload size: the fe has no client size check (only `accept=".csv,text/csv"`, a UX hint). The backend must enforce the 5 MiB bodyLimit (S06) and the 10,000-row limit.
  - Bulk status and bulk others: the fe caps selection at 500 (UX only). The backend must enforce the cap.
  - The FG Builder route (plan 1a) is not in this branch. Its three permission layers are checked after plan 1a merges.

Re-review:
- Scan before this evidence commit: `bun run check:security -- --base 3a2dd7c7d --head HEAD` exited 1 with `security-quality: FAIL (0 finding(s), 1 evidence error(s))`. The error was `Evidence is missing frontend-security-review`, because this file did not exist in the committed range yet.
- Scan after this commit: recorded in the worker_done report of task T19.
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
