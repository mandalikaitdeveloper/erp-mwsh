# Frontend security evidence — forecast-buffer (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm, apps/web/src/features/forecast/settings, apps/web/src/features/rbac/permission
Tier: Full, track `fe`, branch `feature/forecast-buffer-fe`, diff `fb2aaf3e..HEAD` (T5 `0366639d`, T6 `54d8b2cc`, T7 `68cea60f`).

Entry points reviewed: 5
- Settings section "Buffer RM": `buffer-section.tsx` → `use.buffer.ts` (`useForecastBuffers`, `useActionForecastBuffer`) → `buffer.service.ts` → `GET/PATCH/DELETE /forecast/rm/buffers`. Permission `forecast:rm:buffer` for writes.
- Buffer form dialog: `buffer-form-dialog.tsx` → `useFormForecastBuffer` → `POST/PATCH /forecast/rm/buffers[/:id]`. Permission `forecast:rm:buffer`.
- Forecast RM chip: `buffer-chip.tsx` → `useForecastBufferActive` → `GET /forecast/rm/buffers/active`. Permission `forecast:read` or `forecast:rm:read`.
- Picker dialog: `buffer-picker-dialog.tsx` → `useForecastBufferChoices` (`GET /buffers?take=100`), `useActionForecastBuffer` activate and deactivate → `PATCH /buffers/:id`. Permission `forecast:rm:buffer`.
- Settings URL state: `use.settings.ts` (`section=buffer`, `is_active`, `search`, `page`, `take`).

Backend route side (`requirePerm` keys, strict body, 409 body shape): verify after merge. The route is not in this worktree. Compared with `docs/modules/forecast/buffer/api.md` only.

Findings:
1. **Low** — `apps/web/src/features/forecast/rm/components/buffer-picker-dialog.tsx:56` (FS09): "Tanpa buffer" sends `PATCH is_active:false` for the `activeId` that the client cached. If another planner activated a different buffer since, the PATCH hits an already inactive row and succeeds. The dialog closes and the other buffer stays active. The refetch then shows the truth, but the user's intent ("no buffer") is silently not applied.
2. **Low** — `apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx:87` (FS06, FF06): the name-conflict 409 also matches the message with `/nama/i`. The match depends on backend wording that this worktree cannot see. If the backend wording changes, a duplicate name becomes a toast instead of a field error. No data exposure.
3. **Low** — `apps/web/src/features/forecast/settings/components/buffer-section.tsx:45` (FS10): `pendingToggleId` disables only the row under change. Two different rows can be toggled in parallel. The backend partial unique index is the guard (one 409). The UI shows a toast and the lists refetch.
4. **Note, not security** — `buffer-section.tsx` `useMemo` deps omit `activate` and `deactivate` behind an `eslint-disable-next-line`. `mutateAsync` is stable in TanStack Query 5, so behavior is correct. `bun run check:conventions` reports 0 error. Remove the disable comment when a reviewer asks.

Remediation:
1. Send the active buffer id from a fresh `GET /buffers/active` before the PATCH, or refetch the active buffer on dialog save and compare with `activeId`. If it differs, toast "Buffer aktif berubah, muat ulang" and refetch instead of PATCH.
2. Let the backend return a `details` entry with `path: ["name"]` on a duplicate name, and drop the message match. O7 checks the real 409 body.
3. Disable all switches while any toggle is pending (`pendingToggleId !== null`).
4. Not needed for security.

