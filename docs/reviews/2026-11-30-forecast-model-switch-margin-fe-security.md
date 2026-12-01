# Frontend security evidence — forecast model switch margin (fe track)

Skill: frontend-security-review
Scope: apps/web (diff `63ba60560..b1c027b97`: features/forecast/rm, features/forecast/settings, features/forecast/model-label.ts, and their tests)
Outcome: final. The checkpoint launch fixed nothing; the continuation launch applied the accepted fix (F1).

## Result

Entry points reviewed: 3
- Riwayat Model button (`column-cells.tsx` `RowActions`, `<Can forecast:rm:read>`) → `ModelHistoryDialog` → `useForecastRmModelHistory` → `rm.service.ts` `getModelHistory` → `GET /api/app/forecast/rm/:rm_slug/model-history`, key `forecast:rm:read` (`docs/modules/forecast/model-switch-margin/api.md`). The route is not in this worktree: verify after merge.
- Margin Ganti Model input (`engine-settings-section.tsx`) → `global-settings-panel.tsx` submit → existing settings save, now with `auto_switch_margin`. The existing settings route and its permission are unchanged.
- Snapshot row "Margin Ganti Model" (`history-snapshot-diff.tsx`), display only.

Findings:
1. **F1 · Low · FD05 (verify-greps `[6d]`) · deprecated TanStack Query method in a test.** `apps/web/src/test/forecast/rm/rm.queries.test.ts:147` calls `qc.fetchQuery(forecastRmQueries.modelHistory("kain-katun"))`. Six sibling calls in the same file (lines 44, 61, 164, 177, 210, 220) use the same method; they predate this branch and are not in the diff. Risk: none for security. The grep gate counts it as a finding on an added line. Proposed fix: use `qc.query(...)` for the new line, as the FD05 rule text says. Check that the installed `@tanstack/react-query` version has `query` before the change. Do not touch the six older lines.
2. **F2 · Low · FS02/FS09 hygiene · per-account cache not cleared.** The key `["forecast-rm", "model-history", rm_slug]` (`rm.queries.ts:21`) lives under `["forecast-rm"]`. `removePersonalCaches` (`apps/web/src/features/auth/auth.cross-tab.ts:26-35`) does not remove `["forecast-rm"]`. On a shared browser, account B can see the model history of account A for a moment before the refetch returns. Same gap for every existing `forecast-rm` key; it predates this branch [Kemungkinan Besar]. The data needs `forecast:rm:read`, and the backend refuses the refetch without it. Proposed fix: out of scope for this track. Record it as a follow-up chore: remove `["forecast-rm"]` in `removePersonalCaches`, with a test in `src/test/auth/remove-personal-caches.test.ts`.

Dispositions (orchestrator):
- F1: ACCEPTED and fixed in commit `a1f5a1912`. Line 147 now uses `qc.query(...)`; the assertion is unchanged. `@tanstack/query-core` 5.104.0 has `query`, and `settings.queries.test.ts` uses it. The six older `fetchQuery` lines were not touched.
- F2: REJECTED for this change. The gap exists before this branch (`git diff 63ba60560..HEAD` does not touch `removePersonalCaches`). Follow-up chore: remove `["forecast-rm"]` in `removePersonalCaches`, with a test in `src/test/auth/remove-personal-caches.test.ts`.

Remediation: F1 fixed in commit `a1f5a1912` (line 147 uses `qc.query(...)`). F2 is a pre-existing gap, rejected for this change and recorded as a follow-up chore (remove `["forecast-rm"]` in `removePersonalCaches`).

Re-review: `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` after the fix: exit 0, "no hit (6a-6i, 785 added line(s))". After CODE review fe r1 fixes: exit 0, "no hit (6a-6i, 808 added line(s))"; the gate, `test:ui src/test/forecast`, and `check:parity` pass again. The gate, `test:ui src/test/forecast`, and `check:parity` also pass (see Re-run commands).

## Checked, no issue

- Authorization (FS01): the button sits inside `<Can perm={PERMISSIONS.forecastRm.read}>`; the key comes from `PERMISSIONS`. The `/forecast/rm` route guard and sidebar entry are unchanged. The dialog mounts only through that button. Reset keeps `<Can forecastRm.adjust>`. In `readOnly` mode the actions column now shows only the history button and passes no `onReset` (`columns.tsx` last lines). Verified in the diff.
- Tokens and session (FS02): no Web Storage, no token, no new persistence, no server-side store write.
- Transport (FS07, FS08): `getModelHistory` uses `apiFetch` in the service, with `encodeURIComponent(rm_slug)` and `ResponseRmModelHistorySchema.parse`. No new `fetch`. The dialog maps 404 to a fixed Indonesian text and any other error to a generic text; it never renders `error.stack`.
- Env (FS05): no `import.meta.env` use. No new `VITE_*` value.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no `eval`. `rm_name`, `rm_code`, and model names render through React text nodes. The model name helper falls back to the raw string only for a value the response schema already restricts to display models.
- Redirects (FS04): no `navigate`, no `window.location`, no `next` value in the diff.
- Client trust (FS09–FS12): the margin input sends a number only; the browser is not the authority, and the shared schema (0–100, 2 decimals) and the backend validate it. `Number(raw)` from a `type="number"` input gives a number or an empty string (handled). The fallback sends the stored or default margin, never a client-computed total. The settings save did not use `idempotency_key` before this branch, and the shared request schema has no such field for it. No personal data in URLs: the path holds `rm_slug` only.
- Uploads and downloads: none.
- Dependencies: no `package.json` or lockfile change in the diff. `check:audit` not needed.

### Coverage (owasp.md)
- Idempotency and race conditions: no new mutation. The history read is idempotent. No double-submit surface was added.
- HTTP N+1: one request per dialog open, enabled only while a row is selected (`enabled: Boolean(rm_slug) && enabled`). No call in a loop. The service test asserts the exact call list.
- Injection and output encoding: React escaping only; no HTML string built.
- Sensitive data and logs: no `console.*` in the diff.

## Commands run in this launch

- `bun run --cwd apps/web test:logic src/test/forecast/model-label.test.ts`: RED exit 1 (`formatForecastModelName is not a function`), then GREEN exit 0, 7 tests.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. Conventions 0 error, 2 warn (F003 `features/forecast/components/columns.tsx`, F005 `integration-client-form.schema.ts`, both outside this track). Arch 4 files, 10 tests. `tsc --noEmit` clean. Logic suite 461 files, 4119 tests passed.
- `bun run --cwd apps/web test:ui src/test/forecast`: exit 0. 71 files, 729 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 1. One hit: F1.
- `bun run check:parity`: exit 0. 0 error, 0 warn.

## Re-run commands (continuation launch)

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. Logic suite 461 files, 4119 tests passed.
- `bun run --cwd apps/web test:ui src/test/forecast`: exit 0. 71 files, 729 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0. No hit.
- `bun run check:parity`: exit 0. 0 error, 0 warn.

Status: PASS
