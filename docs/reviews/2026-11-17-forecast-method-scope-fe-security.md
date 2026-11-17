# Frontend security evidence — forecast method scope

Skill: frontend-security-review
Scope: apps/web/src/features/forecast (settings/components/operational-settings-section.tsx, others/components/{columns,index}.tsx, components/{columns,index,forecast-model-summary}.tsx, rm/components/index.tsx) and the matching tests; changes of tasks T12–T15 (09cdbfd44..HEAD). Authority checks (FS01) were reviewed against docs/modules/forecast/method-scope/api.md; the be track holds the backend side: verify after merge.
Findings: none. Three observations, none of them a vulnerability:
  1. operational-settings-section.tsx (FS09): hidden Settings inputs keep their stored value and go in the PUT body (BR9). The values are user-editable inputs, not authority fields. The backend validates them with the shared schema and `forecast:settings`. Proposed fix: none; verify after merge that the PUT route still validates every field.
  2. others/components/index.tsx (FS01, D2): the Others %Safety action is hidden in the UI only. The PATCH endpoint stays and stays permission-gated by the backend; BR4 keeps the read value at 0. Proposed fix: none for the web; the be track covers AB2.
  3. others/components/safety-percentage-popover.tsx: no column imported it after T13 (dead code, not a security risk). Resolved: the file, its hook, its service function, and their tests are deleted (commit 69949d321).
Checks with no issue: no new apiFetch call, no new service or mutation; no localStorage, sessionStorage, token, or env use; no dangerouslySetInnerHTML, eval, redirect, or href built from user data; no personal data in a URL; report column ids are filtered in the client for UX, and the backend decides the result (D4); permission guards, `<Can>` wrappers, and sidebar entries are unchanged; no new dependency (bun audit not needed).
Remediation: not needed
Re-review: after the cleanup of observation 3 (SafetyPercentagePopover, useFormForecastOthersSafetyPercentage, and updateOthersSafetyPercentage deleted with their tests; the backend PATCH endpoint stays): bun run --cwd apps/web gate exit 0 (336 files, 2695 logic tests); bun run --cwd apps/web test:ui src/test/forecast exit 0 (66 files, 630 tests); verify-greps --include-ui no hit (570 added lines); bun run check:parity exit 0 (0 error, 0 warn); typecheck inside gate exit 0. check:security output follows below.
Status: PASS
