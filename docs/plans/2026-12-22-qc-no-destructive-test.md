# Plan: QC without a destructive special test

Date: 2026-12-23 · Branch: `hotfix/qc-no-destructive-test` · Tier: Full
Modules: [special-test](../modules/qc/special-test/README.md) (BR25–BR31, AC46–AC58, AB13–AB15, A7, A8)

## Change brief

- What: the tick "Uji merusak sampel" goes away, from the form to the database. A special test follows the rules of the visual test.
- Why: QC does not need the difference (user, 2026-12-22).
- Result: every special-test line counts as REJECT, and a check moves no stock. Destroyed units become a sample at Keputusan Akhir.
- It also removes the destructive parts of "Sortir 100%" (BR31).
- Design: the sections "Change 2026-12-22" of [ui](../modules/qc/special-test/ui.md), [api](../modules/qc/special-test/api.md),
  [data](../modules/qc/special-test/data.md), and [flow](../modules/qc/special-test/flow.md).
- Non-goals: README → Problem and impact, and the port to `staging`.
- Start condition: `feature/qc-full-inspection` is on `main`, and this branch holds that merge. No task from T4 starts before it.

Dependencies on other branches:

- `feature/qc-full-inspection` merges to `main` first (user, 2026-12-23). No code of this change starts before that merge. This branch
  then merges `main`, and the plan checks the names in README → Codebase findings against the merged code.
