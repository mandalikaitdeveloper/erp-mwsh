# PLAN review r2 — list search loading

- Stage: PLAN (Standard: combined DESIGN+PLAN), full review in three slices (r1 was partial)
- Reviewed commit: `018415a9a`
- Reviewer: Codex CLI via Orca, model `gpt-6-luna`, effort `medium`; slices A `ctx_ae590ef05316`,
  B `ctx_7b2ac8aa2e6b`, C `ctx_1fbc80acffae`
- Worktree: detached `/private/tmp/list-search-loading/review-wt`; `git status` clean before and after

## Slice A (D0, D1, D2, D4, D6) — Verdict: REVISE

Summary: Design D1’s helper contract conflicts with required hover-preload behavior and risks table query keys differing from loader keys. Several required cited route details were not fully verifiable from the truncated plan output.

- id: A1
  severity: medium
  rule: FD07
  path: docs/plans/2026-12-07-list-search-loading.md: D1
  evidence: D1 says helper imports nothing from features and accepts only queryClient/options, but it does not define how hover preload invokes it; D0 claims hover preload remains warm. Since route loader on intent starts helper only if the loader runs, caller contract needs exact preload path and shared query key.
  fix: Specify and validate hover preload behavior and ensure the same query options/key used by table hooks.

Coverage (reviewer): Design D0-D2 and plan discovery/BR/AC sections; checked forecast/index.tsx, forecast/rm.tsx, outlet/$slug/index.tsx, purchase/po/index.tsx, inventory/issuance/rm/index.tsx, user/index.tsx, user-access.ts, router.tsx, rules FD05/FD07, and scratch diff.
Limitations (reviewer): Full line-by-line verification was limited because combined command output truncated.

**Disposition A1 — Accepted (clarity).** The router runs the route loader on intent (`defaultPreload: "intent"`,
`apps/web/src/router.tsx`), so preload calls the same `startQuery` with the same factory call as the hook (D5 key
table). D1 gets an explicit "Hover preload" row, and each loader test already asserts the exact key. No new mechanism.

## Slice B (D3, D5) — Verdict: REVISE

Summary: D3 aligns retry labels, error copy, and loading skeleton exceptions with the cited screen intent. D5 has a test command mismatch: tests live under src/test, while the scripts pass src/test paths to vitest from apps/web and likely resolve under apps/web/src/test/src/test; revise commands to match Vitest root/path behavior.

- id: B1
  severity: medium
  rule: FQ03
  path: docs/plans/2026-12-07-list-search-loading.md
  evidence: vitest config root is apps/web and CLI positional paths resolve relative to that root, while cited targets are under apps/web/src/test.
  fix: Use the actual resolved path form accepted by the package scripts, and state commands consistently.

Limitations (reviewer): Could not inspect all eleven component/hook cited paths or all five existing tests within this run.

**Disposition B1 — Rejected.** Vitest positional arguments are filters matched against files under the root
`apps/web`; `src/test/...` resolves to `apps/web/src/test/...`, not `src/test/src/test`. Evidence: the scratch run
`bunx vitest run --config vitest.logic.config.ts src/test/forecast/forecast-route-loader.test.ts` from `apps/web`
ran 6 tests (2 failed RED, 4 passed) on 2026-12-07. The include globs fit each task's project:
`vitest.logic.config.ts:7-10` (`*.test.ts`, `use.*.test.tsx`), `vitest.ui.config.ts:7-12` (`*.test.tsx`).
`bun run --cwd apps/web test:logic <paths>` forwards the paths to that command (`apps/web/package.json:14-15`).

## Slice C (Tasks, Ownership, Execution Context) — Verdict: REVISE

Summary: Tasks and ownership cover the intended 32-route change and show fe-core before dependent groups. The task list has incomplete runnable verification commands and a mismatch in the stated hand-off sequencing.

- id: C1
  severity: medium
  rule: O5–O8
  path: docs/plans/2026-12-07-list-search-loading.md
  evidence: Tasks include `bun run --cwd apps/web typecheck`, but apps/web/package.json does not define a `typecheck` script.
  fix: Use the existing gate script or an explicit supported command.

Limitations (reviewer): Full required audit was not completed.

**Disposition C1 — Accepted, modified.** The claim is wrong: `typecheck` exists (`apps/web/package.json:16`). But
workers must use `typecheck:heap` (`apps/web/package.json:17`): plain `tsc` on `apps/web` runs out of heap
(`orchestrator/references/transports.md` §2 → Typecheck in workers). Every task Verification changes to
`bun run --cwd apps/web typecheck:heap`. The summary names a "hand-off sequencing mismatch" without a finding; it
gets a question in r3.

## Round note

All three slices stopped before the full audit again (Limitations). r3 sends the delta and asks each open area once more.
Candidate lesson: Codex `gpt-6-luna` at effort `medium` ends long PLAN reviews early, also in slices; propose effort `high` (review-loop.md, rule 7).