Dispositions:
1. Disposition: accepted (fixed in `dda35e91`). Remediation: on Simpan with "Tanpa buffer", `buffer-picker-dialog.tsx` calls `refetchActive()` first. No active buffer: close, no request. Fresh id differs from the opening id: toast "Buffer aktif berubah, muat ulang", refetch choices, keep the dialog open, no PATCH. Fresh id equal: `PATCH is_active:false` on the fresh id. A failed refetch goes to the existing error toast. Tests: `buffer-chip.test.tsx` (stale id, no active buffer), RED then GREEN.
2. Disposition: accepted (fixed in `2c031c50`). Remediation: removed the `/nama/i` match and `hasNameDetail` from `buffer-form-dialog.tsx`. A 409 with `details` maps each `path` to a form field (`name`, `percentage`, `is_active`), else to root. A 409 without details goes to a toast. `isConflictDetailsBody` moved to `settings/conflict-details.ts` and both dialogs import it. Tests: `buffer-form-dialog.test.tsx` (details path name, no details, "nama" message without details), RED then GREEN. The backend 409 body shape is still unverified here: the backend track sends it.
3. Disposition: accepted (fixed in `2c031c50`). Remediation: `buffer-section.tsx` switches use `disabled={pendingToggleId !== null}`. Test: `buffer-section.test.tsx` (other row's switch disabled while one toggle is pending), RED then GREEN.
4. Disposition: accepted (fixed in `2c031c50`). Remediation: removed the `useMemo` and the `eslint-disable-next-line`; `columns` is a plain array per render. The old memo never held, because the mutation result objects change each render. `check:conventions`: 0 error.

Checked, no issue:
- Authorization (FS01): the settings route and the RM route already have `requirePermission`. The new section is inside `forecast:read`. Create, edit, switch, and delete sit inside `<Can perm={PERMISSIONS.forecastRm.buffer}>`. The chip is read-only without that key. The key comes from `PERMISSIONS`. The scope entry `forecast-rm-buffer` is registered. Hiding is UX only; the backend `requirePerm` is the authority (verify after merge).
- Tokens (FS02): no Web Storage, no token in a URL or query key. No server-side store write.
- Transport (FS07, FS08): all calls go through `buffer.service.ts` and `apiFetch`. No own `fetch`. 401, 403, and 429 handling is unchanged.
- Env and bundle (FS05): no `VITE_*` change, no `import.meta.env` use.
- Rendering (FS03): buffer names render as text. No `dangerouslySetInnerHTML`, no `href` from user data. The "Kelola buffer" link uses the constant `section: "buffer"`.
- Redirects (FS04): no `next` value, no `window.location`, no `navigate` with a user value.
- Errors (FS06): toasts show `ApiClientError.message` or a generic Indonesian text. No stack trace, no `console.*`.
- Client trust (FS09): `name_key`, owner, and status fields are never sent. The body holds `name`, `percentage`, `is_active` only, as the shared schema declares. The percentage is validated again by the shared schema in the form.
- URL data (FS11): search params hold `section`, `search` (buffer name filter), `is_active`, `page`, `take`. No personal data.
- Destructive action (FF08): delete goes through `ConfirmDialog` and an action hook. The active buffer shows an extra warning.
- Idempotency (FS10): the shared request schemas have no `idempotency_key`. N/A. Duplicate create is guarded by the backend `name_key` unique index (409).
- Dependencies: no package change. `bun audit` not run.

Coverage (owasp.md):
- Idempotency: n/a: the shared schemas have no `idempotency_key`; duplicate create maps to 409 on `name_key` (backend).
- Race conditions: found: findings 1 and 3 (activation races). The backend partial unique index and the 409 toast with refetch are the guard.
- N+1: not found: checked the list, active, and choices queries. One request each; no call per row; exact call assertions in `buffer.service.test.ts`.
- A01 Access control / API1 / API5 / API7: UX gate only (`<Can>`, route guard); backend `requirePerm` is the authority; verify after merge.
- A02 Misconfiguration / API8: n/a: no env, header, or CORS change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: no HTML rendering, no string-built URL; the `section` value is a constant.
- A06 Insecure design / API6: finding 1 (stale client state before a destructive intent).
- A07 Authentication / API2: n/a: no auth code touched.
- A08 Data integrity: no authority field sent; the response is the saved value.
- A09 Logging and alerting: n/a: no client logging added. Activity log is a backend task.
- A10 Exceptional conditions: failed PATCH reverts the switch and toasts; the picker keeps the dialog open and refetches on 409.
- API3 Object properties: the request body is limited to `name`, `percentage`, `is_active`; the backend strict schema rejects other fields.
- API4 Resource consumption: the chip list uses `take: 100`, the BR6 cap; no unbounded query.
- API9 Inventory: n/a.
- API10 Third-party APIs: n/a.

Re-review: ran the frontend-security-review checklist on the continuation diff `4ef68e41..2c031c50` only (picker dialog, buffer form dialog, buffer section, `conflict-details.ts`, anchor-group dialog import, tests). Result: no new finding.
- FS01/FS02/FS05/FS11: no permission, token, env, or URL change.
- FS03: 409 `issue.message` renders as form text. No HTML sink.
- FS06: the error toast shows `ApiClientError.message` or a generic text. No stack, no `console.*`.
- FS07/FS08: no new call. The picker reuses the `refetch` of the existing `bufferQueries.active` query.
- FS09: the PATCH id now comes from a fresh server read. No client-owned authority field is sent.
- FS10: all switches lock while a toggle runs. The backend unique index stays the final guard.
- Form paths from 409 details are limited to `name`, `percentage`, `is_active`; other paths go to root. The anchor-group dialog behavior is unchanged: the helper moved verbatim.
- Open: the backend 409 `details` shape (`path: ["name"]`) is not verified in this worktree. Check it after the backend merge.
- This is a builder self-check of the checklist. It is not the code review gate.
`bun run check:security` was not run in this launch (not in the track checks). The orchestrator runs it after commit of this file.

Status: PASS
