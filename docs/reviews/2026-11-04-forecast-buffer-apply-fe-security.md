# Frontend security evidence — forecast-buffer apply (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm, apps/web/src/features/forecast/settings, apps/web/src/test/forecast
Tier: Standard, track `fe`, branch `feature/forecast-buffer-apply-fe`, diff `2eba6209..HEAD` (T14 `5df6c30e`, T15 `8d191d01`).

Entry points reviewed: 3
- Forecast RM month cell: `forecast-month-cell.tsx` renders `buffer_percentage` and `buffer_quantity` from `GET /forecast/rm` (`ResponseForecastRmDTO`). Read only. No new request.
- Forecast RM page: `index.tsx` mounts `BufferChip` only while `fg_forecast_active` is false. No new request. Permission gating inside `BufferChip` is unchanged.
- Settings buffer section: `buffer-section.tsx` info text change only.

Findings: none

Checked, no issue:
- Authorization: no new screen, route, or write control. `BufferChip` keeps its `<Can perm={PERMISSIONS.forecastRm.buffer}>` gate. Hiding the chip is UX only; the backend `requirePerm` stays the authority.
- Integrity: the frontend computes no buffer. It reads `buffer_percentage` and `buffer_quantity` from the API and subtracts `buffer_quantity` from `final_forecast` for display only. No value goes back to the API.
- Rendering: values render as React text nodes. No `dangerouslySetInnerHTML`, no `title` attribute, no print builder change.
- Tokens, session, redirects, env: no change. No Web Storage, `VITE_*`, `navigate`, or `window.location` use added.
- Transport: no new `apiFetch` call, no new service.
- Dependencies: none added, so `bun audit` is not needed.
- Double submit and HTTP N+1: no mutation and no new request in this diff.

Remediation: not needed

Re-review: not needed, no findings. Track checks green on `8d191d01`: `check:conventions` 0 error (1 pre-existing warn in `purchase/po/components/index.tsx`), `check:arch` 10 passed, `typecheck:heap` clean, `test:logic src/test/forecast` 496 passed, `test:ui src/test/forecast` 512 passed, `check:parity` 0 error.
Continuation diff (formatting only) re-checked: no change in behavior, Status stays PASS.

Status: PASS