- The docs of `docs/modules/qc/full-inspection/` need a records task: its BR2, BR14, BR19, AC17, AC23, AC24, and the rows that name them.
- `hotfix/qc-auto-sj-number` uses the migration `20261222230000_qc_internal_sj`. The migration of this change needs a later timestamp.
- `staging` holds the special test with a renumbered migration. The port to `staging` needs its own migration.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready recorded, `self-review SA` row | ARC (Kujangga) |
| ARC | Kujangga | T4–T6, T16–T18 | Contract SHA; after the tracks merge, the final removal, then the records | BE, FE (Kujangga); after T18: QA (Kujangga) |
| BE | Kujangga | T7–T11 | Tasks in the ledger, affected tests and type check green, security evidence, track merged | ARC (Kujangga) |
| FE | Kujangga | T12–T15 | Tasks in the ledger, affected tests and type check green, security evidence, track merged | ARC (Kujangga) |
| QA | Kujangga | T19–T22 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/special-test/README.md`, `docs/modules/qc/special-test/ui.md` | `feature-discovery`, `module-documentation` | – | Ready recorded 2026-12-23 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | README → Ready, SA hand-off to ARC (Kujangga) | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/decision-calculation.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, and the `.test.ts` files of `packages/shared/src/qc/incoming/` | `backend-module`, `backend-testing` | H01, H06, T01 | See N1. Fails first in `decision-calculation.test.ts`: AC47, AC55, and the "Cek ulang" case of N9. `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T3, T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA to BE and FE (Kujangga) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/modules/application/qc/incoming/incoming.full-inspection.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-{rules,posting,view,correction,photos}.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts` (comment), `apps/api/src/modules/application/qc/internal/recheck-issue.shared.ts`, `apps/api/src/test/qc/incoming/`, `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/reset-database.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-standard.reset.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A05, D09, D12, S10, S11, T07, T08 | See N2, N9, N10. Cases: AC48, AC49, AC50, AC55, AC56, AB14, and the "Cek ulang" case of N9, in `incoming.special-test*.test.ts` and `incoming.full-inspection*.test.ts`. `bun run --cwd apps/api test src/test/qc/incoming/ src/test/qc/reset-database.test.ts src/test/qc/sampling-standard/`; `bun run --cwd apps/api typecheck:heap` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/internal/goods-issue.shared.ts`, `apps/api/src/modules/application/qc/issue/issue.service.ts`, `apps/api/src/test/qc/issue/`, `apps/api/src/test/qc/incoming/incoming.final-decision.test.ts` | `backend-database`, `backend-testing` | D09, D12, D13, S10, T07 | See N3, N10. AC47 and AC53 at the final decision, AC57 for a kept `LOT_SORTED`; a loan return and its reversal restore RELEASE through `applyLotChanges`. `bun run --cwd apps/api test src/test/qc/`; `bun run --cwd apps/api typecheck:heap` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.service.ts`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `apps/api/src/test/purchase/po/reject-followup.fixture.ts` | `backend-endpoint`, `backend-testing` | A05, D09, S05 | See N10. Regression with a mutation check: AC52, line and photo of a special test. `bun run --cwd apps/api test src/test/purchase/po/`; `bun run --cwd apps/api typecheck:heap` | T7 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`; security evidence file | T8, T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | `hotfix/qc-no-destructive-test-be` merged after its CODE review; next ARC (Kujangga) | T10 |
| T12 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-decision-forms.ts`, `apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts`, `apps/web/src/features/qc/incoming/use.incoming-decide.ts`, `apps/web/src/features/qc/incoming/components/special-test-card.tsx`, `apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx`, `apps/web/src/features/qc/incoming/components/decision-hold-panel.tsx`, `apps/web/src/features/qc/incoming/components/full-inspection-move-card.tsx`, `apps/web/src/features/qc/incoming/components/sort-result-form.tsx`, `apps/web/src/test/qc/incoming/` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF02, FT03, FS10, FQ07 | See N4. Fails first: AC58 draft in `incoming-decision-form.schema.test.ts`; AC58 in `incoming-special-test.test.tsx` (the dialog opens with a stored old draft, shows every entry, and saves); AC46, AC49, AC50, AC55, AC56 in the `.test.tsx` files. `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck:heap` | T6 |
| T13 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-decision-history.tsx`, `apps/web/src/features/qc/incoming/components/incoming-lot-quantities.tsx`, `apps/web/src/features/qc/incoming/prints/ba-hold-print.ts`, `apps/web/src/features/qc/incoming/prints/quality-report-print.ts`, `apps/web/src/features/qc/components/qc-labels.ts`, `apps/web/src/features/qc/issue/use.issue.ts`, `apps/web/src/features/qc/issue/components/issue-detail.tsx`, `apps/web/src/features/qc/issue/components/issue-list-table.tsx`, `apps/web/src/test/qc/incoming/`, `apps/web/src/test/qc/issue/`, `apps/web/src/test/purchase/po/po-reject-followups.test.tsx` | `frontend-ui`, `print-report`, `frontend-testing` | DS-P01, FQ07 | Fails first: AC51 in the print tests and the history test; AC47 and AC53 in `incoming-final-dialog.test.tsx`; AC52 in `po-reject-followups.test.tsx`; AC57 in `issue-detail.test.tsx`. Each row of `ui.md` → Change 2026-12-22 is checked. Same commands as T12, plus `src/test/purchase/po` | T12 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; security evidence file | T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | `hotfix/qc-no-destructive-test-fe` merged after its CODE review; next ARC (Kujangga) | T14 |
| T16 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_no_destructive_test/migration.sql`, `packages/shared/src/qc/incoming/`, `packages/shared/src/qc/issue/`, `apps/api/src/test/migration/qc-no-destructive-test.migration.test.ts`, `apps/api/src/test/migration/qc-special-test.migration.test.ts`, and the lines of N5 | `backend-database`, `backend-module`, `backend-testing` | D01, D11, D13, H06, T01 | See N5. Fails first: AC54, AB15 (one case per guard count), AC58 and AB13 (`true` and `false`). `bun run --cwd apps/api test:migration`; `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run --cwd apps/api test`; `bun run --cwd apps/web test:logic`; `bun run --cwd apps/web test:ui`; `bun scripts/check-parity.ts --strict` | T11, T15 |
| T17 | docs | ARC | docs | `docs/modules/qc/special-test/`, `docs/modules/qc/full-inspection/`, `docs/modules/README.md`, `docs/product-context.md`, `docs/prd/README.md` | `module-documentation` | – | See N6. `bun run check:workflow`; `bun run --cwd apps/api postman:validate` | T16 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga) | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-12-23-qc-no-destructive-test.md` → Black box | `frontend-testing`, `backend-testing` | – | AC46–AC53, AC55–AC58, and the kept ACs that README → Acceptance criteria names; every row PASS | T18 |
| T20 | qa | QA | white box | `docs/qa/2026-12-23-qc-no-destructive-test.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR25–BR31 and AB13–AB15; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review `APPROVED` | T19, T20 |
| T22 | qa | QA | hand-off | `docs/qa/2026-12-23-qc-no-destructive-test.md` → Sign-off | none (hand-off) | – | Sign-off, `branch-finish`, end stop to the user | T21 |

