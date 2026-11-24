# Frontend security evidence — data-retention

Skill: frontend-security-review
Scope: apps/web/src/features/activity-log, apps/web/src/app/(application)/activity-log (diff 93084acf0..HEAD)
Findings: 1. apps/web/src/features/activity-log/components/clean-dialog.tsx:78 — one click starts an irreversible bulk delete with no confirmation step (FF08, FS09 destructive action; DS-M01 confirm only what destroys data). Entry chain: clean-dialog.tsx → use.activity-log.ts (useActionCleanActivityLogs) → activity-log.service.ts (clean) → POST /api/app/activity-logs/clean (requirePerm "activity_log:clean"). Status: fixed.
2. apps/web/src/features/activity-log/components/clean-dialog.tsx (confirmClean) — during the close animation of ConfirmDialog, a second click on "Bersihkan" called `mutate` again (FS10 double submit). The backend answers 409 while a clean runs, so no data is lost, but a second request is sent. Found in the re-review. Status: fixed.
Remediation:
- Finding 1: fixed in commit 930a88625 `fix(activity-log): confirm before the clean starts`. After validation, `ConfirmDialog` (`@/components/ui/dialog/dialog.confirm`, variant "destructive") asks "Hapus log lebih lama dari N hari?". Buttons "Batal" and "Bersihkan". Only the confirm calls `mutate`. "Batal" sends nothing. Test: `apps/web/src/test/activity-log/clean-dialog.test.tsx`, cases (c) and (d). RED: 2 failed, 2 passed before the change. GREEN: 4 passed after.
- Finding 2: fixed in commit 9099d2e84 `fix(activity-log): ignore a repeated confirm during the close animation`. `confirmClean` returns when `confirmOpen` is false. A jsdom test cannot reproduce the close-animation window, so this guard is checked by reading the code and by the existing tests, not by a RED run. Browser check not requested.
Re-review: Rerun of frontend-security-review on `git diff 93084acf0..HEAD` after the fixes above (commits 930a88625 and 9099d2e84). Checklist FS01–FS11 applied to the diff:
- Authorization (FS01): the clean button is still inside `<Can perm={PERMISSIONS.activityLog.clean}>`; no change to the route guard or to `requirePerm`.
- Client trust (FS09): the payload is `{ mode: "olderThan", days }`, and `days` is the value the form validated (`pendingDays`). No owner, role, total, or status is sent.
- Integrity (FS10): no `idempotency_key` in `RequestActivityLogSchema`. The outer submit button is disabled while pending. The confirm cannot send a second clean after close (Finding 2). The backend returns 409 while a clean runs.
- Tokens and storage (FS02): no localStorage, sessionStorage, or token code in the diff.
- Rendering (FS03): the confirm title is a React text child with a number. No HTML rendering.
- Errors (FS06): server text reaches the user only through `handleApiFormError` and `errorAtom`.
- URLs (FS11): no personal data in URLs or query keys.
- Tests: the activity-log test files change tests only, not production code.
Checked in the first launch (no change to the scope):
- Permissions: the clean button sits inside `<Can perm={PERMISSIONS.activityLog.clean}>` (components/index.tsx). Backend `activity-log.route.ts` applies `requirePerm("activity_log:clean")` to POST clean and GET clean/:jobId.
- Client trust: the payload is `{ mode: "olderThan", days }` built from the form only. No owner, role, total, or status is sent.
- Idempotency: `RequestActivityLogSchema` has no `idempotency_key`; the button is disabled while pending and the backend returns 409 while a clean runs.
- Storage and rendering: `git diff 93084acf0..HEAD -- apps/web/src/features` has no localStorage, sessionStorage, dangerouslySetInnerHTML, window.*, fetch, console, eval, or import.meta.env hit.
- Errors: server text reaches the user only through `handleApiFormError` and `errorAtom`.
- Tests: the three test files change no production code.
Status: PASS
