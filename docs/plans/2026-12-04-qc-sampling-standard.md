# Plan: QC sampling standard and sampling plan per lot

Date: 2026-12-04 · Branch: `feature/qc-aql-engine` (flow §2.0) · Tier: Full
Modules: [qc/sampling-standard](../modules/qc/sampling-standard/README.md)

## Change brief

- What: Kepala QC maintains the sampling standard (the AQL matrix) as versions in the ERP. Each
  `PCS` lot of an Incoming shows its sampling plan: n unit, Ac, and Re, with the steps. Each
  quality decision stores the plan that applied.
- Why: the ERP gives no sample size today, and the AQL calculation exists only in the IQC
  application ([README → Problem and impact](../modules/qc/sampling-standard/README.md)).
- Rules and examples: BR1–BR16, AC1–AC40, AB1–AB15 in the module README.
- Screens: [ui.md](../modules/qc/sampling-standard/ui.md). Contract:
  [api.md](../modules/qc/sampling-standard/api.md). Tables and guards:
  [data.md](../modules/qc/sampling-standard/data.md). Locks and idempotency:
  [flow.md](../modules/qc/sampling-standard/flow.md).
- Request input: `docs/plans/2026-12-04-prd-qc-sampling-standard.md` (the PRD `idea` row).
- Contract: five new tables, four new enums, one permission key (`qc:sampling-standard:manage`),
  six new endpoints, and additive fields on the Incoming detail and the decision item (H06).
- Non-goals: box sampling, inspection results, a decision proposed from Ac and Re, an adjustment
  per lot, switching rules, export or print of the standard, the "Hitung Kuantitas" dialog.
- No job and no new queue (J02). No change to the IQC repository.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-04); SA hand-off note with the self-review, commit `16e92a863` | ARC (Kujangga) |
| ARC | Kujangga | T4, T5, T34, T6, T7, T8; records: T39, T35, T27, T28, T29 | Start bundle approved and committed (T34). `self-review ARC` row. Contract SHA, which is the fork SHA (T6), with the `packages/shared` gate green and the PRD row `contract-locked`. Test reset (T7). ARC PR 1 merged (T8). Records: first track merge with PRD `Next`, through ARC PR 2 (T39); last track merge with PRD `built`, through ARC PR 3 (T35); seed (T27), module docs `implemented`, PRD row `qa`, Postman, product terms (T28). ARC PR 4 merged (T29) | After T8: BE (Kujangga), FE (Kujangga). After T29: QA (Mikael) |
| BE | Kujangga | T9–T15, T37, T16, T17 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track CODE review `APPROVED`, track PR open on `feature/qc-aql-engine` | ARC (Kujangga) for T39 or T35 |
| FE | Kujangga | T18, T19, T38, T40, T21, T20, T22–T26 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review, track CODE review `APPROVED`, track PR open on `feature/qc-aql-engine` | ARC (Kujangga) for T39 or T35 |
| QA | Mikael | T36, T30–T33 | Integration baseline green with the security evidence compared (T36), CODE branch review `APPROVED`, QA report PASS with the sign-off in the report commit (T32), no open high or medium finding | User (end stop) |

One holder holds `BE` and `FE`. So the agent reviewer of another model family is the track CODE
reviewer alone (`docs/team.md` → Review rules, item 2).

## Gate order

A gate is not a task (`feature-plan` task rule 6). This list fixes where each gate runs.

1. Plan gate: the approval commit T34 comes before T6 (`bun run check:plan-gate`).
2. Per track, after its last build task: the security checkpoint (T16, T25), then the track CODE
   review loop. T17 and T26 start only after `APPROVED`.
3. T39 merges the first track PR, at its hand-off. T35 merges the last one. Its commit reaches
   the integration branch through ARC PR 3 at that hand-off. T27 and T28 start after that merge.
4. T36, in the QA holder's session: the integration baseline (`orchestrator` O7 step 1). It
   compares the last security scan with the `Re-review:` line of both evidence files. Then the
   CODE branch review loop runs on the head that holds every evidence update.
5. T30 and T31 start only after T36 is green and the CODE branch review is `APPROVED`.
6. The report commit holds the QA sign-off (T32, `orchestrator` O7b). The QA final review round
   runs on that commit. Then `branch-finish` (T33) gives the sign-off to the user.

`branch-finish` §2 reuses the T36 baseline when each later commit adds only the QA report,
review records, or ledger rows. A fix commit after T36 needs a new baseline for its scope.

## Commit attribution

`ARC` and `QA` have different holders. The integration PR author is the `QA` holder. So each
`ARC`, `BE`, and `FE` commit needs one of two proofs (`docs/team.md` → Position guard): a PR into
`feature/qc-aql-engine` whose author holds the position, or a verified signature.

- The commits of this branch are unsigned: `git log --format=%G?` prints `N` for each of them.
  That output says nothing about a signing key in the Git configuration. This plan uses no
  signature.
- Path of this plan: the PR. The first push publishes `feature/qc-aql-engine` at the merged PR base
  `8fbfa9104` (`Execution Context` → Base commit). Each group of `ARC` commits goes to `feature/qc-aql-engine-arc-<n>`, and Kujangga
  opens its PR into `feature/qc-aql-engine`.
- ARC PR 1 holds the docs commits, T34, T6, T7, and the SHA record of T8. ARC PR 2 holds the
  T39 commit. It merges at the first track hand-off, so `Next` reaches the integration branch
  then. ARC PR 3 holds the T35 commit. It merges at the last track hand-off, so `built` reaches
  the integration branch before the records start. ARC PR 4 holds T27 and T28.
- The `be` and `fe` track PRs carry the `BE` and `FE` commits.
- `QA` pushes its own commits (`docs/qa/`, review records, ledger rows).
- An open PR proves nothing: `scripts/check-positions.ts:223-236` counts only a PR with
  `merged_at` whose base is the integration branch. So each hand-off waits for the merge (T8,
  T39, T35, T29).
- Merge method: "Create a merge commit" on GitHub, so every SHA stays. The holder merges on
  GitHub. Proof after each merge, in the hand-off message and the ledger row: the PR number, the
  merge SHA, `git rev-list --parents -n 1 <merge SHA>` with two parents, and
  `git merge-base --is-ancestor <SHA> origin/feature/qc-aql-engine` with exit 0 for each
  handed-off SHA.
- Each push, each PR, and each merge needs the user's go-ahead for that branch (L173).
- The user accepted this path in the start bundle (2026-12-04). The other path is a signed
  commit, and it needs new commits for the unsigned work.
- Plan change (user, 2026-12-05): "lanjutin di local dulu sampai semua selesai baru push". No
  push happens before the builder work is done on the local branch. The hand-offs of T8, T39,
  and T35 go on local SHAs, and the tracks merge locally (`orchestrator` O7). The PRs into
  `feature/qc-aql-engine` open after the records, before the hand-off of T29 to `QA`. Kujangga
  is their author, so the proof of each `SA`, `ARC`, `BE`, and `FE` commit comes then. Until
  that merge the position check is advisory (`bun run check:positions`), and no CI job runs.

## Tasks

