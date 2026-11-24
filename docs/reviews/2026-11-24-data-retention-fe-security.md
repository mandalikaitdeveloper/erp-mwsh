# Frontend security evidence — data-retention

Skill: frontend-security-review
Scope: apps/web/src/features/activity-log, apps/web/src/app/(application)/activity-log (diff 93084acf0..HEAD)
Findings: 1. apps/web/src/features/activity-log/components/clean-dialog.tsx:78 — one click starts an irreversible bulk delete with no confirmation step (FF08, FS09 destructive action; DS-M01 confirm only what destroys data). Entry chain: clean-dialog.tsx → use.activity-log.ts (useActionCleanActivityLogs) → activity-log.service.ts (clean) → POST /api/app/activity-logs/clean (requirePerm "activity_log:clean").
Remediation: Finding 1 is open. Proposed fix: after `form.handleSubmit` passes, open `ConfirmDialog` (`@/components/ui/dialog/dialog.confirm`, variant "destructive") with the question "Hapus log lebih lama dari N hari?" and the button "Bersihkan"; call `mutate` only on confirm. This changes the approved spec (ui.md "Clean dialog"), so the user must decide before the fix. Not fixed in this launch.
Re-review: Checked in this launch (no code change to the scope):
- Permissions: the clean button sits inside `<Can perm={PERMISSIONS.activityLog.clean}>` (components/index.tsx). Backend `activity-log.route.ts` applies `requirePerm("activity_log:clean")` to POST clean and GET clean/:jobId.
- Client trust: the payload is `{ mode: "olderThan", days }` built from the form only. No owner, role, total, or status is sent.
- Idempotency: `RequestActivityLogSchema` has no `idempotency_key`; the button is disabled while pending and the backend returns 409 while a clean runs.
- Storage and rendering: `git diff 93084acf0..HEAD -- apps/web/src/features` has no localStorage, sessionStorage, dangerouslySetInnerHTML, window.*, fetch, console, eval, or import.meta.env hit.
- Errors: server text reaches the user only through `handleApiFormError` and `errorAtom`.
- Tests: the three test files change no production code.
Status: OPEN