Notes:

- N1: The lock removes no name, so both apps still compile (L212, L246). The response fields `destructive` and `issue` of a stored test become
  optional, and so does the flag of `LotDecision.special_tests`. `DecisionSpecialTest.destructive` stays required until T16, because `toLotCheck` reads it. The request stays as it is until T16: a default or optional request field breaks
  the resolver type of the web form. `rejectDefects` counts the lines of every special test on the decision that took the sample.
  `needsDeviationReason` and `takenByRecheck` ignore the flag. The unused names leave in T16.
  Trial on `8b5bc8354`, without "Sortir 100%" (2026-12-23): both type checks pass. Red tests: AC31 and AC32 in shared (T4), and AC31 in
  `incoming-final-form.schema.test.ts` (T12). T4 repeats this check after the merge of "Sortir 100%".
- N2: The check posts no Goods Issue. `held_qty` is the whole `hold_qty`. `createSpecialTests` writes the constant `destructive: false` until T16,
  because the column has no default. The correction guard reads every Goods Issue again. T7 stops reading `data.reason` of a move,
  and the order of a move stores no reason.
- N3: `applyLotChanges` loses the `special` change in its list, its values, and its raw SQL. The locked read in `issue.service.ts:296` also
  selects `special_test_id` in raw SQL. The type check cannot prove raw SQL, so the tests must run each path. `special_sample_qty` keeps its default 0 until T16. `reversal_blocked` keeps `LOT_SORTED` only.
- N4: The card schema is strict, so an old tick would drop the whole draft. `parseDecisionDraft` removes `destructive` from each card before the
  parse. The card schema omits the field, and `toSpecialTest` sends the constant `destructive: false` until T16. The test uses a stored draft with visual lines, one card, and the tick on.
- N5: The final removal comes after both tracks merge (L246). The migration follows `data.md` → Migration rules and the two phases of
  `orchestrator` O4. Its timestamp is later than every migration on `main`. The shared package loses `destructive`, `issue`, `special_test`,
  `LOT_DECIDED`, `special_sample_qty`, `special_test_blockers`, the request `reason` of a move, `destructiveTestAtRe`, and their types.
  ARC also edits these lines outside its paths: the constant of N2, the constant and the `omit` key of N4, their test fixtures, and the route
  tests of AC58 and AB13.
  CODE review be r1 F4 and F5 add three: the `reason` cases of `incoming.full-inspection.routes.test.ts`, the old tick in
  `incoming.special-test-issue.test.ts`, and the BR13 comment in `decision-calculation.ts` (BR26).
  Last check: `rg -n -i -e special_sample_qty -e special_samples -e specialSample -e special_test_blockers -e LOT_DECIDED -e destructiveTestAtRe -e takenByRecheck -e "[.]destructive"
  -e "destructive: (true|false)" -e merusak apps/api/src apps/web/src packages/shared/src`. `takenByRecheck` may stay with its new rule.
  The rest shows only the refusal tests, the draft strip and its test, the migration tests, and the `destructive` prop of `qc-reason-dialog`.
  The full API suite uses the test Redis indexes 1–4, so the orchestrator tells the other sessions before it starts.
