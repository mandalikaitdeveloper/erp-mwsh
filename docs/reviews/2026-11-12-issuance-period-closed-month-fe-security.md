# Frontend security evidence — issuance period closed month (fe track)

Plan: `docs/plans/2026-11-12-issuance-period-closed-month.md`, tasks T5–T7.
Diff: `git diff 53e0e89b..HEAD -- apps/web/src` (commits `f191ac48`, `5641524a`, `7f7e78c5`).
Reviewer: claude:sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Skill: frontend-security-review
Scope: apps/web/src/components/ui/form/month-picker.tsx, apps/web/src/features/inventory/issuance/{fg,rm} (list, Catat and Kunci dialogs, import preview, rekap default period), apps/web/src/features/inventory/issuance/issuance-period.ts
Findings: none. One info note for the CODE review (not a security finding): the `max` cap and the default period are UX only. The API refuses a later period (`PERIOD_NOT_CLOSED`, tasks T2–T4 of the `be` track). Verify that route side after the merge.
Remediation: not needed.
Re-review: `bun run check:security` after the commit of this file: `security-quality: PASS (31 changed files, 1 security scope(s))`. No fix was needed.
Status: PASS

## Entry points reviewed: 5

1. `MonthPicker` (`max` prop) → used by the FG and RM Catat dialog, Kunci dialog, and import preview. Pure display control. It calls no service and stores nothing.
2. FG and RM Catat dialog → `useFormIssuance` / `useFormRMIssuance` → `POST /api/app/inventory/issuance/{fg,rm}` (existing `requirePerm`). Only the default period and the picker cap changed. The body shape is the same.
3. FG and RM Kunci dialog → `useActionIssuance` / `useActionRMIssuance` → lock route (existing `requirePerm`). Same change as above.
4. FG and RM import preview → `useFormFG/RMIssuanceImportExecute` → `POST .../import/execute` (existing `requirePerm`). The default `year` and `month` now come from `latestClosedPeriod()`. The body shape is the same.
5. FG and RM list and rekap → default list range, default rekap period, and the rekap `Link` search params. Search params hold year, month, page, take, sort only (no personal data).

## ✅ Checked, no issue

- Authorization (FS01): no new route, button, or sidebar entry. Existing guards, `<Can>`, and `perm:` stay. The cap is not an authorization layer: the backend is the authority.
- Tokens and session (FS02, FA07): no Web Storage, no token in a URL or query key, no server-side store write.
- Transport (FS07, FS08, FD03): no new API call and no new `fetch`. All calls stay in the existing services.
- Env and bundle (FS05): no new `VITE_*` value.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change, no `href` from user data.
- Redirects (FS04): none.
- Errors (FS06): no new error rendering, no `console.*`.
- Integrity (FF05, FS09, FS10, FS11): no authority field added to a request. The period is user input the server validates. A disabled month button protects nothing; the API refuses the period. No `idempotency_key` change. `latestClosedPeriod()` runs at render and feeds only display defaults, not a request key.
- Uploads, downloads, dependencies: none changed. No package added.
- HTTP N+1 (FD06): none. No call per row or in a loop.
