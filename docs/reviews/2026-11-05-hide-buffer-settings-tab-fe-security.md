# Frontend security evidence — hide the Buffer RM settings section while FG Forecast is active

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/settings, apps/web/src/test/forecast/settings
Tier: Bug (hotfix), track `fe`, branch `hotfix/hide-buffer-settings-tab`, diff `origin/main..HEAD`.

Entry points reviewed: 1
- `features/forecast/settings/components/settings-page.tsx`: the sidebar drops the `buffer` item and the content falls back to `global` unless the cached global setting has `fg_forecast_active = false`. The setting comes from the existing `useGlobalSettings` query (`GET /forecast/settings`, prefetched by the route loader). No new request, service, or mutation.

Findings: none

Checked, no issue:
- Authorization: the hidden section is UX only. The route guard (`forecast:read`) is unchanged. The buffer endpoints keep their backend `requirePerm` (`forecast:rm:buffer` for writes) and stay the authority. The forecast read applies the buffer only when FG Forecast is inactive (BA1, backend), so a direct API call to the buffer CRUD cannot change a forecast while FG Forecast is active.
- Redirects: `activeSection` is chosen from the `ForecastSettingsSection` enum (`resolveSettingsSection`), never from a raw URL value. `navigate` still receives only enum keys from the sidebar.
- Tokens, session, env, storage: no change.
- Rendering: no new user text. No `dangerouslySetInnerHTML`, no `title` attribute.
- Integrity and double submit: no request body changes.
- HTTP N+1: no new request.
- Dependencies: none added, so `bun audit` is not needed.

Remediation: not needed

Re-review: not needed, no findings.

Status: PASS