- N6: The module docs fold the sections "Change 2026-12-22" into the main text, and the replaced rows get "removed". `product-context.md` loses the
  term "Uji merusak sampel" and changes "Uji Khusus". In full-inspection: BR2, BR14, BR19, AC17, AC23, AC24, and the rows that name them.
- N7: These old tests prove removed rules and go away: AC25–AC28, AC31–AC35, AC38–AC42, AC44, and the destructive cases of "Sortir 100%". A test
  that also proves a kept rule stays, without the tick. The kept rules include BR16, BR18, BR20, and BR21.
  The two reset tests seed two normal special tests instead of `seedDestructiveSpecialTests`, so they still prove that a reset clears the table.
  `use.issue-lot-decided.test.tsx` stays: its cases move to `LOT_SORTED`, because they prove that a stock write refreshes each Goods Issue detail.
- N8: Files that only "Sortir 100%" holds today: `incoming.full-inspection.service.ts`, `recheck-issue.shared.ts`, `full-inspection-move-card.tsx`,
  `sort-result-form.tsx`, and `docs/modules/qc/full-inspection/`. After its merge, the orchestrator repeats the search of N5 and gives each new
  file an owner before T4.
- N9: The "Cek ulang" case of BR31. In T4 the special test has `destructive: true`, so the case fails first. Its Ac is 1 or more, and it has 1 issue, and the visual test has 3 issues. QC saves "Cek ulang" with a
  reason. The next check leaves out 4 units, not the n units of the test, and Keputusan Akhir proposes REJECT 4.
  A boundary case: 3 + 1 is below the quantity to check, and 3 + n is not. "Cek ulang" is accepted.
- N11: T7–T9 and T12–T13 remove every read of the removed names in their files. Only the lines that N5 names stay for T16.
- N10: T4 already turns some API cases green. A case that is green at the start of its task is a regression case: the task proves it with one
  mutation (T03, L009). T7 removes the `destructiveTest` import of `incoming.final-decision.test.ts`; T9 removes the fixture.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 (ARC) | `hotfix/qc-no-destructive-test` | `apps/api/prisma/`, `packages/shared/src/qc/`, `apps/api/src/test/migration/`; in T16 also the lines of N5 | every other path |
