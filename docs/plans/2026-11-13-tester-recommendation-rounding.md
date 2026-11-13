# Plan: tester-recommendation-rounding

Date: 2026-11-13 · Branch: `feature/tester-recommendation-rounding` (flow §2.0) · Tier: Full
Modules: [forecast/anchor-group](../modules/forecast/anchor-group/README.md)

## Change brief

A Kertas Tester member row gets a Final Rekomendasi in whole anchor units:
ROUNDUP(Base ÷ yield) × yield, rounded up to 2 decimals (README BR19, flow step M2). The Base is the member recommendation
of today. The server computes both. The member `recommendation_quantity` carries Final, so the
Work Order proposal, the bulk approve, the report, the CSV, and the Planning tab use Final without
a change. The contract adds `base_recommendation_quantity` and `recommendation_sheets` to the
planning row `anchor` object, and `recommendation_base` to the report column enum (api.md
Addendum A4). The `TESTER` tab shows "Rekomendasi Base" and "Final Rekomendasi" with a hover on
Final (ui.md). Acceptance: AC16, AC17, AC18, AB8.

Non-goals: no change to the anchor (KA) need, sheets, packs, or recommendation (AC17); no
rounding of the anchor to packs; no change to other tabs; no Prisma schema change (inspected:
`RmAnchorGroupItem.yield_per_anchor_unit` already holds the yield; the change is read-only); no
new endpoint or permission.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/forecast/rm/rm-planning.schema.ts`, `packages/shared/src/forecast/rm/rm-planning.schema.test.ts`; web narrowing (L115): `apps/web/src/features/forecast/rm/planning-report.ts`, `apps/web/src/features/forecast/rm/master-columns.ts` (added during T1, see N6), `apps/web/src/test/forecast/rm/planning-report.test.ts` | `backend-dev-flow`, `backend-testing`, `frontend-api-client`, `print-report`, `export-csv` | H01, H06, H07 | `cd packages/shared && bun test src/forecast/rm/rm-planning.schema.test.ts` (fails first: the new optional fields and `recommendation_base` parse); `bun run --cwd packages/shared gate`; `bun run --cwd apps/web test:logic src/test/forecast/rm/planning-report.test.ts` (fails first: the `recommendation_base` value and the TESTER labels, see N4); `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | – |
| T2 | be | service | `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.calc.utils.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`, `apps/api/src/test/forecast/rm/prodev-supply.test.ts` (added during T2: its member expectation follows BR19) | `backend-dev-flow`, `backend-testing` | A04, S10, T11 | `bun run --cwd apps/api test src/test/forecast/rm/anchor-group/anchor-group.calc.utils.test.ts src/test/forecast/rm/rm-planning.anchor.test.ts` (fails first: AC16 values, AC17 anchor row unchanged in `FG_BOM` and `RM_ENGINE`, AB8 400 with the group name) | T1 |
| T3 | be | endpoint (report, export) | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts`, `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts` (changed during T3: the TESTER fixtures live there; `rm-planning.report.test.ts` needed no change) | `backend-endpoint`, `backend-testing`, `print-report`, `export-csv` | A04, H06, S18, T11 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.report.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts` (fails first: AC18 report part — `recommendation_base` holds the Base on a member row, empty on the anchor row and outside a group; TESTER labels "Final Rekomendasi" and "Rekomendasi Base"; each of `GET /planning/report`, `GET /export?export_mode=table`, `POST /report/print`, and `POST /report/csv` carries the column with its value and label) | T2 |
| T4 | fe | ui | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx` | `frontend-dev-flow`, `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FT02 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/recommendation-columns.test.tsx src/test/forecast/rm/components/work-order-dialog.test.tsx` (fails first: TESTER labels, Base column "—" on the anchor row, the hover text of N3, no hover on the anchor row, other tabs unchanged; the dialog proposes the member Final); `visual: /forecast/rm?group=TESTER` | T1 |
| T5 | docs | docs | `docs/modules/forecast/anchor-group/` (README, api, flow, ui: `planned` → `implemented`), `docs/prd/README.md`, `docs/testing/forecast-anchor-group-fe-uit.md` | `module-documentation` | – | links resolve; BR19, AC16–AC18, AB8, A4, M2, and the ui block say `implemented`; the UIT document has the Final Rekomendasi cases; Postman: N/A (no endpoint or request change; the response and the `export_columns` value list grow only); runs before the last CODE review | T3, T4 |

T1 is the contract lock (L111). No Prisma schema change, so it has no migration (flow §6.2 step 1:
the inspected model is named in the brief). T1 also edits the one web file that narrows the
column enum (`labels: Record<RmPlanningColumnDTO, string>` and `valueFor` in
`planning-report.ts`), or the web type check fails after the enum grows (L115).

Notes (only decisions a skill template cannot show):
- N1: Rounding in `applyRmPlanning`, after `calculateGroupPlanning`, for a `MEMBER` anchor with a
  yield only. Decimal: sheets = ceil(Base ÷ yield); Final = sheets × yield. Base 0 → 0 sheets.
  A pure helper in `anchor-group.calc.utils.ts` returns both. `bomDecimalToNumber` guards Final
  and sheets; a `BadRequestError` gets the group name prefix, as `withAnchorCoverage` does (AB8).
  The member `recommendation_quantity` (top level and `planning`) becomes Final; `anchor` gets
  `base_recommendation_quantity` = Base and `recommendation_sheets` = sheets. The anchor row sets
  both to null.
- N2: The anchor need comes from the member cover order in `rm-planning.source.shared.ts`
  before this step, so the rounding never reaches the anchor (AC17). Do not touch the source file.
- N3: The hover reads server values only (`base_recommendation_quantity`,
  `yield_per_anchor_unit`, `recommendation_sheets`, `recommendation_quantity`); the web app
  computes nothing. Text per ui.md. Use the shadcn `Tooltip`, never a `title=` tooltip (FU01), as the Total Need cell does.
- N4: Report labels for `group=TESTER`: `recommendation` → "Final Rekomendasi",
  `recommendation_base` → "Rekomendasi Base"; other groups keep "Rekomendasi" (server
  `reportColumnLabel`, web `planning-report.ts`).
- N5: The visibility, status, and review filters and `need_purchase_sign` do not read the
  recommendation (`rm-planning.scope.shared.ts:188-264`, `rm-forecast.service.ts:544`), and
  ROUNDUP keeps 0 at 0 and a positive Base positive, so "Perlu beli" and "Cukup" do not flip.
- N6 (added in T1, 2026-11-13): `isMasterRmColumn` (`master-columns.ts`) is a block list of the planning columns. Without `recommendation_base` in it, a stale column preference sends the Base column to a Master RM export. The web table report also replaced the server label of `recommendation` with "Rekomendasi" for every group; the TESTER group keeps the server label.

Coverage of the module docs: BR19 → T2; AC16 → T2; AC17 → T2; AC18 → T3 (report), T4 (screen,
Work Order dialog); AB8 → T2; A4 → T1, T3; H06 → T1; ui block → T4.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (this session) | `feature/tester-recommendation-rounding` | `packages/shared/src/forecast/rm/`, `apps/web/src/features/forecast/rm/planning-report.ts`, `apps/web/src/features/forecast/rm/master-columns.ts`, `apps/web/src/test/forecast/rm/planning-report.test.ts` (L115) | `apps/api/`, other `apps/web/` paths |
| be | claude:claude-opus-5-5 (this session) | `feature/tester-recommendation-rounding` | `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/test/forecast/rm/` | `apps/web/`, `packages/` |
| fe | claude:claude-opus-5-5 (this session) | `feature/tester-recommendation-rounding` | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/test/forecast/rm/components/` | `apps/api/`, `packages/`, `planning-report.ts` (contract owns it) |
| docs | plan owner (this session) | `feature/tester-recommendation-rounding`, after T3 and T4 | `docs/modules/forecast/anchor-group/`, `docs/prd/README.md`, `docs/testing/forecast-anchor-group-fe-uit.md`, the plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-11-13, after the PLAN r3 approval)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` (effort medium)
- Main executor (contract + be): `claude:claude-opus-5-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none` (fe runs in this session)
- Code reviewer: `codex:gpt-6-luna` (effort high)
- Review cap: 5 per track, plus one fix-only round (Full, flow §7)
- Finish: `stop before push`
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `805bd73a`
- Fork SHA (track worktrees start here): `n/a` (inline, one worktree)
- Base commit: `bc6cb799` (plan approved; code base = `ddaba807`, main)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): all tracks inline in this worktree — dev `flamboyan_testerround` (`REDIS_DB` 8), test `flamboyan_testerround_test` (`REDIS_DB` 15), API 3000, Vite 3001

## GitHub

- Milestone: #20
- Issues: contract #314, be #315, fe #316, docs #317
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1 | – | codex:gpt-6-luna medium | 6d9a6a84 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-13-tester-recommendation-rounding-design-r1.md` |
| review-DESIGN-r2 | – | codex:gpt-6-luna medium | 8e925ccc | `codex exec -s read-only` | BLOCKED (author prompt, L099), 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-design-r2.md` |
| review-DESIGN-r3 | – | codex:gpt-6-luna medium | 8e925ccc | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-design-r3.md` |
| review-PLAN-r1 | – | codex:gpt-6-luna medium | a898ec2e | `codex exec -s read-only` | BLOCKED (reading list too long, L117), 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-plan-r1.md` |
| review-PLAN-r2 | – | codex:gpt-6-luna medium | 8bcbc833 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-13-tester-recommendation-rounding-plan-r2.md` |
| review-PLAN-r3 | – | codex:gpt-6-luna medium | 0156c1e9 | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-plan-r3.md` |
| verify | baseline | claude:claude-opus-5-5 | 0813da80 | shared gate; api gate; web typecheck; check:parity; `apps/api test src/test/forecast/rm/` | 0; 0; 2; 0; 0 (621 pass) | `/tmp/tester-rounding/baseline.log`. Web typecheck: 32 errors from the missing API dist (L024; `apps/api build` fixed it) and 2 from the T1 edit that started during the run (L156). The T1 verify below shows a clean web typecheck |
| task | T1 | claude:claude-opus-5-5 | 0813da80 → 805bd73a | shared schema test; shared gate; web `test:logic planning-report.test.ts`; check:parity; turbo typecheck api+web | RED 3 fail → GREEN 27 pass; 0; RED 3 fail → GREEN 21 pass; 0; 0 | `/tmp/tester-rounding/t1-verify.log`; plan note N6 adds `master-columns.ts`; lesson L156; issue #314 T1 ticked |
| task | T2 | claude:claude-opus-5-5 | 805bd73a → (this commit) | `apps/api test anchor-group.calc.utils.test.ts rm-planning.anchor.test.ts`; `apps/api test src/test/forecast/rm/`; `apps/api test src/test/forecast/discontinue/`; `apps/api typecheck` | RED 8 fail → GREEN 65 pass; 628 pass (after the prodev AC12 expectation follows BR19: 900 → Final 1000); 81 pass; 0 | `/tmp/tester-rounding/t2-suite.log`; no lesson (the prodev test change is the intended BR19 effect, plan Files updated) |
| task | T3 | claude:claude-opus-5-5 | b10353ba → (this commit) | `apps/api test rm-planning.anchor.test.ts rm-forecast.routes.test.ts rm-planning.report.test.ts`; `apps/api test src/test/forecast/rm/`; `apps/api typecheck` | RED 5 fail (1 was the test's own BOM expectation; `Response.text()` drops the BOM) → GREEN 160 pass; 633 pass; 0 | `/tmp/tester-rounding/t3-suite.log`; plan Files updated; no lesson |
| security | be + contract | claude:claude-opus-5-5 | d28d2bbc | `backend-security-review` checklist on `ddaba807..d28d2bbc`; `bun run check:security` | PASS, 0 findings | `docs/reviews/2026-11-13-tester-recommendation-rounding-be-security.md` |
| task | T4 | claude:claude-opus-5-5 | d28d2bbc → (this commit) | `apps/web test:ui recommendation-columns.test.tsx work-order-dialog.test.tsx`; `apps/web gate`; `apps/web test:ui src/test/forecast/rm`; `verify-greps.ts --include-ui` | RED 2 fail → GREEN 31 pass (the dialog test passed before the change: it guards AC18, the dialog already reads `recommendation_quantity`); 0 (logic 2617 pass); 188 pass; 0 | `/tmp/tester-rounding/t4-verify.log`; `visual:` pending the user's yes for a browser check (testing policy); no lesson |
| security | fe (with the web part of T1) | claude:claude-opus-5-5 | 92c31a2e | `frontend-security-review` checklist on `ddaba807..92c31a2e`; `bun run check:security` | PASS, 0 findings | `docs/reviews/2026-11-13-tester-recommendation-rounding-fe-security.md` |
| review-CODE-be-r1 | T1–T3 | codex:gpt-6-luna high | d28d2bbc | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-be-r1.md` |
| task | fix CODE-be-r1 F1 | claude:claude-opus-5-5 | 92c31a2e → 9f8ca830 | calc utils test; anchor tests; forecast/rm suite; api typecheck | RED 1 fail → GREEN; 69 pass; 633 pass; 0 | `/tmp/tester-rounding/f1-suite.log` |
| review-CODE-fe-r1 | T1 (web), T4 | codex:gpt-6-luna high | 92c31a2e | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-fe-r1.md` |
| review-CODE-be-r2 | T1–T3 + F1 fix | codex:gpt-6-luna high | 9f8ca830 | `codex exec -s read-only` | REVISE, 1 medium (F2 rejected with evidence) | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-be-r2.md` |
| review-CODE-be-r3 | F2 rejection | codex:gpt-6-luna high | 088acebb | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-be-r3.md` |
| task | T5 | claude:claude-opus-5-5 | (this commit) | links resolve; `git diff --check`; `apps/api postman:validate`; `bun scripts/check-parity.ts --strict` | ok; 0; JSON valid; 0 error 0 warn | module docs BR19, AB8, A4, M2, ui block → `implemented`; PRD row `implemented`; UIT U-11–U-13; Postman N/A (no request change) |
| review-CODE-branch-r1 | T1–T5 | codex:gpt-6-luna high | 3d1c696a | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-branch-r1.md` |
| task | fix CODE-branch-r1 F1 | claude:claude-opus-5-5 | 3d1c696a → e810f1e1 | column UI tests; web gate; `test:ui src/test/forecast/rm`; verify-greps | RED 1 fail → GREEN 23 pass; 0; 189 pass; 0 | `/tmp/tester-rounding/branch-f1-verify.log` |
| review-CODE-branch-r2 | r1 fix | codex:gpt-6-luna high | 35298c38 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-branch-r2.md` |
| task | fix CODE-branch-r2 F1 | claude:claude-opus-5-5 | e810f1e1 → 0151231e | column UI tests; verify-greps; web typecheck | 23 pass; 0; 0 | header text and ui.md |
| review-CODE-branch-r3 | r2 fix + rule text sweep | codex:gpt-6-luna high | 0151231e | `codex exec -s read-only` | REVISE, 3 medium (text) | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-branch-r3.md` |
| task | fix CODE-branch-r3 F1–F3 | claude:claude-opus-5-5 | 0151231e → b53372c0 | grep of the rule text | only sheet-count statements left | lesson L005 (existing) applies; no new lesson |
| review-CODE-branch-r4 | r3 fix + rule text sweep | codex:gpt-6-luna high | 5df5414e | `codex exec -s read-only` | REVISE, 1 medium + 2 low (text) | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-branch-r4.md` |
| task | fix CODE-branch-r4 F1–F3 | claude:claude-opus-5-5 | b53372c0 → b4151c40 | anchor tests; Work Order dialog tests | pass; pass | text only |
| review-CODE-branch-r5 | r4 fix + rule text sweep | codex:gpt-6-luna high | 75d0ae01 | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-branch-r5.md` |
| verify | merge main | claude:claude-opus-5-5 | c85a5f00 → 23604cfb | `git merge origin/main` (c3dd1dd1: #311, #312, #313, #319); conflict only in `docs/lessons/README.md` (L152 taken on main → this branch's lesson renumbered L156, L118); main's migration applied to both worktree databases | resolved | merge commit `23604cfb` |
| verify | final | claude:claude-opus-5-5 | 23604cfb | check:bun; api build; api gate; shared gate; api test; check:parity (+ --strict); check:security; web gate; web test:ui; verify-greps; postman:validate; lessons check; arch without env (L065); test:migration | all 0: api 5408 pass; web logic 2631, ui 1777 pass; arch 23 pass; migration 250 pass; security PASS; 2 pre-existing warns (R007 settings.service.ts, F003 forecast/components/columns.tsx) | `/tmp/tester-rounding/final-verify.log` |
| review-CODE-branch-r6 (fix-only) | merge of main | codex:gpt-6-luna high | ee575f4d | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-13-tester-recommendation-rounding-code-branch-r6.md` |