One table. Rows are grouped by position in hand-off order. `self-review` and `hand-off` rows are
administrative: the holder's session runs them, never a worker. Task numbers are labels;
`Depends` sets the order. Paths under `qc/` in the `be` rows start at
`apps/api/src/modules/application/`. A path marked `(test)` starts at `apps/api/src/test/`.
Paths of the `fe` rows start at `apps/web/src/` unless they show a full path. Each `Verification`
names its commands; its test cases are in "Verification cases" below, by case ID.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/sampling-standard/README.md` (BR, AC, abuse cases), `docs/modules/qc/sampling-standard/ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation`, `frontend-design` | – | Ready stop recorded 2026-12-04; commits `c8426156c`, `16e92a863` (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-design` | – | Ledger row `self-review SA`, copied by ARC from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`: commit `16e92a863`, next ARC (Kujangga). SA stops | T2 |
| T4 | docs | ARC | docs | `docs/modules/qc/sampling-standard/{api,data,flow}.md`, README `SOP decisions`, `docs/modules/README.md`, `docs/prd/README.md` | `feature-design`, `module-documentation` | D10–D14, S06, S10, S11, S14, S22, H06 | DESIGN review loop `APPROVED` (ledger rows `review-DESIGN`); commits `066b4b9f3`, `44ca2b769`, `4f13ab235`, `39d69585a`, `ae04c970d`, `ef7663591` (done before this plan) | T3 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the final plan commit of the PLAN review loop: the `feature-plan` checklist and `feature-design` step 6 part B | T4 |
| T34 | docs | ARC | docs (approval) | this plan (`Execution Context`: mode, executors, the answers of the start bundle), `docs/prd/README.md` (the row: `planned`, the plan link, `Next: ARC`), `docs/modules/qc/sampling-standard/{README,api,data,flow,ui}.md` (each `planned` placeholder gets this plan path) | `feature-plan` | – | After the start bundle. One commit, `docs(plan): qc sampling standard approved`, before any other path changes. `bun run check:plan-gate` exits 0. `rg -n "plan path comes from" docs/modules/qc/sampling-standard` prints nothing | T5 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_sampling_standard/migration.sql`, `packages/shared/src/enums.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts`; by the `ARC` holder's session, in the same commit: `docs/prd/README.md` (the row: `contract-locked`, `Next: BE, FE`) | `backend-database`, `backend-module`, `backend-auth` | D01, D11, D13, D14, G12, H01, H06, H07, S01, S22, L111, L212, L338, L339, L397 | One contract-lock commit; it writes nothing under `apps/api/src/` (flow §6.2). The executor stops at its last checkpoint without a commit; the `ARC` holder's session adds the PRD row and commits (N13). This commit is the contract SHA and the fork SHA. Two phases (`orchestrator` O4): schema edit, then `migrate dev --create-only` by the main session, then SQL review (N1). Commands, each from the repo root: `(cd apps/api && env DATABASE_URL=<track dev db> bunx prisma migrate deploy)`; the same with `migrate status`; `(cd apps/api && bunx prisma generate)`; `(cd apps/api && env DATABASE_URL=<track test db> bunx prisma migrate deploy)`; `bun run --cwd apps/api test:migration`; the guard probe T6.14, run by the main session on the track test database; `(cd packages/shared && bun test src/qc src/rbac)` (cases T6.1–T6.13 fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T34 |
| T7 | contract | ARC | backend data (test reset) | `apps/api/src/test/setup.ts` | `backend-database`, `backend-testing` | D11, L144, L290 | Not part of the lock (flow §6.2 step 2); the file is ARC-owned (flow §6.3, Backend data). Case T7.1, run by the main session, fails before the edit and passes after it. Then `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/qc/reset-database.test.ts`; `bun run --cwd apps/api typecheck:heap`. T7 is one more `ARC` commit on the fork SHA; it is not the fork SHA (`orchestrator` O5). T8 records its SHA | T6 |
| T8 | contract | ARC | hand-off | this plan (`Execution Context`: the contract SHA, which is the fork SHA, and the test reset SHA) | none (hand-off) | – | After T7, one metadata commit `docs(plan): record contract SHAs` writes both SHAs into `Execution Context`. It is the last commit of ARC PR 1. Condition: ARC PR 1 is merged into `feature/qc-aql-engine`, with the proof of Commit attribution for the T6 and T7 SHAs. Hand-off message: the contract SHA, which is the fork SHA (T6, the hand-off SHA of `feature-plan` step 10), the test reset SHA (T7), ARC PR 1 with its merge SHA, next BE (Kujangga) and FE (Kujangga). Each track worktree starts at the fork SHA and fast-forwards to the T7 SHA before its first test (N13). ARC stops until the first track hand-off (T39) | T6, T7 |
| T9 | be | BE | tests (database) | `qc/sampling-standard/sampling-standard.fixture.ts` (test), `qc/sampling-standard/sampling-standard.database.test.ts` (test), `qc/sampling-standard/sampling-standard.locks.test.ts` (test), `qc/sampling-standard/sampling-standard.reset.test.ts` (test), `migration/qc-sampling-standard.migration.test.ts` (test), `qc/qc.fixture.ts` (test) | `backend-database`, `backend-testing` | D11, D13, D14, G12, S17, T01, T07, T11, L036, L133, L153, L261, L460, L462, L466, L468 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts src/test/qc/sampling-standard/sampling-standard.locks.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts` (cases T9.1–T9.16 and T9.18–T9.24); `bun run --cwd apps/api test:migration` (case T9.17); `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking` still green; `bun run --cwd apps/api typecheck:heap`. A failing guard goes back to ARC as a contract change | T8 |
| T10 | be | BE | calculation | `qc/internal/sampling-plan.calc.utils.ts`, `qc/internal/sampling-template.shared.ts`, `qc/sampling-standard/sampling-plan.calc.test.ts` (test), `qc/sampling-standard/sampling-template.test.ts` (test), `golden/sampling-plan.json` (test), `golden/sampling-plan.golden.test.ts` (test), `arch/golden-fixtures.arch.test.ts` (test, the exact folder list at :262) | `backend-dev-flow`, `backend-testing` | A09, T01, T13, L148, L267 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-plan.calc.test.ts src/test/qc/sampling-standard/sampling-template.test.ts src/test/golden` (cases T10.1–T10.6 fail first). `bun run --cwd apps/api check:arch` (P1 finds the `*.calc.utils.ts` file). After the task commit: `bun run check:golden`, which reads the committed fixture (N8). `bun run --cwd apps/api typecheck:heap` | T8 |
| T11 | be | BE | service | `qc/sampling-standard/sampling-standard.schema.ts`, `qc/sampling-standard/sampling-standard.service.ts`, `qc/internal/sampling-standard.shared.ts`, `qc/sampling-standard/sampling-standard.fixture.ts` (test), `qc/sampling-standard/sampling-standard.service.test.ts` (test), `qc/sampling-standard/sampling-standard.idempotency.test.ts` (test) | `backend-module`, `backend-database`, `backend-testing` | A02, D03, D09, D10, D12, D13, D14, E03, S11, S14, T01, T07, T08, T09, L232, L305, L381, L455, L469 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.service.test.ts src/test/qc/sampling-standard/sampling-standard.idempotency.test.ts` (cases T11.1–T11.20 fail first): list, detail, create, save, and delete. `bun run --cwd apps/api typecheck:heap` | T9, T10 |
| T12 | be | BE | service (publish) | `qc/sampling-standard/sampling-standard.service.ts`, `qc/sampling-standard/sampling-standard.publish.test.ts` (test) | `backend-database`, `backend-testing` | D12, D14, S11, S14, T01, T07, T08, L036, L232, L381 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.publish.test.ts` (cases T12.1–T12.12 fail first). `bun run --cwd apps/api typecheck:heap` | T11 |
| T37 | be | BE | service (first version step) | `qc/internal/sampling-standard-seed.shared.ts`, `qc/sampling-standard/sampling-standard.seed.test.ts` (test) | `backend-database`, `backend-testing` | D03, D13, D14, T07, L463 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts` (cases T37.1–T37.7 fail first): the six start states of `data.md` → Seed, with a held table lock (N6). `bun run --cwd apps/api typecheck:heap` | T12 |
| T13 | be | BE | endpoint | `qc/sampling-standard/sampling-standard.controller.ts`, `qc/sampling-standard/sampling-standard.route.ts`, `qc/qc.route.ts`, `apps/api/src/app.ts` (`OMIT_BODY`), `qc/sampling-standard/sampling-standard.routes.test.ts` (test) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S03, S06, S22, T02, T11 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts` (cases T13.1–T13.11; 401 and 403 fail first). `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api build`, then `bun run --cwd apps/web typecheck:heap` | T12 |
| T14 | be | BE | service (Incoming read) | `qc/incoming/incoming.service.ts`, `qc/internal/lot-unit.shared.ts`, `qc/internal/sampling-standard.shared.ts`, `qc/incoming/incoming.sampling-plan.test.ts` (test), `qc/incoming/incoming.routes.test.ts` (test) | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | D09, H06, S01, S05, T01, T02, T09, L174, L414 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-plan.test.ts src/test/qc/incoming/incoming.routes.test.ts` (cases T14.1–T14.12 fail first). `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck:heap` | T11 |
| T15 | be | BE | service (decision write) | `qc/incoming/incoming.service.ts`, `qc/internal/qc.shared.ts`, `qc/incoming/incoming.sampling-decision.test.ts` (test), `qc/incoming/incoming.sampling-decision.race.test.ts` (test), `qc/incoming/incoming.routes.test.ts` (test) | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing`, `backend-security-review` | D03, D09, D12, D14, S01, S10, S11, T02, T07, T08, T09, T11, L167, L222, L381, L461, L464 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-decision.test.ts src/test/qc/incoming/incoming.sampling-decision.race.test.ts src/test/qc/incoming/incoming.routes.test.ts` (cases T15.1–T15.18 fail first). `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/web typecheck:heap` | T14 |
| T16 | be | BE | self-review | `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck:heap` green; the security evidence file; ledger row `self-review BE` with the security checklist, the gap "T09 helper missing", and the D09 review of N11 with the `EXPLAIN ANALYZE` output of each new or changed read query; for the list, `EXPLAIN (ANALYZE, BUFFERS)` at `take` 500 on the T11.20 fixture (N11, ADR 0026 §3). No full gate here | T13, T15, T37 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Track CODE review `APPROVED` (agent reviewer of another model family). Track PR `feature/qc-aql-engine-be` → `feature/qc-aql-engine`; the push needs the user's go-ahead (L173). The PR carries the golden fixture, so it needs the label `golden-fixture-approved` (N8). Next ARC (Kujangga) for T39 or T35. BE stops | T16 |
| T18 | fe | FE | auth | `features/rbac/permission/permission-scopes.ts`, `test/rbac/permission-scopes.test.ts` | `frontend-auth`, `frontend-testing` | FS01, FQ01 | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts` (red at the contract SHA, then green): the key `qc:sampling-standard:manage` has the scope "QC — Standar Sampling". `bun run --cwd apps/web typecheck:heap` | T8 |
| T19 | fe | FE | api-client | `features/qc/sampling-standard/sampling-standard.service.ts`, `features/qc/sampling-standard/sampling-standard.queries.ts`, `features/qc/sampling-standard/use.sampling-standard.ts`, `test/qc/sampling-standard/sampling-standard.service.test.ts`, `test/qc/sampling-standard/sampling-standard.queries.test.ts`, `test/qc/sampling-standard/use.sampling-standard.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FA04, FD05, FT02, FT09, FS10, FS12, FQ01, FQ03, FQ07, FQ08, L396 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard` (cases T19.1–T19.6 fail first). `bun run --cwd apps/web typecheck:heap` | T18 |
| T38 | fe | FE | route (both routes, loadable shells) | `app/(application)/qc/sampling-standard/index.tsx`, `app/(application)/qc/sampling-standard/$slug/index.tsx`, `routeTree.gen.ts`, `features/qc/sampling-standard/components/sampling-standard-list-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `test/qc/sampling-standard/sampling-standard.route.test.ts`, `test/qc/sampling-standard/sampling-standard-version.route.test.ts`, `test/qc/sampling-standard/sampling-standard-shell.test.tsx` | `frontend-route`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FA01, FD04, FS01, FQ03, FQ04, FU04 | One commit holds both thin file routes and both screens as loadable shells: the title and the load states (N12). So each later task links to a route that exists and loads. `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard.route.test.ts src/test/qc/sampling-standard/sampling-standard-version.route.test.ts` (cases T38.1, T38.2) and `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-shell.test.tsx` (cases T38.3, T38.4), all fail first. `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web build` (the route tree) | T19 |
| T40 | fe | FE | api-client (Incoming detail, session scope) | `features/qc/incoming/incoming.queries.ts`, `features/qc/incoming/incoming.service.ts`, `features/qc/incoming/use.incoming.ts`, `features/qc/incoming/incoming-scope.ts` (new), `apps/web/src/router.tsx` (the line that starts the watcher), `app/(application)/qc/incoming/$slug/index.tsx`, `features/qc/handover/use.handover.ts`, `test/qc/incoming/incoming.queries.test.ts`, `test/qc/incoming/incoming.service.test.ts`, `test/qc/incoming/incoming-scope.test.ts` (new), `test/qc/incoming/use.incoming.test.tsx`, `test/qc/handover/use.handover-lot-versions.test.tsx`, `test/qc/qc-dialog-session.test.tsx`, `test/qc/incoming/incoming-detail.test.tsx`, `test/qc/handover/handover-editor.test.tsx`, `test/qc/issue/issue-dialog.test.tsx` | `frontend-api-client`, `frontend-auth`, `frontend-route`, `frontend-testing` | FS01, FS12, FD05, FQ03, FQ07, L229 | The Incoming detail gets the session scope in three parts: key, cleanup, and guard (N16). `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.queries.test.ts src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming-scope.test.ts src/test/qc/incoming/use.incoming.test.tsx src/test/qc/handover/use.handover-lot-versions.test.tsx` (cases T40.1–T40.6 fail first). Still green: `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`. `bun run --cwd apps/web typecheck:heap` | T19 |
| T21 | fe | FE | ui (version page, display) | `features/qc/sampling-standard/sampling-standard.labels.ts`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-info.tsx`, `features/qc/sampling-standard/components/sampling-standard-matrix.tsx`, `features/qc/sampling-standard/components/sampling-standard-actions.tsx`, `test/qc/sampling-standard/sampling-standard-page.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-F03, DS-B01, DS-B02, DS-M02, DS-M03, DS-M07, FF08, FS01, FS12, FQ08, FU04, FU05 | The list route exists and loads (T38), so the back link and the navigation after "Hapus Draft" are typed. `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-page.test.tsx` (cases T21.3–T21.13 fail first). `bun run --cwd apps/web typecheck:heap`; `visual: /qc/sampling-standard/$slug` in display mode | T38 |
| T20 | fe | FE | ui (list) | `components/layout/sidebar.config.ts`, `features/qc/sampling-standard/components/sampling-standard-list-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-list-table.tsx`, `features/qc/sampling-standard/components/sampling-standard-create.tsx`, `test/qc/sampling-standard/sampling-standard-list-page.test.tsx`, `test/layout/sidebar.permissions.test.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-F01, DS-G02, DS-G06, DS-B01, DS-M07, FD04, FS01, FS12, FU04, FU07, FQ04, FQ08, L400 | The version route exists and loads (T38), so the row link and the create navigation are typed. `bun run --cwd apps/web test:logic src/test/layout/sidebar.permissions.test.ts` (case T20.2) and `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx` (cases T20.3–T20.10, T20.12, and T20.13), all fail first. `bun run --cwd apps/web typecheck:heap`; `visual: /qc/sampling-standard` | T38, T21 |
| T22 | fe | FE | form | `features/qc/sampling-standard/sampling-standard.schema.ts`, `features/qc/sampling-standard/sampling-standard-form.ts`, `features/qc/sampling-standard/components/sampling-standard-edit-form.tsx`, `features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-actions.tsx` ("Ubah"), `test/qc/sampling-standard/sampling-standard-form.test.ts`, `test/qc/sampling-standard/sampling-standard-edit.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-O02, DS-O03, DS-O05, DS-M07, FA08, FF01, FF02, FF04, FF06, FF07, FD09, FQ01, FQ08, L397 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard-form.test.ts` (cases T22.1–T22.3) and `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-edit.test.tsx` (cases T22.4–T22.16), both fail first. `bun run --cwd apps/web typecheck:heap`; `visual: /qc/sampling-standard/$slug` in edit mode, desktop and phone width | T21 |
| T23 | fe | FE | ui (Incoming plan) | `features/qc/incoming/components/incoming-lots.tsx`, `features/qc/incoming/components/incoming-sampling-plan.tsx`, `features/qc/incoming/components/incoming-detail.tsx`, `features/qc/components/qc-labels.ts`, `test/qc/incoming/incoming-lots.test.tsx`, `test/qc/incoming/incoming-detail.test.tsx`, `test/qc/incoming/incoming-sampling-plan.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-G03, DS-B03, FD06, FD08, FD09, FU05, FU07, FQ02, FQ07, L217, L268 | `bun run --cwd apps/web test:ui src/test/qc/incoming` (cases T23.1–T23.8 fail first). `bun run --cwd apps/web typecheck:heap`; `visual: /qc/incoming/$slug` tabs Pemeriksaan and Riwayat | T38, T40 |
| T24 | fe | FE | form (decision dialog) | `features/qc/incoming/incoming.service.ts`, `features/qc/incoming/incoming-forms.ts`, `features/qc/incoming/use.incoming.ts`, `features/qc/incoming/components/incoming-decision-dialog.tsx`, `features/qc/incoming/components/incoming-detail.tsx`, `features/qc/incoming/incoming-errors.ts`, `test/qc/incoming/incoming.service.test.ts`, `test/qc/incoming/incoming-forms.test.ts`, `test/qc/incoming/use.incoming.test.tsx`, `test/qc/incoming/incoming-decision-dialog.test.tsx`, `test/qc/incoming/incoming-detail-decision.test.tsx` | `frontend-forms`, `frontend-api-client`, `frontend-auth`, `frontend-testing`, `frontend-security-review` | DS-M07, FS01, FS09, FS10, FS12, FQ04, FQ07, FQ08, L135, L229, L230, L268, L307, L461 | `bun run --cwd apps/web test:logic src/test/qc/incoming` (cases T24.1–T24.3) and `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx src/test/qc/incoming/incoming-detail-decision.test.tsx` (cases T24.4–T24.23), all fail first. Then check each row of "UI coverage" against the components (L230). `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web build`; `bun run check:parity`; `visual: Keputusan Kualitas dialog` | T20, T22, T23 |
| T25 | fe | FE | self-review | `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck:heap` green; the security evidence file; ledger row `self-review FE` with the security checklist. No full gate here | T24 |
| T26 | fe | FE | hand-off | – | none (hand-off) | – | Track CODE review `APPROVED` (agent reviewer of another model family). Track PR `feature/qc-aql-engine-fe` → `feature/qc-aql-engine`; the push needs the user's go-ahead (L173). Next ARC (Kujangga) for T39 or T35. FE stops | T25 |
| T39 | docs | ARC | docs (first track merge) | this plan (ledger row `hand-off <track>`, main table), `docs/prd/README.md` (the row: `Next`) | `orchestrator` | – | Runs when the first of T17 and T26 hands off; it does not wait for the other track. By the `ARC` holder's session, never a worker. The first track PR is merged, with the proof of Commit attribution. One commit: the ledger row `hand-off <track>`, and the PRD row keeps `contract-locked` with `Next` as the track that still runs. The commit goes through ARC PR 2, which merges at once. `git merge-base --is-ancestor <T39 SHA> origin/feature/qc-aql-engine` exits 0 | T8 |
| T35 | docs | ARC | docs (last track merge) | this plan (ledger row `hand-off <track>`, main table), `docs/prd/README.md` (the row: `built`, `Next: ARC`) | `orchestrator` | – | By the `ARC` holder's session, never a worker. The last track PR is merged, with the proof of Commit attribution. One commit: the second ledger row, and the PRD row gets `built`, `Next: ARC` (`docs/team.md` → Hand-offs). Both track merges are clean: each track wrote its own ledger table (N14). `git log --merges --oneline <fork SHA>..HEAD` shows the two track merges. The `be` and the `fe` ledger tables both hold their task rows. The commit goes through ARC PR 3, which merges at once. `git merge-base --is-ancestor <T35 SHA> origin/feature/qc-aql-engine` exits 0. T27 and T28 start from that merge | T17, T26, T39 |
| T27 | contract | ARC | seed | `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts` | `backend-database` | D03, BR15, L463 | Wiring only: the seed calls the step of T37 with the header values of IK.QC.01.01 Rev 00 (N6). Case T27.1 on a scratch database. `bun run --cwd apps/api typecheck:heap` | T35, T37 |
| T28 | docs | ARC | docs | `docs/modules/qc/sampling-standard/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` (the UI terms, L366), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; items `implemented` with this plan path; PRD row `qa`, `Next: QA`. Postman: the six new requests, each with a response example; the two changed Incoming requests (case T28.1). `bun run --cwd apps/api postman:validate` proves valid JSON only, so case T28.1 also parses the examples; committed before the CODE branch review | T35, T27 |
| T29 | docs | ARC | hand-off | – | none (hand-off) | – | Condition: ARC PR 4 is merged into `feature/qc-aql-engine`, with the proof of Commit attribution for the records SHA. So QA verifies a head that holds the records. Hand-off message: the records SHA, ARC PR 4 with its merge SHA, next QA (Mikael). ARC stops | T28 |
| T36 | qa | QA | tests (integration baseline) | this plan (ledger rows), `docs/reviews/2026-12-04-qc-sampling-standard-code-branch-r<n>.md` | `backend-verify`, `frontend-verify`, `orchestrator` | – | In the QA holder's session, on the records head: `backend-verify` and `frontend-verify` in full, then `bun scripts/check-parity.ts --strict`, then the security scan of both verify skills. Each output goes to the ledger. QA compares the last scan output with the `Re-review:` line of `…-be-security.md` and of `…-fe-security.md`. On a difference QA sends an evidence update to the owner (`BE` or `FE`); the owner's commit comes in by a merged PR; QA runs the scan again (`orchestrator` O7 step 1). Then the CODE branch review loop closes `APPROVED` on that head (Gate order 4) | T29, T45 |
| T30 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC (AC1–AC40), with negative, boundary, and permission cases; every row PASS | T36 |
| T31 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR (BR1–BR16) with `path:line` and its test; one row per AB (AB1–AB15); security evidence files PASS; the CODE branch review record of T36 is linked | T36 |
| T32 | qa | QA | self-review | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → Sign-off | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status. The report commit holds `Result` and the named, dated QA sign-off (`orchestrator` O7b). The QA final review round runs on that commit and closes `APPROVED` (`.agents/prompt-review.md` → Team mode) | T30, T31 |
| T33 | qa | QA | hand-off | – | none (hand-off) | – | `branch-finish`: it reuses the T36 baseline (Gate order). The end stop gives the reviewed sign-off of T32 to the user; this row writes no report text. The integration PR needs the label `golden-fixture-approved` (N8). End stop to the user. QA stops | T32 |
| T41 | docs | ARC | PR base merge (plan change 2026-12-06) | merge of `origin/staging` (`docs/lessons/README.md` conflict), every branch lesson file and its references (L437–L481 → the next free numbers after the staging lessons), `apps/api/prisma/migrations/<new timestamp>_qc_sampling_standard/` (rename of `20261205063921_qc_sampling_standard`), this plan, `docs/prd/README.md` | `backend-database`, `lessons-learned` | D13, L470 | One merge commit and one renumber commit (L470). The migration folder gets a timestamp later than the last staging migration. `bun scripts/lessons.ts check` exits 0; `rg -n "L4(3[7-9]\|[4-9][0-9])" docs` shows no number used twice; `bun run --cwd apps/api test:migration` on a `_test` database; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun scripts/check-parity.ts --strict`; `bun run check:workflow` | – |
| T42 | fe | FE | hooks (review finding 5) | `features/qc/sampling-standard/use.sampling-standard.ts`, `test/qc/sampling-standard/use.sampling-standard.test.tsx` | `frontend-api-client`, `frontend-testing` | FD11, FQ03 | An accepted publish also invalidates the Incoming detail queries (`qc.incoming`), so the column "Rencana Sampling" shows the new plan before the 15-minute stale time. `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/use.sampling-standard.test.tsx` (case T42.1 fails first); `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck:heap` | T41 |
| T43 | be | BE | seed (review finding 6) | `qc/internal/sampling-standard-seed.shared.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts`, `apps/api/prisma/seed.ts`, `qc/sampling-standard/sampling-standard.seed.test.ts` (test) | `backend-database`, `backend-testing` | S14, S17, D03 | Version 1 of the seed gets the events `CREATED` and `PUBLISHED` in the same transaction (S14). The step runs only when `SEED_QC_SAMPLING_STANDARD=1` is set; without it the seed prints the skip and changes nothing (AGENTS.md → Project: no built-in organization). `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts` (cases T43.1–T43.3 fail first); `bun run --cwd apps/api typecheck:heap` | T41 |
| T44 | docs | ARC | docs (review findings 6, 7) | `docs/modules/qc/sampling-standard/{data,flow}.md`, `docs/modules/item/slices-todo.md` (S4), `docs/product-context.md` | `module-documentation` | – | `data.md` → Seed names the opt-in flag and the two event rows. `flow.md` gets "Notes for S4": BR7 compares the text of the unit; S4 stores the unit id of the item and compares the id; `qc/internal/lot-unit.shared.ts` drops the join on `raw_materials`. `slices-todo.md` → S4 gets the matching checkbox. The status text in `product-context.md` no longer says "belum di staging". `bun run check:workflow` exits 0 | T41 |
| T45 | review | QA | review-CODE (plan change 2026-12-06) | `docs/reviews/2026-12-06-qc-sampling-standard-code-fix-r<n>.md` | `.agents/prompt-review.md` | – | `codex:gpt-6-luna` (effort medium), read only, on `git diff <T41 renumber SHA>..HEAD -- apps/ packages/`. The loop closes `APPROVED`. Then T36 runs on that head | T42, T43, T44 |
| T46 | fe | FE | auth (QA Q1, FS01) | `features/qc/sampling-standard/require-sampling-standard-read.ts`, `features/qc/sampling-standard/sampling-standard-scope.ts` (new), `features/qc/sampling-standard/components/sampling-standard-{page,list-page}.tsx`, `router.tsx`, `test/qc/sampling-standard/sampling-standard-access.test.tsx` (new) | `frontend-auth`, `frontend-testing` | FS01, FQ03 | A mounted page throws the route denial when the read grant goes; a scope change removes every `qc.sampling-standard` read. `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-access.test.tsx` (T46.1 fails without the page guard); `test:ui src/test/qc src/test/layout`; `test:logic src/test/qc src/test/auth`; `typecheck:heap` | T45 |
| T47 | be | BE | tests (QA Q13) | `qc/sampling-standard/sampling-standard.routes.test.ts`, `qc/incoming/*` route test (test) | `backend-testing` | T07 | One `app.request` case per clause of BB2, BB3, BB4, BB7, BB8, BB10, BB11: status, code, and the unchanged state. `bun run --cwd apps/api test <files>` | T45 |
| T48 | fe | FE | tests (QA Q15) | `test/qc/incoming/incoming-decision-dialog.test.tsx` | `frontend-testing` | – | AC39 with two counted `PCS` lots. `test:ui` of the file | T45 |
| T49 | fe | FE | ui (QA Q8–Q11) | `features/qc/incoming/components/{incoming-lots,incoming-sampling-plan,incoming-decision-dialog}.tsx`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, their tests | `frontend-ui`, `frontend-testing` | DS-G03, FD04 | Plan cell right-aligned; sticky dialog footer; HOLD once per lot; the back link keeps the list search. `test:ui src/test/qc`; `typecheck:heap` | T46 |
| T50 | be | ARC, BE | database and boundary (QA Q4, Q5, Q6) | `apps/api/prisma/migrations/20261206174748_qc_sampling_plan_published_standard/migration.sql` (new: a plan row must name a published version; deviation, see ledger), `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts` (U+0000 → 422), `qc/incoming/incoming.route.ts` (`bodyLimit`), tests | `backend-database`, `backend-testing` | D13, S06 | `test:migration`; the database, schema, and route tests fail first. `apps/api` gate; `packages/shared` gate | T45 |
| T51 | docs | SA, BE, FE | docs (QA Q3, Q14) | `docs/modules/qc/sampling-standard/README.md` (BR12: the optional key), `docs/reviews/2026-12-04-qc-sampling-standard-{be,fe}-security.md` (the integration range) | `module-documentation`, `backend-security-review`, `frontend-security-review` | – | `bun run check:security -- --base <merge-base> --head HEAD` matches both evidence files; `check:workflow` | T46–T50 |
| T52 | review | QA | review-CODE (QA fixes) | `docs/reviews/2026-12-07-qc-sampling-standard-qa-fix-r<n>.md` | `.agents/prompt-review.md` | – | `codex:gpt-6-luna` (medium), `</dev/null`, slices of at most two files, loop to `APPROVED`. Then cherry-pick T46–T51 to `hotfix/qc-sampling-standard` (#784) and verify there; then the QA rerun of T36, T30–T33 by codex:gpt-6.2-sol | T51 |
| T53 | be | ARC, BE | contract (QA Q17) | `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`, `sampling-standard.schema.test.ts`, `qc/sampling-standard/sampling-standard.routes.test.ts` (test) | `backend-endpoint`, `backend-testing` | H02, T07 | The DELETE query uses `z.strictObject`: an unknown key answers 422 and the draft stays. `bun test` of the shared file (T53.1 fails first); `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts` (T53.2 fails first); shared gate; web `test:logic src/test/qc/sampling-standard` | T52 |
| T54 | docs | SA, ARC | docs (QA Q16) | plan note N6, `docs/modules/qc/sampling-standard/README.md` (the start-bundle `ASSUMPTION`) | `module-documentation` | – | N6 states the two seed events of T43; the README assumption is marked superseded, not rewritten. `bun run check:workflow` | T52 |

T6 is the contract lock: one task and one commit for the migration, the enums, the shared
schemas, and the permission key (L111). It registers no route and writes nothing under
`apps/api/src/` (flow §6.2). It stays additive for `apps/api` and `apps/web`: every new response
field and the new request field are optional (L212). The same commit sets the PRD row to
`contract-locked` (`feature-plan` step 10). It is the contract SHA and the fork SHA
(`orchestrator` O5). T7 is one more `ARC` commit on top. Each track worktree starts at the fork
SHA and fast-forwards to the T7 SHA before its first test (N13).

## Notes

Only decisions a skill template cannot show.

- N1 (T6): present code: `apps/api/prisma/schema.prisma:4` enables `partialIndexes`, and `:1691`
  declares a partial unique index on a status. Change: `schema.prisma` declares the one-draft
  index the same way (`@@unique([status], where: raw("status = 'DRAFT'"), map: ...)`), so
  `migrate dev` generates it and never proposes to drop it. Prisma cannot declare a CHECK or a
  trigger. The migration SQL adds by hand only the CHECK rules of `data.md` → Models and the six
  trigger functions with their triggers: insert guard, published and publish guard, range
  guard, cell guard, frozen plan guard, append-only event guard. The four standard guards refuse
  an isolation level that is not `read committed`. The range and cell guards lock the parent
  `FOR SHARE NOWAIT`. Each trigger refusal raises with `USING CONSTRAINT = '<rule name>'`, one
  name per rule: insert as draft, published row, publish ranges, matrix under a draft parent,
  parent move, isolation level, frozen plan, append-only event. A guard checks the isolation
  level first and the parent move before the status of the target. So a test matches the name
  of one rule (T9). ARC cannot write a test under `apps/api/src/test/` (`docs/team.md` → Path
  ownership). So ARC proves the guards with the probe T6.14, and T9 holds the permanent tests.
- N2 (T7, T9): present code: `apps/api/src/test/setup.ts:50` deletes `qc_decisions` inside one
  transaction. Change (T7): one `TRUNCATE` of the five new tables runs before that delete, in
  the same transaction. A row trigger does not fire on `TRUNCATE`, and PostgreSQL rolls a
  `TRUNCATE` back with its transaction. So a later failure in that transaction restores the rows
  (T9.15). Present code: `cleanupQcRows` at `apps/api/src/test/qc/qc.fixture.ts:9` removes every
  QC row and deletes `qc_decisions` at `:26`. Change (T9): the same truncate, before that
  delete, in its transaction. `cleanupTracking`
  (`apps/api/src/test/purchase/tracking/tracking.fixture.ts:49-75`) does not change (L462). It
  deletes the decisions of its own POs at `:75`. Its precondition: no decision of those POs
  holds a plan row when it runs alone. Present code, search of 2026-12-04
  (`grep -rn recordDecisions apps/api/src/test`): a test of `purchase/` decides a lot only
  through `apps/api/src/test/purchase/po/reject-followup.fixture.ts:44`. Its cleanup is
  `cleanupCoverage`, which runs `cleanupQcRows` at
  `apps/api/src/test/qc/incoming/incoming.coverage.fixture.ts:38` before `cleanupTracking` at
  `:45`. Cases T9.16 and T15.18 prove the precondition and its refusal.
- N3 (T11, T12, T15): held-lock tests (L381). Each test starts the request, then waits until
  `pg_locks` shows its ungranted lock, then acts. No test sleeps for a fixed time.
  - State gates: save against publish (T12.7), delete against save (T11.15).
  - Key lock: for each of the four writes, two sends of one key while a test connection holds
    the lock that the first send needs after its key lock (T11.16, T12.9). The second send then
    waits for the advisory lock of `flow.md` → Idempotency.
  - Table lock: a create or a first version step that waits for the table lock (T11.14,
    T37.5–T37.7). In T11.14 the holder of the table lock publishes in its own transaction.
  - Decision, plan check: a decision that waits for a lot row lock while the plan source
    changes (T15.11).
  - Decision, two sends: the first waits for the Incoming row lock; the second waits for the PO
    row lock that the first holds (T15.12). A wait is proved with `pg_blocking_pids`.
  The other races use `Promise.all`.
- N4 (T14): present code: `mapLot` at
  `apps/api/src/modules/application/qc/incoming/incoming.service.ts:289` and the decision map at
  `:319`. Change: both add the optional `sampling_plan`. Search of 2026-12-04:
  `rg -n -e toEqual -e toStrictEqual apps/api/src/test/qc apps/api/src/test/purchase`. No hit
  compares a whole lot, decision, or detail DTO. Each hit compares picked fields or a database
  row (for example `apps/api/src/test/qc/incoming/incoming.routes.test.ts:316`). So T14 changes no
  existing assertion. `ResponseQCIncomingSchema.safeParse` at
  `apps/api/src/test/qc/incoming/incoming.routes.test.ts:80` must still pass: it runs in T14.
- N5 (T15): present code: `recordDecisions` at
  `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1485` writes the decisions
  with `createMany` at `:1525`, the only production writer of `qc_decisions` (L167). Tests and
  fixtures also insert decisions with SQL, for example
  `apps/api/src/test/migration/qc-incoming.migration.test.ts:307`. Lock order: `lockPurchaseOrder`
  at `:1498` locks the PO and its supplier
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:34-42`),
  `lockIncoming` at `:1500`, the replay read at `:1501`, the stale checks, then
  `lockIncomingLots` at `:1505`. `decisionItemsHash` at
  `:1471-1479` builds the item hash. `lockLots` at
  `apps/api/src/modules/application/qc/internal/qc.shared.ts:276-285` loads no unit.
  `storeResult` at `incoming.service.ts:476-480` builds the answer with `loadIncoming`. The item
  schema is strict (`packages/shared/src/qc/incoming/incoming.schema.ts:195`), and the route
  picks whole `decision_items`
  (`apps/api/src/modules/application/qc/incoming/incoming.route.ts:57-60`), so the route needs no
  new pick. Change: after the stale checks and the lot locks, the service loads the unit source
  of all locked lots in one query and reads the active version once. It computes each plan and
  its key, compares the key of each item that has one, and inserts the plan rows in the same
  transaction. It passes the loaded version to the answer build, so one request reads
  `qc_sampling_standards` once (T15.17). `decisionItemsHash` adds `sampling_plan_key` only for
  an item that has the field.
- N6 (T37, T27): the first version step is one function in
  `qc/internal/sampling-standard-seed.shared.ts`. It takes the header values as an argument and
  holds no organization data. In one `READ COMMITTED` transaction it locks the table in
  `SHARE ROW EXCLUSIVE` mode and stops when any version exists. Else it inserts the draft, then
  the matrix of the template (T10), then sets `PUBLISHED`. Plan change 2026-12-06 (T43, QA Q16):
  it writes the events `CREATED` and `PUBLISHED` in the same transaction, each with a seed
  idempotency record, and it runs only with `SEED_QC_SAMPLING_STANDARD=1`. The start-bundle
  `ASSUMPTION` (no event row) is superseded. `BE` owns the
  step and its tests, so the six start states have permanent tests (T37). The seed file of
  `ARC` holds the header values of IK.QC.01.01 Rev 00 and calls the step, as
  `apps/api/prisma/seed-data/forecast-percentages.ts:6` imports from `src/modules`. The scratch
  database of T27.1 needs `createdb` from the main session (`ask` list).
- N7 (T24): present code: `useIncomingDecide` at
  `apps/web/src/features/qc/incoming/use.incoming.ts:87-94` uses `useQCMutation`, and
  `useIncomingMutationSession` at `:20-25` gives a new session id on each open. Callers, search
  of 2026-12-04 (`rg -n -e useIncomingDecide -e useIncomingMutationSession apps/web/src`):
  `useIncomingDecide` has one caller, `incoming-decision-dialog.tsx:65`.
  `useIncomingMutationSession` has three: `incoming-decision-dialog.tsx:64`,
  `incoming-count-dialog.tsx:51`, and `incoming-count-correction-dialog.tsx:41`. Tests that mock
  them: `use.incoming.test.tsx`, `incoming-decision-dialog.test.tsx`, and
  `incoming-count-dialog.test.tsx`. Change: only `useIncomingDecide` moves to
  `@/hooks/use-command-outcome`. `useQCMutation`, `useIncomingMutationSession`, and the two count
  dialogs do not change. Present code: the dialog follows each reload of the detail at
  `incoming-decision-dialog.tsx:74-92`. Change: the lots, the plan lines, and the sent keys come
  from the confirmed plans, a dialog state that only its open and "Tampilkan Rencana Terbaru"
  write. `buildDecisionItems` (`features/qc/incoming/incoming-forms.ts`) adds
  `sampling_plan_key`. The sent `expected_lot_version` of each lot also comes from the confirmed
  lots. A lot whose `version` or HOLD quantity differs from its confirmed lot needs the same
  review as a changed plan (T24.24; plan change 2026-12-05, L496). The Incoming
  `expected_version` stays the value of the latest reload.
- N8 (T10): the golden cases are the table of T10.6. Each expected value is a literal of an AC
  row that the user approved at the Ready stop (2026-12-04). The start bundle shows the table
  again; `approved_by` is the user of the start bundle and `approved_on` is its date. T34
  records that approval in `Execution Context`: the name, the date, and the table commit.
  `rules_doc` is the module README. Each case also has `rules` (BR ids of the README), `tags`
  (the Tag column of T10.6), and `change_reason` "first approval, start bundle <date>"
  (`docs/architecture/0019-golden-fixtures.md:31-38`,
  `apps/api/src/test/arch/golden-fixtures.arch.test.ts:35-38`). `bun run check:golden` reads the committed fixture
  (`scripts/check-golden-fixtures.ts:100-140`), so it runs after the T10 commit. CI needs the
  label `golden-fixture-approved` on each PR that carries the fixture: the `be` track PR (T17)
  and the integration PR (T33). The holder sets the label after the user's approval.
- N9 (T20–T24): `visual:` checks use the dev server and the browser only after the user says
  yes (FQ06). Without a yes, the task records the UI test output and marks the visual check open
  for the QA black box.
- N10 (T24): present code: `IncomingDetailPage` at
  `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:311-318` shows `QCError` on
  every failed load, and that removes `IncomingDetailView` with its dialogs. `canDecide` at
  `:67-68` needs a decidable lot, so the button at `:185-188` goes away when a lost decision
  used the whole HOLD. The outcome layer releases the slot on success before the refresh
  (`apps/web/src/hooks/use-command-outcome.ts:208-212`, `:262-266`) and on `acknowledge`
  (`:305-322`). Change: `IncomingDetailPage` owns the decision recovery, in React state, because
  it stays mounted in every state. The recovery has three parts, each with its identity: the
  session scope of N16 and the Incoming slug.
  - the attempt slot (`@/hooks/use-command-attempt-slot`);
  - the plan-changed mark: a decision answered 409 `SAMPLING_PLAN_CHANGED`, and the dialog has
    not yet shown the plans of a good reload;
  - the saved-refresh mark: `onRefreshResult(false)` after a confirmed decision.
  A failed reload has two kinds, as
  `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:209-232` has them.
  - Terminal: a 403 or a 404 while the session scope stays. The page hides the detail, the entry, the dialog, and every
    payload value, whatever the cache or the recovery holds. It clears the two marks. An attempt
    stays in the slot, and the page shows only the notice "Status penyimpanan belum pasti" with
    "Periksa Akses". The helper is `features/qc/incoming/incoming-errors.ts`. A 401 that ends
    the active session is not this state (`apps/web/src/lib/api.ts:281-319`): the page sees it
    as a scope change, and the scope rule below applies. The same holds for a 403 of an inactive
    account. A 401 that the refresh repairs gives the answer of the replay. The 401 of a
    cancelled read is dropped (N16).
  - Temporary: every other failure. Only while a recovery part holds for the current identity,
    the page keeps the last loaded detail, with the load error and "Coba lagi" above it. The
    dialog stays mounted. Without a recovery part the page shows `QCError`, as today.
  A scope change ends the recovery: the outcome layer drops the attempt
  (`use-command-outcome.ts:150-157`), and the page clears the marks and closes the dialog. The
  detail key holds the scope (N16). So from the first render of the new scope the page shows its
  loading state, never the detail of the old scope. That holds while the page stays mounted.
  Some session changes also leave the page. Examples: an end of the act-as session resets the
  queries and opens `/user` (`apps/web/src/features/me/act-as/use.act-as-session.ts:130-138`,
  mounted by the app shell at `apps/web/src/app/(application)/route.tsx:102`). An inactive
  account opens the login page (`apps/web/src/features/auth/auth.bridge.ts:48-54`). A refresh
  that returns another account opens it too (`auth.bridge.ts:41-42`,
  `apps/web/src/features/auth/auth.refresh-lock.ts:143`). Each page assertion holds only while
  the page stays mounted. While
  the slot holds an attempt, the page shows the "Keputusan Kualitas" entry for an actor with the
  decide keys, also without a decidable lot. The saved-refresh mark shows the page `Alert`
  "Keputusan tersimpan. Data terbaru gagal dimuat." with "Muat Ulang"; the dialog is closed.
- N11 (T11, T14, T15): no N+1 proof (D09, T09). Gap: "T09 helper missing". Rule T09 says that
  ERP has no statement-count helper (`backend-dev-flow/references/rules/testing.md:149-152`), so
  its guard is review and `EXPLAIN ANALYZE`. Present code: a test counts the statements at the
  driver with `spyOn(pg.Client.prototype, "query")`
  (`apps/api/src/test/rbac/act-as-scope.test.ts:155-158`). Change: the cases T11.5, T14.11, and
  T15.17 use that count, without a new shared helper. The count is equal for a small and a
  large input. The large input varies each source of a loop: several RMs with an empty unit
  snapshot, several ranges and levels, several stored decisions. The spy also gives the SQL
  text. So a case reads the statement trace: the reads of one table, and no write on a replay.
  T16 records the gap and, for each new or changed query, `path:line` and the D09 review.
  `EXPLAIN ANALYZE` runs its statement. So T16 uses it only for the read queries under T09, on
  the track development database: the list, the detail, the active version read, the unit read,
  and the reads of the Incoming detail. A write statement gets no `EXPLAIN ANALYZE` there. If
  its plan is needed, it runs on the track test database in a transaction that rolls back.
  The list also follows ADR 0026 §3. T16 loads the fixture of T11.20 into the track test
  database. It records `EXPLAIN (ANALYZE, BUFFERS)` of the page query and of the count query
  at `take` 500: without a filter, with `DRAFT`, and with `PUBLISHED`. A sequential scan or a
  full sort that grows with use needs an index migration; that migration is `ARC` work. A
  small table may keep a sequential scan; the ledger then says why.
- N12 (T38, T21, T20): the list and the version page link to each other (`ui.md` → the back link
  of the version wireframe, the row link, the create navigation). So T38 adds both thin file
  routes and both screens as loadable shells in one commit. A file route declares only
  `beforeLoad`, `validateSearch`, and the page component (FA01). Its test is a logic test of
  the guard and the search params. A screen test renders the component with a mocked hook
  module (FQ03). Precedent for one commit: `docs/plans/2026-12-02-item-stock-fg-reject.md` T17.
  A navigation from a create answer carries one marker in the router state, not in the URL. The
  version page uses it for two things: a draft opens in edit mode (T22.4), and a published
  version shows the `Alert` "Draft ini sudah diterbitkan di sesi lain." (T21.11).
- N13 (T6, T7, T8): SHAs and commits. The contract executor edits and verifies; it stops at its
  last checkpoint with its files uncommitted. The `ARC` holder's session checks
  `git status --short`, edits the PRD row, and makes the one T6 commit. `docs/prd/README.md` is
  outside every track's `May write` (`docs/prd/README.md:13-17`). The T6 commit is the contract
  SHA and the fork SHA (`orchestrator` O5). The session creates each track worktree at the fork
  SHA. Before the first launch it runs `git merge --ff-only <T7 SHA>` there, so no track test
  runs on the old reset. `Execution Context` and the T8 message record both SHAs.
  Plan change 2026-12-05: the second PR base merge moved the fork SHA to the migration rename
  commit (`Execution Context` → Fork SHA). That commit holds T7, so the fast-forward changes nothing.
- N14 (T34, T35): ledger of two tracks. Both track branches carry their ledger rows (flow §7).
  Two branches that append to one table end give a merge conflict. So the Ledger has three
  tables under one `## Ledger` heading: main, `be` track, `fe` track.
  Each track writes only its own table; the other positions write the main table. Between two
  insertion points stand a subheading and a table header, so both track merges are clean. The
  ledger is plan metadata: each position writes its rows in its phase (flow §7), outside the
  `May write` of code. `scripts/team-queue.ts:110` reads all text under `## Ledger`.
  `Execution Context` is plan metadata too. Only the `ARC` holder's session writes it (T34, T8).
  A review fix to the text of `README.md` or `ui.md` is `SA` work (`docs/team.md` → Path
  ownership): it goes into its own `SA` follow-up commit, with a ledger row and a hand-off back
  to `ARC`. `ARC` writes only the status cells of those two files, in the records step.
- N15 (T20, T21, T22): slot owners of the four standard writes (FS12, L472). Create:
  `SamplingStandardListPage`. Save, publish, and delete: `SamplingStandardPage`. Each page stays
  mounted when its data changes: the draft probe finds a draft, the version loads as published,
  or the version read answers 404. While a slot holds an attempt and its dialog is closed, the
  page shows the DS-M07 `Alert` with "Periksa Data" above its content, in every load state.
  "Kirim Ulang" shows only while the outcome layer allows a resend (`canResend`,
  `apps/web/src/hooks/use-command-outcome.ts:341`). "Periksa Data" reads again and never ends
  the attempt. The answer of the API to that key ends it: the replay, or a listed code. A
  resend can be refused for access. The effect on the session decides, not the status code:
  - The session scope stays, for example after a 403 of a permission check. The outcome layer
    blocks the attempt (`:250-252`). The `Alert` shows "Periksa Akses" in place of "Kirim
    Ulang". The outcome stays uncertain, and the key and the payload stay. "Periksa Akses"
    reads the page data again and sends no write.
  - The session scope changes. The API client ends the session in three cases: a 401 on an
    act-as token (`apps/web/src/lib/api.ts:281-288`), a 401 that stays after the refresh
    (`:291-319`), and a 403 `Account is not active` (`:105-111`,
    `apps/web/src/features/auth/auth.bridge.ts:47-54`). The outcome layer then drops the key and
    the payload (`:150-157`). While the page stays mounted, the `Alert` stays without "Kirim
    Ulang". The same holds for each other change of the session scope. Some of these changes
    leave the page, and the `Alert` goes with it. Examples: the end of an act-as session opens
    `/user`, and an inactive account opens `/login?notice=inactive` (N10).
  - A 401 that the refresh repairs is no refusal: the client sends the same request again with
    its key (`apps/web/src/lib/api.ts:291-313`), and the page gets that answer.

  An uncertain "Simpan" keeps edit
  mode with its typed values, also when a load returns the version as published. A confirmed
  write whose refresh fails closes its dialog; the page shows the saved `Alert` with "Muat
  Ulang". A route refusal unmounts the page, and the attempt ends with it.
- N16 (T40, T24): session scope of the Incoming detail. Present code: `qcIncomingKeys.detail` at
  `apps/web/src/features/qc/incoming/incoming.queries.ts:10` has no session part, and
  `removePersonalCaches` (`apps/web/src/features/auth/auth.cross-tab.ts:27-36`) removes no QC
  key. `incomingService.detail` (`apps/web/src/features/qc/incoming/incoming.service.ts:27-28`)
  sends its read without an identity guard. So a detail cached for one session can render for
  the next one. Tracking has the full pattern: the scope in each key
  (`apps/web/src/features/purchase/tracking/tracking.queries.ts:17-20`), a cleanup of the other
  scopes (`apps/web/src/features/purchase/tracking/tracking-scope.ts:40-62`, started at
  `apps/web/src/router.tsx:52`), and a guard around each read (`tracking.queries.ts:383-412`).
  Change (T40), three parts:
  - Key. The detail key becomes the prefix plus the scope of `authScope`
    (`apps/web/src/features/auth/auth-scope.ts:9-13`): the account, the act-as state and
    generation, the role, the system mark, and the grants. The prefix without the scope stays
    the invalidation key.
  - Cleanup. A watcher in the new file `features/qc/incoming/incoming-scope.ts` listens to the
    three auth atoms, as `watchTrackingScope` does. On a scope change it cancels and removes
    each Incoming detail entry of another scope. `router.tsx` starts it beside the Tracking
    watcher. A store listener runs in the same step as the change, before the next render. So a
    scope that comes back (grants A, then B, then A) finds no entry. The default `staleTime` of
    15 minutes (`apps/web/src/lib/query.ts:15`) cannot serve the old one.
  - Guard. The query function gets a reader of the current scope. It sends nothing when the
    current scope is not the scope of its key. It refuses the answer when the scope changed
    during the request. Each refusal is an `ApiClientError` 401, which Query does not retry
    (`apps/web/src/lib/query.ts:8-13`). `incomingService.detail` passes the same check to
    `apiFetch` as `isCurrent` (`apps/web/src/lib/api.ts:145-150`). So a late 401 of the old
    session cannot refresh or end the new one. The guard belongs to one read, not to a scope
    value: it is false for good once the cleanup cancelled that read. So it stays false when
    the same scope comes back (grants A, then B, then A), and the late 401 of that read starts
    no refresh, sends no replay, and ends no session (`apps/web/src/lib/api.ts:262`,
    `:281-319`).

  A new scope has no cache entry, so the page shows its loading state until its own read
  answers. Callers, search of 2026-12-04
  (`grep -rn -e qcIncomingKeys.detail -e incomingQueries.detail -e incomingService.detail -e useIncomingDetail apps/web/src`):
  - `useIncomingDetail` (`use.incoming.ts:52`) reads the scope and the store itself. Its three
    callers do not change: `incoming-detail.tsx:312`,
    `handover/components/handover-editor.tsx:100`, and `issue/components/issue-dialog.tsx:102`.
  - Two callers of `incomingQueries.detail` pass the scope and the scope reader of their store:
    the route loader at `app/(application)/qc/incoming/$slug/index.tsx:16` (`context.store`),
    and `features/qc/handover/use.handover.ts:76`.
  - `incomingService.detail` has one caller: `incoming.queries.ts:22`.
  - Two invalidation callers keep the prefix: `use.incoming.ts:18` and
    `features/qc/attachment/use.attachment.ts:13`.
  - Tests that name these symbols or mock the detail read: `test/qc/incoming/incoming.queries.test.ts`,
    `test/qc/incoming/incoming.service.test.ts`, `test/qc/incoming/use.incoming.test.tsx`,
    `test/qc/incoming/incoming-detail.test.tsx`, `test/qc/qc-dialog-session.test.tsx`,
    `test/qc/handover/use.handover-lot-versions.test.tsx`,
    `test/qc/handover/handover-editor.test.tsx`, and `test/qc/issue/issue-dialog.test.tsx`. Two
    more name only the list or the root key: `test/ui/table-search-loading.test.tsx` and
    `test/purchase/tracking/use.tracking-arrival.test.tsx`. T40 runs each of them.

## Verification cases

Each case is one test, or one row of a table test. A case fails when its behavior is absent.
"Nothing stored" means: the row counts and the row versions are equal before and after.

### T6 — shared schema, permission, and guard probe

- T6.1 `ranges`: 0 rows and 51 rows fail; 1 row and 50 rows pass (AB6). One `lot_min` twice fails.
- T6.2 `cells` of a range: six and eight fail; one level twice fails; the seven levels pass (AB9).
- T6.3 `lot_min` 0 fails and 1 passes. `lot_max` 1.000.000.000 passes and 1.000.000.001 fails. A
  `lot_max` below its `lot_min` fails; an equal one passes. The open range has `lot_max` as the
  JSON value `null` (`api.md` → Request bounds): it passes. A missing `lot_max` key fails, and
  an empty text fails. An open range with `lot_min` 1.000.000.000 passes; 1.000.000.001 fails.
- T6.4 `sample_size` 0 fails (AC9), 1 and 1.000.000 pass, 1.000.001 fails. `ac` −1 fails (AC9).
  `ac` equal to `sample_size` fails (AC36: n 3, Ac 3). `ac` one below `sample_size` passes.
- T6.5 `aql` 0 fails, 1.000 passes, a value above 1.000 fails. 0,001 passes; 0,0001 fails: a
  fourth decimal (`data.md` → Column decisions). Inside the range: 1,234 (JSON `1.234`) passes,
  and 1,2345 (JSON `1.2345`) fails. So a range check alone does not pass.
- T6.6 `full_inspection_limit` −1 fails, 0 and 1.000.000 pass, 1.000.001 fails (AC31), a
  fraction fails.
- T6.7 Text: `document_code` 50 passes and 51 fails; `revision` 20 and 21; `basis` 200 and 201;
  `notes` 1.000 and 1.001 (AB9). An empty text passes for each of the four; `null` and a
  missing key fail (`api.md` → Request bounds).
- T6.8 List query: `page` 0 fails; `take` 0 and 501 fail, and `take` 500 passes; a missing
  `take` gives 25. The field is `zListTake` (ADR 0026). `page` 101 with `take` 100 fails
  (AC27); an unknown `status` fails.
- T6.9 Write inputs: an `idempotency_key` that is not a UUID fails on the three bodies and on
  the delete query. A missing `expected_version` fails on save, publish, and delete.
- T6.10 Decision item: `sample_size`, `ac`, `re`, or any unknown key fails (AC20, AB5).
  `sampling_plan_key` of 64 lower-case hexadecimal characters passes. 63 or 65 characters, one
  capital letter A–F, or another character fails (AB13). An item without the field passes.
- T6.11 `sampling_plan`, three exported shapes (`api.md` → the state table and Plan key).
  - Live plan, applicable (row 6): every field of `api.md` and `plan_key`. A missing `plan_key`
    fails.
  - Live plan, not applicable (rows 2 to 5): its reason and `plan_key`, and `unit` with
    `UNIT_NOT_PCS`. A missing `plan_key` fails.
  - Stored plan (row 1): the applicable fields without `plan_key`. A stored plan with a
    `plan_key` fails, and a not applicable state fails.
  - The lot field takes a live plan or a stored plan. The decision field takes a stored plan
    only: a plan with a `plan_key` fails there.
  - `plan_key` of a response uses the same exported digest pattern as `sampling_plan_key`
    (T6.10): 64 lower-case hexadecimal characters pass; 63 characters and a capital letter fail.
  - `lot_qty` 999.999.999.999 passes; 0, a fraction, and 1.000.000.000.000 fail.
  - A lot and a decision without the field still parse (H06).
- T6.12 Base export (L397): the save request refines its cells and ranges, so the schema file
  also exports the unrefined base object. The test asserts that the base accepts `.extend()`.
  T22 builds its form schema from it (FF02).
- T6.13 Permission: the key `qc:sampling-standard:manage` exists, has the level `full`, and
  depends on `qc:incoming:read` (README → Actors and permissions).
- T6.14 Guard probe (N1). The main session runs it with `psql`: `psql` is not on the worker
  list (`orchestrator/references/transports.md:76-93`). Target: the migrated track test
  database (`_test`), never a development database (flow §6.4). One SQL file under
  `/tmp/qc-sampling-standard/`, one transaction that ends with `ROLLBACK`.
  - Fixture, the positive control: one published standard with a contiguous matrix, one draft
    with its matrix, one decision with a plan row, and one event row. Each insert must pass.
  - Each refused statement runs in its own savepoint and returns to it. So the transaction is
    never aborted.
  - The probe prints the SQLSTATE and the constraint or guard name of each statement, beside
    the expected pair. It fails when a statement passes, when a pair differs, or on 25P02.
  - Statements: an insert as `PUBLISHED` (insert guard); a second draft (23505, the partial
    index); an update of a published row (published guard); a publish with a gap (publish
    guard); a cell insert under a published standard (matrix guard); a cell with `ac` equal to
    `sample_size` (23514); a plan update (frozen plan guard); an event delete (append-only
    guard).
  - Last statement, the negative control: one more valid cell update of the draft passes.

### T7 — test reset

- T7.1 Probe under `/tmp/qc-sampling-standard/`, run by the main session with `NODE_ENV=test`
  on the track test database. It builds, with SQL, one published standard with its matrix, one event row, and one
  decision with a plan row. It calls `resetDatabase()` and exits 1 unless the five tables and
  `qc_decisions` are empty. Before the edit it fails on the foreign key of the plan row. T9.15
  is the permanent test of the same behavior.

### T9 — database guards (AB1, AB10, AB12, AB14)

The fixture of T9 builds a small valid matrix by itself; T11 adds the builder from the template
(T10). Constraint and trigger cases run in one transaction that rolls back, with a savepoint per
refused statement (`apps/api/src/test/migration/unit-conversion.migration.test.ts:18-29`). Each
case asserts the SQLSTATE and the constraint or guard name.

- T9.1 Insert guard: an insert as `PUBLISHED` is refused.
- T9.2 One draft: a second draft is refused with 23505 on the partial unique index. A draft
  beside two published versions passes.
- T9.3 Published guard (AB1), one case each: an update of a header field; an update of `status`
  back to `DRAFT`; a delete. The row does not change.
- T9.4 Matrix guard under a published standard (AB1), six cases: insert, update, and delete of a
  range; insert, update, and delete of a cell.
- T9.5 Parent move, each case with the name of the move rule (N1). Cell: an update of
  `range_id` to another range of the same draft. Every other rule holds there, so the refusal is
  the move rule alone. Range: an update of `standard_id` to a published standard. The guard
  checks the move before the status of the target, and the test asserts the move rule, not the
  status rule. Control: an update of `lot_max` of the same range and of `ac` of the same cell
  passes.
- T9.6 Publish guard (AB10), one case each: no range; a gap (2–8, 10–15); an overlap (2–8,
  8–15); a closed last range; an open range that is not the last; a range with six cells; 51
  ranges. A publish with 1 range passes, and a publish with 50 ranges passes.
- T9.7 Standard CHECK rules, one invalid row per case (23514, with the CHECK name): a draft
  with a `version_number`; a draft with `published_by`; a draft with `published_at`; `aql` 0;
  `aql` above 1.000; `full_inspection_limit` −1; `full_inspection_limit` 1.000.001. Publish
  metadata, one case each, on a draft whose matrix passes the publish guard, so the failure is
  the CHECK: an empty `document_code`; a `document_code` of one tab; an empty `revision`; a
  `revision` of one line break; no `version_number`; no `published_by`; no `published_at`.
  Controls: the complete publish passes; `aql` 1.000 passes;
  `full_inspection_limit` 0 and 1.000.000 pass.
- T9.8 Range and cell CHECK rules, one invalid row per case (23514, with the CHECK name):
  `lot_min` 0; `lot_max` below `lot_min`; `lot_max` 1.000.000.001; `lot_min` 1.000.000.001 on an
  open range; `sample_size` 0; `sample_size` 1.000.001; `ac` −1; `ac` equal to `sample_size`.
  Controls at the bounds: `lot_min` 1; `lot_max` equal to `lot_min`; `lot_max` 1.000.000.000;
  `lot_min` 1.000.000.000 on an open range; `sample_size` 1 and 1.000.000; `ac` 0.
- T9.9 Keys, one case each (23505): a `slug` twice; a `version_number` twice; one `lot_min`
  twice in a standard; one level twice in a range; one idempotency scope and key twice; a
  second valid plan row for one `decision_id` (the primary key of the plan).
- T9.10 Plan row CHECK rules, one invalid row per case (23514): `lot_qty` 0; `lot_qty` 100,50;
  `lot_qty` 1.000.000.000.000; `sample_size` 0; `sample_size` 1.000.001; `sample_size` above
  `lot_qty`; `ac` equal to `sample_size`; `cell_ac` equal to `cell_sample_size`; `lot_max` below
  `lot_min`; `lot_min` 0; `lot_max` 1.000.000.001; `lot_min` 1.000.000.001 with an empty
  `lot_max`; `cell_sample_size` 0; `cell_sample_size` 1.000.001; `ac` −1; `cell_ac` −1; a
  `full_inspection_reason` with `sample_size` below `lot_qty`; no `full_inspection_reason` with
  `sample_size` equal to `lot_qty`. Controls at the bounds, each passes: `lot_qty` 1 with
  `sample_size` 1 and a reason; `lot_qty` 999.999.999.999; `lot_min` 1; `lot_max`
  1.000.000.000; an empty `lot_max`; `cell_sample_size` 1 and 1.000.000; `ac` 0; `cell_ac` 0.
- T9.11 Foreign keys. A plan row with an unknown `decision_id` and one with an unknown
  `standard_id` fail with 23503. A delete of a decision that has a plan row is refused (AB12).
  The catalog `pg_constraint` shows `RESTRICT` for both foreign keys of the plan and `CASCADE`
  for the range and cell keys. The catalog read is the proof for the standard key: the
  published guard refuses a delete of the standard first.
- T9.12 Frozen plan guard (AB12): an update and a delete of a plan row are refused.
- T9.13 Events (AB14). CHECK, four cases: `CREATED` with a `before_state`; `UPDATED` without a
  `before_state`; `DELETED` with an `after_state`; `PUBLISHED` without an `after_state`.
  Append-only guard: an update and a delete of an event row are refused.
- T9.14 Guard probe (L036): in a transaction that rolls back, the publish guard trigger is
  disabled, and the gap publish of T9.6 then passes. So T9.6 sees the guard, not another rule.
- T9.15 Reset (`sampling-standard.reset.test.ts`, N2). The test builds one published standard
  with its matrix, one event row, and one decision with a plan row.
  - `resetDatabase()` then leaves the five tables and `qc_decisions` empty. The same graph and
    `cleanupQcRows()` give the same result. Without the truncate each call fails on the foreign
    key of the plan row.
  - Failure after the truncate, for both calls: the test adds a `BEFORE DELETE` trigger on
    `qc_incomings` that raises, and drops it in `finally`. The call fails. Then every row of
    the graph is still there: the standard, its ranges and cells, the event, the plan, and the
    decision. So the truncate runs inside the transaction. Without the trigger the call passes.
- T9.16 Tracking precondition (`sampling-standard.reset.test.ts`, N2), two cases on a PO of
  `seedTrackingPo`. The fixture follows
  `apps/api/src/test/purchase/tracking/tracking.read.test.ts:141-154`: `seedLegacyReceipt` books
  the receipt on the destination warehouse of the PO, and `seedCountCorrection` builds the lot
  on its own QC warehouse with that receipt item. The fixture then adds one decision row for
  that lot. One: the decision has no plan row; the
  test asserts one decision and no plan row, and `cleanupTracking()` passes. Two: the fixture
  adds a plan row; `cleanupTracking()` fails on the plan foreign key and removes nothing, then
  `cleanupQcRows()` and `cleanupTracking()` pass. `cleanupQcRows()` removes the Incoming, so
  `cleanupTracking()` no longer finds the QC warehouse of the fixture. The case then calls
  `cleanupQcCoverageWarehouses()` (`apps/api/src/test/qc/qc.fixture.ts:183`) and asserts that
  no warehouse of the fixture stays. Also: at its start, after the preload reset,
  the file finds no row in `qc_sampling_standards`.
- T9.17 Migration (`qc-sampling-standard.migration.test.ts`), on the schema before the
  migration. The test builds a scratch schema with a copy of `qc_decisions` and its parent keys,
  as `apps/api/src/test/migration/forecast-model-switch-margin.migration.test.ts:88-108` does.
  It inserts one old decision. Then it runs the real `migration.sql` of T6 in that schema. After
  it: the five tables exist and are empty; the old decision equals its row before the
  migration (`row_to_json`); it has no plan row. So the test fails when the SQL changes an old
  decision or inserts a standard.

Lock and isolation cases (`sampling-standard.locks.test.ts`) use two connections (N3).

- T9.18 Held parent lock (AB10): connection A holds `FOR UPDATE` on the draft row, as a save, a
  delete, and a publish do. Four cases on connection B: a cell insert, a cell update, a cell
  delete, and a range insert. Each fails with 55P03 in under two seconds. No 40P01 comes.
- T9.19 Held publish: connection A runs the publish update and keeps its transaction open. A
  cell update on connection B fails with 55P03.
- T9.20 Reverse order, refused: connection A updates a cell and keeps its transaction open.
  Connection B starts the publish update and waits (`pg_locks`). A deletes one cell and commits.
  B then gets the refusal of the publish guard, and the standard stays a draft.
- T9.21 Reverse order, passed: the same start; A changes n unit of one cell to a valid value
  and commits. The publish of B passes, and the published matrix holds the value of A.
- T9.22 Open creating transaction (AB10): connection A inserts a draft and does not commit. A
  range insert of connection B under that standard is refused with the error of the matrix
  guard, not 23503.
- T9.23 Draft delete: a delete of a draft removes its ranges and cells by the cascade.
- T9.24 Isolation, a table test in a `REPEATABLE READ` transaction, one row per trigger event.
  Standard: a draft insert; an update of a draft header; the publish update; an update of a
  published row; a delete of a draft; a delete of a published row. Range: insert, update,
  delete. Cell: insert, update, delete. Each is refused with the name of the isolation rule
  (N1), so an event that skips the isolation check fails its row. The publish row runs after
  another session deleted a cell (AB10). One more row runs a cell update at `SERIALIZABLE`.

### T10 — calculation, plan key, template, golden cases

- T10.1 Plan key: 64 lower-case hexadecimal characters; equal for two equal plans; different
  when one shown value differs (version, level, range, lot quantity, provisional mark, a cell
  value, a result value, `full_inspection`).
- T10.2 Plan key of the other state: `ROLL` against `ML` differs; an empty unit against `ROLL`
  differs (AC38); an empty value against the text "null" differs (L267).
- T10.3 Unit test of BR7: `PCS`, `Pcs`, and ` pcs ` give a plan; `ML`, `ROLL`, and an empty
  unit do not.
- T10.4 Order of the reasons (BR13, AC32): `ROLL` with a fraction, with a quantity above the
  bound, and without an active version gives `UNIT_NOT_PCS` each time. A `PCS` fraction without
  an active version gives `QTY_NOT_WHOLE`. A `PCS` lot of 1.000.000.000.000 without an active
  version gives `QTY_ABOVE_LIMIT`; a lot of 999.999.999.999 gives a plan with that `lot_qty`.
- T10.5 Template (BR15): 15 ranges and 105 cells; the cell 3.201–10.000 × III is 315 and 21;
  every cell has Ac below n unit; the ranges pass the publish rules of BR5. Defaults: AQL 4,0,
  the basis text, Level II, full-inspection limit 0, an empty document code, and an empty
  revision.
- T10.6 Golden cases (`golden/sampling-plan.json`). Version 1 is the template with Level III and
  full-inspection limit 3, unless the row says otherwise. Expected values are literals, never an
  import of the template or of the calculation.

| Case | AC | Tag | Input | Expected |
|---|---|---|---|---|
| G1 | AC12 | `normal` | unit `ML` | not applicable, `UNIT_NOT_PCS`, unit `ML` |
| G2 | AC13 | `normal` | `PCS`, received 152, not counted | 50, Ac 5, Re 6, provisional |
| G3 | AC13 | `normal` | `PCS`, counted 150 | 32, Ac 3, Re 4, not provisional |
| G4 | AC14, AC18 | `boundary` | `PCS`, counted 10.000 | 315, Ac 21, Re 22, range 3.201–10.000, Level III, no full inspection |
| G5 | AC14 | `large_value` | `PCS`, counted 600.000 | 315, Ac 21, Re 22, open range from 500.001 |
| G6 | AC15 | `boundary` | `PCS`, counted 1 | first range 2–8; 1, Ac 0, Re 1, full inspection `LIMIT` |
| G7 | AC16 | `boundary` | `PCS`, counted 3 | 3, Ac 0, Re 1, full inspection `LIMIT` |
| G8 | AC16 | `normal` | `PCS`, counted 10 | 3, Ac 0, Re 1, no full inspection |
| G9 | AC17 | `boundary` | cell 16–25 × III set to n 20, Ac 1; counted 18 | 18, Ac 1, Re 2, full inspection `LOT_NOT_ABOVE_SAMPLE` |
| G10 | AC25 | `normal` | unit `Pcs`, counted 150 | 32, Ac 3, Re 4 |
| G11 | AC25 | `normal` | unit `ROLL` | not applicable, `UNIT_NOT_PCS`, unit `ROLL` |
| G12 | AC31 | `large_value` | full-inspection limit 1.000.000; counted 1.000.000 | 1.000.000, Ac 21, Re 22, full inspection `LIMIT` |
| G13 | AC21 | `rounding` | `PCS`, quantity 100,50 | not applicable, `QTY_NOT_WHOLE` |
| G14 | AC22 | `missing_data` | `PCS`, no active version | not applicable, `NO_ACTIVE_STANDARD` |
| G15 | AC32 | `missing_data` | empty unit | not applicable, `UNIT_NOT_PCS`, empty unit |
| G16 | AC32 | `missing_data` | unit `ROLL`, no active version | not applicable, `UNIT_NOT_PCS`, unit `ROLL` |
| G17 | AC36 | `boundary` | cell 2–8 × III set to n 5, Ac 2; counted 2 | 2, Ac 1, Re 2, full inspection `LIMIT`, cell Ac 2 |
| G18 | AC36 | `boundary` | cell 2–8 × III set to n 5, Ac 2; counted 1 | 1, Ac 0, Re 1, full inspection `LIMIT` |

### T11 — service: list, detail, create, save, delete

- T11.1 Create without a version (AC1, BR15): the draft holds the template, the defaults of
  T10.5, and today in Asia/Jakarta as the effective date.
- T11.2 Create with an active version (AC3): the draft copies its 105 cells and its settings.
- T11.3 Create without an active version, with published versions that start later: the draft
  copies the latest published version (BR15, `flow.md` → Status lifecycle).
- T11.4 List (AC24, AC27): the draft first, then the versions by number, newest first;
  `is_active` on one row only; 26 rows give 25 on page 1 and version 1 on page 2; the `status`
  filter gives the draft alone.
- T11.5 No N+1 (N11): the list sends an equal statement count for 1 row and for 26 rows. The
  detail sends an equal count for 1 range and for 50 ranges.
- T11.6 Second draft (AC4): 409 `SAMPLING_STANDARD_DRAFT_EXISTS`; one draft stays.
- T11.7 Two parallel creates with two keys (AB3): one draft; the other answers 409.
- T11.8 Save (AC5): the cell 281–500 × III becomes n 50, Ac 5; the answer has Re 6; `version`
  rises by 1; the ranges and cells are replaced whole.
- T11.9 Save or delete of a published version (AC2, AB1): 409 `SAMPLING_STANDARD_PUBLISHED`;
  nothing stored.
- T11.10 Stale save (AB7): 409 `STALE_VERSION`; nothing stored.
- T11.11 Delete (AC6): the draft, its ranges, and its cells are gone; a new create passes.
- T11.12 Unknown slug on detail, save, and delete: 404 `SAMPLING_STANDARD_NOT_FOUND`.
- T11.13 Active version reader (BR6): it takes the date as an argument. 2026-12-09 gives
  version 1 and 2026-12-10 gives version 2 (AC10). Two versions of 2026-12-10 give the higher
  number (AC11). Number order against date order: version 1 starts 2026-12-10 and version 2
  starts 2026-12-01. Then 2026-12-05 gives version 2, and 2026-12-10 gives version 1: the latest
  date wins, not the highest number. A date before every effective date gives none. A draft is
  never active.
- T11.14 Create against a held table lock (N3). Start: version 1 is published, and a draft
  with one changed cell exists. A test connection takes the table lock. The create waits
  (`pg_locks`). The same connection publishes the draft in its transaction and commits. The
  create then answers 201: its draft copies version 2 with the changed cell. A source read
  before the lock would give 409 or a copy of version 1.
- T11.15 Delete races save, held lock (AB11): session A deletes row version 4 and waits for the
  row lock. Session B saves version 5 and commits. A answers 409 `STALE_VERSION`; the draft of
  B stays.
- T11.16 Key lock, for create, save, and delete (AB8, N3): two sends of one key, the second one
  waiting on the advisory lock. One effect and one event row. The second answer is the stored
  first result with `replayed: true`.
- T11.17 Replay before the state guards (AB8, AC29, L232). A plain resend of each write returns
  the first result with `replayed: true` and has one effect. Then one case per row: another
  session changes the state after the first send, and the resend still returns the first
  result.

| Write | Change by another session | A state check would answer |
|---|---|---|
| Create | saves the draft, which stays `DRAFT` | 409 `SAMPLING_STANDARD_DRAFT_EXISTS` |
| Create | publishes the draft | a second draft |
| Create | deletes the draft | a second draft |
| Save | saves the draft again, so `expected_version` is old | 409 `STALE_VERSION` |
| Save | publishes the draft | 409 `SAMPLING_STANDARD_PUBLISHED` |
| Save | deletes the draft | 404 `SAMPLING_STANDARD_NOT_FOUND` |
| Delete | nothing: the first delete removed the slug | 404 `SAMPLING_STANDARD_NOT_FOUND` |
| Delete | creates a new draft with another slug | 404 `SAMPLING_STANDARD_NOT_FOUND` |

- T11.18 Key conflict and scope (AB8, T08). One key with another body on save; with another
  slug on save and delete; with another `expected_version` in the delete query: 409
  `IDEMPOTENCY_CONFLICT`, before any state refusal. One key in upper case and in lower case is
  one key. The key of actor A sent by actor B is a first send of B, not a replay.
- T11.19 Events (S14). Create stores `after_state`. Save stores `before_state` with the old
  header and matrix, and `after_state` with the new ones. Delete stores `before_state` with the
  matrix. A refused write stores no event. After a refused direct update and delete of an event
  row, a replay still returns the first result (AB14).
- T11.20 Largest page (AC27, ADR 0026 §3): a fixture of one draft and 499 published versions.
  The list with `take` 500 returns 500 rows in the fixed order, and `total` is 500. T16 uses
  the same fixture for its `EXPLAIN` (N11).

### T12 — service: publish

- T12.1 Refused publish, one case each, 422 `SAMPLING_STANDARD_INCOMPLETE` with the cause in
  `details`: an empty document code (AC26); a document code of one tab, with a valid revision;
  an empty revision; a revision of one line break, with a valid document code; a gap 2–8 and
  10–15 (AC7); a closed last range 500.001–900.000 (AC8). In the two white-space cases every
  other publish condition holds, and `details` names the blank field. The row, its `version`,
  and the events do not change.
- T12.2 Past effective date: 422 `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST`; nothing stored. Today
  in Asia/Jakarta passes.
- T12.3 Publish (AC26): version 1, `published_by`, `published_at`, active on its date. The next
  publish gives `version_number` 2.
- T12.4 Stale publish: the draft passes every publish rule, and only `expected_version` is old.
  The answer is 409 `STALE_VERSION`. The test compares before and after: `status`, `version`,
  `version_number`, the header, the ranges, the cells, and the event rows. All are equal.
- T12.5 Publish of a published version, and a save after a publish (AC33): 409
  `SAMPLING_STANDARD_PUBLISHED`; nothing stored.
- T12.6 Two parallel publishes with two keys (AB2): one version; the other answers 409.
- T12.7 Save races publish, held lock (AB2, N3): the save waits for the row lock of the
  publish. After the commit it answers 409 `SAMPLING_STANDARD_PUBLISHED`. The published matrix
  holds no value of the save.
- T12.8 Events (S14): the publish event holds `before_state` and `after_state` with the whole
  matrix. Both are read under the row lock: a matrix change that commits before the lock is in
  `before_state`.
- T12.9 Key lock for publish (AB8, N3): as T11.16.
- T12.10 Replay before the state guards: a publish resend returns the first result, not 409
  `SAMPLING_STANDARD_PUBLISHED`.
- T12.11 Key conflict: one key with another slug or another `expected_version` answers 409
  `IDEMPOTENCY_CONFLICT`. The key of actor A sent by actor B is a first send of B.
- T12.12 Create replay after a publish and after a delete (AC29, second and third clause): the
  resend of the create returns the first draft. No second draft exists.

### T37 — first version step (BR15, `data.md` → Seed)

Each case compares the rows of the standard, its ranges, and its cells (ids and `version`)
before and after.

- T37.1 Empty table: version 1 is published with the given header, 15 ranges, and 105 cells.
- T37.2 A second run: no change.
- T37.3 One draft, no published version: no change; the draft stays.
- T37.4 A published version with another header, without a draft and with a draft: no change.
- T37.5 Two runs at once (N3): a test connection holds the table lock; both runs wait; after
  the release one version 1 exists.
- T37.6 Create first: under the held table lock the create waits first, then the step. After
  the release one draft exists and no version is published.
- T37.7 Step first: under the held table lock the step waits first, then the create. After the
  release version 1 is published, and the draft is a copy of version 1.

### T13 — endpoints

- T13.1 401 without a token, for each of the six endpoints.
- T13.2 403 (AC23): the two reads without `qc:incoming:read`; the four writes with
  `qc:incoming:read` and without `qc:sampling-standard:manage`. Nothing stored.
- T13.3 Reader (AC28): the list, the filter `status=DRAFT`, and the draft by its slug each
  return the draft.
- T13.4 422 `VALIDATION_ERROR` through the route, nothing stored: n 0 and Ac −1 (AC9); n 3 with
  Ac 3 (AC36); limit 1.000.001 (AC31); `page` 101 with `take` 100, and `take` 501 (AC27); 51 ranges (AB6);
  eight cells, one level twice, a long text (AB9). The two range bounds through `PUT`: one
  `lot_min` twice answers 422 with a `details` path under `ranges`; a `lot_max` below its
  `lot_min` answers 422 with the path of that `lot_max`. After each, the draft, its matrix, its
  `version`, and the event rows are unchanged. Control: a `PUT` whose last range has
  `lot_max: null` answers 200 and stores the open range.
- T13.5 413 `PAYLOAD_TOO_LARGE` (AB9), one case per route: `POST` create, `PUT`, and `POST`
  publish, each with a body above 64 KiB that would also fail validation. The answer is 413, not
  422, so the limit runs first. Nothing stored.
- T13.6 404 `SAMPLING_STANDARD_NOT_FOUND` on the detail, the save, the publish, and the delete
  of an unknown slug. A path without a route under the base answers the generic `NOT_FOUND`.
- T13.7 Create: 201 for the first send and 200 with `replayed: true` for its replay.
- T13.8 Activity log: one row per accepted write, for the four writes. A refused write and a
  replay add none.
- T13.9 Request log (S03), through the real `app` with a spy on `logger.http` and `logger.warn`,
  as `apps/api/src/test/middleware/request.logger.credentials.test.ts:15-40`. For `POST` create,
  `PUT`, and `POST` publish: one accepted request and one refused request. The refused one is
  readable JSON that fails the schema, and it answers 422 `VALIDATION_ERROR`. So the logger has
  no validated body and must read the raw one
  (`apps/api/src/middleware/request.logger.ts:38-47`). Each request sends a small JSON body with
  an explicit `Content-Length`. Each case asserts three things:
  exactly one log entry exists for the path; its status is the answer status; it has no `body`.
- T13.10 Every success answer parses with its shared response schema. Control: a read of a
  draft whose four text fields are empty returns each of the four keys with the value `""`
  (`data.md` → Column decisions).
- T13.11 Largest page through the route (AC27), on the fixture of T11.20: `GET` without a
  filter and with `take=500` returns 200, `take` 500, and exactly 500 items. It is the positive
  control of the `take` 501 refusal of T13.4.

### T14 — Incoming read

- T14.1 Provisional and counted (AC13): received 152 gives 50, Ac 5, Re 6 with the provisional
  mark; counted 150 gives 32, Ac 3, Re 4 without it.
- T14.2 Ranges (AC14): counted 10.000 and counted 600.000.
- T14.3 Day change through the detail path (AC10, AC11). System clock 2026-12-09 23:59:59
  Asia/Jakarta (16:59:59 UTC): the plan uses version 1. System clock 2026-12-10 00:00:00
  Asia/Jakarta (2026-12-09 17:00:00 UTC): it uses version 2. With versions 2 and 3 of that
  date it uses version 3. With the fixture of T11.13 (version 1 starts 2026-12-10, version 2
  starts 2026-12-01) the plan of 2026-12-10 uses version 1.
- T14.4 Reasons on the read: `QTY_NOT_WHOLE` (AC21); `NO_ACTIVE_STANDARD` (AC22);
  `UNIT_NOT_PCS` with `unit` for `ML`, for `ROLL` without an active version, and for an empty
  unit (AC12, AC32); `QTY_ABOVE_LIMIT` for 1.000.000.000.000.
- T14.5 Bound (AB6, `api.md` → `lot_qty`): a counted lot of 999.999.999.999 gives `lot_qty` as
  that JSON whole number.
- T14.6 Unit source: with an empty `uom_snapshot` the unit is the RM unit name; with a snapshot
  the snapshot wins.
- T14.7 `plan_key`: present on each plan of a lot with HOLD; equal for two reads of an
  unchanged lot; different after another version becomes active.
- T14.8 Lot without HOLD: a lot counted as 0 has no plan field (AC32). A decided lot shows the
  stored plan and no `plan_key`. With two decisions it shows the plan of the latest one that is
  not corrected. A decision recorded without a plan has no plan field.
- T14.9 The list answer has no `sampling_plan` and no `plan_key`.
- T14.10 The detail answer parses with `ResponseQCIncomingSchema`.
- T14.11 No N+1 (N11). Both inputs take the same branches, and the large input repeats each
  of them. Small input: one item with an empty `uom_snapshot`; one `PCS` lot with HOLD quantity
  left; one decided lot with a stored plan; one decision correction; a version with one range.
  Large input: five items of five RMs, each with an empty `uom_snapshot`; ten lots; five `PCS`
  lots with HOLD quantity left, one of each RM; three decided lots with stored plans; one
  decision correction of the same kind; a version with 15 ranges. Before the comparison the
  test asserts the counts in each answer. Small: one computed plan (row 6 of `api.md`) and one
  stored plan in a decision history. Large: five computed plans and three stored plans. The
  statement count is equal, the answer build included. Each trace shows exactly one statement
  on each of `qc_sampling_standards`, `qc_sampling_ranges`, and `qc_sampling_cells`: the one
  read of `flow.md`. Each trace shows exactly one statement on `qc_decision_sampling_plans`, in
  the read of the decisions, and exactly one read of the RM units.
- T14.12 Route (`incoming.routes.test.ts`). Key refusal: 401 without a token; 403 without
  `qc:incoming:read`. Scope refusal, a separate case (AB4): an actor with the key and without
  the PO category grant gets 403 for a detail that has a plan. Positive control: a token that
  is not a system account, with the key and the grant, reads the same Incoming: 200 with the
  plan and its `plan_key`.

### T15 — decision write

- T15.1 Stored plan (AC19, AB13 key one): a decision of a lot of 10.000 under version 1 stores
  the plan row 315, Ac 21 with the cell values, the range, and `lot_qty`. The values come from
  the server calculation. After version 2 is active the detail still shows version 1.
- T15.2 Decision without a plan (AC21, AC22): the decision succeeds and no plan row exists.
- T15.3 Full inspection (AC31): the plan of 1.000.000 is stored with the cause `LIMIT`.
- T15.4 Bounds: a lot of 999.999.999.999 stores its plan with that `lot_qty`. A lot of
  1.000.000.000.000 is decided without a plan row.
- T15.5 Changed version (AC35, AB13 key two): the key of version 1 after version 2 is active
  answers 409 `SAMPLING_PLAN_CHANGED`. No decision, no stock posting, and no plan exist for any
  item of the request. The next request with the new key stores the plan of version 2.
- T15.6 Changed unit (AC37, AC38), three cases with an empty `uom_snapshot`: `PCS` to `ROLL`;
  `ROLL` to `ML`; an empty unit to `ROLL`. Each old key answers 409, and nothing is stored. The
  next request with the new key succeeds and stores no plan.
- T15.7 Invented key (AB13 key two): another lower-case digest answers 409; nothing stored.
- T15.8 One item of two has a stale key: 409, and nothing is stored for the other item either.
- T15.9 An item without the field skips the check; the decision stores the server plan (H06).
- T15.10 Replay: a resend of the same key returns the first result; one decision and one plan
  row exist (AC34 server side).
- T15.11 Plan check after the lot locks, held lock (N3), two cases. A test connection holds
  `FOR UPDATE` on the lot row. The decision passes the PO and the Incoming locks and waits for
  the lot (`pg_blocking_pids`). Meanwhile the plan source changes without a new lot or Incoming
  `version`. Case one: another session makes version 2 active. Case two: the RM unit name
  changes from `PCS` to `ROLL`, with an empty `uom_snapshot`. After the release the decision
  answers 409 `SAMPLING_PLAN_CHANGED`. No decision, no stock posting, no follow-up, and no plan
  exist; the lot and the Incoming keep their `version`. A plan computed before the lot locks
  would store the old plan.
- T15.12 Two equal sends, held lock (N3). A test connection holds the Incoming row lock. Send
  one takes the PO lock and waits for the Incoming row (`pg_blocking_pids` names the test
  connection). Send two then waits for the PO row (`pg_blocking_pids` names send one). After
  the release send one answers the first result. Send two answers the same stored result as a
  replay. One posting group, one decision, one stock posting set, and one plan row exist.
- T15.13 Key reuse (AB15): one key with another `sampling_plan_key` answers 409
  `IDEMPOTENCY_CONFLICT`. The same holds for a first send with the field and a resend without
  it, and for the reverse order.
- T15.14 Old retry (AB15, L464): the fixture stores the replay row of a decision as the present
  code writes it. Its hash is a literal recorded from the code at the fork SHA. A resend without
  the field answers 200 with that stored result.
- T15.15 Route, 422 with nothing stored (`incoming.routes.test.ts`, AC20, AB5, AB13 key three):
  an item with `sample_size`, `ac`, or `re`; a key of 63 characters; a key with a capital
  letter. Each asserts no decision, no stock posting, and no plan row.
- T15.16 Route auth. Each refusal compares before and after: the rows of `qc_decisions`, of
  `qc_decision_sampling_plans`, of the stock postings, and of the follow-ups, and the `version`
  of the lot and of the Incoming. All are equal. Key refusal: 401 without a token; 403 without
  `qc:incoming:decide`. Scope refusal, a separate case (AB4): an actor with the key and without
  the PO category grant gets 403, also when the item carries a valid key. Positive control: a
  token that is not a system account, with the key and the grant, sends the same body: 201 and
  one plan row.
- T15.17 No N+1 (N11). First send: an equal statement count for one lot and for five lots of
  five RMs with an empty `uom_snapshot`. The trace shows one read of the units of all locked
  lots and one read of `qc_sampling_standards`, the answer build included. Replay: the resend of
  the five-lot request sends an equal count as the resend of the one-lot request, and no write.
- T15.18 Tracking precondition (`incoming.sampling-decision.test.ts`, N2). Two equal fixtures
  of the coverage helpers: a `seedTrackingPo` PO with an arrival, a receipt, and one counted lot
  whose effective unit is `PCS`. Variant one, no active version: the decision goes through the
  service; one decision and no plan row exist; the whole `cleanupCoverage()` passes
  (`incoming.coverage.fixture.ts:37-48`). Variant two, an active version: the decision has a
  plan row. A direct `cleanupTracking()` fails on the plan foreign key and removes nothing. Then
  the whole `cleanupCoverage()` passes, and the PO, the Incoming, the receipt rows, and the plan
  are gone. After the file, `qc_sampling_standards` is empty. Then
  `bun run --cwd apps/api test src/test/purchase/tracking src/test/purchase/po` stays green.

### T19 — api-client

- T19.1 The exact call of each of the six service calls: path, method, body, and query. The
  delete sends `expected_version` and `idempotency_key` in the query.
- T19.2 The list query is paged with `staleTime` 30 s. Its default `take` is 25, and a `take`
  of the URL goes to the request. The draft probe asks `status=DRAFT&take=1`.
- T19.3 Each of the four write hooks on the FQ08 paths.
- T19.4 `postReplayCodes` of each write hook are exactly the six codes of `flow.md` →
  Idempotency. A resend answered with one of them is a confirmed failure.
- T19.5 A resend answered with the generic 404 `NOT_FOUND`, a 422 `VALIDATION_ERROR`, or a 429
  keeps the uncertain state, the key, and the payload (AB8). A 401 or a 403 is no confirmed
  failure either.
- T19.6 A resend keeps the key and the body (AC29). A resend of the delete keeps its path and
  its query (`expected_version`, `idempotency_key`). A new attempt after a confirmed outcome
  gets a new key.

### T38 — routes and loadable shells

- T38.1 List route guard and search (FQ04, FD04). The list route needs `qc:incoming:read`,
  three branches: it throws without the key; it passes with it; it does not throw before the
  user loads. `status`, `page`, and `take` parse with their defaults.
- T38.2 Version route guard (FQ04): the same three branches for the version route.
- T38.3 List shell: the title "Standar Sampling"; `TableSkeleton` while the list loads; the
  error state "Standar sampling tidak dapat dimuat" with "Coba lagi". A click sends exactly one
  more list read.
- T38.4 Version shell: a skeleton of the two sections; the error state "Standar sampling tidak
  dapat dimuat" with "Coba lagi", and a click sends exactly one more version read; the
  not-found state for an unknown slug; the back link "Standar Sampling" to the list route.

### T40 — Incoming detail, session scope (N16)

- T40.1 Keys (`incoming.queries.test.ts`): the detail key of a slug and a scope starts with the
  prefix of that slug. Two scopes of one slug are two cache entries. One invalidation with the
  prefix marks both stale.
- T40.2 Hook with the watcher running (`use.incoming.test.tsx`), four variants on one slug:
  another account; an act-as start; a changed grant list; a grant list that changes and then
  returns to its first value, after the read of that first value succeeded. The read of the
  new scope is held open. `useIncomingDetail` then returns no data and its loading state on
  the first render and on each later one. It never returns an old entry. In the fourth variant
  the held read is a new `GET`. This case proves the loading phase only. T14.12 and T24.22
  prove the result of the access check.
- T40.3 Loader and page hook (`use.incoming.test.tsx`, FQ07). The cache holds only a detail of
  another scope. The test runs the real loader of the route file, as
  `apps/web/src/test/forecast/forecast-route-loader.test.ts:24-28` runs one. Then
  `useIncomingDetail` mounts on the same client and the same store. Exactly one `GET` goes out.
  The cache holds its answer under the exact key of the slug and the active scope. The hook
  returns that answer, never the entry of the other scope.
- T40.4 Handover (`use.handover-lot-versions.test.tsx`): the real `useHandoverLotVersions` on a
  cache that holds only a detail of another scope, with lot version 1. The API answers
  version 2. Exactly one `GET` goes out. The result holds version 2, and the cache holds the
  answer under the key of the active scope.
- T40.5 Cleanup (`incoming-scope.test.ts`), one case each for a change of the account, of the
  act-as state, and of the grant list. The watcher cancels the running read of the old scope
  and removes its entry. The late answer of that read reaches no cache entry. The entry of the
  new scope and the list entries stay. After a sign-out no detail entry stays.
- T40.6 Guard (`incoming.queries.test.ts`, `incoming.service.test.ts`). A read whose key scope
  is not the current scope sends no request and rejects with an `ApiClientError` 401. An answer
  that arrives after a scope change rejects in the same way, and no cache entry holds its data.
  `incomingService.detail` passes its guard to `apiFetch` as `isCurrent` (exact call list).
  One more variant (`incoming-scope.test.ts`), with the real `apiFetch`, a stubbed `fetch`, and
  the auth bridge, once for an account session and once for an act-as session. A `GET` of
  scope A is held. The grants go from A to B and back to A. Then the held `GET` answers 401.
  The guard of that read is still false. The read rejects. No refresh request and no replay go
  out, and the active session stays, the act-as session included.

### T21 — version page, display mode

T21.1 and T21.2 moved to T38.2 and T38.4.

- T21.3 Info Umum (AC1): the eight fields; "Dibuat oleh" and "Diterbitkan oleh" with their
  times; empty "Kode Dokumen" and "Revisi" on the first draft.
- T21.4 Matriks AQL (AC1): 15 rows × 7 levels; the cell 3.201–10.000 × III reads
  "315 · 21 / 22" from the answer; the last range reads "dan seterusnya"; the default level
  header reads "III · Default".
- T21.5 Header (AC23, AC28): a draft with the manage key shows "Terbitkan" and "Hapus Draft". A
  reader sees no draft control. A published version shows no action for any actor (AC2). The
  title and the pills "Draft", "Terbit", and "Aktif" follow `status` and `is_active`.
- T21.6 Terbitkan, request: the button opens the confirm dialog "Terbitkan standar sampling?"
  with the effective date. "Batal" closes it and sends no request. "Terbitkan" sends one
  request with `expected_version` of the version on screen and an `idempotency_key`.
- T21.7 Terbitkan, success (AC26): the toast "Standar sampling versi 1 diterbitkan"; the page
  shows "Terbit" and "Aktif" and no draft control.
- T21.8 Terbitkan, refused: 422 `SAMPLING_STANDARD_INCOMPLETE` shows the `Alert` above "Info
  Umum" with the cause (AC26, AC7, AC8). 422 `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` shows its
  text of `ui.md` → States. 409 `STALE_VERSION` shows the stale `Alert` with "Muat Ulang". 409
  `SAMPLING_STANDARD_PUBLISHED` reloads the page as a published version (AC33).
- T21.9 Hapus Draft: the button opens the confirm dialog "Hapus draft standar sampling?".
  "Batal" closes it and sends no request. "Hapus" sends one `DELETE`; its query holds the key
  and `expected_version` of the version on screen: after a reload to `version` 5 it holds 5.
  Success shows the toast "Draft dihapus" and opens the list route (AC6). 409 `STALE_VERSION`
  keeps the draft.
- T21.10 Lost answer of publish and of delete (DS-M07, N15), through `SamplingStandardPage`.
  - The dialog shows the `Alert` and "Kirim Ulang". The resend sends the same method, path,
    key, and body. For the delete it sends the same query (`expected_version`,
    `idempotency_key`).
  - A resend answered with 422 `SAMPLING_STANDARD_INCOMPLETE` or
    `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` is a confirmed failure. A resend answered with the
    generic 404 or a 422 `VALIDATION_ERROR` keeps the uncertain state (AB8).
  - Delete, data changed: "Periksa Data" gets 404 for the version. The page shows the not-found
    state and still the `Alert` with "Kirim Ulang"; the key and the payload stay. The replay of
    the resend shows the toast "Draft dihapus" and opens the list route.
  - Publish, data changed: a load returns the version as published. The uncertain state, the
    key, and the payload stay. The replay of the resend shows the success toast.
  - Closed dialog: after a confirmed close the page shows the `Alert` with "Periksa Data" and
    "Kirim Ulang". "Kirim Ulang" there sends the same request once.
- T21.11 Opened by a create answer (AC29, N12): a published version shows without draft
  controls, with the `Alert` "Draft ini sudah diterbitkan di sesi lain." A deleted one shows the
  not-found state. A load that fails shows the `Alert` "Standar sampling tersimpan. Data terbaru
  gagal dimuat." with "Muat Ulang".
- T21.12 A confirmed publish whose refresh fails: the dialog is closed, the toast shows, and
  the page shows that same `Alert` with "Muat Ulang". No error toast shows for the refresh.
  "Muat Ulang" reads again; no second publish goes out.
- T21.13 Access block after a resend (N15), through `SamplingStandardPage`, for publish and for
  delete: the resend answers 403 and the session scope stays. The `Alert` stays and shows
  "Periksa Akses"; "Kirim Ulang" is gone. The slot keeps the key and the payload. A click on
  "Periksa Akses" sends one version read and no write request. One more variant, for publish:
  the resend answers 401 and the session scope changes, as the API client does for an act-as
  token (`apps/web/src/lib/api.ts:281-288`). Then the slot holds no key and no payload, and the
  `Alert` shows no "Kirim Ulang".

### T20 — list

- T20.1 moved to T38.1.
- T20.2 Sidebar: the entry "Standar Sampling" shows with `qc:incoming:read`, after "Penyerahan
  RM", and hides without the key.
- T20.3 Row (AC24): the bold version label link ("Versi 3", "Draft"), document code, revision,
  default level, AQL, effective date, status, "Aktif" from `is_active`, publisher, and time. The
  rows keep the order of the answer. The link opens the version route.
- T20.4 Pager (AC27): page 1 shows 25 rows, the draft first, then "Versi 25" to "Versi 2". The
  button "Halaman berikutnya" of the shared pager
  (`apps/web/src/components/ui/table/data-table-pagination.tsx:116`) asks `page` 2. Page 2 shows
  "Versi 1" as its only row. The list builds no pager of its own (plan change 2026-12-05, L495).
- T20.5 Status select (AC24, AC28), one case per option: "Semua status" sends no `status`,
  "Draft" sends `DRAFT`, and "Terbit" sends `PUBLISHED`. Each sets `page` back to 1. A reader
  sees the draft row.
- T20.6 "Buat Versi Baru" visibility: shown with the manage key while the draft probe returns
  no row (AC3); hidden while a draft exists (AC4); shown again after the draft is deleted (AC6);
  hidden for a reader (AC23).
- T20.7 Create: the call sends an `idempotency_key`; the answer opens the version route of its
  slug with the create marker (AC1, AC3, N12).
- T20.8 Create, lost answer (AC29, first clause; N15), through `SamplingStandardListPage`. The
  dialog shows the `Alert` and "Kirim Ulang"; the resend sends the same key; its replay opens
  the version route. Data changed: "Periksa Data" reads the list and the draft probe, and the
  probe now finds a draft. "Buat Versi Baru" hides, but the uncertain state, the key, and the
  payload stay. After a confirmed close the page shows the `Alert` with "Periksa Data" and
  "Kirim Ulang". A click on "Periksa Data" there sends one list read and one probe read; the
  uncertain state and the key stay. "Kirim Ulang" then sends the same key once.
- T20.9 Create, refused: a first send answered 409 `SAMPLING_STANDARD_DRAFT_EXISTS` shows the
  failure and reloads the list. A resend answered with that code is a confirmed failure. A
  resend answered with the generic 404 or a 422 `VALIDATION_ERROR` keeps the uncertain state
  (AB8).
- T20.10 Empty states: "Belum ada standar sampling", with the create action for the manage key
  only; "Standar sampling tidak ditemukan" with "Ubah filter." for a filter without a match.
- T20.11 moved to T38.3.
- T20.12 Access block after a resend (N15), through `SamplingStandardListPage`: the resend of
  the create answers 403 and the session scope stays. The `Alert` stays and shows "Periksa
  Akses"; "Kirim Ulang" is gone. The slot keeps the key and the payload. A click on "Periksa
  Akses" sends one list read and one probe read, and no `POST`.
- T20.13 Page size (AC27): the size select offers 10, 25, 50, 100, 250, and 500
  (`apps/web/src/components/ui/table/data-table-pagination.tsx:30`). The case starts on `page`
  2 with `take` 25 and a list that has a second page. A choice of 500 puts `page=1` and
  `take=500` in the URL and in the request.

### T22 — draft edit form

- T22.1 Range helpers (AC30): the last row removed gives 2–8 and 9 "dan seterusnya". The first
  row removed gives 2–15 and 16 "dan seterusnya". A middle row removed, from 2–8, 9–15, and 16
  "dan seterusnya": the result is 2–8 and 9 "dan seterusnya". The row below starts where the
  removed row started (`ui.md` → Keluarkan Rentang).
- T22.2 "Pecah Rentang": the row keeps its cells and gets an empty "Sampai"; the new row takes
  the old "Sampai" and a copy of the cells. "Dari" of each row is the "Sampai" above plus 1.
- T22.3 Converter: the form values give the request DTO of the shared schema; numbers are
  numbers; the form schema extends the base of T6.12 (FF02).
- T22.4 Edit mode: "Ubah" opens it without a new history entry. A draft opened by a create
  answer starts in edit mode (N12). Edit mode hides the three header actions.
- T22.5 Info Umum inputs: the eight inputs; "Level Inspeksi" lists the seven levels; "Tanggal
  Berlaku" has today as its minimum; the hint under "Catatan" has its text of `ui.md`.
- T22.6 Matrix inputs: "Dari" is an input on the first row only; each cell has "n" and "Ac",
  and "Re" previews Ac plus 1.
- T22.7 Row menu, by interaction (AC30): "Keluarkan Rentang" on the last row, on the first row,
  and on a middle row gives the ranges of T22.1 on the screen; the item is hidden on the only row; "Batal"
  restores the removed row. "Pecah Rentang" on a row gives the two rows of T22.2 on the screen:
  the row with an empty "Sampai" input, and a new row with the old "Sampai" and equal cells.
- T22.8 Simpan (AC5): the exact `PUT` body with the whole draft, `expected_version`, and the
  key. After success the page is in display mode, the toast reads "Perubahan disimpan", and the
  cell 281–500 × III reads "50 · 5 / 6".
- T22.9 Client validation, zero requests: n 0 and Ac −1 mark the cell (AC9); n 3 with Ac 3 shows
  "Ac harus lebih kecil dari n" (AC36); limit 1.000.001 marks the field (AC31).
- T22.10 Server errors: a 422 maps to its field or cell. 409 `STALE_VERSION` shows the stale
  `Alert` and keeps the typed values. 409 `SAMPLING_STANDARD_PUBLISHED` reloads the page as a
  published version with its `Alert`, and nothing is saved (AC33). 413 shows a page `Alert`.
- T22.11 Lost answer of "Simpan" (N15): read-only fields, the `Alert` above "Info Umum", and
  the footer primary "Kirim Ulang" with the same key and body. Data changed: a click on "Periksa
  Data" sends one version read, and it returns the version as published. The page stays in edit
  mode with the typed values, the key, and the payload. A replay of the resend ends in success. A resend answered 409
  `SAMPLING_STANDARD_PUBLISHED` is a confirmed failure: the page then shows the published
  version with its `Alert` (T22.10).
- T22.12 Resend of "Simpan": a listed code is a confirmed failure; the generic 404 and a 422
  `VALIDATION_ERROR` keep the uncertain state (AB8).
- T22.13 Unsaved changes: "Batal" on a changed form asks "Buang perubahan?"; in-app navigation
  asks "Tinggalkan halaman tanpa menyimpan?"; an unchanged form asks nothing.
- T22.14 A confirmed save whose refresh fails: the page is in display mode at once, before
  "Muat Ulang". The success toast shows, and no error toast for the refresh. The page shows the
  `Alert` with "Muat Ulang". "Muat Ulang" reads again; no second `PUT` goes out.
- T22.15 AC26 as one flow on the page, with a hook module that keeps the draft. The draft of
  AC1 has an empty "Kode Dokumen" and "Revisi". "Terbitkan" answers 422
  `SAMPLING_STANDARD_INCOMPLETE`, and the `Alert` shows. "Ubah": the operator enters
  IK.QC.01.01, Rev 00, Level III, limit 3, and today. "Simpan" sends these values in its `PUT`.
  "Terbitkan" then succeeds on the same day: the toast "Standar sampling versi 1 diterbitkan"
  and the pills "Terbit" and "Aktif".
- T22.16 Access block after a resend of "Simpan" (N15): the resend answers 403 and the session
  scope stays. The page keeps edit mode with read-only fields. The `Alert` shows "Periksa
  Akses"; "Kirim Ulang" is gone. The slot keeps the key and the payload. A click on "Periksa
  Akses" sends one version read and no `PUT`.

### T23 — Incoming plan cell, steps, and history

- T23.1 Plan cell, table test of the rendered text. Rows: "50 pcs · Ac 5 / Re 6" with
  "Sementara" (AC13); "32 pcs · Ac 3 / Re 4" (AC13, AC25); "315 pcs · Ac 21 / Re 22" (AC14);
  "1 pcs (100%) · Ac 0 / Re 1" (AC15); "3 pcs (100%) · Ac 0 / Re 1" and "3 pcs · Ac 0 / Re 1"
  (AC16); "18 pcs (100%) · Ac 1 / Re 2" (AC17); "1.000.000 pcs (100%) · Ac 21 / Re 22" (AC31);
  "2 pcs (100%) · Ac 1 / Re 2" (AC36).
- T23.2 Version of the plan (AC10, AC11): the steps show the version label of the plan that the
  answer holds ("Versi 1", "Versi 2", "Versi 3"). The page derives no version.
- T23.3 No plan, table test: "Tidak berlaku" with "Satuan ML" (AC12), "Satuan ROLL" (AC25,
  AC32), "Satuan kosong" (AC32), "Qty lot PCS bukan bilangan bulat" (AC21), "Qty lot di luar
  batas hitung", and "Standar sampling belum berlaku" (AC22).
- T23.4 Lot without HOLD (AC19, AC32): the stored plan reads "315 pcs · Ac 21 / Re 22" with
  "Versi 1"; a lot without a plan field reads "—".
- T23.5 "Langkah Hitung" (AC18): the lot quantity 10.000 with "Hasil hitung"; the version label
  with document code and revision; Level III; the range 3.201–10.000; the cell values; the
  result; the sentence "Terima bila cacat paling banyak 21. Tolak bila cacat 22 atau lebih." A
  provisional plan reads "Terima fisik, sementara". "Lihat Standar" opens the version route of
  the plan. Two more rows of the popover: the lot of 600.000 shows the range from 500.001 with
  "dan seterusnya", as the matrix shows an empty `lot_max` (AC14). The lot of 1 shows the first
  range 2–8 (AC15).
- T23.6 Full inspection in the steps: the lot of AC17 shows only "Inspeksi penuh: lot tidak
  lebih besar dari n sel." The lots of AC36 show only "Inspeksi penuh: lot tidak melebihi batas
  inspeksi penuh." and "Ac dibatasi di bawah jumlah sampel." The lot of AC17 has no Ac note.
- T23.7 Riwayat tab (AC19): a decision with a stored plan adds "· Sampel 315 pcs · Ac 21 / Re 22
  · Versi 1"; a decision without one adds nothing.
- T23.8 Calls (FQ07, FD06): a detail of five lots, with the steps opened, sends one detail read
  and no other request. Read permission on the page, two cases: a reader with the read keys and
  without the manage key sees the plan cells and the steps; when the detail read answers 403,
  the page shows no lot, no plan cell, and no steps.

### T24 — decision dialog

Logic tests:

- T24.1 `buildDecisionItems`: each decided item gets `sampling_plan_key` from its confirmed
  plan; the exact decision body of the service call.
- T24.2 Decide hook on the FQ08 paths. `SAMPLING_PLAN_CHANGED` is a post-replay code. A resend
  answered with a 422 `VALIDATION_ERROR`, the generic 404, or a 429 keeps the uncertain state,
  the key, and the payload (AB8).
- T24.3 The key stays after a close and a new open while the outcome is uncertain. An identity
  change before a resend sends no request.

Dialog tests (`incoming-decision-dialog.test.tsx`):

- T24.4 Line per lot: "HOLD 150 Pcs · Sampel 32 pcs · Ac 3 / Re 4"; without a plan "Rencana
  sampling tidak berlaku: Satuan ROLL", and each other reason of T23.3.
- T24.5 409 (AC35): the lines keep 315 pcs; the `Alert` shows; "Simpan" sends no request and
  moves the focus to the `Alert`.
- T24.6 "Tampilkan Rencana Terbaru" (AC35): the line reads "200 pcs · Ac 14 / Re 15" with
  "Rencana berubah"; the typed quantities stay. The next submit is a new key with the plan key
  of version 2.
- T24.7 Background reload before the submit (AC35): the lines keep 315 pcs; the same `Alert`
  shows; "Simpan" sends no request.
- T24.8 Unit change (AC37): after the action the line reads "Rencana sampling tidak berlaku:
  Satuan ROLL"; the next body holds the key of that state.
- T24.9 Unit change (AC38), one case per variant: "Satuan ROLL" becomes "Satuan ML"; "Satuan
  kosong" becomes "Satuan ROLL". In each, the first "Simpan" answers 409. After the action the
  line shows the new unit. The next "Simpan" sends exactly one request. Its body is the
  expected literal: a new `idempotency_key`, the same quantities, and the `sampling_plan_key`
  of the new state.
- T24.10 Lot without HOLD after a reload (AC39): both lots stay with the `Alert`; "Simpan" sends
  no request. After the action lot A alone shows, with its typed quantities. The next body holds
  A only, with those quantities and its key.
- T24.11 Not counted (AC40, case 1): the dialog shows lot A only. A reload with B still not
  counted shows no `Alert`. "Simpan" sends the decision of A only.
- T24.12 Counted meanwhile (AC40, case 2): after the reload the `Alert` shows, "Simpan" sends no
  request, and A keeps its check and its typed quantities. After the action A keeps both, and B
  shows without a check.
- T24.13 Reversed count of a shown lot: the `Alert` shows; after the action the lot leaves.
- T24.14 Lost answer (AC34): the dialog is read-only with the DS-M07 `Alert` and "Kirim Ulang".
  A close asks "Tutup tanpa memastikan status?". A new open shows the same attempt. "Kirim
  Ulang" sends the first payload and key once, and its replay ends in success. A resend
  answered 403, with the session scope unchanged, shows "Periksa Akses" and no "Kirim Ulang". A
  click on "Periksa Akses" sends one detail read and no decision request.
- T24.15 422 on the hidden field at a first send: the `Alert` "Keputusan tidak dapat disimpan.
  Muat ulang halaman, lalu coba lagi."
- T24.24 Partial decision by another user (FS10, L496): lot A shows HOLD 150. A reload gives lot
  A with HOLD 100, a higher lot `version`, and the same `plan_key`. The dialog keeps "HOLD 150"
  and shows the same `Alert`; "Simpan" sends no request. After the action the line shows HOLD
  100, and lot A keeps its check and its typed REJECT quantity. The next body holds the lot
  `version` of that reload. Second clause: a reload that changes only the lot `version` shows
  the `Alert` too. Control: a reload that changes only the Incoming `version` shows no `Alert`;
  "Simpan" sends the shown lot `version` and the new Incoming `version` (plan change
  2026-12-05).
Page tests (`incoming-detail-decision.test.tsx`, N10):

- T24.16 409 whose reload fails, through `IncomingDetailPage`. The decision answers 409
  `SAMPLING_PLAN_CHANGED`, the dialog acknowledges it, and the slot is empty. The reload then
  fails with a temporary error. The dialog stays open with its lines: the `Alert` keeps its
  text, its action reads "Muat Ulang", and "Simpan" sends nothing. After a good reload the
  action reads "Tampilkan Rencana Terbaru".
- T24.17 Whole HOLD, lost answer, good reload: the decision of 150 of 150 loses its answer. The
  operator closes the dialog. The reload shows no decidable lot. The "Keputusan Kualitas" entry
  still shows; a new open shows the attempt; "Kirim Ulang" sends the first payload and key.
- T24.18 The same with a temporary failed reload, for the same account and Incoming: the page
  keeps the last loaded detail and shows the load error with "Coba lagi". The entry shows; a new
  open shows the attempt; "Kirim Ulang" sends the first payload and key. Without a recovery
  part, a failed reload shows `QCError` as today.
- T24.19 A confirmed decision whose refresh fails, also for the whole HOLD. The dialog is
  closed. The success toast shows, and no error toast for the refresh. The page keeps the
  detail and shows the `Alert` "Keputusan tersimpan. Data terbaru gagal dimuat." with "Muat
  Ulang". "Muat Ulang" reads again; after a good read the `Alert` leaves and the new detail
  shows. The whole case sends exactly one decision request.
- T24.20 Permission (FQ04): the entry hides without `qc:incoming:decide`, and without the read
  key of the PO category; it shows with both.
- T24.21 Terminal reload on a page that holds an uncertain attempt, one case each for a 403
  and a 404, with the session scope unchanged (N10, FS01). The detail, the lots, the plan lines, the entry, and the open dialog
  leave the screen. No value of the payload is in the document. The page shows the notice with
  "Periksa Akses" and no "Kirim Ulang". No decision request goes out. The same holds for the
  plan-changed mark and the saved-refresh mark: a 403 reload removes the dialog, the `Alert`,
  and the detail. A 401 that ends the act-as session is T24.23. T24.22 has the scope changes
  on a page that stays mounted.
- T24.22 Scope change on a page that holds an uncertain attempt and stays mounted (N10, N16),
  one case each on the same slug: another account; an act-as start; a changed grant list; a
  grant list that changes and then returns to its first value. The read of the new scope is
  held open. From the change until that read answers, after each render, the document holds no
  lot, no plan line, no dialog, and no payload value of the old scope. The slot is empty, and
  no decision request goes out. Then the held read answers: a 200 shows the new detail; a 403
  shows the access state.
- T24.23 Act-as end by a reload (N10, N16). The page holds an uncertain attempt in an act-as
  session, and the reload answers 401. The test uses the real `apiFetch` with a stubbed `fetch`
  and the auth bridge, so the 401 itself ends the act-as session
  (`apps/web/src/lib/api.ts:281-288`). The test keeps the page mounted after the 401: its
  harness does not unmount the page on the navigation. It observes the page at least once
  after the scope change. In each observation the document holds no lot, no plan line, no
  dialog, and no payload value of the old scope. The slot is empty, and no decision request
  goes out. The case asserts no result of a later read: the app shell leaves the page. `apps/web/src/test/auth/act-as-session.test.ts:340` proves the
  navigation to `/user` and stays green.

### T27 and T28 — records

- T27.1 Full seed on a scratch migrated database:
  `env DATABASE_URL=<scratch url> SEED_TARGET_DB=<scratch name> bun run --cwd apps/api seed`.
  One SQL read then shows one published standard: version 1, IK.QC.01.01, Rev 00, Level III,
  limit 3, effective 2026-07-13, 15 ranges, 105 cells. A second full run leaves the id and the
  `version` of that row equal.
- T28.1 Postman: `GET /api/app/qc/incoming/:slug` has a response example with `sampling_plan`
  in both states and on a decision. `POST /api/app/qc/incoming/:slug/decisions` has
  `sampling_plan_key` in its body example, a 201 example, a replay 200 example, and a 409
  `SAMPLING_PLAN_CHANGED` example. In the 201 and the 200 example the decided lot and its
  decision show the stored plan without a `plan_key`. `postman:validate` checks JSON syntax
  only (`apps/api/scripts/sync-postman.ts:22-33`). So a probe under `/tmp/qc-sampling-standard/`
  reads the three success examples and exits 1 on a failure. It parses `data` of each envelope
  with `ResponseQCIncomingSchema`. It asserts status 201 with `replayed: false` and status 200
  with `replayed: true`. In both it asserts that the decided lot and its decision hold
  `sampling_plan` and no `plan_key`.

## Coverage

AC coverage (L007, L217, L268). Each clause has its own case. A screen AC has a UI case of its
rendered value.

| AC | Cases | AC | Cases |
|---|---|---|---|
| AC1 | T10.5, T11.1, T21.3, T21.4, T20.7 | AC21 | T10.6 G13, T14.4, T15.2, T23.3 |
| AC2 | T9.3, T11.9, T21.5 | AC22 | T10.6 G14, T14.4, T15.2, T23.3 |
| AC3 | T11.2, T20.6, T20.7 | AC23 | T13.2, T20.6, T21.5 |
| AC4 | T9.2, T11.6, T20.6 | AC24 | T11.4, T20.3 |
| AC5 | T11.8, T22.8 | AC25 | T10.3, T10.6 G10 and G11, T23.1, T23.3 |
| AC6 | T11.11, T21.9, T20.6 | AC26 | T12.1, T12.3, T21.7, T21.8, T22.15 |
| AC7 | T9.6, T12.1, T21.8 | AC27 | T6.8, T11.4, T11.20, T13.4, T13.11, T20.4, T20.13 |
| AC8 | T9.6, T12.1, T21.8 | AC28 | T13.3, T20.5, T21.5 |
| AC9 | T6.4, T13.4, T22.9 | AC29 | T11.17, T12.12, T13.7, T19.6, T20.8, T21.11 |
| AC10 | T11.13, T14.3, T23.2 | AC30 | T22.1, T22.7 |
| AC11 | T11.13, T14.3, T23.2 | AC31 | T6.6, T10.6 G12, T13.4, T15.3, T22.9, T23.1 |
| AC12 | T10.6 G1, T14.4, T23.3 | AC32 | T10.4, T10.6 G15 and G16, T14.4, T14.8, T23.3, T23.4 |
| AC13 | T10.6 G2 and G3, T14.1, T23.1 | AC33 | T12.5, T21.8, T22.10 |
| AC14 | T10.6 G4 and G5, T14.2, T23.1, T23.5 | AC34 | T15.10, T15.12, T24.3, T24.14, T24.17–T24.19, T24.21, T24.22 |
| AC15 | T10.6 G6, T23.1, T23.5 | AC35 | T15.5, T15.11, T24.5, T24.6, T24.7, T24.16 |
| AC16 | T10.6 G7 and G8, T23.1 | AC36 | T6.4, T10.6 G17 and G18, T13.4, T22.9, T23.1, T23.6 |
| AC17 | T10.6 G9, T23.1, T23.6 | AC37 | T15.6, T24.8 |
| AC18 | T10.6 G4, T23.5 | AC38 | T10.2, T15.6, T24.9 |
| AC19 | T15.1, T14.8, T23.4, T23.7 | AC39 | T24.10 |
| AC20 | T6.10, T15.15 | AC40 | T24.11, T24.12 |

BR coverage: BR1 T6.1–T6.7, T11.8 · BR2 T9.3, T9.4, T11.9, T12.5 · BR3 T9.2, T11.2, T11.6,
T11.7 · BR4 T11.8, T11.11 · BR5 T6.4, T9.6–T9.8, T12.1 · BR6 T11.13, T14.3 · BR7 T10.3 · BR8
T10.6 G2 and G3, T14.1 · BR9 T10.6 G4–G6 · BR10 T10.6 G6–G9, G12, G17, G18 · BR11 T23.5, T23.6 ·
BR12 T6.11, T9.12, T15.1, T15.5–T15.8, T15.11 · BR13 T10.4, T14.4, T15.2 · BR14 T13.2, T13.3, T20.6,
T21.5 · BR15 T10.5, T11.1–T11.3, T37.1–T37.7, T27.1 · BR16 T11.4, T20.4.

AB coverage (T11): AB1 T9.3, T9.4, T11.9 · AB2 T12.6, T12.7 · AB3 T11.7 · AB4 T14.12, T15.16,
T23.8, T24.21, T24.22 (T40.2 adds the loading phase at a scope change) ·
AB5 T6.10, T15.15, T15.1 · AB6 T6.1, T13.4, T10.4, T14.4 · AB7 T11.10 · AB8 T11.16–T11.18,
T12.9–T12.11, T19.4, T19.5, T20.8, T20.9, T21.10, T22.11, T22.12, T24.2 · AB9 T6.2, T6.7, T13.4, T13.5 · AB10
T9.1, T9.6, T9.18–T9.24 · AB11 T11.15 · AB12 T9.11, T9.12 · AB13 T15.1, T15.5, T15.7, T15.15 ·
AB14 T9.13, T11.19 · AB15 T15.13, T15.14.

Integrity classes: idempotency replay and conflict T11.16–T11.18, T12.9–T12.12, T15.10,
T15.13, T15.14. Races: two creates T11.7; create and seed T37.6, T37.7; two seeds T37.5; save
and publish T12.7; delete and save T11.15; matrix and publish T9.18–T9.21; create and publish
T11.14; the held-lock decision T15.11, T15.12. No N+1: T11.5, T14.11, T15.17, T23.8; the gap
"T09 helper missing" is recorded in T16 (N11).

UI coverage (L230). Each `Elements` row of `ui.md` and each permission matrix line has its
cases. T24 ends with a check of each row against the components.

| `ui.md` row | Cases |
|---|---|
| List: Table row | T20.3, T20.10, T38.3 |
| List: Status select | T20.5 (each of the three options) |
| List: Pager | T20.4, T20.13 |
| List: Buat Versi Baru | T20.6–T20.9, T20.12 |
| Version: Load | T19.1, T38.2, T38.4, T21.3–T21.5 |
| Version: Info Umum | T21.3 |
| Version: Matriks AQL (display) | T21.4 |
| Version: Ubah | T22.4, T21.5 |
| Version: Info Umum (edit) | T22.5 |
| Version: Matriks AQL (edit) | T22.6, T22.9 |
| Version: Aksi baris → Pecah Rentang | T22.2, T22.7 (interaction) |
| Version: Aksi baris → Keluarkan Rentang | T22.1, T22.7 |
| Version: Simpan | T22.8–T22.12, T22.14–T22.16 |
| Version: Batal | T22.13 |
| Version: Terbitkan | T21.6–T21.8, T21.10, T21.12, T21.13, T22.15 |
| Version: Hapus Draft | T21.9 (confirm, cancel, shown version), T21.10, T21.13 |
| Incoming: Rencana Sampling cell, lot with HOLD | T23.1, T23.2 |
| Incoming: Rencana Sampling cell, no plan | T23.3 |
| Incoming: Rencana Sampling cell, lot without HOLD | T23.4 |
| Incoming: Langkah Hitung | T23.5, T23.6 |
| Incoming: Keputusan Kualitas dialog, recovery on the page | T24.16–T24.19, T24.21–T24.23 |
| Incoming: Keputusan Kualitas dialog, line per lot | T24.1, T24.4, T24.14 |
| Incoming: Tampilkan Rencana Terbaru | T24.5–T24.13, T24.16 |
| Incoming: Riwayat tab, decision line | T23.7 |
| Matrix: see the menu, the list, and a version | T38.1, T20.2, T38.2 |
| Matrix: see the draft, read-only | T13.3, T20.5, T21.5 |
| Matrix: see the plan of a lot | T14.12, T23.8 (read allowed and read refused), T24.22; T40.2 for the loading phase at a scope change |
| Matrix: create a draft | T13.2, T20.6 |
| Matrix: edit a draft | T13.2, T21.5, T22.4 |
| Matrix: publish a draft | T13.2, T21.5 |
| Matrix: delete a draft | T13.2, T21.5 |
| Matrix: decide a lot | T15.16, T24.20 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder (Kujangga); executor `claude:opus` | `feature/qc-aql-engine-arc-<n>` (Commit attribution) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts`, `apps/api/src/test/setup.ts` (T7 only, after the lock). `ARC` keeps these after the lock | `apps/web/`, every other path under `apps/api/src/` |
| be | `BE` holder (Kujangga); executor `claude:opus` | `feature/qc-aql-engine-be` | `apps/api/src/modules/application/qc/sampling-standard/`, `apps/api/src/modules/application/qc/internal/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/qc/qc.route.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-sampling-standard.migration.test.ts`, the `be` table of the plan's ledger (N14), `apps/api/src/test/golden/sampling-plan.json`, `apps/api/src/test/golden/sampling-plan.golden.test.ts`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/app.ts` (the `OMIT_BODY` row only), `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `apps/api/src/modules/application/app.routes.ts` (no change needed: `/qc` is mounted) |
| fe | `FE` holder (Kujangga); executor `codex:gpt-6.2-astra` | `feature/qc-aql-engine-fe` | `apps/web/src/features/qc/sampling-standard/`, `apps/web/src/features/qc/incoming/`, `apps/web/src/app/(application)/qc/incoming/$slug/index.tsx` and `apps/web/src/features/qc/handover/use.handover.ts` (T40 only), `apps/web/src/features/qc/components/qc-labels.ts`, `apps/web/src/app/(application)/qc/sampling-standard/`, `apps/web/src/test/qc/`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`; frontend wiring (§6.3): `apps/web/src/router.tsx` (T40 only: the line that starts the watcher), `apps/web/src/routeTree.gen.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md`, the `fe` table of the plan's ledger (N14) | `apps/api/`, `packages/`, `apps/web/src/hooks/`, `apps/web/src/lib/` |
| docs | plan owner (`ARC`; the orchestrator session) | `feature/qc-aql-engine-arc-<n>`: T34 and the T8 record before the tracks start; T39 at the first track hand-off; T35 at the last one; T28 after it | `docs/modules/qc/sampling-standard/`, `docs/modules/README.md`, `docs/product-context.md`, the Postman collection, the main table of the plan's ledger | `apps/*/src/`, `packages/`, the `be` and `fe` ledger tables |
| qa | `QA` holder (Mikael) | `feature/qc-aql-engine`, after the records commit | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md`, its review records in `docs/reviews/`, the main table of the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Single-writer files (flow §6.3) in this plan: `schema.prisma`, `migrations/`, `enums.ts`,
`permissions.ts`, and `apps/api/src/test/setup.ts` → contract. `apps/api/src/app.ts` (one
`OMIT_BODY` row, T13) → be. `router.tsx` (one line, T40), `routeTree.gen.ts`,
`sidebar.config.ts`, and `permission-scopes.ts` → fe. `docs/prd/README.md` is in no track row and in no worker spec
(`docs/prd/README.md:13-17`). The `ARC` holder's session writes it by hand in five commits:
T34, T6, T39, T35, and T28 (N13). The same session writes `Execution Context` of this plan (T34,
T8): it is plan metadata with one writer (N14). No two tracks list the same path. The ledger has one
table per writer group (N14).

## Execution Context

- Execution mode: `1` (Full execution; start bundle, user 2026-12-04)
- Start bundle: approved by the user on 2026-12-04. The bundle asked six questions; the answer was "ya lanjutkan". The orchestrator reads it as a yes to each question with its recommended value. Module docs and plan: approved. Executors: unchanged. `ARC` commit path: the four ARC PRs. Golden table T10.6: approved. `ASSUMPTION` rows: accepted as written. Each push, PR, merge, and `prisma migrate` still needs its own go-ahead. The user confirmed this reading on 2026-12-04
- Transport: `orca`
- Orchestrator: `claude:fable` (the session of Kujangga)
- Doc author: `claude:fable` (the orchestrator session)
- Doc reviewer: `codex:gpt-6.2-sol`, effort high
- Main executor (contract): `claude:opus`
- Parallel executors: `be = claude:opus; fe = codex:gpt-6.2-astra (effort high)`. The Codex bypass flag is allowed only after probe O3, and only in an `fe` worktree without `apps/api/.env` (user 2026-12-04)
- Per-position fields (team mode): `SA executor = claude:fable; Contract executor = claude:opus; be run shape = orca worker, one large task per launch (L215); fe run shape = orca worker; Code reviewer (branch) = PENDING (QA holder; the builders propose agy:gemini-4-neon-high); QA final reviewer = PENDING (QA holder)`
- Code reviewer (track): `be = codex:gpt-6.2-sol (effort medium); fe = claude:opus`
- Review cap: 5; fallback reviewer `agy:gemini`. PLAN stage: the user allowed round 6, and then round 7, with the same reviewer after the cap (2026-12-04)
- Finish: stop before push
- GitHub tracking: no
- Plan change 2026-12-06 (user Mikael, after the QA pre-review of PR #753): the `ARC`, `BE`, and `FE` tasks T41–T44 run in the session of Mikael, who holds every position on `origin/staging` (`bun run team:whoami`). Run shape: inline, `claude:opus`. Code reviewer: `codex:gpt-6-luna` (effort medium). Seed: event rows plus the opt-in flag. Finding 7 (`PCS` by unit text): a note for S4 only, no migration; the PO and QC path holds no unit id (`purchase/po/po.service.ts:1398`), and a unit slug changes with its name (`master/unit/unit.service.ts:136`). PR #710 closed: its commits are on this branch. Kujangga keeps the authorship of T1–T29. The QA holder also builds T41–T44, so the CODE review of T45 is the independent check of that delta
- Team mode: `team` (`docs/team.md` at `origin/staging` `8fbfa9104`)
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Mikael`
- QA report: `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` (black box AC1–AC40, white box BR1–BR16)
- Contract SHA (T6, the contract lock commit): `a0939b3c3`
- Fork SHA (the track worktrees start here): `a0b848780`. Plan change 2026-12-05: the second PR base merge put a newer migration on the PR base. The migration folder of T6 is now `20261205063921_qc_sampling_standard`, and its rename commit is the fork SHA. It holds the contract lock, the test reset, and the PR base `8fbfa9104`
- Test reset SHA (T7): `f9c8f45b0`. It is an ancestor of the fork SHA, so the fast-forward of N13 changes nothing
- ARC PR 1 to ARC PR 4 (number, merge SHA): `PENDING`. Deferred to the end of the local build (user, 2026-12-05; Commit attribution → Plan change)
- Golden fixture approval (T10.6; name, date, table commit): the user (Kujangga), 2026-12-04, the table of `1359945ae` (G1–G18)
- Base commit: `4199180f1` (`origin/staging` when the plan was written). PR base merged on 2026-12-04, before the contract lock: `origin/staging` `a997d53ae`, merge commit `13f5a516d` (L470). The lessons of this branch moved to L430–L461 first (`c803589e2`). Second PR base merge on 2026-12-05, after the contract lock: `origin/staging` `8fbfa9104`, merge commit `f94750901` (L470). The lessons moved to L437–L475 first (`8782d6d7d`)
- Environment per track (orchestrator O3, 2026-12-04). Development databases: container `erp-local-pg18`, 127.0.0.1:55441, PostgreSQL 18.6. Test databases: the host server, 127.0.0.1:5432, PostgreSQL 17.12. The parallel runner refuses every other port (`apps/api/scripts/test-parallel.ts:122-124`). A migration test accepts this local form or the CI target on 55439 (`isMigrationTestDatabaseUrl`, `apps/api/src/test/test-environment.ts:122-127`; L489). Development Redis: 127.0.0.1:56390. Test Redis: container `erp-test-redis`, 127.0.0.1:6380, no persistence; parallel worker K uses index K (1 to 4), so only one runner uses `bun run --cwd apps/api test` at a time
  - `contract` (feature worktree, also the orchestrator probes T6.14 and T7.1): development `flamboyan_qcs_contract`, `REDIS_DB` 6; test `flamboyan_qcs_contract_test` on 5432, `REDIS_DB` 10; API port 3110. Command scope: T6 `test:migration`, T6.14, T7.1, and the T7 tests
  - `be`: development `flamboyan_qcs_be`, `REDIS_DB` 7; test `flamboyan_qcs_be_test` on 5432, `REDIS_DB` 11; API port 3120. Command scope: the tests of T9 to T17 and `test:migration` of T9
  - Parallel suite (T36): it needs a `_test` database on 5432 and makes the clones `<name>_w1` to `<name>_w4`. The `QA` holder's session reuses the `be` slot after that track settles (`orchestrator` O3 step 2)
  - `fe`: no database and no Redis index (Vitest only). Vite port 3121 for a `visual:` check, only after the user says yes (N9). The `fe` worktree gets no `apps/api/.env`
  - Each index had `dbsize` 0 before use (L105). The host has no `redis-cli`: a Redis check runs through `docker exec` or a `bun -e` socket

## GitHub

Not used: `GitHub tracking: no`.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. Three tables (N14): the main table, then
one table per track. A track branch adds rows only to its own table.

### Main (SA, ARC, QA, reviews)

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:fable | `c8426156c` → `16e92a863` | `feature-design` step 6 part A | pass | README `## Ready` → SA hand-off (2026-12-04): every user answer is in the README or `ui.md`; each assumption is an `ASSUMPTION` row; each AC is a testable case; `ui.md` has the Screen flow, the Screen design decisions before the `Elements` tables, and no empty permission cell |
| review-DESIGN | r1 | codex:gpt-6.2-sol (high) | `066b4b9f3` | Orca worker `ctx_e05ce8589491`, detached review worktree | REVISE; 5 high, 13 medium, 5 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md`; 23 accepted, fixed in `44ca2b769`; lessons L455–L459 |
| review-DESIGN | r2 | codex:gpt-6.2-sol (high) | `44ca2b769` | Orca worker `ctx_8b436590e714`, detached review worktree | REVISE; 3 high, 7 medium, 4 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md`; 14 accepted, fixed in `4f13ab235`; F4 changed BR12 after the user's answer (L022); lessons L460–L466, L455 extended |
| review-DESIGN | r3 | codex:gpt-6.2-sol (high) | `4f13ab235` | Orca worker `ctx_64976f139b46`, detached review worktree | REVISE; 1 high, 5 medium, 6 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r3.md`; 12 accepted, fixed in `39d69585a`; lessons L468, L469, L461 and L463 extended |
| review-DESIGN | r4 | codex:gpt-6.2-sol (high) | `39d69585a` | Orca worker `ctx_4f59feb7bdb5`, detached review worktree | REVISE; 1 medium, 5 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r4.md`; 6 accepted, fixed in `ae04c970d`; L461 extended |
| review-DESIGN | r5 | codex:gpt-6.2-sol (high) | `ae04c970d` | Orca worker `ctx_e2d824c0190c`, detached review worktree | APPROVED; 4 low | `docs/reviews/2026-12-04-qc-sampling-standard-design-r5.md`; 4 accepted, fixed in `ef7663591`; the DESIGN loop is closed; PRD row `designed` |
| self-review ARC | T5 | claude:fable | `ef7663591` → `9cfa1b2e2` | `feature-plan` checklist; `feature-design` step 6 part B | pass, then superseded | First run, on the plan commit. The PLAN review r1 found 22 gaps that this run missed (lesson L471). The run after the last PLAN round replaces it |
| review-PLAN | r1 | codex:gpt-6.2-sol (high) | `9cfa1b2e2` | Orca worker `ctx_bd5ef4867980`, detached review worktree | REVISE; 2 high, 18 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md`; 22 accepted, fixed in `86c933edb`; lessons L470–L477, and L397, L400, L463 extended |
| review-PLAN | r2 | codex:gpt-6.2-sol (high) | `86c933edb` | Orca worker `ctx_97cd6b88b2e0`, detached review worktree | REVISE; 3 high, 20 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md`; 25 accepted, fixed in `eb0da94b3`; new task T38; lessons L478–L483; L400, L462, L470–L473, L475, L477 extended |
| review-PLAN | r3 | codex:gpt-6.2-sol (high) | `eb0da94b3` | Orca worker `ctx_aeaa56db8739`, detached review worktree | REVISE; 1 high, 8 medium, 3 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r3.md`; 12 accepted, fixed in `cc45806a0`; new tasks T39 and T40; lesson L484; L462, L471–L473, L477, L478 extended |
| review-PLAN | r4 | codex:gpt-6.2-sol (high) | `cc45806a0` | Orca worker `ctx_96b90b401d37`, detached review worktree | REVISE; 1 high, 5 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r4.md`; 8 accepted, fixed in `5863af2b9`; T40 grows to key, cleanup, and guard; ARC PR 4; L462, L471–L473, L477, L478 extended |
| review-PLAN | r5 | codex:gpt-6.2-sol (high) | `5863af2b9` | Orca worker `ctx_ce3339ad3939`, detached review worktree | REVISE; 4 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r5.md`; 6 accepted. The plan fixes are in `99f3e1555`; the `ui.md` and README fixes are in the `SA` follow-up `03a4446c0`. Review cap 5 reached with medium findings open: stop (`orchestrator` → Stop rules). The user chose round 6 with the same reviewer (2026-12-04). Lesson L485; L462, L472, L473, L478 extended |
| sa-follow-up | r5 | claude:fable | `99f3e1555` → `03a4446c0` | `ui.md` → States and README → Clarifications after PLAN review r5 (F3, F4, F6) | pass | Boundary question answered by the user on 2026-12-04: the `SA` holder continues, then hands back to `ARC`. Hand-off: `SA` → `ARC` (Kujangga) at `03a4446c0`. The review fix commits `86c933edb`, `eb0da94b3`, `cc45806a0`, and `5863af2b9` changed the text of these two files inside `ARC` commits (L485) |
| review-PLAN | r6 | codex:gpt-6.2-sol (high) | `88d6d3ca8` | Orca worker `ctx_6afd3517ea11`, detached review worktree | REVISE; 1 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r6.md`; 3 accepted. The reviewer confirms that the six findings of r5 are closed. The plan fixes are in `7e399fcc0`; the `ui.md` and README fixes are in the `SA` follow-up `f31264673`. Round 6 was the last allowed round: stop. The user chose round 7 with the same reviewer (2026-12-04). New case T24.23; L472 extended |
| sa-follow-up | r6 | claude:fable | `7e399fcc0` → `f31264673` | `ui.md` → States and README → Clarifications after PLAN review r6 (F1 to F3) | pass | Boundary question answered by the user on 2026-12-04: the `SA` holder continues, then hands back to `ARC`. Hand-off: `SA` → `ARC` (Kujangga) at `f31264673` |
| review-PLAN | r7 | codex:gpt-6.2-sol (high) | `9d2fc05c5` | Orca worker `ctx_89f5f70372fa`, detached review worktree | APPROVED; 4 low | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r7.md`; 4 accepted. The plan fixes are in `537fc315f`; the `ui.md` wording of F4 is in the `SA` follow-up `60c984127`. Low findings start no new round (`review-loop.md`). The PLAN review loop is closed. L472 extended |
| sa-follow-up | r7 | claude:fable | `537fc315f` → `60c984127` | `ui.md` → States and README → Clarifications after PLAN review r7 (F4) | pass | Boundary question answered by the user on 2026-12-04: the `SA` holder continues, then hands back to `ARC`. Hand-off: `SA` → `ARC` (Kujangga) at `60c984127` |
| self-review ARC | T5 | claude:fable | `9cfa1b2e2` → `60c984127` | `feature-plan` checklist; `feature-design` step 6 part B | pass | Final run, after PLAN review r7 `APPROVED`. Checked by script on `60c984127`: 40 task rows with Owner, skill, rules, and Verification; each position group has its `self-review` and `hand-off` row; each `be` and `fe` task depends on T6; `Coverage` names AC1–AC40, BR1–BR16, and AB1–AB15; `## Ledger` is the last section; no code block in the plan. Checked by reading: `Per position`, `Ownership` (one owner per §6.3 file, no path in two tracks), `Execution Context` (mode `PENDING`, QA report scope, positions). Part B: the permission keys and status names agree in the module folder and the plan (L224). Open for the start bundle: the `ASSUMPTION` rows, the golden table of T10.6, and the ARC PR path |
| approval | T34 | claude:fable | `1359945ae` → the commit of this row | start bundle; `bun run check:plan-gate`; `rg -n "plan path comes from" docs/modules/qc/sampling-standard` | 0; no output | The user approved the start bundle on 2026-12-04 (`Execution Context` → Start bundle). Mode `1`. PRD row `planned`, `Next: ARC`. The three `planned` placeholders name this plan |
| readiness | O3 | claude:fable | `6c72a9495` | four `createdb` runs in `erp-local-pg18`; `docker start erp-test-redis`; `bunx prisma migrate deploy` on both `contract` databases; `bunx prisma generate`; `bun run --cwd apps/api build` | 0 | `Execution Context` → Environment per track. `apps/api/.env` and `apps/api/.env.test` of the feature worktree point at the `contract` databases. The `be` databases are empty until the fan-out |
| smoke | O3 | claude:opus (Claude 2.1.336, Orca 1.4.287) | `6c72a9495` | Orca worker `ctx_638ac64e8a35`, throwaway worktree `moonfish-probe`, branch `probe/qcs-sampling-o3` | pass | Probe file, `bun --version` 1.4.5, `git status`, `pg_isready` on 55441, Redis `PING` on 6380 through a `bun -e` socket, two commits (`88018dfd5`, `5cd85f3d9`), `worker_done`, no prompt |
| smoke | O3 | codex:gpt-6.2-astra high (Codex 0.173.0, Orca 1.4.287) | `6c72a9495` | Orca worker `ctx_b7338e4035de`, the same worktree, no `apps/api/.env` | pass | The same nine steps, each exit 0, two commits (`7a5df9d32`, `64f04ee34`), `worker_done`, no prompt. The worker reports sandbox `danger-full-access` and approval `never`: Orca passes no CLI flag. This is the bypass that the user allowed for the `fe` executor |
| launch | T6 phase A | claude:opus | `6c72a9495` | Orca worker `ctx_edc218cf3ae8` | stopped | The worker waited at a permission prompt for `git config user.email` (ask list) in its session start check. No file changed. The orchestrator stopped it and did not answer the prompt |
| launch | T6 phase A | claude:opus | `6c72a9495` | Orca worker `ctx_456a558ec59b`; the spec names the positions and forbids each ask-list command | stopped | The orchestrator stopped it before any edit: `origin/staging` is at `a997d53ae`, 190 commits after the base `4199180f1` (PR #720, PR #723). Those commits change `schema.prisma`, `enums.ts`, `incoming.schema.ts`, `incoming.service.ts`, and `setup.ts`. The lock waits for the merge of the PR base |
| merge | PR base | claude:fable | `aa71330af` → `13f5a516d` | `git merge --no-ff origin/staging` after the renumber commit `c803589e2`; `lessons.ts merge-check`; `lessons.ts check`; `bunx prisma migrate deploy` on both `contract` databases; `bunx prisma generate`; `bun run --cwd apps/api build` | 0 | One conflict, `docs/lessons/README.md`: both sides kept, ids in order. Staging brought no change to `.agents/`, `AGENTS.md`, the flow, or `docs/team.md`. A script mapped each cited line of the seven changed code files to the merged code; the `ARC` files and this plan carry the new numbers. README still cites the old numbers of `schema.prisma` and `incoming.service.ts` (`SA` file). Open: ADR 0026 (`take` 1–500, default 25) conflicts with AC27, `api.md` → Request bounds, T6.8, T13, and T19.2. The lock waits for the user's answer (L470). Lessons L469, L470, L471 |
| sa-follow-up | ADR 0026 | claude:fable | `84393602e` → `3189b3891` | README → AC27 and Clarifications, `ui.md` → List loading mode, README code citations | pass | The user chose ADR 0026 for the list of versions on 2026-12-04: `take` 1–500, default 25. AC27 changes its example; BR16 does not change. Boundary question answered by the user: the `SA` holder continues, then hands back to `ARC`. Hand-off: `SA` → `ARC` (Kujangga) at `3189b3891` |
| plan-change | ADR 0026 | claude:fable | `3189b3891` → the commit of this row | `api.md` → Request bounds, README → SOP decisions, cases T6.8, T11.4, T11.5, T13.4, T19.2, T20.4 | pass | The same decision in the `ARC` files. The user asked for one delta review round by `codex:gpt-6.2-sol` before the contract lock |
| review-PLAN | d1 | codex:gpt-6.2-sol (high) | `c346d640e` | Orca worker `ctx_60cbff3a1dc1`, detached review worktree | REVISE; 1 high, 2 medium, 1 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-d1.md`; 4 accepted, fixed in the commit of this row. F1: the test slots move to port 5432. F2 and F3: cases T11.20, T13.11, T20.13 and the `EXPLAIN` step of N11. F4: one citation. The `ui.md` Pager row is in the `SA` follow-up. The reviewer found no stale code claim after the merge. Lessons L489, L490 |
| sa-follow-up | d1 | claude:fable | `6979cd0ce` → `1983b51d8` | `ui.md` → Pager row and README → Clarifications after the PLAN delta review d1 (F3) | pass | Boundary question answered by the user on 2026-12-04: the `SA` holder continues, then hands back to `ARC`. Hand-off: `SA` → `ARC` (Kujangga) at `1983b51d8`. Next: delta round 2 on the fix diff, in parallel with T6 phase A |
| launch | T6 phase A | claude:opus | `ee92d7fcb` | Orca worker `ctx_25e4ec251eb4`; `bunx prisma validate` on a scratch copy, exit 0 | failed (by the spec) | No repo file changed. The worker found 12 open choices in `data.md` (G1 to G12) and wrote a validated proposal under `/tmp/qc-sampling-standard/schema-proposal/`. Cause: the spec told the worker to stop for an open column type, but module docs name no column type by rule (L491) |
| plan-change | T6 gaps | claude:fable | `ee92d7fcb` → the commit of this row | `data.md` → Column decisions and the index names; `api.md` → Request bounds; cases T6.5 and T6.7 | pass | `ARC` decided G1 to G12. Changes against the proposal: text columns are required with the default empty text (one form of an empty value), every unique key and index of the `data.md` name table has a `map:` name (D13), while primary keys and foreign keys keep the Prisma default names, and the event scope is 100 characters. The contract-visible ones: `aql` takes at most three decimals; an empty text is `""`, never `null` |
| review-PLAN | d2 | codex:gpt-6.2-sol (high) | `ee92d7fcb` | Orca worker `ctx_7e50f9aa3386`, detached review worktree | REVISE; 1 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-d2.md`; 3 accepted, fixed in the commit of this row. F1, F2, and F4 of d1 are closed. F3: T13.11 uses the 500 fixture. F5: T20.13 starts on page 2. F6: L489 names the CI target. The round did not read `791775057` (column decisions); delta round 3 reads it |
| launch | T6 phase A | claude:opus | `791775057` | Orca worker `ctx_8e7449d0c0e6`; `bunx prisma validate`, exit 0 | checkpoint | `apps/api/prisma/schema.prisma` only, +135 lines, not committed (N13): four enums, five models, the `QCDecision.sampling_plan` back-relation, and each `map:` name of `data.md`. `ARC` accepts the further choices C1 to C6 of the report: neighbor column types and lengths; `updated_at` without a database default, so a raw SQL insert sets it; `Int` for the counts; no extra FK index |
| migration SQL | T6 | claude:fable | `4bdaf4711` | `bunx prisma migrate status` on the `contract` development database (up to date, 175 migrations); `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (L085) | 0 | Folder `20261204170941_qc_sampling_standard`, not applied. The output holds three `DROP INDEX` statements of indexes that only earlier SQL declares; phase B removes them |
| review-PLAN | d3 | codex:gpt-6.2-sol (high) | `4bdaf4711` | Orca worker `ctx_69cf93d5f8ca`, detached review worktree | REVISE; 2 medium, 4 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-d3.md`; 6 accepted, fixed in the commit of this row. F3, F5, and F6 of d2 are closed. F7: T6.5 has a fourth decimal inside the range. F8: a blank text in `data.md`, `api.md`, T9.7, and T12.1. F9 to F12: wording and the T13.10 control. Lesson L471 gets the evidence |
| review-PLAN | d4 | codex:gpt-6.2-sol (high) | `d52f04a48` | Orca worker `ctx_aed99fe4b1f6`, detached review worktree | REVISE; 1 medium, 1 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-d4.md`; 2 accepted, fixed in the commit of this row. F7 and F9 to F12 of d3 are closed. F8: T12.1 sends a tab as the document code and a line break as the revision, each with the other field valid. F13: the wording of the L471 evidence line. Round d5 is the last round of the cap |
| review-PLAN | d5 | codex:gpt-6.2-sol (high) | `fa8b309c4` | Orca worker `ctx_57b89d4ab473`, detached review worktree | APPROVED; no open finding | `docs/reviews/2026-12-04-qc-sampling-standard-plan-d5.md`. F8 and F13 of d4 are closed. The PLAN delta loop after the approval is closed in 5 rounds. A later commit changes only this record, this row, and the contract lock files; the CODE review reads the schema and the SQL |
| launch | T6 phase B | claude:opus | `4bdaf4711` | Orca worker `ctx_7493f50c3ed2`; dry run with `prisma db execute` in four transactions that roll back (138 checks); `bunx prisma migrate deploy`, `migrate status`, `generate`, `validate` on the development database; `bun run --cwd apps/api test:migration` | checkpoint | `migration.sql` only, not committed (N13). Three `DROP INDEX` statements removed (L014). 14 named CHECK rules and six `BEFORE ROW` guard functions with the eight rule names of the spec. `test:migration`: 641 pass, 3 skip (old `test.skip` rows), 0 fail. `bun run --cwd apps/api test:setup` exit 1: the script accepts only `flamboyan_test`, a spec defect of the orchestrator (L492). `ARC` accepts the choices C1 to C11 of the report |
| migrate deploy | T6 | claude:fable | `1cb9805f0` | From `apps/api`, on `flamboyan_qcs_contract_test` (5432): `bunx prisma migrate deploy`, then `migrate status` | 0 | 176 migrations, up to date. The `_prisma_migrations.checksum` of both `contract` databases equals `shasum -a 256` of the file (`22f209a3…5693`) |
| probe | T6.14 | claude:fable | `1cb9805f0` | `psql -f /tmp/qc-sampling-standard/t6-14-guard-probe.sql` on `flamboyan_qcs_contract_test`; one transaction, `ROLLBACK` | 0 | The fixture inserts pass. Eight refusals match SQLSTATE and name: insert guard, one-draft index (23505), published guard, publish guard, matrix guard, cell `ac` CHECK, frozen plan guard, append-only guard. The control cell update passes. No row stays. The expected names were written before the worker's SQL was read |
| launch | T6 shared contract | claude:opus | `a9b857d0b` | Orca worker `ctx_2c69c30fd30a`; `(cd packages/shared && bun test src/qc src/rbac)`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run --cwd apps/api build`; both `typecheck:heap` scripts | checkpoint | Files of the T6 row under `packages/shared/`, not committed (N13). First run: 4 fail and 2 file errors (the new cases T6.1 to T6.13 at file load, and the QC key count); last run: 268 pass, 0 fail. The worker piped its first run through `grep`, so that exit code is not recorded; no lesson, L297 covers it. Open for `FE`: `apps/web/src/test/rbac/permission-scopes.test.ts` fails on the new key until T18 (2 failed, 30 passed). No type error in `apps/api` or `apps/web`. `ARC` accepts the choices C1 to C19 of the report |
| verify | T6 | claude:fable | `a9b857d0b` with the uncommitted T6 files | `(cd packages/shared && bun test src/qc src/rbac)`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run --cwd apps/api test:migration`; `(cd apps/api && bunx prisma validate)` | 0 | 268 pass; gate 2858 pass, 0 fail; parity 0 error, 0 warn; turbo 3 tasks successful; `test:migration` 641 pass, 3 skip (old `test.skip` rows), 0 fail on the test database with the new migration; schema valid. `data.md` gets the CHECK and guard names, and `api.md` the plan field names, in the commit of this row |
| probe | T7.1 (before the edit) | claude:fable | `a9b857d0b` | `psql -f /tmp/qc-sampling-standard/t7-1-fixture.sql`; from `apps/api`: `NODE_ENV=test bun run /tmp/qc-sampling-standard/t7-1-reset-probe.ts`; then the cleanup file | 1 (expected) | `resetDatabase()` fails with P2003 on `qc_decision_sampling_plans_decision_id_fkey` at the `qCDecision.deleteMany()` line. The cleanup removed the probe rows |
| task | T6 | claude:opus (executor), claude:fable (commit, N13) | `2f8ac2ef4` → `a0939b3c3` | The rows `launch` T6 phase A, phase B, and shared contract; `verify` T6; `probe` T6.14. `bun scripts/check-commit-msg.ts --range HEAD~1..HEAD` | 0 | One contract-lock commit: `schema.prisma`, the migration, the `@erp/shared` files of the T6 row, and the PRD row (`contract-locked`, `Next: BE, FE`). It writes nothing under `apps/api/src/`. `a0939b3c3` is the contract SHA and the fork SHA |
| launch | T7 | claude:opus | `a0939b3c3` | Orca worker `ctx_43df718f2064`; `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/qc/reset-database.test.ts`; `bun run --cwd apps/api typecheck:heap` | checkpoint | `apps/api/src/test/setup.ts` only, +5 lines, not committed: one `TRUNCATE` of the five tables before the decision delete, in the same transaction, without `CASCADE`. 10 pass, 0 fail; typecheck clean |
| probe | T7.1 (after the edit) | claude:fable | `a0939b3c3` with the T7 edit | The fixture file, then from `apps/api`: `NODE_ENV=test bun run /tmp/qc-sampling-standard/t7-1-reset-probe.ts` | 0 | Before the reset: 1 standard, 2 ranges, 14 cells, 1 plan, 1 event, 1 decision. After it: the five tables and `qc_decisions` are empty |
| task | T7 | claude:opus (executor), claude:fable (commit, N13) | `a0939b3c3` → `f9c8f45b0` | The rows `launch` T7 and `probe` T7.1 | 0 | `f9c8f45b0` is the test reset SHA. It is one more `ARC` commit on the fork SHA |
| task | T8 | claude:fable | `f9c8f45b0` → the commit of this row | `Execution Context` → Contract SHA and Test reset SHA | pass | The last commit of ARC PR 1. The hand-off to `BE` and `FE` waits for the merge of ARC PR 1 and its proof (Commit attribution). The push needs the user's go-ahead (L173) |
| remote check | – | claude:fable | `61383b345` | `git ls-remote` and `git fetch` over HTTPS with the `gh` credential helper, refspecs of `staging` and `main` | 0 | `staging` is at `8fbfa9104`: 216 commits and 476 files after `a997d53ae`. The contract lock ran on the local ref, without a fetch: `git fetch origin` fails over SSH in this session (L487, second incident). The new commits change no QC module file and no dependency. They change `schema.prisma` and `apps/api/src/test/setup.ts`, and they add the migration `20261204192014_item_stock_s7c2_opname` and the lessons L430–L436 |
| renumber | – | claude:fable | `61383b345` → `8782d6d7d` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | The lessons of this branch moved from L430–L468 to L437–L475, with each citation in the plan, the review records, the PRD plan, and the migration comment (L118, L280) |
| merge | – | claude:fable | `8782d6d7d` → `f94750901` | `git merge --no-ff origin/staging`; `lessons.ts merge-check`; `lessons.ts check` | 0; `merge-check` 1 (false positive) | One conflict: `docs/lessons/README.md`; both sides kept. `merge-check` names L115 and L135 as missing on our side. The PR base reworded those two folded rows and moved their owner to `feature-plan/references/plan-checks.md`. The merged index holds the rows of the PR base, and `check` passes with 475 lessons |
| task | T6 (migration order) | claude:fable | `f94750901` → `a0b848780` | `git mv` of the migration folder; `shasum -a 256` of the file; `bun scripts/check-commit-msg.ts --range HEAD~1..HEAD` | 0 | The folder is now `20261205063921_qc_sampling_standard`, after the new migration of the PR base (L138). The SQL does not change: sha256 `c34978bd…49d9` before and after. `a0b848780` is the fork SHA (`Execution Context`, plan change) |
| migrate deploy | T6 (after the merge) | claude:fable | `f94750901` with the rename | `dropdb` and `createdb` of `flamboyan_qcs_contract` and `flamboyan_qcs_contract_test`; on each: `bunx prisma migrate deploy`, `bunx prisma migrate status`; `bunx prisma generate`; `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` | 0 | Both databases held only probe rows. 177 migrations on each, schema up to date. The `_prisma_migrations.checksum` of the renamed migration equals the file on both. The diff prints only the three `DROP INDEX` of indexes that live in migration SQL alone, as before the lock |
| verify | T6, T7 (after the merge) | claude:fable | `f94750901` with the rename (the tree of `a0b848780`) | `bun run check:bun`; `(cd packages/shared && bun test src/qc src/rbac)`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bun run --cwd apps/api build`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run --cwd apps/api test:migration`; `psql -f /tmp/qc-sampling-standard/t6-14-guard-probe.sql`; the probe T7.1; `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/qc/reset-database.test.ts` | 0 | 269 pass; gate 2894 pass, 0 fail; parity 0 error, 0 warn; turbo 3 tasks successful; `test:migration` 677 pass, 3 skip (old `test.skip` rows), 0 fail; probe T6.14 prints the same output as before the merge (8 refusals, the control passes); probe T7.1 leaves the five tables and `qc_decisions` empty; reset tests 10 pass. `setup.ts` changed on both sides and merged without a conflict (L151) |
| citations | – | claude:fable | `a0b848780` → the commit of this row | A `difflib` line map from `2f8ac2ef4` (the commit before the lock) to the working tree, for each `path:line` citation above the Ledger | pass | Remapped: 5 in this plan, 4 in `api.md`, 3 in `data.md`. Each new line holds the cited text (spot check of 18 lines). Cause: T6 added 135 lines to `schema.prisma` and 89 lines to `incoming.schema.ts` without a remap (L493); the merge moved more. `README.md` holds 11 stale citations of the same two files: an `SA` path, so the fix waits for the boundary question (L485). The Ledger rows keep their line numbers as written |
| sa-follow-up | citations | claude:fable | `6e73bf86c` → `b685b4984` | The same line map, for `docs/modules/qc/sampling-standard/README.md` | pass | Boundary question answered by the user on 2026-12-05: the `SA` holder fixes the citations now. 11 citations of `schema.prisma` and `incoming.schema.ts` remapped (L493). No rule, example, or clarification changes. Hand-off: `SA` → `ARC` (Kujangga) at `b685b4984` |
| plan-change | T8, T39, T35, T29 | claude:fable | `b685b4984` → the commit of this row | The question "Go-ahead push ARC PR 1?" | user decision | The user answered "lanjutin di local dulu sampai semua selesai baru push" (2026-12-05). No push before the builder work is done. The hand-offs go on local SHAs; the PRs and their proofs come before T29 (Commit attribution → Plan change). The PR body of ARC PR 1 stays in the scratch folder, unused |
| hand-off | T8 | claude:fable | the commit of this row | `git status --short`; PRD row `contract-locked`, `Next: BE, FE` (set by T6) | pass | Hand-off `ARC` → `BE` and `FE` (Kujangga holds both). Hand-off SHA: the fork SHA `a0b848780` for the code, and this commit for the plan records. The boundary question follows this row |
| boundary | BE, FE | claude:fable | `9d5528e78` | The question "Hand-off ARC selesai (fork SHA a0b848780) … Anda memegang BE dan FE" | user decision | The user chose "be + fe paralel" (2026-12-05): one worker and one worktree for each track. Executors as recorded: `be = claude:opus`, `fe = codex:gpt-6.2-astra` (effort high). The smoke rows O3 cover both |
| fan-out | O5 | claude:fable | `a0b848780` → `9d5528e78` in both worktrees | `git worktree add ../moonfish-be -b feature/qc-aql-engine-be a0b848780`; the same for `moonfish-fe` and `feature/qc-aql-engine-fe`; in each: `git merge --ff-only 9d5528e78`, `bun run check:bun`, `bun install`, `bunx prisma generate`, `bun run --cwd apps/api build`. `be` only: the two env files, then `bunx prisma migrate deploy` and `migrate status` on `flamboyan_qcs_be` and on `flamboyan_qcs_be_test` | 0 | Both worktrees start at the fork SHA and hold the docs commits up to the hand-off. `be`: 177 migrations on each database, the last one `20261205063921_qc_sampling_standard`; `REDIS_DB` 7 and 11, each with `dbsize` 0 (L105); API port 3120. `fe`: no `apps/api/.env`. The host has no `codegraph` command, so the specs name grep |
| launch | T9; T18, T19 | claude:opus; codex:gpt-6.2-astra (high) | `9d5528e78` | Orca workers `ctx_942ddebba364` (`be`, T9 only, L215) and `ctx_e08dabbf53d6` (`fe`, T18 and T19) | started | The track tables below get the task rows after each report. Each spec names the position, forbids each ask-list command, and quotes its AB, AC, and case rows |
| lesson | T9 | claude:fable | `022388cd5` | `bun .agents/skills/lessons-learned/scripts/lessons.ts new`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0; 0 | L494: the preload reset runs once per test run. The `be` worker of T9 found it: two files in one run failed 49 tests on a committed published version. Open `ARC` follow-up for the records group: `docs/modules/qc/sampling-standard/data.md` line 283 says "before each test file". Until then, each `be` worker spec states the rule |
| plan-change | T20.4 | claude:fable | `7c010d1a2` → the commit of this row | case T20.4; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | pass | The case named a button "2" that the shared pager does not have, so the `fe` worker of T20 built a pager in the feature folder (`6e128fd58`). The case now names "Halaman berikutnya" of `data-table-pagination.tsx` and forbids a feature pager (`AGENTS.md` → Coding guidelines 3). The wireframe line of `ui.md` stays: it is a sketch, and its Elements row names no number button. Lesson L495. A fix dispatch goes to the `fe` executor |
| plan-change | T24.24 | claude:fable | `7a799466d` → the commit of this row | case T24.24, note N7; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | pass | The `fe` security review (`bcf181a44`, finding 4) showed that the dialog keeps the HOLD balance of its open and sends the lot `version` of the latest reload. N7 froze the lines and the keys and did not name the versions. N7 now binds the sent lot versions to the confirmed lots, and case T24.24 asks the review for a changed lot. Lesson L496. A fix dispatch goes to the `fe` executor |
| plan-change | T41–T45 | claude:opus | `79151c79e` → the commit of this row | Plan stop of the plan change | user decision | Mikael (2026-12-06), after the QA pre-review of PR #753: "Setuju, jalankan semua"; finish: push to `feature/qc-aql-engine`, PR stays draft, stop before T36 |
| merge | T41 | claude:opus | `746620240` → `338b87e96` | `git merge --no-ff origin/staging` (`4703c3476`); renumber; `lessons.ts check` | 0 | One conflict, `docs/lessons/README.md`: staging rows first. The 45 lessons of this branch moved from L437–L481 to L454–L498, with each citation in the branch files; the renumber history rows keep their old numbers (L470) |
| task | T41 | claude:opus | `338b87e96` → `120f7ec6e` | `git mv` of the migration folder to `20261206125745_qc_sampling_standard`; `prisma migrate deploy` (dev and test DB of this worktree); `prisma migrate diff --from-config-datasource --to-schema`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd apps/api test:migration`; `bun scripts/check-parity.ts --strict`; `bun run check:workflow` | 0; 0; 0; 0; 0; 0; 0 | The diff shows only the four SQL-only partial indexes (L014). Migration tests: 757 pass, 3 skip, 0 fail. Parity 0 error. Workflow 0 error |
| task | T42 | claude:opus | `120f7ec6e` → `42e6003c2` | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/use.sampling-standard.test.tsx` (T42.1 failed first, for publish only); `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck:heap` | 1 → 0; 0; 0 | 32 files, 413 tests pass |
| task | T43 | claude:opus | `42e6003c2` → `fdf29e879` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts` (3 cases failed first); `bun run --cwd apps/api test src/test/qc/sampling-standard src/test/qc/incoming`; `tsc --noEmit` | 1 → 0; 0; 0 | 18 seed tests; 604 tests in 25 files pass |
| task | T44 | claude:opus | `fdf29e879` → `b78f64021` | `bun run check:workflow` | 0 | `workflow-check: 0 error` |
| review-CODE | T45 r1 | codex:gpt-6-luna (medium) | `b78f64021` | `codex exec -s read-only`, four slices of at most two files (L444) | REVISE | Slices 1, 3 APPROVED; slice 2 1 low; slice 4 1 medium. Record: `docs/reviews/2026-12-06-qc-sampling-standard-code-fix-r1.md` |
| fix | T45 r1 | claude:opus | `b78f64021` → `6e562463f` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts`; `tsc --noEmit` | 0; 0 | 18 pass. Both findings accepted and fixed |
| review-CODE | T45 r2 | codex:gpt-6-luna (medium) | `6e562463f` | delta `b78f64021..6e562463f`, new sessions, read only | APPROVED | No open finding. Record: `docs/reviews/2026-12-06-qc-sampling-standard-code-fix-r2.md`. The first r2 launch waited on stdin for 24 minutes (L499) |
| fix | T22.15 | claude:opus | `0981c53f3` → `aa70c7398` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-edit.test.tsx` | 0 | 62 pass. Found by the full UI suite of the main port: the case timed out at 30 s under load (14 s alone) and clicked the fixed day 2026-12-05. It now clicks today and has a 60 s timeout. Review codex:gpt-6-luna (medium): APPROVED |
| plan-change | T46–T52 | claude:opus | `3e9188bea` → the commit of this row | Plan stop after QA FAIL | user decision | Mikael (2026-12-07): fix every QA finding Q1–Q15 on this branch, Q4–Q6 included; "Setuju, jalankan semua" |
| lesson | T20 fix 1 | claude:fable | `57ddcfe8d` → the commit of this row | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | pass | The CODE review of the `fe` track (r1, F6) showed that `ui.md:49` asks for a row click. Fix dispatch 1 of T20 removed it on a wrong statement of the orchestrator. Lesson L497. F6 is low and waits for the user: change `ui.md` (`SA`) or build the row click |
| SA fix | ui.md List row, README AC3 | claude:opus (SA) | e16784d34 → this commit | AskUserQuestion batch 2026-12-05 | 0 | User answers: drop the row click of ui.md (fe CODE r1 F6; the label link stays the only opener); add the copy source order and the Asia/Jakarta effective date to README AC3 (be CODE r1 F7). Boundary to SA asked in the same batch; F8 accepted as a follow-up (no migration) |
| hand-off | T39 (be merged first) | claude:opus (ARC) | ec26a79b0 → df6e8efc9 | `git merge --no-ff --no-edit feature/qc-aql-engine-be` | 0 | Clean merge, default subject. Deviation: no track PR and no ARC PR 2 (user 2026-12-05: local first, push at the end); the `merge-base --is-ancestor` check on origin waits for the push. Both tracks merged in one session, so the PRD state `Next: FE` of T39 is skipped and T35 sets the row at once |
| hand-off | T35 (fe merged last) | claude:opus (ARC) | 91c1ab825 → fd5527248 | `git merge --no-ff --no-edit feature/qc-aql-engine-fe`; `git log --merges --oneline a0b848780..HEAD` | 0 | Clean merge; the two track merges show. The plan merge removed no line (`git diff 564e037f1 HEAD` of the plan has no deleted line); the be and fe ledger tables hold their task rows; the newer fe texts T20.4, N7, T24.24 stay. PRD row `built`, `Next: ARC`. No ARC PR 3 (same deviation). T27 and T28 start from fd5527248 |
| task | T27 | claude:opus (ARC, inline in the holder session) | 1e892036c → 178844730 | `bun run --cwd apps/api typecheck:heap`; T27.1 probe `/private/tmp/claude-501/s/438362098547/scratchpad/qc-sampling-standard/t27/run.ts` from apps/api | 0; 0 | Seed file holds only the header (IK.QC.01.01, 00, III, 3, 2026-07-13); actor `SYSTEM_ACTOR` of seed.ts. T27.1 on the scratch DB flamboyan_qcs_seed_scratch (local Docker, created by the probe): one row 1, IK.QC.01.01, 00, III, 3, 2026-07-13, PUBLISHED, 15 ranges, 105 cells, row version 2; the second full seed leaves id and version equal. Output /tmp/qc-sampling-standard/t27-1.out. First run failed on the Prisma schema query of the URL for psql, fixed in the probe; no lesson (a one-step slip). The scratch DB stays until the user approves its removal |
| launch | T28 | claude:opus | 7d3d53c70 → f48434857 | orca worker-start in the feature worktree, dispatch ctx_51a302375421, spec arc-t28.spec.md | 0 | Report msg-42-0. Rule break: some read-only Bash calls used a pipe (git diff and grep reads); no write, no forbidden command. No lesson: the spec rule exists and nothing broke |
| task | T28 | claude:opus | 7d3d53c70 → f48434857 | `bun run --cwd apps/api postman:validate`; T28.1 probe `/tmp/qc-sampling-standard/arc/t28-postman-probe.ts`; `lessons.ts check`; link check | 0; 0; 0; 0 | Module docs and the modules index `implemented` with the plan link; PRD row `qa`, `Next: QA`; 13 terms in product-context (L366); api.md Plan key tuple equals `samplingPlanKey` (be r1 F6); flow.md copy date and source order (be r1 F7); data.md reset once per run (L494); 8 drifted ARC citations remapped (L493). Postman: folder QC / Sampling Standard with six requests and examples; the Incoming detail and decision requests changed per T28.1; 614 of 616 old requests byte-equal |
| verify | T28 | claude:opus | f48434857 | `bun run --cwd apps/api postman:validate`; the T28.1 probe rerun; PRD row diff | 0; 0 | JSON valid (1244.2 KB); probe 56 PASS; only the sampling standard row of the PRD changed. Open for SA (reported, not edited): README citation drift (L493), Coverage C12 to Clear, the ASSUMPTION wording of the copy source |
| SA fix | README findings pin, C12, ASSUMPTION | claude:opus (SA) | 7fff60afd → this commit | AskUserQuestion 2026-12-05 (SA boundary, yes) | 0 | The T28 worker reported three SA gaps. Codebase findings describe the code before the change, so the section names the fork SHA a0b848780 instead of a remap; each cited line was checked at that SHA. C12 set to Clear (terms in product-context by T28). The copy-source ASSUMPTION now says the highest version number, as AC3. Rev 00 stays a label of revision 00 (no change) |
| check | merged head | claude:opus (ARC) | 48c34fe73 | `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck:heap`; `bun scripts/check-parity.ts --strict` | 0; 0; 0; 0 | Sanity run after the local track merges while CI cannot run (L257). Not the T36 baseline: QA runs backend-verify and frontend-verify in full |
| hand-off | T29 | claude:opus (ARC) | the commit of this row | `git status --short`; the rows T39, T35, T27, T28 above | pass | Records head: this commit on `feature/qc-aql-engine`, local only. Deviation: no ARC PR 4 and no track PRs yet (user 2026-12-05: local first, push at the end), so the attribution proof waits for the push. Next QA (Mikael) for T36, T30 to T33: the baseline verify, the CODE branch review, black box and white box, the QA report. Open for QA: the visual checks of N9 wait for a user yes; be F8 and the fe and be security follow-ups are accepted risks for the PR body. ARC stops |
| deviation | T50 | claude:opus (ARC) | `81c54c756` | Read of `apps/api/prisma/migrations/` on `origin/staging` and `origin/main` | – | The plan row named an edit of the sampling standard migration. That migration is on `staging` through this branch and on `main` through #784, so an edit would change an applied migration (D13). The guard is a new migration `20261206174748_qc_sampling_plan_published_standard` (BEFORE INSERT trigger, `FOR KEY SHARE`). An unknown standard stays with the FK (23503), so T9.11 keeps its error |
| deviation | T49 | claude:opus (SA) | `3ec164746` | Read of `docs/modules/qc/sampling-standard/ui.md` | – | QA Q10: the plan line of the decision dialog drops HOLD (the lot row shows it once). `ui.md` → Decision dialog gets the same format; the plan row did not name `ui.md` |
| task | T51 | claude:opus (SA, BE, FE) | `523a6e1ba` → `757d9b2b8` | `bun run check:security -- --base 4703c3476 --head HEAD`; `bun run check:workflow` | 0; 0 | README BR12 names the optional `sampling_plan_key` (QA Q3). Both security evidence files get "Integration re-review" with the line `security-quality: PASS (202 changed files, 2 security scope(s))` (QA Q14). FE finding 1 (FS01) is REOPENED and fixed by T46 |
| review-CODE | T52 r1 | codex:gpt-6-luna (medium) | `757d9b2b8` | `codex exec -s read-only ... </dev/null`, nine slices of at most two files | REVISE (3 low) | [r1](../reviews/2026-12-07-qc-sampling-standard-qa-fix-r1.md): slices 1, 3–6, 8 APPROVED; s2 low (body-limit comment), s7 and s9 low (T49.1 tested only the back link). Fixed in `5b741b9c6` |
| review-CODE | T52 r2 | codex:gpt-6-luna (medium) | `5b741b9c6` | delta review, `</dev/null` | APPROVED (1 low) | [r2](../reviews/2026-12-07-qc-sampling-standard-qa-fix-r2.md): the comment still joined the request reason and notes to the decision lots. Fixed in `b182049f6` |
| review-CODE | T52 r3 | codex:gpt-6-luna (medium) | `b182049f6` | delta review, `</dev/null` | APPROVED | [r3](../reviews/2026-12-07-qc-sampling-standard-qa-fix-r3.md): no finding. The loop closes |
| verify | T52 | claude:opus | `b182049f6` | `bun run check:bun`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test`; `bun run --cwd apps/api test:migration`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build`; `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base 4703c3476 --head HEAD`; `bun scripts/check-commit-msg.ts --range 3e9188bea..HEAD`; `lessons.ts check`; `bun run check:workflow` | 0 each (API test: 1, then 0) | API 12291 pass, 0 fail; migration 754 pass, 3 skip; web logic 6024 pass; web UI 4908 pass; parity 0 error; security PASS (202 files, 2 scopes). The first API run failed two cases of `benchmark-imports.test.ts`: interrupted scoped runs had left rows in the `_test` template. After a truncate of the seven tables the rerun passed (lesson L500). New migration applied on `flamboyan_qcs_review` |
| verify | T52 (main) | claude:opus | `131cc5507` → `b0e637ffd` | `git cherry-pick -x` of `3e9188bea`..`488e3f203` (13 commits); `bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run --cwd apps/web build`; `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base 0563bfa17 --head HEAD`; `bun run check:workflow`; `lessons.ts check` | 0 each | Two conflicts, both in docs: the plan ledger (kept the T22.15 and plan-change rows) and `docs/lessons/README.md` (L500 keeps its staging id; the note names L454–L500). API 9538 pass; migration 498 pass, 3 skip; web logic 4471, UI 3651; parity 0 error; security PASS (210 files, 2 scopes). The test template was clean before the run (L500). New migration applied on `flamboyan_qcs_main` |
| verify QA | T36 rerun | codex:gpt-6.2-sol (QA) | `488e3f203` | Backend and frontend verify, migration suite, strict parity, golden fixture check, security scan | Automated checks PASS. Evidence gate blocked | API 12,291. Shared 3,052. Migration 754 pass and 3 skip. Web logic 6,024 and web UI 4,908. Security PASS with 206 files and two scopes on base `4703c3476`. Both integration records match the prior scan of 202 files and two scopes at `b182049f6`. The four added files are documentation. Q14 stays open for BE and FE evidence reconciliation. The T52 delta is approved. The integrated CODE review waits for the evidence update. |
| black box QA | T30 rerun | codex:gpt-6.2-sol (QA) | `488e3f203` | API and jsdom UI suites. Map AC1–AC40 to files and cases | 40/40 PASS | [QA rerun report](../qa/2026-12-06-qc-sampling-standard.md). T47 closes BB2–BB4, BB7–BB8, and BB10–BB11. T24.10 uses two counted PCS lots for BB39. The user excluded a live browser. |
| white box QA | T31 rerun | codex:gpt-6.2-sol (QA) | `488e3f203` | BR1–BR16, AB1–AB15, Q1 jsdom probes, security evidence and #784 port comparison | 16/16 BR and 15/15 AB PASS. Q14 open | The mounted list and detail deny reads and clear the Standard cache after revocation. Q4 and Q6 pass. The nine fix patches match the #784 cherry-picks. Both security scans pass at their stated heads. Q14 requires the BE and FE evidence to match the tested head. |
| self-review QA | T32 rerun | codex:gpt-6.2-sol (QA) | `488e3f203` → this report commit | Count report cases, confirm findings, and record the dated decision | FAIL. Release sign-off withheld | Mikael, 2026-12-07. The report has 40 BB, 16 WB, and 15 AB rows. Every finding has an owner and status. Q14 blocks the release sign-off. T33 stays open. L500 was applied to the template check. Fold due: 111 active lessons. |
| verify QA | T36 reconciliation | codex:gpt-6.2-sol (QA) | `cfc484eab` | `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base 4703c3476 --head cfc484eab`; compare BE and FE integration records | PASS; Q14 closed | 206 files and two scopes match both records. Reused the `488e3f203` baseline after proving the `apps/` and `packages/` diff empty. |
| review-CODE | T36 branch r1 | codex:gpt-6-luna (medium) | `cfc484eab` | `codex exec -s read-only ... </dev/null`; 66 slices, at most two files each | APPROVED after dispositions | [Integrated CODE branch review](../reviews/2026-12-04-qc-sampling-standard-code-branch-r1.md). No blocking finding. Q16 and Q17 remain open at low severity. |
| black box QA | T30 confirmation | codex:gpt-6.2-sol (QA) | `488e3f203` → `cfc484eab` | Confirm the tested code is unchanged | 40/40 PASS | The existing API and jsdom results apply. |
| white box QA | T31 confirmation | codex:gpt-6.2-sol (QA) | `cfc484eab` | Reconcile security evidence and link the integrated CODE branch review | 16/16 BR and 15/15 AB PASS | Q14 closed. The review record lists both low findings and their owners in the QA report. |
| self-review QA | T32 reconciliation | codex:gpt-6.2-sol (QA) | `cfc484eab` → this report commit | Check coverage, finding statuses, and named sign-off | PASS | Mikael, 2026-12-07. The report records the QA sign-off. The separate QA final review and T33 stay open. |
| task | T54 | claude:opus (SA, ARC) | `50ed20d36` | `bun run check:workflow` | 0 | N6 states the two seed events of T43; the README start-bundle `ASSUMPTION` gets a superseded note (QA Q16) |
| review-CODE | T53, T54 r1 | codex:gpt-6-luna (medium) | `50ed20d36` | `codex exec -s read-only ... </dev/null`, two slices | APPROVED | [qa-fix2 r1](../reviews/2026-12-07-qc-sampling-standard-qa-fix2-r1.md): no finding |
| verify | T53, T54 | claude:opus | `50ed20d36` | shared gate; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/api test`; `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base 4703c3476 --head HEAD`; `lessons.ts check` | 0 each | API 12292 pass, 0 fail; parity 0 error; security PASS (207 files, 2 scopes; the 207th is the QA CODE branch record). The template held account, role, position, division, and forecast setting rows from 09:48 WIB; truncated after the run (L500). No web source change, so no UI suite or build |
| verify | T53, T54 (main) | claude:opus | `6604640b2` → this commit | `git cherry-pick -x` of `e62a8dace`, `cfc484eab`, `3d8037238`, `50ed20d36`, `48dd11aa1`, and the L500 correction; shared, API, and web gates; `bun run --cwd apps/api test`; `bun scripts/check-parity.ts --strict`; `bun run check:security -- --base 0563bfa17 --head HEAD`; `check:workflow`; `lessons.ts check` | 0 each | One ledger conflict (both sides kept). API 9539 pass, 0 fail; 407 sampling standard API tests; parity 0 error; security PASS (212 files, 2 scopes). The template held rows after a finished scoped run and was truncated before the full run (L500) |
| self-review QA | T32 Q16 Q17 | codex:gpt-6-luna (QA) | `1a074a3af` → this report commit | T53.1, T53.2, diff `3d8037238..1a074a3af` | PASS | Mikael, 2026-12-07. Q16: N6 records both seed events and the README assumption is marked superseded. Q17: shared schema 16/16; route 75/75, including 422 `VALIDATION_ERROR` with unchanged draft. Report keeps Result PASS. Separate QA final review remains unchecked for Claude Sonnet. |
| review QA final | T32 r1 | claude:sonnet (low) | `831fd98d2` | `.agents/prompt-review.md` → Team mode, read only | APPROVED (1 low) | [qa-final r1](../reviews/2026-12-07-qc-sampling-standard-qa-final-r1.md): 40 BB, 16 WB, 15 AB rows match the README; Q1–Q17 owned with a status; fix SHAs verified. R1: the record `2026-12-06-…-code-fix-r2.md` held a raw log instead of the slice 4 reply; rebuilt from `/tmp/review-qc-sampling/t45/r{2,4}r2.out` |
| review QA final | T32 r2 | claude:sonnet (low) | the commit of this row | delta review of the rebuilt record | APPROVED | [qa-final r2](../reviews/2026-12-07-qc-sampling-standard-qa-final-r2.md): R1 closed. The loop closes |
| hand-off | T33 | claude:opus (QA holder session) | the commit of this row | `branch-finish` reuses the T36 baseline: every commit after `488e3f203` adds only QA records, review records, ledger rows, or the T53 fix that has its own verify row | pass | End stop to the user: QA sign-off PASS, Mikael, 2026-12-07. Open for the user: PR ready state, label `golden-fixture-approved` (N8), merge #753 → staging, #784 → main, back-merge |

### be track (BE)

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | T9 | claude:opus | `9d5528e78` | Orca worker `ctx_942ddebba364` in `moonfish-be`; the commands a to g of the spec | succeeded | One commit, clean tree, no process left, test slot released. The transcript holds 98 shell calls and no forbidden command (L166). The spec quotes N1, N2, N3, the cases T9.1 to T9.24, and the names of data.md |
| task | T9 | claude:opus | `9d5528e78` → `758ea9293` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts src/test/qc/sampling-standard/sampling-standard.locks.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 0; 0; 0; 0 | RED: `cleanupQcRows()` failed on `qc_decision_sampling_plans_decision_id_fkey` before the truncate of N2 (3 pass, 4 fail). GREEN: 134 tests in three files, cases T9.1 to T9.24; five migration tests (T9.17). No guard, CHECK, or key name differs from data.md. PostgreSQL 17.12 answers 23503 for the restricted delete; the test accepts 23001 and 23503 (L369). Incident: the first run of the three files failed 49 tests, because the preload reset runs once per run and T9.24 commits a published version; the locks file now calls `cleanupQcRows()` after T9.24 (lesson L494; data.md line 283 is wrong, an ARC follow-up) |
| verify | T9 | claude:fable | `758ea9293` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts src/test/qc/sampling-standard/sampling-standard.locks.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api typecheck:heap` | 0; 0; 0 | 134 pass in 3 files; 682 pass, 3 skip (old `test.skip` rows), 0 fail in 64 files; no type error. The orchestrator read the fixture, the database file, and the locks file: each case asserts the SQLSTATE and the rule or constraint name, each refusal has a state check or a control, and each wait is proved through `pg_locks` and `pg_blocking_pids` (N3). The commit holds six files, all under `apps/api/src/test/` |
| launch | T10 | claude:opus | `7c3933383` | Orca worker `ctx_bdd1ca226efa` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. The transcript holds no forbidden command (L166). The spec quotes N8, the cases T10.1 to T10.6 with the table G1 to G18, and the BR and AC rows |
| task | T10 | claude:opus | `7c3933383` → `25a634572` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-plan.calc.test.ts src/test/qc/sampling-standard/sampling-template.test.ts src/test/golden`; `bun run --cwd apps/api check:arch`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run check:golden` | 1 then 0; 0; 0; 0; 0 | RED: 90 of 93 new tests failed on stub modules; a break run and a mutation run prove the three early passes and the assertions. GREEN: 142 tests in 6 files (56 calculation, 18 template, 19 golden, 49 old golden). P1 finds the new `*.calc.utils.ts` file (probe with a temporary clock read: 1 fail, then removed). Golden: G1 to G18 with the literals of T10.6, `approved_by` Kujangga, 2026-12-04. Choices for the reviewers: the key tuple adds the version number, document code, and revision to the fields of `api.md` → Plan key (an `ARC` doc follow-up for the records group); the basis text of the template is the worker's choice, because the docs give no literal; the quantity is decimal text and uses BigInt. Worker lesson proposal (a vacuous test on an empty stub): no lesson, a one-step slip that the RED run showed |
| verify | T10 | claude:fable | `25a634572` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-plan.calc.test.ts src/test/qc/sampling-standard/sampling-template.test.ts src/test/golden`; `bun run check:golden`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:arch` | 0; 0; 0; 0 | 142 pass in 6 files; `golden: ok (8fbfa9104..HEAD)`; no type error; 80 arch tests pass. The orchestrator read the calculation file in full: the reason order of BR13, the first range for a lot below it (BR9), the limit cause first (BR10), Ac at most n − 1 at a full inspection, Re = Ac + 1, and no Prisma, clock, or environment read (A09). The commit holds seven files inside the T10 ownership |
| launch | T11 | claude:opus | `4631d9837` | Orca worker `ctx_f3bdf7423d8f` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. Worker disclosures: one RED run used a semicolon chain with an echo of the exit code (against the one-command rule, no gate piped); a temporary `console.log` was removed before the commit. The spec quotes N3, N11, the cases T11.1 to T11.20, the BR, AC, and AB rows, and the rule of L494 |
| task | T11 | claude:opus | `4631d9837` → `b2fae161f` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.service.test.ts src/test/qc/sampling-standard/sampling-standard.idempotency.test.ts`; `bun run --cwd apps/api test src/test/qc/sampling-standard`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 0; 0; 0 | RED: 0 pass, 67 fail on stubs. GREEN: 68 tests, cases T11.1 to T11.20. Seven break checks prove the list order, the active order, the status filter, the replay before the state guards (15 fail), the table lock before the source read, the advisory key lock, and the lower case of the key (a held-lock pair, added as a T11.18 test). Lock order as built: key lock and replay, then the table lock (create) or the row lock (save, delete), then standard, ranges, cells. No N+1: the list sends 3 statements for 1 and for 26 rows; the detail sends 4 for 1 and for 50 ranges. Choices for the reviewers: a copied draft gets today as its effective date; "latest published" is the highest number; the delete answers the deleted draft. Worker lesson candidate (a UUID key column folds the case, so only a parallel pair proves L469): no new lesson, L469 holds the rule and T11.18 holds the test |
| verify | T11 | claude:fable | `b2fae161f` | `bun run --cwd apps/api test src/test/qc/sampling-standard`; `bun run --cwd apps/api typecheck:heap` | 0; 0 | 276 pass in 7 files in one run (T9, T10, T11 together, L494); no type error. The orchestrator read the service in full: one READ COMMITTED transaction per write, tagged-template SQL only, `createMany` for the matrix (D09), P2002 on the one-draft index maps to 409 (E03), and the replay read runs before the row lock checks (L232). The commit holds six files inside the T11 ownership |
| launch | T12 | claude:opus | `7ae65c78f` | Orca worker `ctx_e222b34bf653` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. The transcript scan shows no forbidden command. The spec quotes N3, the cases T12.1 to T12.12, the BR, AC, and AB rows, and the rule of L494 |
| task | T12 | claude:opus | `7ae65c78f` → `87d8ecf84` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.publish.test.ts`; `bun run --cwd apps/api test src/test/qc/sampling-standard`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 2 then 0; 0; 0 | RED: 1 pass, 30 fail (`service.publish` missing). GREEN: 31 tests, cases T12.1 to T12.12. Eight break checks prove the service BR5 check, the guard map, the replay before the state rules, the matrix read under the row lock, `FOR UPDATE`, the key lock, the Asia/Jakarta date, and the create replay. The first typecheck failed on a literal level type in the test (3 errors), fixed with `as const`. Open for the track CODE review: the local predicate `violatesCheckConstraint` reads the quoted CHECK name in the message (a `lib/prisma-errors.ts` candidate at a second use), and the blank test uses `trim()` while the CHECK uses `[:space:]` |
| verify | T12 | claude:fable | `87d8ecf84` | `bun run --cwd apps/api test src/test/qc/sampling-standard`; `bun run --cwd apps/api typecheck:heap` | 0; 0 | 307 pass in 8 files in one run (L494); no type error. The orchestrator read `publish`: key lock and replay, row lock with the state checks, the matrix read and `before_state` under that lock, BR5 then the date, `version_number` as highest plus 1, the update, `after_state`, and the event, in one READ COMMITTED transaction. A guard refusal maps to 422 `SAMPLING_STANDARD_INCOMPLETE`. T12.7 waits through `pg_locks`, with no fixed sleep (N3). The commit holds three files inside the T12 ownership |
| launch | T37 | claude:opus | `ef758a24c` | Orca worker `ctx_92cafe91422c` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. The transcript scan shows no forbidden command. The spec quotes N3, N6, the cases T37.1 to T37.7, the rows BR2, BR5, BR15, and the rule of L494 |
| task | T37 | claude:opus | `ef758a24c` → `8604f5eb7` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts`; `bun run --cwd apps/api test src/test/qc/sampling-standard`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 0; 0; 0 | RED: 0 pass, 16 fail on a typed stub. GREEN: 16 tests, cases T37.1 to T37.7. Break checks: without `LOCK TABLE` all six held-lock tests fail (each scenario reads the ungranted lock mode from `pg_locks`); an existence check of published rows only fails T37.3 and T37.6. New file `qc/internal/sampling-standard-seed.shared.ts`: `publishFirstSamplingStandard(db, header)` answers `PUBLISHED` with the slug or `VERSION_EXISTS`. Open for the track CODE review: the two `createMany` calls repeat the private `insertMatrix` of the service, and the date conversion repeats `businessDateValue` |
| verify | T37 | claude:fable | `8604f5eb7` | `bun run --cwd apps/api test src/test/qc/sampling-standard`; `bun run --cwd apps/api typecheck:heap` | 0; 0 | 323 pass in 9 files in one run (L494); no type error. The orchestrator read the step in full: one READ COMMITTED transaction, the table lock before the check for any row, the draft insert, two `createMany` statements (D09), the publish update under the database guards, and no event row (N6). The file holds no document code, revision, or date. The commit holds two files inside the T37 ownership |
| launch | T13 | claude:opus | `d2011b91d` | Orca worker `ctx_3a63025059d7` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. The transcript scan shows no forbidden command. The spec quotes the cases T13.1 to T13.11 and the rule of L494 |
| task | T13 | claude:opus | `d2011b91d` → `5ed2e849e` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts`; `bun run --cwd apps/api test src/test/qc/sampling-standard src/test/middleware`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 2 then 0; 0; 0; 0; 0 | RED without a route: 7 pass, 61 fail. The 7 passes are the six 401 cases and the generic NOT_FOUND case: `authenticate` of `app.routes.ts:23` answers 401 for every path under the base, so a 401 cannot fail first (L370); the six 403 cases prove the handlers. RED without `bodyLimit`: 422 instead of 413. RED without the `OMIT_BODY` row: the log holds the body. Break check: without the replay guard 5 tests fail. GREEN: 68 tests, cases T13.1 to T13.11. The first typecheck failed on two TS2322 in the test file; the two send helpers became async. Six routes: reads need `qc:incoming:read`, writes need `qc:sampling-standard:manage`; order `requirePerm`, body limit 64 KiB, `validate`. Open for the track CODE review: no `forbidActAs` on the writes (no document names an act-as rule) |
| verify | T13 | claude:fable | `5ed2e849e` | `bun run --cwd apps/api test src/test/qc/sampling-standard src/test/middleware`; `bun run --cwd apps/api typecheck:heap` | 0; 0 | 669 pass in 18 files in one run; no type error. The orchestrator read the route and the controller in full: `requirePerm` and `validate` before each handler, `sendSuccess` on every answer, `logActivity` only on an accepted first send, log texts with the server slug and numbers only. The commit holds five files inside the T13 ownership |
| launch | T14 | claude:opus | `66610b0ff` | Orca worker `ctx_e2d3d9ead00b` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. Rule break of the worker: 9 Bash calls with a chain or a pipe before its context compaction, each a file read or the RED run with an output file; the transcript scan shows no forbidden git, database, or install command. The spec quotes N4, N11, the cases T14.1 to T14.12, and the rule of L494 |
| task | T14 | claude:opus | `66610b0ff` → `27bec21ba` | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-plan.test.ts src/test/qc/incoming/incoming.routes.test.ts`; `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 2 then 0; 0; 0 | RED: 16 pass (the existing route tests), 31 fail, each on an assertion. GREEN: 47 tests; 29 new tests for T14.1 to T14.11 and 2 for T14.12. Break checks: a wrong stored branch fails T14.8; a plan in the list fails T14.9; no `assertPurchaseCategory` fails the T14.12 scope case. The key 403 has no break check: `requirePerm` sits in the route file outside the task. T14.11: 31 statements for the small and for the large input; one read each of standards, ranges, and cells; one raw read of the stored plans with the version labels joined; one read of units. The first typecheck failed on TS2769 in two test helpers; fixed with the contract DTO types. New: `qc/internal/lot-unit.shared.ts` (`effectiveLotUnit`), `readStoredSamplingPlans` and `toSamplingPlanStandard` in `sampling-standard.shared.ts`, fixture file `incoming.sampling-plan.fixture.ts`. No existing assertion changed (N4). Open for T15: `loadIncoming` now reads the active version for the answer of each mutation, so the decision write must pass its one read to that projection (T15.17) |
| verify | T14 | claude:fable | `27bec21ba` | `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck:heap` | 0; 0 | 694 pass in 39 files in one run; no type error. The orchestrator read the service diff in full: the active version is read once and only when a lot has HOLD quantity; the stored plans come in one tagged-template statement; no `await` in a loop over lots; the list mapper is unchanged. The commit holds six files inside the T14 ownership and the allowed fixture file |
| launch | T15 | claude:opus | `98c448d6b` | Orca worker `ctx_d7cf61d10099` in `moonfish-be`; the commands of the spec | succeeded | One commit, clean tree, no process left, test slot released. The transcript scan shows no forbidden command and no chained command. The spec quotes N2, N3, N5, N11, the cases T15.1 to T15.18, and the T14 change of the answer build |
| task | T15 | claude:opus | `98c448d6b` → `badc886c5` | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-decision.test.ts src/test/qc/incoming/incoming.sampling-decision.race.test.ts src/test/qc/incoming/incoming.routes.test.ts`; `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking`; `bun run --cwd apps/api test src/test/purchase/tracking src/test/purchase/po`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch` | 1 then 0; 0; 0; 0; 0; 0; 0; 0 | RED: 56 tests, 33 fail (22 of the decision file, 8 route cases, 3 race cases). GREEN: 56 pass. Break checks: a wrong active date, a wrong quantity, a hash with a null key, and a write on the replay path fail T15.2, T15.4, T15.14, and the T15.17 replay; plan sources read before `lockIncomingLots` fail both T15.11 cases. The five 422 rows of T15.15 pass before the change, because the locked contract is strict; each has a positive control. Lock order: PO, Incoming, replay read, stale checks, lot rows, then one read of the active version and one read of the lot units, the key check, the postings, the decisions, one `createMany` of the plan rows, and the answer build with the same version read. T15.17: 62 statements for one lot and for five lots; a replay sends 4 and no write. T15.14: the hash of an item without the key equals the hash of the code at the fork SHA. Two test fixes on the way: the replay assertion of T15.14 and the movement count of T15.12. New: `readLotUnits` in `lot-unit.shared.ts`, `samplingPlanChanged` in `qc.shared.ts`. Open for the track CODE review: the Indonesian text of the 409, and the optional known-version parameter through four functions |
| verify | T15 | claude:fable | `badc886c5` | `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking src/test/purchase/po`; `bun run --cwd apps/api typecheck:heap` | 0; 0 | 2038 pass in 120 files in one run; no type error. The orchestrator read the service diff in full and the race tests: the plan reads follow `lockIncomingLots` in the same transaction; a stale key throws before any posting; the plan rows hold server values only; the active version date is `serverBusinessDate()` as `flow.md:101` says; `readLotUnits` joins the RM of the Incoming item, which the foreign key `qc_incoming_items_po_item_fkey` ties to the PO item. The commit holds seven files inside the T15 ownership |
| probe | T16 | claude:fable | `96c572957` | A scratch test outside the repository (`explain.test.ts` in the session scratch folder), run from `apps/api` with `NODE_ENV=test bun test`: it traces each read at the driver and runs `EXPLAIN (ANALYZE, BUFFERS)` of each traced statement on the track test database | 0 | Output `/tmp/qc-sampling-standard/be-explain.out`, 384 lines; the evidence file quotes its plan lines. Fixture of T11.20 (499 versions and one draft) and an Incoming of ten lots with five live and five stored plans. The reads ran on the test database, not on the development database that N11 names: the development database of the track holds no QC row, so a plan there shows nothing. The probe removed its rows (`cleanupPlanIncoming`); the worktree stayed clean |
| launch | T16 | claude:opus | `96c572957` | Orca worker `ctx_ecc79f3b2a62` in `moonfish-be`: review and evidence file, no fix; `bun run --cwd apps/api test src/test/qc src/test/middleware`; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api check:conventions`; `bun run --cwd apps/api check:arch`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | checkpoint; 0; 0; 0; 0; 1 (Status OPEN, as expected) | `aa98e46ca`: `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md`. 1010 pass in 49 files. One finding, low, older than the fork SHA: the decision route has no `bodyLimit` (S06, S22). Each abuse case AB1 to AB15 has its stopping code and its test. No dependency change |
| disposition | T16 | claude:fable | `aa98e46ca` → `0f03f5566` | The evidence file: one `Disposition:` line under finding 1; `bun run check:security -- --base 8fbfa9104 --head HEAD` twice | 0; 0 | Finding 1 rejected for this change: `incoming.route.ts` holds no `bodyLimit` at the fork SHA, the track does not change that file (N5), and all five JSON writes of the Incoming route share the gap; a limit for all five is its own change. Reported to the user as a follow-up. No code changed, so no fix dispatch. `Status: PASS`; both scans print `security-quality: PASS (116 changed files, 1 security scope(s))`. No lesson: the finding is older than the track |
| self-review BE | T16 | claude:fable (holder session), evidence by claude:opus | `0f03f5566` | `backend-security-review` checklist sections 0 to 9 in the evidence file; affected tests and `bun run --cwd apps/api typecheck:heap` of the `launch` T16 row | pass | Security checklist: authorization, SQL, input, data exposure, configuration, organization scope, fraud and integrity, identity and cost: no issue except finding 1 (rejected for this change). Gap "T09 helper missing" (N11): ERP has no shared statement-count helper; T11.5, T14.11, and T15.17 count the statements at the driver in its place. D09 review of N11: each new or changed read has its `path:line`, its statement count, and its plan line in the evidence section "D09 review (N11)". The active version read, the detail, and the `DRAFT` list use an index. The list without a filter and with `PUBLISHED` reads and sorts all rows: 0,2 ms at 500 versions; the table gets one row per publish, so no index migration (ADR 0026 section 3). The Incoming detail sends 31 statements and the decision 62, equal for a small and a large input |
| review-CODE | r1 | codex:gpt-6.2-sol (medium) | `dd0674750` | Orca reviewer `ctx_c0e825c4fead` in the detached review worktree `moonfish-review`, read only; target `git diff a0b848780..dd0674750 -- apps/api/` | REVISE; 1 medium, 8 low; open after disposition: 1 medium (F1) until the fix | `docs/reviews/2026-12-04-qc-sampling-standard-code-be-r1.md`. F1 (medium): the detail and the list read their statements outside one snapshot, so a save or a delete of the draft between two statements gives a mixed answer; accepted. Low: F2 (T15.17 does not prove the passed version) accepted; F5 (the seed step repeats the matrix insert and the date conversion) accepted; F7 (the effective date of a copied draft is not asserted) accepted; F6 (`api.md` Plan key wording) for `ARC` in T28; F3, F4, F9 rejected with the reason; F8 (a plan row can name a draft through SQL) open for `ARC`. `git status --short` clean in both worktrees after the review. No lesson yet: F1 gets its lesson with its fix |
| launch | CODE r1 fix 1 (F1, F2, F5, F7) | claude:opus | fdae785bc → fdae785bc | orca worker-start, dispatch ctx_cf5b749bed09, spec be-code-r1-fix.spec.md | stopped | Usage limit before any edit: no file change, no commit, tree clean. Resume note: relaunch the same spec. Worker findings for the next launch: the F1 driver wrapper must handle the callback form (pg-pool, outside a transaction) and the promise form (adapter-pg, inside one), pattern reject.service.test.ts:500 and stock-opname/fixtures.ts:58; test (c) must hold the active id read until the publish commits; the F7 assertions pass on the present code, so they need a break check; T11.5 needs no count change. No lesson: no mistake, an external limit |
| launch | CODE r1 fix 1 (F1, F2, F5, F7), relaunch | claude:opus | bf38340e7 → ab9a1e1c3 | orca worker-start, dispatch ctx_79e16f20c8e2, spec be-code-r1-fix-2.spec.md (stopped launch notes added) | 0 | Report msg-38-0. Orchestrator model from here: claude:opus (user switched the session model); the be reviewer stays codex, another family |
| fix | CODE r1 F1 | claude:opus | bf38340e7 → 82f7e8be2 | sampling-standard.service.test.ts F1 (a) (b) (c) red then green | 0 | detail and list run in one read-only RepeatableRead transaction, statements in sequence (service :307-333). Red before the fix: (a) cells 0, (b) ranges [], (c) page before publish with active id after. Writes keep READ COMMITTED. T11.5 counts unchanged. Lesson L498 on the feature branch |
| fix | CODE r1 F5 | claude:opus | 82f7e8be2 → ad605ee88 | service, publish, seed tests before and after | 0 | businessDateValue and insertSamplingMatrix moved to qc/internal/sampling-standard.shared.ts; callers service create and save, seed step, activeWhere. No behavior change |
| fix | CODE r1 F2 and F7 | claude:opus | ad605ee88 → ab9a1e1c3 | break checks: F2 without the passed version gives 2 reads; F7 source date and UTC date each fail 2 | 0 | T15.17 keeps one HOLD lot per input and asserts the live plan and plan_key; T11.2 and T11.3 assert 2026-12-06 at 2026-12-05T17:30Z. Worker loop: one wrapper bug (held statement stopped the watch) and one tsc error in its own test, fixed before commit |
| verify | CODE r1 fix | claude:opus | ab9a1e1c3 | bun run --cwd apps/api test (service and sampling-decision files); typecheck:heap; scan_transcript | 0 | 66 pass 0 fail; tsc clean; transcript 124 Bash calls, none forbidden. Worker gates: qc and middleware 1015 pass, conventions 0 error, arch 80 pass. check:security PASS with 117 files: evidence scan line updated from 116 (the r1 record and ledger commits added the file) |
| review-CODE | r2 | codex:gpt-6.2-sol (medium) | c8bae5ed2 | orca worker-start in moonfish-review, delta dd0674750..c8bae5ed2, dispatch ctx_a9e55abf6eb4 | 0 | APPROVED: F1, F2, F5, F7 fixed; 3 low test findings (R2-F1 harness wait, R2-F2 count outside the snapshot not caught, R2-F3 null active path), all accepted for fix dispatch 2 (test only). Record docs/reviews/2026-12-04-qc-sampling-standard-code-be-r2.md. Review worktree clean before and after |
| launch | CODE r2 fix 2 (R2-F1, R2-F2, R2-F3) | claude:opus | f2d451d69 → 5f931ed51 | orca worker-start, dispatch ctx_644f8907fae9, spec be-code-r2-fix.spec.md | 0 | Report msg-40-0 |
| fix | CODE r2 R2-F1, R2-F2, R2-F3 (test only) | claude:opus | f2d451d69 → 5f931ed51 | break checks: count outside the snapshot gives total 0; reuse of a non-null version only gives 2 reads; a never-matching interleave pattern fails in 10 s and restores the spy | 0 | readAcrossWrite bounded wait (service test :633-645); DRAFT list case (:760); null active case (sampling-decision test :568). Production files restored, empty diff. No lesson: low test gaps found by review, fixed at once |
| verify | CODE r2 fix | claude:opus | 5f931ed51 | bun run --cwd apps/api test (service and sampling-decision files); typecheck:heap; scan_transcript | 0 | 68 pass 0 fail; tsc clean; transcript 40 Bash calls, none forbidden. Worker gates: qc and middleware 1017 pass, conventions 0 error, arch 80 pass. check:security PASS with 118 files: evidence scan line updated from 117 (the r2 record added the file) |
| hand-off | T17 | claude:opus | the commit of this row | `git status --short`; the rows `review-CODE` r1 and r2, `self-review BE`, and `verify` above | pass | Track CODE review `APPROVED` at `c8bae5ed2` (r2, codex:gpt-6.2-sol, another model family than the builder). After it only one test-only commit (`5f931ed51`, R2-F1 to R2-F3, low) and docs commits follow; the whole-branch CODE review of O7 covers that delta. No push and no track PR now (user 2026-12-05: local first); the PR later needs the label `golden-fixture-approved` (N8). User answers 2026-12-05: boundary to ARC and the local merge of both tracks approved; F8 accepted as a follow-up. Next `ARC` (Kujangga) for T39 and T35. BE stops |
| task | T50 | claude:opus (ARC, BE) | `a25b9acf4` → `e10fe5ed7` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts src/test/qc/incoming/incoming.body-limit.test.ts`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test:migration` | 0; 0; 0 | RED then GREEN: T50.1 (plan row names a draft → 23514 `qc_decision_sampling_plans_published_standard`), T50.2 (U+0000 → 422, `test.each`), T50.3 (body over 2 MiB → 413 before `validate("json")` on all seven Incoming JSON writes). Commits `81c54c756`, `7ee63de4c`, `e10fe5ed7` (QA Q4, Q5, Q6) |
| task | T47 | claude:opus (subagent) | `e10fe5ed7` → `523a6e1ba` | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts src/test/qc/incoming/incoming.routes.test.ts` | 0 | T47.1–T47.8: one `app.request` case per clause of BB2, BB3, BB4, BB7, BB8, BB10, BB11 with status, code, and the unchanged state (QA Q13). 74 and 29 pass |
| task | T53 | claude:opus (ARC, BE) | `3d8037238` → `50ed20d36` | `bun test src/qc/sampling-standard/sampling-standard.schema.test.ts` (shared); `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard` | 1 then 0; 1 then 0; 0 | RED: T53.1 parsed an unknown key; T53.2 answered 200. GREEN after `z.strictObject`: 16 shared, 75 route, 134 web logic tests. The web client sends only the two keys (QA Q17) |

### fe track (FE)

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | T18, T19 | codex:gpt-6.2-astra (high) | `9d5528e78` | Orca worker `ctx_e08dabbf53d6` in `moonfish-fe`; the commands a to h of the spec | succeeded | Report in 9 minutes, two commits, clean tree, no process left. The spec quotes AC29, AB8, the list loading mode row, and the cases T19.1 to T19.6 |
| task | T18 | codex:gpt-6.2-astra (high) | `9d5528e78` → `88e084309` | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts`; `bun run --cwd apps/web typecheck:heap` | 1 then 0; 0 | RED: 30 pass, 2 fail ("expected [ …(22) ] to have a length of 21 but got 22", and the unknown scope). GREEN: 32 pass. The key `qc:sampling-standard:manage` has the scope `qc-sampling-standard`, label "QC — Standar Sampling" |
| task | T19 | codex:gpt-6.2-astra (high) | `88e084309` → `a59a1fc1f` | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun run --cwd apps/web test:logic src/test/qc src/test/rbac`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 0; 0; 0; 0; 0 | RED: 107 fail (the three modules do not exist). GREEN: 109 pass. Cases T19.1 to T19.6, one named test or table row per clause. Typecheck: two test-only errors first, then clean. Conventions: 0 errors, one old F005 warning outside this change. Arch 10 pass. QC and RBAC logic 600 pass. Greps: no hit on 578 added lines. Exports: `list`, `detail`, `create`, `save`, `publish`, `remove`; `samplingStandardKeys`, `samplingStandardQueries`; `useSamplingStandardAttemptSlot` and the four write hooks |
| verify | T18, T19 | claude:fable | `a59a1fc1f` | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap` | 0; 0 | 4 files, 141 pass. The orchestrator read the three source files and the test mocks: each test mocks only the layer below it (FQ03); the six `postReplayCodes` equal `flow.md` → Idempotency |
| launch | T38, T40 | codex:gpt-6.2-astra (high) | `8d356e428` | Orca worker `ctx_bac2f7d4d5be` in `moonfish-fe`; the commands a to l of the spec | succeeded | Report in 14 minutes, two commits, clean tree, no process left. The spec quotes N12, N16, the cases, the permission matrix, the States section, and the `frontend-design` Checklist (L390) |
| task | T38 | codex:gpt-6.2-astra (high) | `8d356e428` → `414c1e5c4` | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard.route.test.ts src/test/qc/sampling-standard/sampling-standard-version.route.test.ts`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-shell.test.tsx`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web build` | 1 then 0; 1 then 0; 2 then 0; 0 | RED: the route and shell modules do not exist (0 tests collected). GREEN: 10 logic and 11 UI tests, cases T38.1 to T38.4. The first typecheck failed until the build wrote `routeTree.gen.ts`. Both routes guard with `qc:incoming:read` and raise a 403 for "Akses Ditolak" (`ui.md` → States). Shells only: title, skeleton, error with "Coba lagi", not-found, back link |
| task | T40 | codex:gpt-6.2-astra (high) | `414c1e5c4` → `ed5393faf` | `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.queries.test.ts src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming-scope.test.ts src/test/qc/incoming/use.incoming.test.tsx src/test/qc/handover/use.handover-lot-versions.test.tsx`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 0; 0; 2 then 0; 0; 0; 1 then 0 | RED: 8 fail, 19 pass, 2 files without `incoming-scope`. GREEN: 57 pass, cases T40.1 to T40.6. Still green: 713 logic and 158 UI tests. The greps first named 7 FD05 hits in touched reads; the worker moved them to `QueryClient.query`; last run 0 hits. Key `scopedDetail(slug, scope)`, watcher `watchIncomingScope` started in `router.tsx`, guard in the query function and as `isCurrent` of `apiFetch`. Six existing test files changed, each in the T40 row |
| verify | T38, T40 | claude:fable | `ed5393faf` | `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/rbac`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web typecheck:heap` | 0; 0; 0 | 62 files, 950 logic tests pass; 16 files, 158 UI tests pass. The orchestrator read both route files, both shells, and the T40 source diff. Open for the track CODE review: the route guard is a new function beside `requirePermission`, and the loader reads with `staleTime: "static"`. `visual:` checks wait for the user's yes (N9) |
| launch | T21 | codex:gpt-6.2-astra (high) | `c8ddd808b` | Orca worker `ctx_f53c0a3dfd99` in `moonfish-fe`; the commands a to h of the spec | succeeded | One commit, clean tree, no process left, no change to a T19 hook. The reflog holds only the commit. The spec quotes N9, N12, N15, the cases T21.3 to T21.13, the version Elements, the permission matrix, the States section, and the `frontend-design` Checklist (L390) |
| task | T21 | codex:gpt-6.2-astra (high) | `c8ddd808b` → `924d2f2a1` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-page.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 0; 0; 0; 0; 0; 0 | RED: 56 of 57 tests failed (only the not-found state of T38 passed). GREEN: 60 tests, cases T21.3 to T21.13. New files: `sampling-standard.labels.ts`, `sampling-standard-info.tsx`, `sampling-standard-matrix.tsx`, `sampling-standard-actions.tsx`. The page owns the attempt slot (N15). The create marker is the router state `samplingStandardCreatedSlug` (N12); T20 sets it. Conventions: 0 errors, 1 old F005 warning. `visual: /qc/sampling-standard/$slug` waits for the user's yes (N9) |
| verify | T21 | claude:fable | `924d2f2a1` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap` | 0; 0; 0 | 2 files, 71 UI tests pass; 5 files, 119 logic tests pass; no type error. The orchestrator read the page component and the test setup with the T21.10 and T21.13 tests: each asserts the key, the payload, and the count of writes. Open for the track CODE review: the page augments `HistoryState` of the router in a component file, and reads `useRouter({ warn: false })` |
| launch | T20 | codex:gpt-6.2-astra (high) | `bcdc46f45` | Orca worker `ctx_3126d0963b77` in `moonfish-fe`; the commands of the spec | succeeded | One commit, clean tree, no process left, no change to a T19 hook, a T21 file, or a T38 assertion. The spec quotes N9, N12, N15, the cases T20.1 to T20.13, the list Elements, the permission matrix, the list loading mode, the States section, and the `frontend-design` Checklist (L390) |
| task | T20 | codex:gpt-6.2-astra (high) | `bcdc46f45` → `6e128fd58` | `bun run --cwd apps/web test:logic src/test/layout/sidebar.permissions.test.ts`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/layout`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 1 then 0; 0; 0; 2 then 0; 0; 0; 0 | RED: 4 sidebar tests and all 47 screen tests failed. GREEN: 3 sidebar tests (T20.2) and 47 screen tests (T20.3 to T20.10, T20.12, T20.13). The page owns the create slot and the draft probe (N15). The create sets the router state `samplingStandardCreatedSlug` (N12). Orchestrator finding, accepted: the list hides the shared pager and builds its own with number buttons, and it adds a row click through a DOM query. Cause: case T20.4 named a button "2" (lesson L495, plan change `7a799466d` on the feature branch). A fix dispatch follows |
| fix | T20 (fix 1) | codex:gpt-6.2-astra (high) | `584674b78` → `fe863a22d` | Orca worker `ctx_3ca5733f96d1`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/layout`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 0; 0; 0; 0; 0; 0 | RED: 3 changed tests failed (T20.4 found no "Halaman berikutnya"; T20.13 found no shared size select). GREEN: 46 tests. The list now uses the built-in pager of `DataTable`, and `DataTablePagination` alone for an empty page with a total above 0. The feature pager, `openRow`, and the row click test are gone. Lesson L495 |
| verify | T20 | claude:fable | `fe863a22d` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/layout`; `bun run --cwd apps/web typecheck:heap` | 0; 0; 0 | 3 files, 117 UI tests pass; 15 files, 397 logic tests pass; no type error. The orchestrator read the list page, the list table before and after the fix, and the T20.4 tests. `visual: /qc/sampling-standard` waits for the user's yes (N9) |
| launch | T22 | codex:gpt-6.2-astra (high) | `a823e5f8f` | Orca worker `ctx_124f0fbc6bad` in `moonfish-fe`; the commands of the spec | succeeded | One commit, clean tree, no process left, no change to a T19 hook. The spec quotes N9, N12, N15, the cases T22.1 to T22.16, the version Elements, the Forms and States sections, the permission matrix, and the `frontend-design` Checklist (L390) |
| task | T22 | codex:gpt-6.2-astra (high) | `a823e5f8f` → `b81fe0eb1` | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard-form.test.ts`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-edit.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 1 then 0; 0; 0; 2 then 0; 0; 0; 0 | RED: the form module did not exist (0 tests collected); 50 of 51 UI tests failed on a missing "Ubah". GREEN: 8 logic tests (T22.1 to T22.3) and 61 UI tests (T22.4 to T22.16). The form schema extends `RequestQCSamplingStandardSaveBaseSchema` and runs `validateQCSamplingStandardSave` (FF02, L397). The page owns the save slot (N15). Changed T21 test: T21.5 also asserts "Ubah", and the file mocks `useBlocker`. Choice for the reviewers: a draft whose last range is closed opens in the editor as an open range, and "Simpan" sends `lot_max` null. `visual:` checks of the edit mode wait for the user's yes (N9) |
| verify | T22 | claude:fable | `b81fe0eb1` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap` | 0; 0; 0 | 4 files, 178 UI tests pass; 6 files, 127 logic tests pass; no type error. The orchestrator read the form schema, the converter, and the head of the edit form. Open for the track CODE review: `sampling-standard.schema.ts` imports `rangeStart` from `sampling-standard-form.ts`, which imports a type back |
| launch | T23 | codex:gpt-6.2-astra (high) | `2e9265c47` | Orca worker `ctx_c7071e3fc1b5` in `moonfish-fe`; the commands of the spec | succeeded | One commit, clean tree, no process left. No query, service, hook, or dialog file changed. The spec quotes N9, the cases T23.1 to T23.8, the Incoming detail Elements, the permission matrix, the States section, and the `frontend-design` Checklist (L390) |
| task | T23 | codex:gpt-6.2-astra (high) | `2e9265c47` → `389f5f7d0` | `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 0; 0; 0; 0; 0; 0 | RED: 41 new tests failed (no plan cell, no "Langkah Hitung", no Riwayat suffix). GREEN: 42 new cases T23.1 to T23.8; 103 tests in the folder. New file `incoming-sampling-plan.tsx`; the Riwayat line is in `LotEvents` of `incoming-lots.tsx`. Every plan value comes from the detail answer; T23.8 proves one detail read for five lots with open steps. `visual: /qc/incoming/$slug` waits for the user's yes (N9) |
| verify | T23 | claude:fable | `389f5f7d0` | `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck:heap` | 0; 0; 0 | 19 files, 361 UI tests pass; 32 files, 398 logic tests pass; no type error. The orchestrator read `incoming-sampling-plan.tsx` in full. Open for the track CODE review: the Ac note shows when `ac` is below `cell_ac` (a comparison of two returned values), and the new file uses two-space indents |
| launch | T24 | codex:gpt-6.2-astra (high) | `d4fa76a2c` | Orca worker `ctx_665e3e4180e4` in `moonfish-fe`; the commands of the spec | succeeded | One commit, clean tree, no process left. The worker asked one question (`msg_23def3671c0a`): a spec rule emptied the slot at a terminal reload, against N10. The orchestrator answered with N10: at a 403 or 404 with an unchanged scope the attempt stays, with only "Periksa Akses". The spec quotes N7, N9, N10, N16 and the cases T24.1 to T24.23 |
| task | T24 | codex:gpt-6.2-astra (high) | `d4fa76a2c` → `d0bfc30fe` | `bun run --cwd apps/web test:logic src/test/qc/incoming`; `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx src/test/qc/incoming/incoming-detail-decision.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/auth src/test/rbac src/test/layout`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web build`; `bun run check:parity`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` | 1 then 0; 1 then 0; 0; 0; 0; 0; 0; 0; 0; 0 | RED: logic 10 failed, dialog 22 failed, page 14 failed; the control on the old code failed 12, 45, and 29. GREEN: 118 logic tests, 84 dialog and page tests, cases T24.1 to T24.23. The page owns the attempt slot (`useIncomingDecide` in `ScopedIncomingDetail`); a scope change remounts the page and releases the slot. New files `incoming-errors.ts` and `incoming-detail-decision.test.tsx`. The report holds the Elements and permission matrix audit (L230). `visual: Keputusan Kualitas` waits for the user's yes (N9) |
| verify | T24 | claude:fable | `d0bfc30fe` | `bun run --cwd apps/web test:logic src/test/qc/incoming`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web typecheck:heap` | 0; 0; 0 | 8 files, 118 logic tests pass; 21 files, 446 UI tests pass; no type error. The orchestrator read the hook, service, and page diff and the cases T24.20 to T24.23. T24.21 asserts the kept key and payload, T24.22 asserts each committed frame. Open for the track CODE review: the `selectAtom` selector of `decisionSession` counts a revision per scope change, the `saved` dependency of the page effect, and the T23.8 fixture key `purchase:local:read` |
| launch | T25 | codex:gpt-6.2-astra (high) | `14238ee6a` → `bcf181a44` | Orca worker `ctx_456e31a2af3c` in `moonfish-fe`, security checkpoint without a fix; `bun run --cwd apps/web test:logic src/test/qc src/test/layout src/test/rbac`; `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web typecheck:heap`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | checkpoint; 0; 0; 0; 0; 1 | The worker wrote `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` with `Status: OPEN`: 0 high, 4 medium, 3 low findings. 921 logic tests and 440 UI tests pass. The scan fails only on the status line (0 source findings), as the spec expects for an open checkpoint. Clean tree, no process left |
| security | T25 | claude:fable | `bcf181a44` | Disposition of the seven findings: read of `incoming-decision-dialog.tsx`, `use.sampling-standard.ts`, `sampling-standard.queries.ts`, the route guard, the plan notes N7, N15, N16, and `ui.md` → States | 2 accepted, 5 rejected | Accepted: finding 2 (a grant change that returns inside one render keeps a standard attempt; `ui.md` → States drops the key at each change of the session) and finding 4 (the decision dialog keeps the HOLD balance of its open and sends the lot `version` of the latest reload; a T24 regression from note N7; plan change T24.24, lesson L496). Rejected with evidence: 1 (the standard has no row scope per session; N16 scopes the Incoming detail alone), 3 (N15: a route refusal ends the attempt; `ui.md` → States, "No permission"), 5 (rule FS06 forbids a stack trace and asks a generic text for an unknown error; the code has it; the message of an `ApiClientError` is the present ERP pattern), 6 (the lookup per Incoming exists at the fork SHA; T40 changed only its scope arguments), 7 (`apps/web/src/hooks/use-command-outcome.ts` has no change in this track; a shared-layer follow-up for the user). A fix dispatch goes to the `fe` executor |
| launch | T25 fix 1 | codex:gpt-6.2-astra (high) | `8932b9af6` | Orca worker `ctx_2d13dd120feb` in `moonfish-fe`, the continuation of the security checkpoint; the commands of the spec | succeeded | Four commits, clean tree, no process left. The worker asked one question (`msg_491b573aa38e`): the caller `incoming-detail.tsx` of the moved session hook was outside the write list. The orchestrator allowed its import line and its hook call only |
| task | T25 fix 1 | codex:gpt-6.2-astra (high) | `8932b9af6` → `10bee1ee2` → `db8b44a09` → `bfbadb275` → `0d1bdcf45` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/auth src/test/rbac src/test/layout`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`; `bun run --cwd apps/web build`; `bun run check:parity`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | 1 then 0; 1 then 0; 1 then 0; 0; 0; 0; 0; 0; 0; 0; 0 twice | Fix A (finding 4, `10bee1ee2`): RED 6 failed on T24.24; the dialog now compares the lot `version`, the HOLD quantity, and the plan key, and sends the lot `version` of the shown row. Fix B (finding 2, `db8b44a09`): RED 4 UI and 4 logic tests failed; the new file `features/qc/use.qc-session.ts` holds the session revision, and the four standard writes and the decision use it as the identity of an attempt. Evidence file with the seven dispositions and `Status: PASS` (`bfbadb275`, `0d1bdcf45`). Scan: `security-quality: PASS (142 changed files, 1 security scope(s))` |
| verify | T25 fix 1 | claude:fable | `0d1bdcf45` | `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/auth src/test/rbac src/test/layout`; `bun run --cwd apps/web typecheck:heap`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | 0; 0; 0; 0 | 21 files, 457 UI tests pass; 95 files, 1416 logic tests pass; no type error; the scan prints the PASS line that `Re-review:` holds. The orchestrator read the production diff of both fixes: seven files, each inside the write list of the spec and the answer |
| self-review FE | T25 | claude:fable (holder session), evidence by codex:gpt-6.2-astra (high) | `0d1bdcf45` | `frontend-security-review` checklist sections 1 to 10 in `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md`; affected tests and `bun run --cwd apps/web typecheck:heap` | pass | Seven findings: 0 high, 4 medium, 3 low. Two accepted and fixed (2, 4), five rejected with evidence (1, 3, 5, 6, 7). Sections 2 to 6, 9, and 10: no issue or N/A. Each route-side item is "verify after merge" for the whole-branch CODE review. Finding 7 (the mutation cache of the shared outcome layer) goes to the user as a follow-up. `visual:` checks stay open until the user's yes (N9). The security gate of the `fe` track is closed |
| review-CODE | r1 | claude:opus | `a1844a572` | Orca reviewer `ctx_aacb32ff829e` in the detached review worktree `moonfish-review`, read only; target `git diff a0b848780..a1844a572 -- apps/web/` | REVISE; 1 medium, 8 low; open after disposition: 1 medium (F1) until the fix | `docs/reviews/2026-12-04-qc-sampling-standard-code-fe-r1.md`. F1 (medium): the create marker stays in `history.state`, so a reload shows a false notice. Accepted: F1, F2, F3, F4, F7, F8. Accepted risks: F5 (the editor opens a closed last range on save) and F9 (indent width). F6 (the row click of `ui.md:49`) waits for the user; lesson L497 on the feature branch. The reviewer accepts all seven security dispositions. Both worktrees stayed clean. A fix dispatch goes to the `fe` executor |
| launch | CODE r1 fix | codex:gpt-6.2-astra | `3021fd58c` | Orca worker `ctx_e742bce6f24d` in `moonfish-fe`; the commands of the spec | succeeded | Five commits, clean tree, no process left. The reflog shows commits only. The spec quotes the accepted findings F1, F2, F3, F4, F7, F8 of the r1 review file |
| fix | CODE r1 fix | codex:gpt-6.2-astra | `3021fd58c` → `4b279cac7` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/auth src/test/rbac src/test/layout`; `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web typecheck:heap`; `bun run --cwd apps/web check:conventions`; `bun run --cwd apps/web check:arch`; `bun run --cwd apps/web build`; `bun run check:parity`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | 1 then 0; 0; 0; 2 then 0; 0; 0; 0; 0; 0 | F1 (`4e0b7aa05`): RED 4 fail of 186 (the marker stays in the history state; a remount shows the create path again). GREEN 186. The page keeps the create origin at mount and replaces the history entry without the marker. F2 (`f5e009305`): the guard moved to `features/qc/sampling-standard/require-sampling-standard-read.ts`; both routes use it. F3: `HistoryState` in `router.tsx`, `useLocation`, shell test in a real router with a mocked service. F4 (`edba232dc`): READ hooks, `skipToken` probe gate, `useSamplingStandardTableState`. F7 and F8 (`472465930`): registry key `purchase:po:local:read` in four fixtures; one lean T19.6 case (1416 → 1415 logic tests). The first typecheck failed on two TS2339 in a synthetic test route; fixed. Scan line: PASS, 144 changed files |
| verify | CODE r1 fix | claude:fable | `4b279cac7` | `bun run --cwd apps/web test:ui src/test/qc src/test/ui/table-search-loading.test.tsx`; `bun run --cwd apps/web test:logic src/test/qc src/test/purchase/tracking src/test/auth src/test/rbac src/test/layout`; `bun run --cwd apps/web typecheck:heap`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | 0; 0; 0; 0 | 461 UI tests in 21 files; 1415 logic tests in 95 files; no type error; the scan line equals line 58 of the evidence file. The orchestrator read the guard, the route file, the marker code, and the read hooks. It corrected one stale sentence of the evidence file: the T23.8 fixture now uses the registry key (F7) |
| review-CODE | r2 | claude:opus | `0f055f916` | Orca reviewer `ctx_63aacd5bac08` (a new session) in the detached review worktree `moonfish-review`, read only; target the delta `git diff a1844a572..0f055f916 -- apps/web/` with the r1 review file | APPROVED; 1 low; open after disposition: none above low | `docs/reviews/2026-12-04-qc-sampling-standard-code-fe-r2.md`. The six accepted findings of r1 are fixed. The one-shot create marker holds under strict mode, a remount, Back, Forward, and a reload (reasoned from the router source, not seen in a browser). F10 (low): the `skipToken` gate of the draft probe has no test of its own; accepted, fix dispatch 2. `git status --short` clean in both worktrees after the review |
| launch | CODE r2 fix | codex:gpt-6.2-astra | `84cf3882c` | Orca worker `ctx_232c18b2a36e` in `moonfish-fe`; the commands of the spec | succeeded | One test-only commit, clean tree, no process left. The reflog shows the commit only. The spec quotes finding F10 of the r2 review file |
| fix | CODE r2 fix | codex:gpt-6.2-astra | `84cf3882c` → `92a3cd497` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx`; `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck:heap`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | 1 then 0; 0; 0; 0 | F10: the case "T20.6 hides create for a reader with no draft" asserts the exact call list `[[firstPage]]` (`sampling-standard-list-page.test.tsx:212`). Break check (L009): with the ungated `queryFn` the case fails on a second call `{ status: DRAFT, take: 1 }`, 46 pass and 1 fail; with `skipToken` restored 47 pass. No production file changed. Scan line: PASS, 145 changed files (the r2 review file is the new file) |
| verify | CODE r2 fix | claude:fable | `92a3cd497` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard`; `bun run check:security -- --base 8fbfa9104 --head HEAD` | 0; 0 | 186 UI tests in 4 files. The commit adds one line in one test file. The orchestrator set the scan line of the evidence file to 145 changed files in the commit of this row; a rerun after that commit prints the same line |
| hand-off | T26 | claude:fable | the commit of this row | `git status --short`; the rows `review-CODE` r1 and r2, `self-review FE`, and `verify` above | pass | Track CODE review `APPROVED` at `0f055f916` (r2, claude:opus, another model family than the builder). After it only one test-only commit (`92a3cd497`, finding F10, low) and docs commits follow; the whole-branch CODE review of O7 covers that delta. No push and no track PR now: the user said "lanjutin di local dulu sampai semua selesai baru push" (2026-12-05), so the hand-off goes on this local SHA. Open for the user: F6 (row click of `ui.md:49`, low) and the `visual:` checks (N9). Next `ARC` (Kujangga) for T39. The boundary question FE to ARC waits for the be hand-off, because a question now stops the orchestration of the running be track. FE stops |
| verify QA | T36 | Codex (QA) | `056ed5518` | Full backend and frontend verification, API migrations, strict parity, security scan, golden fixture check | Automated gates pass; evidence reconciliation blocked | API 12,273, shared 3,048, migration 754 pass / 3 skip, web logic 6,024, web UI 4,902. Security scan PASS on `4703c3476` with 196 files and 2 scopes. The BE and FE records show 118 and 145 files with one scope each. BE and FE own the evidence updates. CODE branch reviewer selected by Mikael: AGY Gemini 4 Neon High, effort high. Review waits for the updated evidence |
| black box QA | T30 | Codex (QA) | `056ed5518` | API route and jsdom UI evidence in [QA report](../qa/2026-12-06-qc-sampling-standard.md) | 32 PASS, 8 coverage gaps; gate open | AC1–AC40 mapped by filename and test name. Gaps in AC2–AC4, AC7–AC8, AC10–AC11, and AC39. Browser excluded by user |
| white box QA | T31 | Codex (QA) | `056ed5518` | BR1–BR16, AB1–AB15, security evidence and isolated jsdom grant-revocation probe | 14/16 BR and 15/15 AB pass; gate open | BR12 has the documented legacy-key exception. BR14 fails live access revocation. The probe confirmed that notes and actor email remain visible after the grant change. FE owns Q1 |
| self-review QA | T32 | Codex (QA) | `056ed5518` → this report commit | QA report row coverage, named decision and finding statuses | FAIL; release sign-off withheld | Mikael, 2026-12-06. The report has 40 BB, 16 WB, and 15 AB rows. QA final reviewer selected by Mikael: Claude Code Sonnet, effort low. Final review waits for T36 and remediation. Lessons: Q1 belongs with its fix. Fold due: 110 active lessons |
| task | T46 | claude:opus | `99cb9edae` → `a25b9acf4` | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-access.test.tsx`; `test:ui src/test/qc src/test/layout`; `test:logic src/test/qc`; `typecheck:heap` | 1 then 0; 0; 0; 0 | RED without the page guard. `useRequireSamplingStandardRead()` throws the route denial (403) on a mounted page when the read grant goes; `watchSamplingStandardScope` removes the `qc.sampling-standard` reads on a scope change (QA Q1, FS01) |
| task | T48 | claude:opus | `523a6e1ba` → `7e84a0053` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx` | 0 | T24.10 now uses two counted `PCS` lots with applicable plans (QA Q15, AC39) |
| task | T49 | claude:opus | `7e84a0053` → `5b741b9c6` | `bun run --cwd apps/web test:ui src/test/qc`; `typecheck:heap` | 1 then 0; 0 | Plan cell right-aligned (Q8); sticky dialog footer (Q9); HOLD once per lot (Q10); the back link and the confirmed delete return to the list search (Q11, T49.1 two cases). 533 UI and 413 logic tests in `src/test/qc` and `src/test/layout` |