| be | claude:claude-opus-5-5 (BE) | `hotfix/qc-no-destructive-test-be` | the T7–T9 files, its security evidence in `docs/reviews/` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/migration/` |
| fe | claude:claude-opus-5-5 (FE) | `hotfix/qc-no-destructive-test-fe` | the T12–T13 files, its security evidence in `docs/reviews/` | `apps/api/`, `packages/` |
| docs | orchestrator (ARC) | `hotfix/qc-no-destructive-test`, after T16 | the T17 files, the ledger | `apps/`, `packages/` |
| qa | Kujangga (QA) | `hotfix/qc-no-destructive-test`, after T18 | `docs/qa/2026-12-23-qc-no-destructive-test.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-12-23)
- Transport: `orca` for workers; `cli` for the reviewer (`agy --mode plan --sandbox`, read-only)
- Orchestrator and doc author: `claude:claude-opus-5-6`
- Doc reviewer: `antigravity:gemini-4-neon-high` (user, 2026-12-23: the Codex quota is almost used)
- Main executor (contract): `claude:claude-opus-5-5`
- Parallel executors: `be = claude:claude-opus-5-5; fe = claude:claude-opus-5-5`
- Code reviewer: `antigravity:gemini-4-neon-high`; no Codex in this change (user, 2026-12-23)
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga`
- Base commit: `8037fb5a6` (`origin/main` with "Sortir 100%", merged in `8f40213e1`)
- QA report: `docs/qa/2026-12-23-qc-no-destructive-test.md`
- Contract SHA: `d268f70d5`
- Fork SHA (track worktrees start here): the commit that records this line, directly after the contract SHA
- Environment per track (Postgres `127.0.0.1:55441`; development Redis 56390, test Redis 6380):
  - contract: `flamboyan_qcnd_contract` (Redis 2), `flamboyan_qcnd_contract_test` (Redis 7), API 3201, Vite 3202
  - be: `flamboyan_qcnd_be` (Redis 8), `flamboyan_qcnd_be_test` (Redis 9), API 3211, Vite 3212
  - fe: Vitest only
  - full suites: `flamboyan_qcnd_full_test` (test Redis 1–4) and `flamboyan_qcnd_mig_test` on `127.0.0.1:5432`, because the guards accept only that port

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| discovery | – | claude:claude-opus-5-6 | `63743280d` → `d4a913fa8` | `bun run check:workflow` | 0 | the module README and the PRD row; the Ready stop is open |
| discovery | Ready | user | – | – | – | "ya": BR25–BR30, A7, A8, the removal merges first; not deployed; one answer per executor (2026-12-23) |
| self-review SA, ARC | – | claude:claude-opus-5-6 | – | `bun run check:workflow` | 0 | `feature-design` step 6, parts A and B |
| probe | reviewer | antigravity:gemini-4-neon-high (AGY 1.6.2, cli) | `0e5b81345` | `agy --mode plan --sandbox` write probe and shell probe | 0 | both auto-denied, no file left, `git status --short` empty |
| discovery | merge order | user | – | – | – | "Sortir 100%" merges first; BR31 and AC55–AC57 added; AGY for every review (2026-12-23) |
| review-DESIGN | r1 | antigravity:gemini-4-neon-high | `6ff7b8b31` | `agy --mode plan --sandbox` | REVISE, 0 high, 6 medium | `docs/reviews/2026-12-23-qc-no-destructive-test-design-r1.md`; all 9 accepted |
| review-DESIGN | r2 | antigravity:gemini-4-neon-high | `7e21b0078` | `agy --mode plan --sandbox` | REVISE, 0 high, 1 medium | `docs/reviews/2026-12-23-qc-no-destructive-test-design-r2.md`; accepted |
| review-DESIGN | r3 | antigravity:gemini-4-neon-high | `6f1763a55` | `agy --mode plan --sandbox` | APPROVED, no findings | `docs/reviews/2026-12-23-qc-no-destructive-test-design-r3.md` |
| self-review ARC | – | claude:claude-opus-5-6 | – | `feature-plan` checklist, `references/plan-checks.md` greps | 0 | every AC and BR has a task; each reader of the removed names has an owner |
| review-PLAN | r1, attempt 1 | antigravity:gemini-4-neon-high | `8b5bc8354` | `agy --mode plan --sandbox` | no verdict | 429, AGY quota used up; retry after the reset, about 4 h 39 min later |
| review-PLAN | r1, reviewer change | user | – | – | – | "agy gemini abis, kamu bisa gunakan agy sonnet untuk review ini": Sonnet for the PLAN review only, although it shares the author's model family (2026-12-23) |
| review-PLAN | r1, attempts 2 and 3 | antigravity:claude-sonnet-5-5-high | `8b5bc8354` | `agy --mode plan --sandbox` | no verdict | attempt 2: an MCP call was denied and ended the run; attempt 3: 429, third-party quota used up after 6 minutes |
| review-PLAN | r1, reviewer change | user | – | – | – | "sonnet lewat clade code": the Claude Code CLI for the PLAN review (2026-12-23) |
| review-PLAN | r1 | claude:claude-sonnet-5-6 | `8b5bc8354` | `claude -p --tools "Read,Grep,Glob"`, effort high | REVISE, 1 high, 3 medium | `docs/reviews/2026-12-23-qc-no-destructive-test-plan-r1.md`; all 9 accepted, F1 with another fix |
| review-PLAN | r2 | claude:claude-sonnet-5-6 | `18291698d` | `claude -p --tools "Read,Grep,Glob"`, effort high | APPROVED, 3 low | `docs/reviews/2026-12-23-qc-no-destructive-test-plan-r2.md`; all 3 fixed |
| start bundle | – | user | `dbe70eca1` | – | – | "1": design and plan approved, mode 1 = Full execution (2026-12-23). T4 waits for `feature/qc-full-inspection` on `main` |
| merge | – | claude:claude-opus-5-6 | `4159156e2` → `8f40213e1` | `git merge origin/main` | 0 | PR #1077 merged; one conflict in `docs/prd/README.md`; the search of N8 finds no file without an owner |
| probe | worker | claude:claude-opus-5-5 (orca) | `8f40213e1` | worker probe | 0 | pass, `docs/testing/agent-transport-probes.md` |
| contract | T4 | claude:claude-opus-5-5 (orca, ctx_f8e0a71fb829) | `297320218` → `d268f70d5` | `packages/shared gate`; API and web type check | 0 | 2766 pass; six RED → GREEN groups, three mutations. 4 web logic tests are red and belong to T12 (3) and T13 (1) |
| be | T7 | claude:claude-opus-5-5 (orca, ctx_dbee33bbdcf5) | `c1f2f05ea` → `bc37d66f9` | scoped QC Incoming tests; `apps/api gate`; web type check | tests 1, others 0 | 1601 pass, 1 red that belongs to T8 (AC36); 8 RED → GREEN cases, three mutations |
| fe | T12 | claude:claude-opus-5-5 (orca, ctx_ee4713acf0ea) | `c1f2f05ea` → `2e94403ef` | see T13 | 0 | AC58 draft and dialog cases RED → GREEN; mutations M1 and M2 |
| fe | T13 | claude:claude-opus-5-5 (orca, ctx_ee4713acf0ea) | `2e94403ef` → `7bd3686f6` | web gate; `test:logic src/test/qc`; `test:ui src/test/qc src/test/purchase/po`; verify-greps | 0 | 1254 logic and 2414 UI tests pass; each row of `ui.md` → Change 2026-12-22 is checked. AC52 has no web mutation: the API owns its rule (T9) |
| fe | T14, dead code | claude:claude-opus-5-5 (orca, ctx_7264c2b16e14) | `7bd3686f6` → `32810b088` | web gate; QC logic and UI tests; `check:security` | 0 | `docs/reviews/2026-12-23-qc-no-destructive-test-fe-security.md` PASS, no finding; `fullInspectionErrorPath` removed |
| self-review FE | – | claude:claude-opus-5-5 | `32810b088` | frontend security checklist | 0 | same evidence file |
| review-CODE fe | r1 | antigravity:gemini-4-neon-high | `32810b088` | `agy --mode plan --sandbox` | APPROVED, 4 low | `docs/reviews/2026-12-23-qc-no-destructive-test-code-fe-r1.md`; all 4 accepted |
| fe | CODE r1 fixes | claude:claude-opus-5-5 (orca, ctx_0455549278f2) | `32810b088` → `da68b1feb` | web gate; `test:ui src/test/qc`; verify-greps; `check:security` | 0 | 5624 and 1520 pass; F1–F4 fixed. The web track is settled |
| be | T8 | claude:claude-opus-5-5 (orca, ctx_7a3cc62090db) | `bc37d66f9` → `8e4968902` | `test src/test/qc/` | 0 | 1792 pass; the mutations catch AC57 and the RELEASE restore in the raw SQL |
| be | T9 | claude:claude-opus-5-5 (orca, ctx_7a3cc62090db) | `8e4968902` → `f5f0cde7d` | `test src/test/purchase/po/`; `apps/api gate`; web type check | 0 | 1214 pass; the mutation catches AC52 |
| be | T10 | claude:claude-opus-5-5 (orca, ctx_91cf5c45d979) | `f5f0cde7d` → `33f62abfc` | `check:security` | 0 | `docs/reviews/2026-12-23-qc-no-destructive-test-be-security.md` PASS, no finding |
| self-review BE | – | claude:claude-opus-5-5 | `33f62abfc` | backend security checklist | 0 | same evidence file |
| review-CODE be | r1 | antigravity:gemini-4-neon-high | `f5f0cde7d`, `d268f70d5` | `agy --mode plan --sandbox` | REVISE, 2 medium, 3 low | `docs/reviews/2026-12-23-qc-no-destructive-test-code-be-r1.md`; F2, F4, F5 accepted; F1, F3 rejected with evidence |
| be | CODE r1 fixes | claude:claude-opus-5-5 (orca, ctx_bda0e04a5a20) | `33f62abfc` → `39aabe483` | `test src/test/qc/issue src/test/qc/incoming/incoming.special-test`; `apps/api gate`; `check:security` | 0 | 104 pass; list statement test and a rollback test of flow.md → Failure added, each with a mutation |
| review-CODE be | r2 | antigravity:gemini-4-neon-high | `39aabe483` | `agy --mode plan --sandbox` | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-code-be-r2.md`; F1 and F3 withdrawn. Both tracks merged with `--no-ff` |
| contract | T16 phase A | claude:claude-opus-5-5 (orca, ctx_37e8c35e2c2d) | `d85b63f62` → uncommitted | `prisma validate`; the new migration test | 0; 1 | RED: the migration does not exist. 40 cases pass with the draft; 6 mutations are caught. The orchestrator wrote `20261223090000_qc_no_destructive_test` (sha256 `91994944…`) |
| contract | T16 phase B | claude:claude-opus-5-5 (orca, ctx_26b84754376f) | `64cbeb3df` → `6af2f08bd`, `8a740f7df` | shared, API, web gates; serial `src/test/qc src/test/purchase/po`; web `test:ui src/test/qc`; `check-parity --strict`; `test:migration` | 0; `test:migration` 1 | 3009 and 1519 pass; AC58 and AB13 go from 201 to 422; `test:migration` 770 pass, 6 refuse the port 55441. The orchestrator reruns it on port 5432 |
| docs | T17 | claude:claude-opus-5-6 (ARC) | `01a65cf70` → `5b7dc654a` | `check:workflow`; `postman:validate` | 0 | 15 files; the change sections are in the main text; PRD row `qa` |
| docs | T18 | claude:claude-opus-5-6 (ARC) | `5b7dc654a` | hand-off | – | To QA (Kujangga): every replaced row is `removed`; known gaps: none |
| baseline | – | claude:claude-opus-5-6 | `8a740f7df` | `test:migration`; web `test:logic`; web `test:ui`; `apps/api test` | 0; 0; 0; 1 | 855, 5624, and 5164 pass. API: 11018 pass, 9 fail, all from the local environment: `REDIS_DB` 2 equals a worker index (7), no Redis on 6379 (1), a fragrance prefix in `.env.test` (1). Corrected; the final run repeats it |
| review-CODE branch | r1 | antigravity:gemini-4-neon-high | `8a740f7df` | `agy --mode plan --sandbox` | APPROVED, 4 low | `docs/reviews/2026-12-23-qc-no-destructive-test-code-branch-r1.md`; accepted |
| contract | CODE branch r1 fixes | claude:claude-opus-5-5 (orca, ctx_c3a6578f4d04) | `59fb69266` → `6919fa684` | shared, API, and web gates; the new migration test; web `test:ui src/test/qc/incoming` | 0 | F1–F4 and two stale reset comments fixed; F1 and F2 failed first |
| review-CODE branch | r2 | antigravity:gemini-4-neon-high | `6919fa684` | `agy --mode plan --sandbox` | no verdict | quota 429 on 2026-12-23 10:00, reset 12:37; the retry runs at 12:40 |
| verify | – | claude:claude-opus-5-6 | `6919fa684` | every suite and gate of the QA report | 0 | API 11103, migration 855, shared 2767, web logic 5625, web UI 5164 pass; 0 fail; `check:security` PASS (120 files, 2 scopes) |
| qa | T19, T20 | claude:claude-opus-5-6 (QA) | `6919fa684` | `docs/qa/2026-12-23-qc-no-destructive-test.md` | – | 23 black box and 8 white box rows PASS; no browser check; the result waits for two reviews |
| review-CODE branch, review-QA | r2, r1 | codex:gpt-6.2-sol (high; user choice 2026-12-23) | `6919fa684`, `d517d9687` | `codex exec -s read-only` | no verdict | usage limit until 2026-12-27 21:35; both go back to `antigravity:gemini-4-neon-high` at 12:40 |
| review-CODE branch | r2 | codex:gpt-6-luna (high; user choice, second account through Orca) | `6919fa684` | `worker-start --agent codex` (ctx_f001bd8728f9) | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-code-branch-r2.md`; the review worktree stayed clean |
| review-QA | r1 | codex:gpt-6-luna (high, two slices) | `d517d9687` | `worker-start --agent codex` (ctx_35703b60ed67, ctx_3180bfed6b48) | REVISE, 3 medium | `docs/reviews/2026-12-23-qc-no-destructive-test-qa-r1.md`; all accepted |
| contract | QA r1 fixes | claude:claude-opus-5-5 (orca, ctx_cc89ff21c54a) | `17eda6b77` → `a4066ed09` | UI test AB13 with a mutation; security re-review of both tracks; web gate; two migration tests | 0 | no source change; no security finding |
| verify | – | claude:claude-opus-5-6 | `a4066ed09` | web `test:ui`, web gate, `check:security` | 0 | web UI 5165, web logic 5625 pass; the API, shared, and migration results of `6919fa684` stand because no file of them changed |
| review-CODE branch | r3 | codex:gpt-6-luna (high) | `7d0cf658c` | ctx_01debd095fce | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-code-branch-r3.md` |
| review-QA | r2 | codex:gpt-6-luna (high) | `47c008f03` | ctx_3395b0bfd9c5 | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-qa-r2.md` |
| integration | main `c7995607e` | – | – | `git merge-tree` | 7 conflicts | PR #1078 (form templates) merged; its new code reads `destructive` and `special_test_id`. The worker merges `main`; then verify, CODE delta review, and QA again |
| contract | integration of `main` | claude:claude-opus-5-5 (orca, ctx_97dfe212e7a6, ctx_9c7431770d0e) | `560160baf` → `c2fa122de` | merge `9fd2981bc`, fix `27e978b90`, security evidence `c2fa122de`; gates, qc and po tests, qc migration tests, web qc tests, parity | 0 | 7 conflicts resolved; form templates kept; one form test now expects 976 / 24 (BR26, BR31); the user approved the `git merge` prompt |
| review-CODE branch | r4 | codex:gpt-6-luna (high, two slices) | `27e978b90` | ctx_4653e08d9fa1, ctx_c9ffc9c7653b | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-code-branch-r4.md` |
| verify (final) | – | claude:claude-opus-5-6 | `27e978b90` | every suite and gate of the QA report | 0 | API 11269, migration 869, shared 2832, web logic 5733, web UI 5381 pass; 0 fail; `check:security` PASS (129 files, 2 scopes) |
| review-QA | r3 | codex:gpt-6-luna (high) | `1dd0fa41e` | ctx_8fde85ac7326 | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-qa-r3.md`; QA sign-off given |
| integration | main `e113537ce` | claude:claude-opus-5-6 | `a6f18c4d2` → `34df8bebe` | merge of PR #1079, recomputed per file with the base `c7995607e` | – | conflicts only in docs; Git had dropped SJ text of two docs, restored from `main` |
| review-CODE branch | r5 | codex:gpt-6-luna (high) | `34df8bebe` | ctx_0b39e963b5ec | APPROVED, 0 findings | `docs/reviews/2026-12-23-qc-no-destructive-test-code-branch-r5.md` |
| verify (final) | – | claude:claude-opus-5-6 | `34df8bebe` | every suite and gate of the QA report | 0 | API 11340, migration 887, shared 2858, web logic 5765, web UI 5445 pass; 0 fail; `check:security` PASS (131 files, 2 scopes); the user said push and open the PR |
