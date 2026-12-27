# Plan: count upload review and extreme differences

Date: 2026-12-28 · Branch: `feature/so-upload-review` (flow §2.0) · Tier: Standard
Modules: [warehouse/stock-opname](../modules/warehouse/stock-opname/README.md)

## Change brief

The GRM Manukan opname `SO-202612-00001` posted a count CSV whose quantity column was shifted 127
rows. The backend stored and posted the file exactly; the gaps are review gaps. This change:
(1) shows every valid preview row (SKU, name, counted quantity; system and difference from round 2)
before "Terapkan"; (2) defines an extreme difference (system 0 → counted > 0, or |difference %| ≥ 100);
(3) makes an extreme item always need approval and blocks the PJ post; (4) shows the extreme items to
the approver, who must confirm their number, enforced by the server.

Module docs delta: README "Revision 2026-12-28" (Problem, Codebase findings, BR28–BR32, AC41–AC49,
AB10–AB12, Session 2026-12-28), [ui.md revision](../modules/warehouse/stock-opname/ui.md#revision-2026-12-28-count-upload-review-and-extreme-differences-implemented),
[api.md revision](../modules/warehouse/stock-opname/api.md#revision-2026-12-28-count-upload-review-and-extreme-differences-implemented),
[flow.md revision](../modules/warehouse/stock-opname/flow.md#revision-2026-12-28-extreme-differences-in-the-status-rule-implemented).

Codebase findings: preview service `count/count.service.ts:282` already returns valid rows; the
dialog shows counts only (`upload-dialog.tsx:185`). Status rule at `count/count.service.ts:197` and
`:351`. Approve body `stock-opname.schema.ts:139`. `isResultHidden` `stock-opname.shared.ts:175`.
Schema check: `StockOpname` and `StockOpnameItem` already hold `system_qty`, `counted_qty`, and
`tolerance_pct`; the rule is computed, so no Prisma change and no migration (flow §6.2 step 1).

Non-goals: CSV `code` vs `item_id` cross-check (legacy format removed on staging, S12b); a check
against an external sheet; a threshold setting; any change to BR10.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99 | T1–T3 | Ready 2026-12-28; SA self-review in the ledger | ARC (mikaeladityan.99) |
| ARC | mikaeladityan.99 | T4–T6, T18–T19 | Start bundle approved; contract lock commit with `packages/shared gate` green; records commit | BE, FE; after T18: QA |
| BE | mikaeladityan.99 | T7–T12 | be tasks in the ledger, affected tests and API typecheck green, security evidence, track merged | ARC for records |
| FE | mikaeladityan.99 | T13–T17 | fe tasks in the ledger, affected tests and web typecheck green, security evidence, track merged | ARC for records |
| QA | mikaeladityan.99 | T20–T23 | CODE branch review APPROVED, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/warehouse/stock-opname/README.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (commit ff40846b52) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR28–BR32 has an AC; AC43 boundary (99.95 %), AC47 negative, AB10–AB12 | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the README Ready section; next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts`, `packages/shared/src/warehouse/stock-opname/stock-opname.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07, S10 | One contract-lock commit, all additions optional (L212), see N1. `cd packages/shared && bun test src/warehouse/stock-opname` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist, every new field has a consumer in ui.md | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in Execution Context; next BE and FE. ARC stops | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts`, `apps/api/src/modules/application/warehouse/stock-opname/plan/plan.service.ts`, `apps/api/src/test/warehouse/stock-opname/` | `backend-database`, `backend-endpoint`, `backend-testing` | A04, D03, D05, Q01 | Extreme helper (TS + SQL, same rounding, N2); `summary.extreme_count`; item row `is_extreme`; `extreme_only` filter; sort `abs_difference`; all null or ignored while hidden (AB6). Tests fail first: AC43 all five cases on the TS helper and on the SQL filter; hidden round 1 gives null and ignores `extreme_only`. `bun run --cwd apps/api test src/test/warehouse/stock-opname/`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts` (preview only), `apps/api/src/test/warehouse/stock-opname/` | `backend-endpoint`, `backend-testing` | A04, D03, S10 | Preview valid rows add `line` and `name`; when not hidden add `system_qty`, `difference`, `is_extreme`; one query, no N+1. Tests fail first: AC41 (round 1: `line` 2 and 3, `name`, no system fields in the JSON), AC46 (round 2 fields), AB10 route test. Same commands as T7 | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts` (status rule), `apps/api/src/test/warehouse/stock-opname/` | `backend-database`, `backend-testing` | D12, D03 | Finish and count-change status use `outside_count > 0 OR extreme_count > 0` (flow.md revision). Tests fail first: AC44 (tolerance 100 %, −100 % → WAITING_APPROVAL), AC45 (correction in COUNTED → WAITING_APPROVAL). Fix existing tests whose fixtures now change status (list each file in the report). Same commands as T7 | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.{service,controller,route}.ts`, `apps/api/src/test/warehouse/stock-opname/`, `apps/api/src/test/warehouse/my-tasks/` (only if fixtures need the field) | `backend-endpoint`, `backend-security-review`, `backend-testing` | S10, S11, D12, A01 | Post: extreme > 0 → 409 after the lock. Approve: count after the lock and the replay check; mismatch → 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED`, nothing posts; S11: `requestHashOf` at `decision/decision.service.ts:48-49` adds `extreme_confirmed_count` for approve (N3). Tests fail first: AC47 (2 → posts; 0, 1, absent → 422, balances unchanged), AC48, AB11, AB12, replay with another count → 409 `IDEMPOTENCY_CONFLICT`, held-lock test: a correction that makes an item extreme waits on the opname lock and the approve then answers 422 (rule 11, L381). Existing approve tests send the right count. Same commands as T7 | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-28-so-upload-review-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/so-upload-review-be` merged into the branch with `git merge --no-ff` (orchestrator O7); next ARC. BE stops | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/warehouse/stock-opname/stock-opname.{service,queries}.ts`, `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts`, `apps/web/src/test/warehouse/stock-opname/` | `frontend-api-client`, `frontend-testing` | FA02, FT02 | Item query passes `extreme_only` and `abs_difference`; a separate extreme-list query for the approve dialog (100 per page, `useInfiniteQuery` without `maxPages`, so every loaded page stays; invalidated with the detail and after approve, N4); approve sends `extreme_confirmed_count`. Tests fail first: service call list, hook. `bun run --cwd apps/web test:logic src/test/warehouse/stock-opname`; `bun run --cwd apps/web typecheck` | T6 |
| T14 | fe | FE | ui | `apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx` (split a child component if it passes 400 lines), `apps/web/src/test/warehouse/stock-opname/` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-M, DS-T02, DS-N01 | Valid rows table with search (AC41, AC42). UI tests fail first: search "PB2E" leaves only the `PB2E-GOR` row; "Terapkan" after that search still sends both valid rows (assert the save body). Round 2 columns and badge "Ekstrem" (AC46); no system column in round 1. UI tests assert headers and values. `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname`; visual: Upload CSV dialog round 1 and round 2 | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/warehouse/stock-opname/components/detail/{dialogs,item-table,item-columns,summary-cards}.tsx`, new `extreme-list.tsx` if needed, `apps/web/src/test/warehouse/stock-opname/` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-M, DS-B01, FS10, DS-O | Summary card "Selisih ekstrem"; badge; filter "Hanya selisih ekstrem" (after first finish only); approve dialog alert, list with "Muat lagi", checkbox enabled after all pages, Approve disabled until ticked, 422 → toast and reload (AC49). Zero extreme → dialog unchanged. Checks each ui.md revision `Elements` row against the component (rule 9). `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname`; `bun run --cwd apps/web test:logic src/test/warehouse/stock-opname`; `bun run check:parity`; visual: detail and approve dialog | T13, T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web typecheck green; evidence `docs/reviews/2026-12-28-so-upload-review-fe-security.md`; ledger row `self-review FE` | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/so-upload-review-fe` merged with `git merge --no-ff`; next ARC. FE stops | T16 |
| T18 | docs | ARC | docs | `docs/modules/warehouse/stock-opname/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | BR28–BR32 and AB10–AB12 `implemented`; revision sections `implemented`; Postman approve body adds `extreme_confirmed_count`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T12, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-12-28-so-upload-review.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC41–AC49 with negative and permission cases; PASS | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-12-28-so-upload-review.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR28–BR32 with `path:line` and its test; evidence files PASS; CODE branch review APPROVED | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round APPROVED | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-12-28-so-upload-review.md` → Sign-off | none (hand-off) | – | Sign-off, then `branch-finish` (push + draft PR + CI), end stop to the user | T22 |

Notes:
- N1 (T4): `stock-opname.schema.ts:271` `StockOpnameSummarySchema` adds `extreme_count` (int ≥ 0, nullable, optional);
  `ResponseStockOpnameItemSchema` adds `is_extreme` (boolean, nullable, optional); `QueryStockOpnameItemSchema`
  adds `extreme_only` (`zQueryBool.default(false)`) and `abs_difference` to `STOCK_OPNAME_ITEM_SORT_KEYS`;
  both preview valid row shapes add optional `line` (CSV line number), `name`, `system_qty`, `difference`, `is_extreme`;
  `RequestApproveStockOpnameSchema` adds `extreme_confirmed_count` (int ≥ 0, optional). T7–T10 fill them.
- N2 (T7): `stock-opname.shared.ts:115` `itemResult` rounds the % to two decimals; the extreme helper uses
  that rounded value. The SQL fragment sits next to `itemResultJoinSql` (`:132`) with the same rounding.
- N3 (T10): the approve flow at `decision/decision.service.ts:73-111` locks the opname, checks the replay,
  then checks the status. The extreme count goes after the status check and before `postDifferences`.
  The present hash `requestHashOf(slug, kind, actor)` (`:48-49`) covers only slug, action, and actor; T10 adds the
  confirmed count for approve, so a replay with another count answers 409 `IDEMPOTENCY_CONFLICT`.
- N4 (T13): the items infinite query at `stock-opname.queries.ts:42` sets `maxPages` 10. The extreme list must not drop
  pages: its own query factory has no `maxPages`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (ARC holder) | `feature/so-upload-review` | `packages/shared/src/warehouse/stock-opname/` | `apps/web/`, `apps/api/src/` |
| be | claude:sonnet (BE holder) | `feature/so-upload-review-be` | `apps/api/src/modules/application/warehouse/stock-opname/`, `apps/api/src/test/warehouse/stock-opname/`, `apps/api/src/test/warehouse/my-tasks/`, `docs/reviews/2026-12-28-so-upload-review-be-security.md` | `apps/web/`, `packages/` |
| fe | claude:sonnet (FE holder) | `feature/so-upload-review-fe` | `apps/web/src/features/warehouse/stock-opname/`, `apps/web/src/test/warehouse/stock-opname/`, `docs/reviews/2026-12-28-so-upload-review-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (ARC) | `feature/so-upload-review`, after the merges | `docs/modules/warehouse/stock-opname/`, `docs/prd/README.md`, Postman collection, the plan ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator (QA) with codex reviewer | `feature/so-upload-review`, after records | `docs/qa/2026-12-28-so-upload-review.md`, `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2026-12-28, start bundle)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort medium (CODEX_HOME=~/.codex)
- Main executor (contract): `claude:sonnet`
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet`
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = claude:sonnet; be run shape = orca worker; fe run shape = orca worker; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: DESIGN+PLAN 2, CODE branch 2 (Standard, flow §7)
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=mikaeladityan.99; FE=mikaeladityan.99; QA=mikaeladityan.99`
- QA report: `docs/qa/2026-12-28-so-upload-review.md`
- Contract SHA: `b116dbe965`
- Fork SHA: `b116dbe965`
- Base commit: `dd81b1b4e2` (origin/staging)
- Environment per track: be = dev DB `flamboyan_sour_be`, test DB `flamboyan_sour_be_test`, dev `REDIS_DB` 14, test `REDIS_DB` 12 (6379), parallel test Redis 6380 (be only); fe = no database (Vitest only); contract = none

## GitHub

- Milestone: #97
- Phase issues: SA #1158 (closed), ARC #1159, BE #1160, FE #1161, QA #1162
- Issues: contract #1163, be #1164, fe #1165, docs #1166
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | ff40846b52 | README check | 0 | every BR28–BR32 has an AC; AC43 holds a boundary; AC47 and AB10–AB12 are negative cases |
| self-review ARC | – | claude:claude-opus-5-5 | 961316f9df | plan checklist + plan-checks greps | 0 | owners and skills set; no shared path between tracks; approve callers grepped (stock-opname, my-tasks tests); no migration (computed rule); contract additive |
| review-DESIGN+PLAN | r1 | codex:gpt-6-luna medium | 9305f049de | 3 cli slices | REVISE, 1 high 3 medium | docs/reviews/2026-12-28-so-upload-review-plan-r1.md; fixed in c00dba11a0 |
| review-DESIGN+PLAN | r2 | codex:gpt-6-luna medium | 245812c5e0 | 3 cli slices, delta | s2, s3 APPROVED; s1 F1 rejected (pre-build, specified in T10) | docs/reviews/2026-12-28-so-upload-review-plan-r2.md |
| approval | – | user | a1e56d2bfd | start bundle | approved | design delta + plan approved, mode 1, contract executor claude:sonnet; GitHub milestone #97, issues #1158–#1166 |
| T4 | T4 | claude:sonnet (orca ctx_78bb0e219f5b) | ecdc0ce425 → b116dbe965 | shared test; shared gate; check:parity; turbo typecheck (8 GB) | 0 / 0 / 0 / 2 | contract lock; 5 expected web caller errors (`extreme_only` required in output type): use.stock-opname.ts:501, stock-opname.service.test.ts:165,171, use.stock-opname.test.tsx:165,185 → first fe task. Orchestrator reran shared test: 76 pass |
| T13–T15 | T13, T14, T15 | claude:sonnet (orca ctx_8db01203e09e) | 926b478d97 → bd414ed4f4 | web gate; test:ui stock-opname; verify-greps; check:parity | 0 / 0 / 0 / 0 | commits 1beece3841, 8722d1ede2, bd414ed4f4; RED per group recorded; visual deferred to orchestrator |
| self-review FE | T16 | claude:sonnet (orca ctx_8db01203e09e) | bd414ed4f4 → acc7486e38 | frontend-security-review | OPEN, 1 low | finding 1: extreme confirmation above the 10,000-row list window; accepted |
| fe continuation | T16 fix | claude:sonnet (orca ctx_d7f2d02f3a96) | acc7486e38 → 42f3ec2ea4 | web gate; test:ui (147); verify-greps; check:parity | 0 / 0 / 0 / 0 | fix 883b3542f8, evidence Status: PASS; orchestrator reran test:ui 147 pass; track settled |
| T7 | T7 | claude:sonnet (orca ctx_47bd60e575a7) | 926b478d97 → a891fb5af3 | test:serial stock-opname/; api typecheck | 0 / 0 | 249 pass; RED: missing export `isExtremeDifference`; AC43 five cases + SQL filter, hidden round 1 |
| T8 | T8 | claude:sonnet (orca ctx_47bd60e575a7) | a891fb5af3 → 3f9eeacc42 | test:serial stock-opname/; api gate; check:parity | 0 / 0 / 0 | 253 pass; RED 3 fail; AB10 route test; test:serial used (another session asked to pause CREATE/DROP DATABASE on the shared Postgres) |
| T9 | T9 | claude:sonnet (orca ctx_d5464b04ebd0) | 3f9eeacc42 → 9f61f1ddaa | test:serial stock-opname/ | 0 | finish and count change move extreme to WAITING_APPROVAL (AC44, AC45) |
| T10 | T10 | claude:sonnet (orca ctx_d5464b04ebd0) | 9f61f1ddaa → 88c29a40da | api gate; test:serial stock-opname/ (269); test:serial my-tasks/ (13); check:parity | 0 / 0 / 0 / 0 | post 409, approve 422, hash adds the confirmed count (only when > 0), held-lock test in extreme-approve.routes.test.ts; no existing test changed |
| self-review BE | T11 | claude:sonnet (orca ctx_d5464b04ebd0) | 88c29a40da → fa98c0a4cd | backend-security-review | PASS | no open finding; N-2 (missing space in plan.service.ts:194) left for the code review; track settled |
| review-CODE-branch | r1 | codex:gpt-6-luna medium (c3 high) | 324e634033 | 6 cli slices | APPROVED (c4 F1 rejected with evidence), 0 open high/medium | docs/reviews/2026-12-28-so-upload-review-code-branch-r1.md |
| T20, T21 | T20, T21 | claude:opus (orchestrator, QA position) | 324e634033 | API black box on the QA clone; Haiku live screenshots; WB rows by path:line | 12 BB PASS / 10 WB PASS | docs/qa/2026-12-28-so-upload-review.md; 3 low findings accepted (Q1 narrow viewport scroll, Q2 pre-existing "Kode" header, Q3 formatting) |
| self-review QA | T22 | claude:opus (orchestrator) | 324e634033 | docs/qa/README.md checklist | PASS | every AC41–AC49 and BR28–BR32 has a row; no secret in the evidence |
| review-QA-final | r1 | codex:gpt-6-luna medium | 5e1ee95d6a | cli, 1 slice | REVISE, 2 medium (citation format, head commit) | both accepted; docs/reviews/2026-12-28-so-upload-review-qa-final-r1.md |
| O7 baseline | – | claude:opus (orchestrator) | 68ea7d5a8e | test:serial src/test/warehouse/ | 2294 pass / 1 fail | transfer.item-freeze-hold AC117: fixture postStartedItemOpname approved without extreme_confirmed_count → fix dispatch to BE |
| be fix | Q4 | claude:sonnet (orca ctx_b0f726b8656d) | fa98c0a4cd → 17f8564553 | freeze-hold (16); item-stock-ledger (118); warehouse/ (2295, 0 fail); api gate | 0 / 0 / 0 / 0 | full serial suite stopped at the 30 min worker limit; orchestrator reran freeze-hold after merge 155174e44a: 16 pass |
| review-CODE-branch | r2 | codex:gpt-6-luna medium | 155174e44a | cli, delta slice | APPROVED, 0 findings | docs/reviews/2026-12-28-so-upload-review-code-branch-r2.md |
| O7 baseline | – | claude:opus (orchestrator) | 155174e44a | test:serial (full API suite) | 14664 pass / 2 fail | 2 timing fails in production/recipe/recipe.report.test.ts (AB7, host load ~7); file alone 23 pass 0 fail; branch touches no production file → environment flake (QA Q5) |
| review-QA-final | r2 | codex:gpt-6-luna medium | cfed6f92ff | cli, 1 slice | REVISE, 1 medium (BB PASS without saved assertions) | accepted; harness .design-board/qa/so-upload-review/bb-assert.ts, 30 assertions ALL PASS; docs/reviews/2026-12-28-so-upload-review-qa-final-r2.md |
| review-QA-final | r3 | codex:gpt-6-luna medium | 07d3703da8 | cli, 1 slice | APPROVED, 0 findings | docs/reviews/2026-12-28-so-upload-review-qa-final-r3.md |
| hand-off QA | T23 | claude:opus (orchestrator, QA position) | 07d3703da8 | QA sign-off | PASS | sign-off in docs/qa/2026-12-28-so-upload-review.md; branch-finish next |
| branch-finish | – | claude:opus (orchestrator) | e4663c1858 | merge origin/staging (CI and docs only, no apps/packages change); check-protected-branch, check:positions, check-commit-msg, check:plan-gate, check:golden, check:security, check-parity --strict, check:bun, postman:validate, lessons check, check:workflow | all exit 0 | gates reused from the O7 baseline at 155174e44a (later commits add only docs/qa, docs/reviews, ledger rows, and the staging CI merge) |
| lessons | – | claude:opus (orchestrator) | e4663c1858 | lessons-learned close-out | no new lesson | Q4 fixture regression caught by the full-suite rule L560; QA r1/r2 findings are L379 and L208; the worker pipe was against its spec constraint L110 (no new lesson); Fold due: 107 active lessons |
