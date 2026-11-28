# Plan: FG ungrouped pill visibility

Date: 2026-11-26 · Branch: `feature/fg-ungrouped-pill-visibility` (flow §2.0) · Tier: Fast · Job: feature
Modules: [inventory/fg](../modules/inventory/fg/README.md)

## Brief

- Goal: The Master FG table shows the grey pill "Belum Dikelompokkan" on every FG without an FG Grouping, also in Model. FG Grouping drives only the Percentage run, so in Model the pill reports a missing task that does not exist.
- Expected result: The pill "Belum Dikelompokkan" shows only when FG Forecast is active and the method is Percentage. A named group pill (for example "UNISEX PARFUME") shows in every mode.
- Non-goals: The Grup Anchor menu and its tests (anchor groups apply in every mode, anchor-group BR7 and BR11). The FG Grouping fields of the FG form (create, edit, FG Builder). The Forecast FG table (it already hides group labels). The backend and `@erp/shared`.

## Design

- Present code: `apps/web/src/features/inventory/fg/components/table/columns.tsx:172` renders `ForecastGroupLabel` on every row; the label falls back to "Belum Dikelompokkan" (`table/forecast-group-label.tsx:9`).
- The Percentage run is the only engine that reads FG Grouping (`forecast.run.shared.ts:715`, `runPercentageForecastSnapshot`). Prodev reads groups in every mode, so a named group pill stays.
- Percentage can be chosen only while FG Forecast is active (`engine-settings-section.tsx:140`). The check still reads both fields: `fg_forecast_active === true` and `forecast_method === "PERCENTAGE"`.
- New hook in `apps/web/src/features/inventory/fg/use.fg-ungrouped-label.ts` returns that boolean. It reads `useGlobalSettings(allowed)` (`forecast/settings/use.settings.ts:150`), the same cross-feature hook import that the FG form uses (`form/forecast-group-fields.tsx:7`).
- `allowed` = `forecast:read` or `forecast:rm:read`, the guard of `GET /api/app/forecast/settings` (`settings.route.ts:39`). Without it the query does not run (`skipToken`), so the FG page makes no 403 call.
- Unknown method (no permission, loading, error) → the pill stays hidden. An uncertain status is safer hidden than shown.
- `FGColumns` gets one boolean prop; the name cell renders the label when the row has a group or the prop is true. `components/index.tsx` passes the hook result.
- `docs/modules/inventory/fg/ui.md` gets one line on the pill rule.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | hooks | `apps/web/src/features/inventory/fg/use.fg-ungrouped-label.ts`, `apps/web/src/test/inventory/fg/use.fg-ungrouped-label.test.tsx` | `frontend-api-client`, `frontend-testing` | `bun run --cwd apps/web test:logic src/test/inventory/fg/use.fg-ungrouped-label.test.tsx` fails first, then passes. Cases: Percentage and FG active → true; Model → false; Percentage and FG inactive → false; no forecast read permission → false and no settings request; loading → false | – |
| T2 | fe | FE | ui | `apps/web/src/features/inventory/fg/components/table/columns.tsx`, `apps/web/src/features/inventory/fg/components/index.tsx`, `apps/web/src/test/inventory/fg/fg-group-label.test.tsx`, `apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx` (see N1), `docs/modules/inventory/fg/ui.md` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/inventory/fg/fg-group-label.test.tsx` fails first, then passes. Cases: prop false and no group → no "Belum Dikelompokkan"; prop false and group "UNISEX PARFUME" → the name shows; prop true and no group → "Belum Dikelompokkan" shows. Then `frontend-verify` and the Fast security check (flow §2.1). Hand-off: stop before push | T1 |

N1 (added during T2, reported to the user). `fg-bulk-permissions.test.tsx:106` renders `FGList` without a
`QueryClientProvider`. After T2, `FGList` calls `useFGUngroupedLabelVisible`, so the file needs one
`vi.mock` of `@/features/inventory/fg/use.fg-ungrouped-label` (L074). Without it, 22 tests fail with
`No QueryClient set`.

## Execution Context

- Plan approved: user, 2026-11-26 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:claude-opus-5-5 (this session, chosen by the user at the Plan stop)
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=n/a; FE=solo; QA=solo

A plan mini has no `Parallel executors`, `Doc reviewer`, `GitHub tracking`, `Base commit`, or
`Environment per track` field. `feature-execute` §1 checks only the fields above.

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | – | claude:claude-opus-5-5 | 70353dbc1 | `bun run --cwd apps/api build`, `bun run --cwd apps/web gate` | 2 then 0 | First run: `TS2307 jose` (host Bun 1.3.14, pin 1.4.5). After Bun 1.4.5 (user approved) and `bun install --frozen-lockfile`: gate green, 449 files, 4010 tests. Lesson L331 |
| build | T1 | claude:claude-opus-5-5 | 70353dbc1 → 4819a3db8 | `bun run --cwd apps/web test:logic src/test/inventory/fg/use.fg-ungrouped-label.test.tsx` | 1 then 0 | RED: import not resolved; GREEN: 6 passed. Skills: `frontend-api-client`, `frontend-testing` |
| build | T2 | claude:claude-opus-5-5 | 4819a3db8 → T2 commit | `bun run --cwd apps/web test:ui src/test/inventory/fg` | 1 then 0 | RED: label shown with the prop false; then 22 `fg-bulk-permissions` failures (N1); GREEN: 24 files, 178 tests. `test:logic src/test/inventory`: 50 files, 358 tests. Skills: `frontend-ui`, `frontend-testing`; no lesson (N1 predicted by L074) |
| security | T2 | claude:claude-opus-5-5 | 6754a31ff → e8451ffa3 | `bun run check:security -- --base a3e15cb8f --head HEAD` | 0 | Fast security check: no finding; [evidence](../reviews/2026-11-26-fg-ungrouped-pill-visibility-fe-security.md); `security-quality: PASS (11 changed files, 1 security scope(s))` twice |
| verify | – | claude:claude-opus-5-5 | 6754a31ff | `frontend-verify` steps 1, 3, 5, 6 | 0 | See Record |
| browser | – | claude:claude-opus-5-5 | 6754a31ff | built-in browser, B1 and B2 | 0 | See Record → Browser verification. First `/me` load failed 500 (missing S3 keys in the new worktree `.env`); fixed with dummy keys, as L058 says; no new lesson |
| merge | – | claude:claude-opus-5-5 | 423769922 → c33e61eb5 | `git merge origin/main` (49 commits) | 1 then 0 | Lesson id collision: main added L318–L320, so this branch's lesson became L331 (e19d5e52a, L280). Conflict only in `docs/lessons/README.md` (index rows); resolved by main's rows plus L331 |
| verify | – | claude:claude-opus-5-5 | c33e61eb5 | API build, `frontend-verify` steps 1, 3, 5, 6, 7; `check:parity --strict`; `check:bun` | 0 | Final commit; see Record |

## Record

Frontend verification on the final code (merge commit c33e61eb5, after `origin/main`; the same counts also passed on 6754a31ff before the merge):

- check:bun ✅ `Bun 1.4.5: sesuai packageManager`
- contract ⏭️ skipped — `packages/shared` unchanged
- api build ✅ (for `apps/api/dist/rpc.d.ts`, L024)
- check ✅ conventions 0 errors, 2 warn in untouched files (`forecast/components/columns.tsx` F003, `integration-client-form.schema.ts` F005; both in the baseline); arch 4 files, 10 tests; typecheck ✅
- check:parity --strict ✅ `0 error, 0 warn`
- test:logic ✅ 450 files, 4016 tests
- test:ui ✅ 299 files, 2915 tests
- build ⏭️ skipped — no route, config, or dependency change
- route tree ✅ tracked, unchanged
- greps 6a–6i ✅ no hit (182 added lines)
- check:security ✅ `security-quality: PASS (11 changed files, 1 security scope(s))`
- bun audit ⏭️ skipped — no dependency change
- browser ✅ requested by the user; see Browser verification below

Browser verification (2026-11-26, built-in browser pane, code at 6754a31ff):

```text
Route: /inventory/fg?search=REBEL
Account: the user's dev account "Developer" (system position; passes every permission check), signed in by the user
Environment: API :3101 and web :3001 from this worktree; database flamboyan_fg_pill (clone of erp_v1, migrated); REDIS_DB 11
Viewports: 1440x900
States:
  B1 Percentage + FG Forecast active: 13 rows; 5 "REBEL" pills; 8 "Belum Dikelompokkan" pills (KTP-REB and others)
  B2 Model + FG Forecast active (saved in Pengaturan Forecast on the clone): 13 rows; 5 "REBEL" pills; 0 "Belum Dikelompokkan"; sidebar keeps Grup Anchor
  B3 user without forecast:read: browser-not-run (one account; covered by the T1 hook test) (L054)
  Network: GET /api/app/forecast/settings 200, once per page load; 0 requests in 5 s idle
Evidence: .design-board/qa/fg-ungrouped-pill-visibility/ (b1-percentage-master-fg*.{jpg,png}, b2-model-master-fg*.{jpg,png}, b2-model-settings-grup-anchor.jpg); not committed
Result: pass (B1, B2); B3 browser-not-run
```

Console errors seen, none from this change: 401 on `/api/auth/refresh` before sign-in; 500 on `/api/app/me` until the worktree `.env` got dummy S3 keys (L058); `ERR_NAME_NOT_RESOLVED` for avatar URLs on the dummy S3 endpoint.

QA report: n/a — Fast tier, presentation-only rule on one existing column

Lessons: L331 (lessons.ts check ✅; 1 active lesson after the merge of main).
