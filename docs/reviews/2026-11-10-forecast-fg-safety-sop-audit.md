# Forecast FG safety stock — SOP audit and evidence ledger

Date: 2026-11-10
Scope: the forecast FG safety stock feature (PRs #227, #233, #234, #236) and its alignment work.
Author: Claude Code (`claude-fable-5-2`).

## Why this record exists

The user asked for an urgent build on 2026-11-10: one session, no pipeline, no plan, and the
review loops skipped. The user merged each PR as soon as it was open. After the feature was in
use, the user asked for a full reviewer check and an alignment with `docs/ai-development-flow.md`.

The flow says a phase that the user skipped is not recreated (`AGENTS.md` → Workflow). So this
record is not a plan. It holds what a plan would hold at the end: the tier, the gaps against the
SOP, what closed each gap, and one evidence ledger.

Tier by scope: Full (migration, `@erp/shared` contract, new permission key, both tracks,
cross-module behavior). Run shape: inline, user decision.

## Gaps against the SOP and their state

| # | Gap | Rule | State |
|---|---|---|---|
| 1 | No plan, no ledger, no execution-mode question | flow §3, §5, §7 | User decision. Not recreated. The ledger below replaces the plan ledger |
| 2 | DESIGN review ran on an early docs commit only; PLAN review did not run | flow §7 | DESIGN r1 APPROVED on `27243978`; later docs changes had no review until the DESIGN review of the rewritten docs (ledger) |
| 3 | CODE reviews ran after each merge, not before | `POLICY.md` → Manual merge rule | Not recoverable for the merged commits. Every merged commit now has a CODE review record; all open findings are fixed |
| 4 | PR #236 had no review | flow §7 | Covered by the whole-feature review of `cf838daa` |
| 5 | No review read the feature as one flow | flow §7 | Whole-feature review, six flow slices, on `cf838daa` |
| 6 | Module docs did not match the code: 35 `planned (plan path: PENDING)` marks, a 422 rule the code does not have, a BR table that an "Implementation record" overrode | `module-documentation` rules 2, 3 | Rewritten from the code on `docs/forecast-fg-safety-sop-alignment` |
| 7 | Postman collection without the new endpoint and fields | `module-documentation` → ERP records | Folder "Forecast → FG safety stock", 5 requests; `postman:validate` passes |
| 8 | No UIT document | `module-documentation` → ERP records | `docs/testing/forecast-fg-safety-stock-fe-uit.md`: 9 Pass (system account), 14 Not run |
| 9 | Most tests were written after the code | `docs/conventions/testing-policy.md`, L009 | Mutation proof below: 16 of 16 backend mutations killed |
| 10 | Two branches appended to one evidence file and conflicted | flow §7 | Lesson L098; the fix branch has its own evidence files |
| 11 | A migration failed on the worktree databases (wrong table) | `backend-database` | Lesson L096 and a migration test on the real table structure |

Not a gap: the legacy docs in `apps/api/docs/application/forecast/` get no new content
(`module-documentation` → Legacy module docs).

## Evidence ledger

Every evidence file named in the table is in `docs/reviews/` on `main` after the merge of this branch.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | Module docs (3 launches) | claude:opus | `362d4246` → `27243978` | `claude -p` docs worker, cli transport | 0 | commits `70adc086`, `0916aa6e`, `27243978` |
| review-DESIGN-r1 | Module docs | agy:gemini-3.8-flash-high | `27243978` | `agy --mode plan --sandbox` | APPROVED, 0 open | `2026-11-10-forecast-fg-safety-stock-design-r1.md` |
| task | Contract, migration, backend, frontend (PR #227) | claude:claude-fable-5-2 | `9526a383` → `f6966ba4` | inline | 0 | commits `4ebacde5`, `b678a36f`, `f6966ba4` |
| security | PR #227, both tracks | claude:claude-fable-5-2 | `f6966ba4` | `bun run check:security` | PASS | `2026-11-10-forecast-fg-safety-stock-{be,fe}-security.md` |
| verify | PR #227 | claude:claude-fable-5-2 | `f6966ba4` | API 4909 pass; web logic 2357, UI 1543; gates; parity | 0 | PR #227 body |
| review-CODE-r1 | PR #227, 3 slices, after the merge | codex:gpt-6-luna (medium) | `f6966ba4` | `codex exec -s read-only` | APPROVED, 0 open | `2026-11-10-forecast-fg-safety-stock-code-branch-r1.md` |
| task | Follow-up: column width, Recipe BOM units, RM Sales History, shared horizon (PR #233) | claude:claude-fable-5-2 | `385dd09b` → `19b48f46` | inline | 0 | PR #233 |
| verify | PR #233 | claude:claude-fable-5-2 | `19b48f46` | API 4911 pass; migration 192; web logic 2361, UI 1549; build | 0 | PR #233 body |
| review-CODE-r1 | PR #233, 2 slices, after the merge | codex:gpt-6-luna (high) | `19b48f46` | `codex exec -s read-only` | REVISE, 1 medium | `2026-11-10-forecast-fg-safety-followup-code-branch-r1.md` |
| task | Fix: settings query always stale (PR #234) | claude:claude-fable-5-2 | `6aaaa9cc` → `62872c3f` | inline, test failed first | 0 | PR #234 |
| review-CODE-r2 | PR #234, fix only | codex:gpt-6-luna (high) | `62872c3f` | `codex exec -s read-only` | APPROVED, 0 open | `2026-11-10-forecast-fg-safety-followup-code-branch-r2.md` |
| task | Reports follow the display filter (PR #236) | claude:claude-fable-5-2 | `6aaaa9cc` → `dd5c2098` | inline | 0 | PR #236 |
| verify | PR #236 | claude:claude-fable-5-2 | `dd5c2098` | API 4912 pass; web logic 2361, UI 1550; gates | 0 | PR #236 |
| review-CODE-r1 | Whole feature, 6 flow slices | codex:gpt-6-luna (high) | `cf838daa` | `codex exec -s read-only` | REVISE, 2 medium, 2 low | `2026-11-10-forecast-fg-safety-full-code-branch-r1.md` |
| task | Fix: RM report default columns; no URL horizon; 2 gap tests (PR #237) | claude:claude-fable-5-2 | `cf838daa` → `9ffb7942` | `bug-fix`, tests failed first | 0 | PR #237, merged as `579d112a` |
| security | Review fixes, both tracks | claude:claude-fable-5-2 | `9ffb7942` | `bun run check:security` | PASS | `2026-11-10-forecast-fg-safety-review-fixes-{be,fe}-security.md` |
| verify | Review fixes | claude:claude-fable-5-2 | `9ffb7942` | API 4915 pass; shared 1139; web logic 2362, UI 1550; gates; parity | 0 | this record |
| review-CODE-r2 | Review fixes (PR #237); the first run was BLOCKED by an unreadable record (L099), the second run is the verdict | codex:gpt-6-luna (high) | `9ffb7942` | `codex exec -s read-only` | APPROVED, 0 open | `2026-11-10-forecast-fg-safety-full-code-branch-r2.md` |
| verify | Mutation proof, backend | claude:claude-fable-5-2 | `cf838daa` | 16 one-line mutations, one test file each | 16 killed, 0 survived | table below |
| task | Docs alignment: module docs, Postman, UIT, lessons L098 and L099 | claude:claude-fable-5-2 | `cf838daa` → this branch | `module-documentation` | 0 | branch `docs/forecast-fg-safety-sop-alignment` |
| review-DESIGN-r1 | Rewritten module docs against the code | codex:gpt-6-luna (high) | `78eedf2e` | `codex exec -s read-only` | REVISE, 2 medium, 2 low | `2026-11-10-forecast-fg-safety-docs-design-r1.md` |
| review-DESIGN-r2 | Docs fixes | codex:gpt-6-luna (high) | `a87bbaf7` | `codex exec -s read-only` | REVISE, 1 low | `2026-11-10-forecast-fg-safety-docs-design-r2.md` |
| review-DESIGN-r3 | Error-code fix | codex:gpt-6-luna (high) | `073366ba` | `codex exec -s read-only` | REVISE, 1 low; fixed after the round, loop left with only a low finding (`review-loop.md`) | `2026-11-10-forecast-fg-safety-docs-design-r3.md` |

## Mutation proof (L009)

Each row breaks one production line on `cf838daa`, runs the test file that names the rule, and
restores the line. A killed mutation means a test failed.

| Mutation | Rule | Test file | Result |
|---|---|---|---|
| The M1 addition is dropped | BR4 | `forecast.mapper.test.ts` | killed |
| Gudang rounds down | BR1 | `forecast.mapper.test.ts` | killed |
| A MODEL FG keeps its FC Safety line | BR8a | `recipe/recipe-bom.shared.test.ts` | killed |
| The inactive mode is ignored | BR8b | `recipe/recipe-bom.shared.test.ts` | killed |
| An anchor member gets Toko and Gudang | BR9 | `recipe/recipe-bom.shared.test.ts` | killed |
| The window is fixed at 3 months | BR8b | `recipe/recipe-bom.utils.test.ts` | killed |
| The sort uses the stored column | BR12 | `forecast.safety-addition.test.ts` | killed |
| The sort bound is removed | BR12 | `forecast.safety-addition.test.ts` | killed |
| The FG screen read uses the settings months | BR14 | `forecast.safety-addition.test.ts` | killed |
| The FG report ignores `sales_history_view` | BR16 | `forecast.safety-addition.test.ts` | killed |
| The horizon route is gated by `forecast:read` | BR19 | `settings/settings.routes.test.ts` | killed |
| The global PUT drops the percentage | BR17 | `settings/settings.routes.test.ts` | killed |
| The horizon handler writes no activity log | BR19 | `settings/settings.routes.test.ts` | killed |
| The RM screen read uses the settings months | BR14 | `rm/rm-forecast.routes.test.ts` | killed |
| The RM report ignores `sales_history_view` | BR16 | `rm/rm-forecast.routes.test.ts` | killed |
| The outlet BOM line comes back | BR8c | `rm/rm-planning.read.test.ts` | killed |

Web tests: the tests for the settings query stale time and for the URL horizon failed before their
fix. The other web tests have no mutation run.

## Release note (number and behavior changes at deploy)

- Run `prisma migrate deploy`: two additive migrations.
- Need Produce rises for every FG with a Safety Stock Toko above 0. Safety Stock Gudang starts at
  Nonaktif.
- FG Forecast active: every `FG_BOM` RM Safety Stock comes from FC Safety × BOM. A MODEL FG gives 0.
  An Others FG with percentage 0 loses the 25% fallback.
- FG Forecast inactive: Recipe BOM, materials, and anchor RM Safety Stock use the Window Safety
  Stock months, not 3. An `RM_ENGINE` RM has no Safety Stock Outlet line (issue #231).
- The Forecast FG horizon is shared. A role with `forecast:read` only can no longer change it. The
  migration grants `forecast:horizon-settings` to roles with `forecast:adjust`.
- CSV and print show the Sales History months of the screen.

## Noticed, not changed

- `printForecastRm` (`apps/web/src/features/forecast/components/forecast-print.ts`) and
  `renderRmPlanningReport` (`apps/web/src/features/forecast/rm/planning-report.ts`) have no production
  caller; only tests use them. They read `sales_history` of screen rows, which now holds 13 months.
- Open issues: #229, #230, #231 (second question), #232.
