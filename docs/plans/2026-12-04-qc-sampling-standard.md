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
| ARC | Kujangga | T4, T5, T34, T6, T7, T8; records: T35, T27, T28, T29 | Start bundle approved and committed (T34). `self-review ARC` row. Contract SHA (T6) with the `packages/shared` gate green and the PRD row `contract-locked`. Test reset (T7), the fork SHA. Records: track merges and PRD row `built` (T35), seed (T27), module docs `implemented`, PRD row `qa`, Postman, product terms (T28) | After T8: BE (Kujangga), FE (Kujangga). After T29: QA (Mikael) |
| BE | Kujangga | T9–T15, T37, T16, T17 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track CODE review `APPROVED`, track PR open on `feature/qc-aql-engine` | ARC (Kujangga) for T35 |
| FE | Kujangga | T18, T19, T21, T20, T22–T26 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review, track CODE review `APPROVED`, track PR open on `feature/qc-aql-engine` | ARC (Kujangga) for T35 |
| QA | Mikael | T36, T30–T33 | Integration baseline green (T36), CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

One holder holds `BE` and `FE`. So the agent reviewer of another model family is the track CODE
reviewer alone (`docs/team.md` → Review rules, item 2).

## Gate order

A gate is not a task (`feature-plan` task rule 6). This list fixes where each gate runs.

1. Plan gate: the approval commit T34 comes before T6 (`bun run check:plan-gate`).
2. Per track, after its last build task: the security checkpoint (T16, T25), then the track CODE
   review loop. T17 and T26 start only after `APPROVED`.
3. T35 merges both track PRs. T27 and T28 follow.
4. T36, in the QA holder's session: the integration baseline (`orchestrator` O7 step 1), then the
   CODE branch review loop on the records head.
5. T30 and T31 start only after T36 is green and the CODE branch review is `APPROVED`.
6. QA final review round on the report commit (T32). Then `branch-finish` (T33).

`branch-finish` §2 reuses the T36 baseline when each later commit adds only the QA report,
review records, or ledger rows. A fix commit after T36 needs a new baseline for its scope.

## Commit attribution

`ARC` and `QA` have different holders. The integration PR author is the `QA` holder. So each
`ARC`, `BE`, and `FE` commit needs one of two proofs (`docs/team.md` → Position guard): a PR into
`feature/qc-aql-engine` whose author holds the position, or a verified signature.

- This checkout has no signing key: `git log --format=%G?` prints `N` for every commit.
- Path of this plan: the PR. The first push publishes `feature/qc-aql-engine` at the base commit
  `4199180f1`. Each group of `ARC` commits goes to `feature/qc-aql-engine-arc-<n>`, and Kujangga
  opens its PR into `feature/qc-aql-engine`. The merge is a merge commit, so every SHA stays.
- ARC PR 1 holds the docs commits, T34, T6, and T7. ARC PR 2 holds T35 ledger rows, T27, and T28.
- The `be` and `fe` track PRs carry the `BE` and `FE` commits.
- `QA` pushes its own commits (`docs/qa/`, review records, ledger rows).
- Each push and each PR needs the user's go-ahead for that branch (L173).
- `ASSUMPTION`: the user accepts this path in the start bundle. The other path is a signing key,
  and it needs new commits for the unsigned work.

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
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_sampling_standard/migration.sql`, `packages/shared/src/enums.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts`, `docs/prd/README.md` (the row: `contract-locked`, `Next: BE, FE`) | `backend-database`, `backend-module`, `backend-auth` | D01, D11, D13, D14, G12, H01, H06, H07, S01, S22, L111, L212, L338, L339, L397 | One contract-lock commit; it writes nothing under `apps/api/src/` (flow §6.2). Two phases (`orchestrator` O4): schema edit, then `migrate dev --create-only` by the main session, then SQL review (N1). Commands, each from the repo root: `(cd apps/api && env DATABASE_URL=<track dev db> bunx prisma migrate deploy)`; the same with `migrate status`; `(cd apps/api && bunx prisma generate)`; `(cd apps/api && env DATABASE_URL=<track test db> bunx prisma migrate deploy)`; `bun run --cwd apps/api test:migration`; the guard probe T6.14; `(cd packages/shared && bun test src/qc src/rbac)` (cases T6.1–T6.13 fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T34 |
| T7 | contract | ARC | backend data (test reset) | `apps/api/src/test/setup.ts` | `backend-database`, `backend-testing` | D11, L144, L290 | Not part of the lock (flow §6.2 step 2); the file is ARC-owned (flow §6.3, Backend data). Case T7.1 fails before the edit and passes after it. Then `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/qc/reset-database.test.ts`; `bun run --cwd apps/api typecheck`. The T7 commit is the fork SHA; the orchestrator session records both SHAs in `Execution Context` afterwards | T6 |
| T8 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA (T6, the hand-off SHA of `feature-plan` step 10), fork SHA (T7), ARC PR 1 (Commit attribution), next BE (Kujangga) and FE (Kujangga). ARC stops until the T17 and T26 hand-offs | T6, T7 |
| T9 | be | BE | tests (database) | `qc/sampling-standard/sampling-standard.fixture.ts` (test), `qc/sampling-standard/sampling-standard.database.test.ts` (test), `qc/sampling-standard/sampling-standard.locks.test.ts` (test), `qc/sampling-standard/sampling-standard.reset.test.ts` (test), `migration/qc-sampling-standard.migration.test.ts` (test), `qc/qc.fixture.ts` (test) | `backend-database`, `backend-testing` | D11, D13, D14, G12, S17, T01, T07, T11, L036, L133, L153, L261, L428, L430, L434, L436 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts src/test/qc/sampling-standard/sampling-standard.locks.test.ts src/test/qc/sampling-standard/sampling-standard.reset.test.ts` (cases T9.1–T9.16 and T9.18–T9.24); `bun run --cwd apps/api test:migration` (case T9.17); `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking` still green; `bun run --cwd apps/api typecheck`. A failing guard goes back to ARC as a contract change | T8 |
| T10 | be | BE | calculation | `qc/internal/sampling-plan.calc.utils.ts`, `qc/internal/sampling-template.shared.ts`, `qc/sampling-standard/sampling-plan.calc.test.ts` (test), `qc/sampling-standard/sampling-template.test.ts` (test), `golden/sampling-plan.json` (test), `golden/sampling-plan.golden.test.ts` (test), `arch/golden-fixtures.arch.test.ts` (test, the exact folder list at :262) | `backend-dev-flow`, `backend-testing` | A09, T01, T13, L148, L267 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-plan.calc.test.ts src/test/qc/sampling-standard/sampling-template.test.ts src/test/golden` (cases T10.1–T10.6 fail first). `bun run --cwd apps/api check:arch` (P1 finds the `*.calc.utils.ts` file). After the task commit: `bun run check:golden`, which reads the committed fixture (N8). `bun run --cwd apps/api typecheck` | T8 |
| T11 | be | BE | service | `qc/sampling-standard/sampling-standard.schema.ts`, `qc/sampling-standard/sampling-standard.service.ts`, `qc/internal/sampling-standard.shared.ts`, `qc/sampling-standard/sampling-standard.fixture.ts` (test), `qc/sampling-standard/sampling-standard.service.test.ts` (test), `qc/sampling-standard/sampling-standard.idempotency.test.ts` (test) | `backend-module`, `backend-database`, `backend-testing` | A02, D03, D09, D10, D12, D13, D14, E03, S11, S14, T01, T07, T08, T09, L232, L305, L381, L423, L437 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.service.test.ts src/test/qc/sampling-standard/sampling-standard.idempotency.test.ts` (cases T11.1–T11.19 fail first): list, detail, create, save, and delete. `bun run --cwd apps/api typecheck` | T9, T10 |
| T12 | be | BE | service (publish) | `qc/sampling-standard/sampling-standard.service.ts`, `qc/sampling-standard/sampling-standard.publish.test.ts` (test) | `backend-database`, `backend-testing` | D12, D14, S11, S14, T01, T07, T08, L036, L232, L381 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.publish.test.ts` (cases T12.1–T12.12 fail first). `bun run --cwd apps/api typecheck` | T11 |
| T37 | be | BE | service (first version step) | `qc/internal/sampling-standard-seed.shared.ts`, `qc/sampling-standard/sampling-standard.seed.test.ts` (test) | `backend-database`, `backend-testing` | D03, D13, D14, T07, L431 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts` (cases T37.1–T37.7 fail first): the six start states of `data.md` → Seed, with a held table lock (N6). `bun run --cwd apps/api typecheck` | T12 |
| T13 | be | BE | endpoint | `qc/sampling-standard/sampling-standard.controller.ts`, `qc/sampling-standard/sampling-standard.route.ts`, `qc/qc.route.ts`, `apps/api/src/app.ts` (`OMIT_BODY`), `qc/sampling-standard/sampling-standard.routes.test.ts` (test) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S03, S06, S22, T02, T11 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts` (cases T13.1–T13.10; 401 and 403 fail first). `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build`, then `bun run --cwd apps/web typecheck` | T12 |
| T14 | be | BE | service (Incoming read) | `qc/incoming/incoming.service.ts`, `qc/internal/lot-unit.shared.ts`, `qc/internal/sampling-standard.shared.ts`, `qc/incoming/incoming.sampling-plan.test.ts` (test), `qc/incoming/incoming.routes.test.ts` (test) | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | D09, H06, S01, S05, T01, T02, T09, L174, L414 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-plan.test.ts src/test/qc/incoming/incoming.routes.test.ts` (cases T14.1–T14.12 fail first). `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T11 |
| T15 | be | BE | service (decision write) | `qc/incoming/incoming.service.ts`, `qc/internal/qc.shared.ts`, `qc/incoming/incoming.sampling-decision.test.ts` (test), `qc/incoming/incoming.sampling-decision.race.test.ts` (test), `qc/incoming/incoming.routes.test.ts` (test) | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing`, `backend-security-review` | D03, D09, D12, D14, S01, S10, S11, T02, T07, T08, T09, T11, L167, L222, L381, L429, L432 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-decision.test.ts src/test/qc/incoming/incoming.sampling-decision.race.test.ts src/test/qc/incoming/incoming.routes.test.ts` (cases T15.1–T15.18 fail first). `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T14 |
| T16 | be | BE | self-review | `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; the security evidence file; ledger row `self-review BE` with the security checklist and the D09 review of N11. No full gate here | T13, T15, T37 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Track CODE review `APPROVED` (agent reviewer of another model family). Track PR `feature/qc-aql-engine-be` → `feature/qc-aql-engine`; the push needs the user's go-ahead (L173). The PR carries the golden fixture, so it needs the label `golden-fixture-approved` (N8). Next ARC (Kujangga) for T35. BE stops | T16 |
| T18 | fe | FE | auth | `features/rbac/permission/permission-scopes.ts`, `test/rbac/permission-scopes.test.ts` | `frontend-auth`, `frontend-testing` | FS01, FQ01 | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts` (red at the contract SHA, then green): the key `qc:sampling-standard:manage` has the scope "QC — Standar Sampling". `bun run --cwd apps/web typecheck` | T8 |
| T19 | fe | FE | api-client | `features/qc/sampling-standard/sampling-standard.service.ts`, `features/qc/sampling-standard/sampling-standard.queries.ts`, `features/qc/sampling-standard/use.sampling-standard.ts`, `test/qc/sampling-standard/sampling-standard.service.test.ts`, `test/qc/sampling-standard/sampling-standard.queries.test.ts`, `test/qc/sampling-standard/use.sampling-standard.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FA04, FD05, FT02, FT09, FS10, FS12, FQ01, FQ03, FQ07, FQ08, L396 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard` (cases T19.1–T19.6 fail first). `bun run --cwd apps/web typecheck` | T18 |
| T21 | fe | FE | route, ui (version page, display) | `app/(application)/qc/sampling-standard/$slug/index.tsx`, `routeTree.gen.ts`, `features/qc/sampling-standard/sampling-standard.labels.ts`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-info.tsx`, `features/qc/sampling-standard/components/sampling-standard-matrix.tsx`, `features/qc/sampling-standard/components/sampling-standard-actions.tsx`, `test/qc/sampling-standard/sampling-standard-page.test.tsx`, `test/qc/sampling-standard/sampling-standard-version.route.test.ts` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-F03, DS-B01, DS-B02, DS-M02, DS-M03, DS-M07, FF08, FS01, FS12, FQ04, FU04, FU05 | One commit holds the thin file route and its screen: the route file does not compile without its component (N12). `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard-version.route.test.ts` (case T21.1) and `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-page.test.tsx` (cases T21.2–T21.12), both fail first. `bun run --cwd apps/web typecheck`; `visual: /qc/sampling-standard/$slug` in display mode | T19 |
| T20 | fe | FE | route, ui (list) | `app/(application)/qc/sampling-standard/index.tsx`, `routeTree.gen.ts`, `components/layout/sidebar.config.ts`, `features/qc/sampling-standard/components/sampling-standard-list-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-list-table.tsx`, `features/qc/sampling-standard/components/sampling-standard-create.tsx`, `test/qc/sampling-standard/sampling-standard-list-page.test.tsx`, `test/qc/sampling-standard/sampling-standard.route.test.ts`, `test/layout/sidebar.permissions.test.ts` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-F01, DS-G02, DS-G06, DS-B01, DS-M07, FD04, FS01, FS12, FU04, FU07, FQ04, L400 | The version route exists (T21), so the row link and the create navigation are typed. `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard.route.test.ts src/test/layout/sidebar.permissions.test.ts` (cases T20.1, T20.2) and `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx` (cases T20.3–T20.11), all fail first. `bun run --cwd apps/web typecheck`; `visual: /qc/sampling-standard` | T21 |
| T22 | fe | FE | form | `features/qc/sampling-standard/sampling-standard.schema.ts`, `features/qc/sampling-standard/sampling-standard-form.ts`, `features/qc/sampling-standard/components/sampling-standard-edit-form.tsx`, `features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-actions.tsx` ("Ubah"), `test/qc/sampling-standard/sampling-standard-form.test.ts`, `test/qc/sampling-standard/sampling-standard-edit.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-O02, DS-O03, DS-O05, DS-M07, FA08, FF01, FF02, FF04, FF06, FF07, FD09, FQ01, FQ08, L397 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard-form.test.ts` (cases T22.1–T22.3) and `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-edit.test.tsx` (cases T22.4–T22.14), both fail first. `bun run --cwd apps/web typecheck`; `visual: /qc/sampling-standard/$slug` in edit mode, desktop and phone width | T21 |
| T23 | fe | FE | ui (Incoming plan) | `features/qc/incoming/components/incoming-lots.tsx`, `features/qc/incoming/components/incoming-sampling-plan.tsx`, `features/qc/incoming/components/incoming-detail.tsx`, `features/qc/components/qc-labels.ts`, `test/qc/incoming/incoming-lots.test.tsx`, `test/qc/incoming/incoming-detail.test.tsx`, `test/qc/incoming/incoming-sampling-plan.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-G03, DS-B03, FD06, FD08, FD09, FU05, FU07, FQ02, FQ07, L217, L268 | `bun run --cwd apps/web test:ui src/test/qc/incoming` (cases T23.1–T23.8 fail first). `bun run --cwd apps/web typecheck`; `visual: /qc/incoming/$slug` tabs Pemeriksaan and Riwayat | T19, T21 |
| T24 | fe | FE | form (decision dialog) | `features/qc/incoming/incoming.service.ts`, `features/qc/incoming/incoming-forms.ts`, `features/qc/incoming/use.incoming.ts`, `features/qc/incoming/components/incoming-decision-dialog.tsx`, `features/qc/incoming/components/incoming-detail.tsx`, `test/qc/incoming/incoming.service.test.ts`, `test/qc/incoming/incoming-forms.test.ts`, `test/qc/incoming/use.incoming.test.tsx`, `test/qc/incoming/incoming-decision-dialog.test.tsx`, `test/qc/incoming/incoming-detail-decision.test.tsx` | `frontend-forms`, `frontend-api-client`, `frontend-auth`, `frontend-testing`, `frontend-security-review` | DS-M07, FS01, FS09, FS10, FS12, FQ04, FQ07, FQ08, L135, L229, L230, L268, L307, L429 | `bun run --cwd apps/web test:logic src/test/qc/incoming` (cases T24.1–T24.3) and `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx src/test/qc/incoming/incoming-detail-decision.test.tsx` (cases T24.4–T24.20), all fail first. Then check each row of "UI coverage" against the components (L230). `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web build`; `bun run check:parity`; `visual: Keputusan Kualitas dialog` | T20, T22, T23 |
| T25 | fe | FE | self-review | `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; the security evidence file; ledger row `self-review FE` with the security checklist. No full gate here | T24 |
| T26 | fe | FE | hand-off | – | none (hand-off) | – | Track CODE review `APPROVED` (agent reviewer of another model family). Track PR `feature/qc-aql-engine-fe` → `feature/qc-aql-engine`; the push needs the user's go-ahead (L173). Next ARC (Kujangga) for T35. FE stops | T25 |
| T35 | docs | ARC | docs (track merge) | this plan (ledger rows `hand-off be`, `hand-off fe`), `docs/prd/README.md` (the row: `built`, `Next: ARC`) | `orchestrator` | – | Both track PRs are merged into `feature/qc-aql-engine` with a merge commit. One ledger row per track. The commit of the last row sets the PRD row to `built` (`docs/team.md` → Hand-offs). `git log --merges --oneline <fork SHA>..HEAD` shows the two merges | T17, T26 |
| T27 | contract | ARC | seed | `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts` | `backend-database` | D03, BR15, L431 | Wiring only: the seed calls the step of T37 with the header values of IK.QC.01.01 Rev 00 (N6). Case T27.1 on a scratch database. `bun run --cwd apps/api typecheck` | T35, T37 |
| T28 | docs | ARC | docs | `docs/modules/qc/sampling-standard/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` (the UI terms, L366), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; items `implemented` with this plan path; PRD row `qa`, `Next: QA`. Postman: the six new requests, each with a response example; the two changed Incoming requests (case T28.1). `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T35, T27 |
| T29 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, ARC PR 2 (Commit attribution), next QA (Mikael). ARC stops | T28 |
| T36 | qa | QA | tests (integration baseline) | this plan (ledger rows), `docs/reviews/2026-12-04-qc-sampling-standard-code-branch-r<n>.md` | `backend-verify`, `frontend-verify`, `orchestrator` | – | In the QA holder's session, on the records head: `backend-verify` and `frontend-verify` in full, then `bun scripts/check-parity.ts --strict`, then the security scan of both verify skills. Each output goes to the ledger. Then the CODE branch review loop closes `APPROVED` (Gate order 4) | T29 |
| T30 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC (AC1–AC40), with negative, boundary, and permission cases; every row PASS | T36 |
| T31 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR (BR1–BR16) with `path:line` and its test; one row per AB (AB1–AB15); security evidence files PASS; the CODE branch review record of T36 is linked | T36 |
| T32 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T30, T31 |
| T33 | qa | QA | hand-off | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`: it reuses the T36 baseline (Gate order). The integration PR needs the label `golden-fixture-approved` (N8). End stop to the user. QA stops | T32 |

T6 is the contract lock: one task and one commit for the migration, the enums, the shared
schemas, and the permission key (L111). It registers no route and writes nothing under
`apps/api/src/` (flow §6.2). It stays additive for `apps/api` and `apps/web`: every new response
field and the new request field are optional (L212). The same commit sets the PRD row to
`contract-locked` (`feature-plan` step 10). T7 is one more ARC commit on top; the track
worktrees start from it.

## Notes

Only decisions a skill template cannot show.

- N1 (T6): present code: `apps/api/prisma/schema.prisma:4` enables `partialIndexes`, and `:1668`
  declares a partial unique index on a status. Change: `schema.prisma` declares the one-draft
  index the same way (`@@unique([status], where: raw("status = 'DRAFT'"), map: ...)`), so
  `migrate dev` generates it and never proposes to drop it. Prisma cannot declare a CHECK or a
  trigger. The migration SQL adds by hand only the CHECK rules of `data.md` → Models and the six
  trigger functions with their triggers: insert guard, published and publish guard, range
  guard, cell guard, frozen plan guard, append-only event guard. The four standard guards refuse
  an isolation level that is not `read committed`. The range and cell guards lock the parent
  `FOR SHARE NOWAIT`. ARC cannot write a test under `apps/api/src/test/` (`docs/team.md` → Path
  ownership). So ARC proves the guards with the probe T6.14, and T9 holds the permanent tests.
- N2 (T7, T9): present code: `apps/api/src/test/setup.ts:45` deletes `qc_decisions` inside one
  transaction. Change (T7): one `TRUNCATE` of the five new tables runs before that delete, in
  the same transaction. A row trigger does not fire on `TRUNCATE`. Present code: `cleanupQcRows`
  at `apps/api/src/test/qc/qc.fixture.ts:9` removes every QC row and deletes `qc_decisions` at
  `:26`. Change (T9): the same truncate, before that delete. `cleanupTracking`
  (`apps/api/src/test/purchase/tracking/tracking.fixture.ts:42-75`) does not change (L430). Its
  precondition is "no Tracking decision holds a plan row". Cases T9.16 and T15.18 prove it.
- N3 (T11, T12, T15): held-lock tests (L381). Each test starts the request, then waits until
  `pg_locks` shows its ungranted lock, then acts. No test sleeps for a fixed time.
  - State gates: save against publish (T12.7), delete against save (T11.15).
  - Key lock: for each of the four writes, two sends of one key while a test connection holds
    the lock that the first send needs after its key lock (T11.16, T12.9). The second send then
    waits for the advisory lock of `flow.md` → Idempotency.
  - Table lock: a create or a first version step that waits for the table lock (T11.14,
    T37.5–T37.7).
  - Decision: a decision that waits for the Incoming row lock (T15.11, T15.12).
  The other races use `Promise.all`.
- N4 (T14): present code: `mapLot` at
  `apps/api/src/modules/application/qc/incoming/incoming.service.ts:273` and the decision map at
  `:303`. Change: both add the optional `sampling_plan`. Search of 2026-12-04:
  `rg -n -e toEqual -e toStrictEqual apps/api/src/test/qc apps/api/src/test/purchase`. No hit
  compares a whole lot, decision, or detail DTO. Each hit compares picked fields or a database
  row (for example `apps/api/src/test/qc/incoming/incoming.routes.test.ts:304`). So T14 changes no
  existing assertion. `ResponseQCIncomingSchema.safeParse` at
  `apps/api/src/test/qc/incoming/incoming.routes.test.ts:80` must still pass: it runs in T14.
- N5 (T15): present code: `recordDecisions` at
  `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1469` writes the decisions
  with `createMany` at `:1509`, the only writer of `qc_decisions` in `apps/api/src` (L167). It
  locks the PO and the Incoming, then reads the replay at `:1485`. `decisionItemsHash` at
  `:1455-1463` builds the item hash. `lockLots` at
  `apps/api/src/modules/application/qc/internal/qc.shared.ts:272-281` loads no unit.
  `storeResult` at `incoming.service.ts:460-464` builds the answer with `loadIncoming`. The item
  schema is strict (`packages/shared/src/qc/incoming/incoming.schema.ts:113`), and the route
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
  the matrix of the template (T10), then sets `PUBLISHED`. It writes no event row: an event
  needs an idempotency key, and the seed has none (`ASSUMPTION`, start bundle). `BE` owns the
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
  `sampling_plan_key`.
- N8 (T10): the golden cases are the table of T10.6. Each expected value is a literal of an AC
  row that the user approved at the Ready stop (2026-12-04). The start bundle shows the table
  again; `approved_by` is the user of the start bundle and `approved_on` is its date.
  `rules_doc` is the module README. `bun run check:golden` reads the committed fixture
  (`scripts/check-golden-fixtures.ts:100-140`), so it runs after the T10 commit. CI needs the
  label `golden-fixture-approved` on each PR that carries the fixture: the `be` track PR (T17)
  and the integration PR (T33). The holder sets the label after the user's approval.
- N9 (T20–T24): `visual:` checks use the dev server and the browser only after the user says
  yes (FQ06). Without a yes, the task records the UI test output and marks the visual check open
  for the QA black box.
- N10 (T24): present code: `IncomingDetailPage` at
  `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:311-318` shows `QCError` when
  a reload fails, and that removes `IncomingDetailView` with its dialogs. `canDecide` at `:67-68`
  needs a decidable lot, so the button at `:185-188` goes away when a lost decision used the
  whole HOLD. Change: `IncomingDetailPage` owns the attempt slot of the decision
  (`@/hooks/use-command-attempt-slot`), because it stays mounted in both states. While the slot
  holds an attempt, two things hold for an actor with the decide keys. One: the page shows the
  "Keputusan Kualitas" entry also without a decidable lot. Two: a failed reload keeps the last
  loaded detail on screen, with the load error and "Coba lagi" above it; the query keeps that
  data after a failed refetch. So the dialog keeps its lots. `ui.md` → States requires it: a new
  open shows the same uncertain attempt until the outcome is known.
- N11 (T11, T14, T15): no N+1 proof (D09, T09). Present code: a test counts the statements at
  the driver with `spyOn(pg.Client.prototype, "query")`
  (`apps/api/src/test/rbac/act-as-scope.test.ts:155-158`). Change: the cases T11.5, T14.11, and
  T15.17 use that count: it is equal for a small and a large input. The spy also gives the SQL
  text, so a case can count the reads of one table. T16 records the D09 review by hand for each
  changed query, with `path:line`.
- N12 (T21, T20): one commit holds a thin file route and its screen. The file route holds
  `validateSearch`, the guard, and the component import only (FT02). Its test is a logic test of
  the guard and the search params. The screen test renders the component with a mocked hook
  module (FQ03). Precedent: `docs/plans/2026-12-02-item-stock-fg-reject.md` T17. A navigation
  from a create answer carries one marker in the router state, not in the URL. The version page
  uses it for two things: a draft opens in edit mode (T22.4), and a published version shows the
  `Alert` "Draft ini sudah diterbitkan di sesi lain." (T21.11).

## Verification cases

Each case is one test, or one row of a table test. A case fails when its behavior is absent.
"Nothing stored" means: the row counts and the row versions are equal before and after.

### T6 — shared schema, permission, and guard probe

- T6.1 `ranges`: 0 rows and 51 rows fail; 1 row and 50 rows pass (AB6). One `lot_min` twice fails.
- T6.2 `cells` of a range: six and eight fail; one level twice fails; the seven levels pass (AB9).
- T6.3 `lot_min` 0 fails and 1 passes. `lot_max` 1.000.000.000 passes and 1.000.000.001 fails. A
  `lot_max` below its `lot_min` fails. An empty `lot_max` passes.
- T6.4 `sample_size` 0 fails (AC9), 1 and 1.000.000 pass, 1.000.001 fails. `ac` −1 fails (AC9).
  `ac` equal to `sample_size` fails (AC36: n 3, Ac 3). `ac` one below `sample_size` passes.
- T6.5 `aql` 0 fails, 1.000 passes, a value above 1.000 fails.
- T6.6 `full_inspection_limit` −1 fails, 0 and 1.000.000 pass, 1.000.001 fails (AC31), a
  fraction fails.
- T6.7 Text: `document_code` 50 passes and 51 fails; `revision` 20 and 21; `basis` 200 and 201;
  `notes` 1.000 and 1.001 (AB9).
- T6.8 List query: `page` 0 fails; `take` 0 and 101 fail; `page` 101 with `take` 100 fails
  (AC27); an unknown `status` fails.
- T6.9 Write inputs: an `idempotency_key` that is not a UUID fails on the three bodies and on
  the delete query. A missing `expected_version` fails on save, publish, and delete.
- T6.10 Decision item: `sample_size`, `ac`, `re`, or any unknown key fails (AC20, AB5).
  `sampling_plan_key` of 64 lower-case hexadecimal characters passes. 63 or 65 characters, one
  capital letter A–F, or another character fails (AB13). An item without the field passes.
- T6.11 `sampling_plan`: the applicable state needs every field of `api.md` and `plan_key`. The
  other state needs its reason and `plan_key`, and `unit` with `UNIT_NOT_PCS`. `lot_qty`
  999.999.999.999 passes; 0, a fraction, and 1.000.000.000.000 fail. A lot and a decision
  without the field still parse (H06).
- T6.12 Base export (L397): the save request refines its cells and ranges, so the schema file
  also exports the unrefined base object. The test asserts that the base accepts `.extend()`.
  T22 builds its form schema from it (FF02).
- T6.13 Permission: the key `qc:sampling-standard:manage` exists, has the level `full`, and
  depends on `qc:incoming:read` (README → Actors and permissions).
- T6.14 Guard probe (N1): one SQL file under `/tmp/qc-sampling-standard/`, run with `psql` on
  the track development database in one transaction that rolls back. It prints the SQLSTATE of
  each statement and fails when a statement passes. Statements: an insert as `PUBLISHED` (insert
  guard); a second draft (23505); an update of a published row (published guard); a publish
  with a gap (publish guard); a cell insert under a published standard (matrix guard); a cell
  with `ac` equal to `sample_size` (23514); a plan update (frozen plan guard); an event delete
  (append-only guard).

### T7 — test reset

- T7.1 Probe under `/tmp/qc-sampling-standard/`, run with `NODE_ENV=test` on the track test
  database. It builds, with SQL, one published standard with its matrix, one event row, and one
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
- T9.5 Parent move, two cases: an update of `standard_id` of a draft range to a published
  standard; an update of `range_id` of a draft cell to another range.
- T9.6 Publish guard (AB10), one case each: no range; a gap (2–8, 10–15); an overlap (2–8,
  8–15); a closed last range; an open range that is not the last; a range with six cells; 51
  ranges. A publish with 1 range passes, and a publish with 50 ranges passes.
- T9.7 Standard CHECK rules, one invalid row per case (23514): a draft with a `version_number`;
  a draft with `published_by`; a publish with an empty `document_code`; a publish with an empty
  `revision`; `aql` 0; `aql` above 1.000; `full_inspection_limit` −1; `full_inspection_limit`
  1.000.001.
- T9.8 Range and cell CHECK rules, one invalid row per case (23514): `lot_min` 0; `lot_max`
  below `lot_min`; `lot_max` 1.000.000.001; `sample_size` 0; `sample_size` 1.000.001; `ac` −1;
  `ac` equal to `sample_size`.
- T9.9 Keys, one case each (23505): a `slug` twice; a `version_number` twice; one `lot_min`
  twice in a standard; one level twice in a range; one idempotency scope and key twice.
- T9.10 Plan row CHECK rules, one invalid row per case (23514): `lot_qty` 0; `lot_qty` 100,50;
  `lot_qty` 1.000.000.000.000; `sample_size` 0; `sample_size` 1.000.001; `sample_size` above
  `lot_qty`; `ac` equal to `sample_size`; `cell_ac` equal to `cell_sample_size`; `lot_max` below
  `lot_min`; a `full_inspection_reason` with `sample_size` below `lot_qty`; no
  `full_inspection_reason` with `sample_size` equal to `lot_qty`. A valid row passes, also with
  `lot_qty` 999.999.999.999.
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
  with its matrix, one event row, and one decision with a plan row. `resetDatabase()` then
  leaves the five tables and `qc_decisions` empty. The same graph and `cleanupQcRows()` give
  the same result. Without the truncate each call fails on the foreign key of the plan row.
- T9.16 Tracking precondition (N2): at its start, after the preload reset, the test file finds
  no row in `qc_sampling_standards`. `bun run --cwd apps/api test src/test/purchase/tracking`
  stays green.
- T9.17 Migration (`qc-sampling-standard.migration.test.ts`): after the migration, on a database
  that held a decision before it, the five tables exist and are empty. The old decision row is
  unchanged and has no plan row.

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
- T9.24 Isolation, one case per guard kind, in a `REPEATABLE READ` transaction: a draft insert;
  an update of a draft header; the publish update; a range insert; a cell update. Each is
  refused with the isolation error of its guard. The publish case runs after another session
  deleted a cell (AB10).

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

| Case | AC | Input | Expected |
|---|---|---|---|
| G1 | AC12 | unit `ML` | not applicable, `UNIT_NOT_PCS`, unit `ML` |
| G2 | AC13 | `PCS`, received 152, not counted | 50, Ac 5, Re 6, provisional |
| G3 | AC13 | `PCS`, counted 150 | 32, Ac 3, Re 4, not provisional |
| G4 | AC14, AC18 | `PCS`, counted 10.000 | 315, Ac 21, Re 22, range 3.201–10.000, Level III, no full inspection |
| G5 | AC14 | `PCS`, counted 600.000 | 315, Ac 21, Re 22, open range from 500.001 |
| G6 | AC15 | `PCS`, counted 1 | first range 2–8; 1, Ac 0, Re 1, full inspection `LIMIT` |
| G7 | AC16 | `PCS`, counted 3 | 3, Ac 0, Re 1, full inspection `LIMIT` |
| G8 | AC16 | `PCS`, counted 10 | 3, Ac 0, Re 1, no full inspection |
| G9 | AC17 | cell 16–25 × III set to n 20, Ac 1; counted 18 | 18, Ac 1, Re 2, full inspection `LOT_NOT_ABOVE_SAMPLE` |
| G10 | AC25 | unit `Pcs`, counted 150 | 32, Ac 3, Re 4 |
| G11 | AC25 | unit `ROLL` | not applicable, `UNIT_NOT_PCS`, unit `ROLL` |
| G12 | AC31 | full-inspection limit 1.000.000; counted 1.000.000 | 1.000.000, Ac 21, Re 22, full inspection `LIMIT` |
| G13 | AC21 | `PCS`, quantity 100,50 | not applicable, `QTY_NOT_WHOLE` |
| G14 | AC22 | `PCS`, no active version | not applicable, `NO_ACTIVE_STANDARD` |
| G15 | AC32 | empty unit | not applicable, `UNIT_NOT_PCS`, empty unit |
| G16 | AC32 | unit `ROLL`, no active version | not applicable, `UNIT_NOT_PCS`, unit `ROLL` |
| G17 | AC36 | cell 2–8 × III set to n 5, Ac 2; counted 2 | 2, Ac 1, Re 2, full inspection `LIMIT`, cell Ac 2 |
| G18 | AC36 | cell 2–8 × III set to n 5, Ac 2; counted 1 | 1, Ac 0, Re 1, full inspection `LIMIT` |

### T11 — service: list, detail, create, save, delete

- T11.1 Create without a version (AC1, BR15): the draft holds the template, the defaults of
  T10.5, and today in Asia/Jakarta as the effective date.
- T11.2 Create with an active version (AC3): the draft copies its 105 cells and its settings.
- T11.3 Create without an active version, with published versions that start later: the draft
  copies the latest published version (BR15, `flow.md` → Status lifecycle).
- T11.4 List (AC24, AC27): the draft first, then the versions by number, newest first;
  `is_active` on one row only; 21 rows give 20 on page 1 and version 1 on page 2; the `status`
  filter gives the draft alone.
- T11.5 No N+1 (N11): the list sends an equal statement count for 1 row and for 21 rows. The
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
  number (AC11). A date before every effective date gives none. A draft is never active.
- T11.14 Create against a held table lock (N3): the create waits. Meanwhile another session
  commits a publication. After the release the draft copies the version published meanwhile.
- T11.15 Delete races save, held lock (AB11): session A deletes row version 4 and waits for the
  row lock. Session B saves version 5 and commits. A answers 409 `STALE_VERSION`; the draft of
  B stays.
- T11.16 Key lock, for create, save, and delete (AB8, N3): two sends of one key, the second one
  waiting on the advisory lock. One effect and one event row. The second answer is the stored
  first result with `replayed: true`.
- T11.17 Replay before the state guards (AB8, AC29, L232), one case per write. A plain resend
  returns the first result with `replayed: true` and has one effect. After the first send,
  another session changes the state: it publishes the draft (create, save), or deletes it
  (create, save, delete). The resend returns the first result. It does not answer 409
  `SAMPLING_STANDARD_DRAFT_EXISTS`, 409 `SAMPLING_STANDARD_PUBLISHED`, or 404.
- T11.18 Key conflict and scope (AB8, T08). One key with another body on save; with another
  slug on save and delete; with another `expected_version` in the delete query: 409
  `IDEMPOTENCY_CONFLICT`, before any state refusal. One key in upper case and in lower case is
  one key. The key of actor A sent by actor B is a first send of B, not a replay.
- T11.19 Events (S14). Create stores `after_state`. Save stores `before_state` with the old
  header and matrix, and `after_state` with the new ones. Delete stores `before_state` with the
  matrix. A refused write stores no event. After a refused direct update and delete of an event
  row, a replay still returns the first result (AB14).

### T12 — service: publish

- T12.1 Refused publish, one case each, 422 `SAMPLING_STANDARD_INCOMPLETE` with the cause in
  `details`: an empty document code (AC26); an empty revision; a gap 2–8 and 10–15 (AC7); a
  closed last range 500.001–900.000 (AC8). The row, its `version`, and the events do not change.
- T12.2 Past effective date: 422 `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST`; nothing stored. Today
  in Asia/Jakarta passes.
- T12.3 Publish (AC26): version 1, `published_by`, `published_at`, active on its date. The next
  publish gives `version_number` 2.
- T12.4 Stale publish: 409 `STALE_VERSION`; the draft stays.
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
  Ac 3 (AC36); limit 1.000.001 (AC31); `page` 101 with `take` 100 (AC27); 51 ranges (AB6);
  eight cells, one level twice, a long text (AB9).
- T13.5 413 `PAYLOAD_TOO_LARGE` (AB9), one case per route: `POST` create, `PUT`, and `POST`
  publish, each with a body above 64 KiB that would also fail validation. The answer is 413, not
  422, so the limit runs first. Nothing stored.
- T13.6 404 `SAMPLING_STANDARD_NOT_FOUND` on the detail, the save, the publish, and the delete
  of an unknown slug. A path without a route under the base answers the generic `NOT_FOUND`.
- T13.7 Create: 201 for the first send and 200 with `replayed: true` for its replay.
- T13.8 Activity log: one row per accepted write, for the four writes. A refused write and a
  replay add none.
- T13.9 Request log (S03), as `apps/api/src/test/middleware/request.logger.test.ts:58`. For
  `POST` create, `PUT`, and `POST` publish: an accepted request and a refused one (422) leave no
  body in the log entry. The refused case is a small JSON body, the branch that reads the body
  again (`apps/api/src/middleware/request.logger.ts:38-47`).
- T13.10 Every success answer parses with its shared response schema.

### T14 — Incoming read

- T14.1 Provisional and counted (AC13): received 152 gives 50, Ac 5, Re 6 with the provisional
  mark; counted 150 gives 32, Ac 3, Re 4 without it.
- T14.2 Ranges (AC14): counted 10.000 and counted 600.000.
- T14.3 Day change through the detail path (AC10, AC11): with the system clock one second
  before midnight in Asia/Jakarta of 2026-12-10, the plan uses version 1. At midnight it uses
  version 2; with versions 2 and 3 of that date it uses version 3.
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
- T14.11 No N+1 (N11): the detail sends an equal statement count for 1 lot and for 5 lots, and
  one read of `qc_sampling_standards`.
- T14.12 Route (`incoming.routes.test.ts`): the detail answers 401 without a token and 403
  without `qc:incoming:read`. A detail with a plan answers 403 for an actor without the PO
  category grant (AB4).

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
- T15.11 Plan check after the locks, held lock (N3): a test connection holds the Incoming row
  lock. The decision waits. Meanwhile another session makes version 2 active. After the release
  the decision answers 409 `SAMPLING_PLAN_CHANGED`; no decision, no stock posting, and no plan
  exist.
- T15.12 Two equal sends, held lock (N3): both wait for the Incoming row lock. After the
  release one decision, one stock posting, and one plan row exist. The second answer is the
  first result.
- T15.13 Key reuse (AB15): one key with another `sampling_plan_key` answers 409
  `IDEMPOTENCY_CONFLICT`. The same holds for a first send with the field and a resend without
  it, and for the reverse order.
- T15.14 Old retry (AB15, L432): the fixture stores the replay row of a decision as the present
  code writes it. Its hash is a literal recorded from the code at the fork SHA. A resend without
  the field answers 200 with that stored result.
- T15.15 Route, 422 with nothing stored (`incoming.routes.test.ts`, AC20, AB5, AB13 key three):
  an item with `sample_size`, `ac`, or `re`; a key of 63 characters; a key with a capital
  letter. Each asserts no decision, no stock posting, and no plan row.
- T15.16 Route auth: the decision answers 401 without a token, 403 without
  `qc:incoming:decide`, and 403 for an actor without the PO category grant, also when the item
  carries a key.
- T15.17 No N+1 (N11): the decision sends an equal statement count for 1 lot and for 5 lots
  with an empty `uom_snapshot`. One request reads `qc_sampling_standards` once, the answer
  build included.
- T15.18 Tracking precondition (N2): `bun run --cwd apps/api test src/test/purchase/tracking`
  stays green, so its scoped cleanup meets no plan row.

### T19 — api-client

- T19.1 The exact call of each of the six service calls: path, method, body, and query. The
  delete sends `expected_version` and `idempotency_key` in the query.
- T19.2 The list query is paged with `take` 20 and `staleTime` 30 s; the draft probe asks
  `status=DRAFT&take=1`.
- T19.3 Each of the four write hooks on the FQ08 paths.
- T19.4 `postReplayCodes` of each write hook are exactly the six codes of `flow.md` →
  Idempotency. A resend answered with one of them is a confirmed failure.
- T19.5 A resend answered with the generic 404 `NOT_FOUND`, a 422 `VALIDATION_ERROR`, or a 429
  keeps the uncertain state, the key, and the payload (AB8). A 401 or a 403 is no confirmed
  failure either.
- T19.6 A resend keeps the key and the body (AC29); a new attempt after a confirmed outcome
  gets a new key.

### T21 — version page, display mode

- T21.1 Route guard (FQ04): the version route needs `qc:incoming:read`. It throws without the
  key, passes with it, and does not throw before the user loads.
- T21.2 Load states: a skeleton of the two sections; the error state "Standar sampling tidak
  dapat dimuat" with "Coba lagi"; the not-found state for an unknown slug.
- T21.3 Info Umum (AC1): the eight fields; "Dibuat oleh" and "Diterbitkan oleh" with their
  times; empty "Kode Dokumen" and "Revisi" on the first draft.
- T21.4 Matriks AQL (AC1): 15 rows × 7 levels; the cell 3.201–10.000 × III reads
  "315 · 21 / 22" from the answer; the last range reads "dan seterusnya"; the default level
  header reads "III · Default".
- T21.5 Header (AC23, AC28): a draft with the manage key shows "Terbitkan" and "Hapus Draft". A
  reader sees no draft control. A published version shows no action for any actor (AC2). The
  title and the pills "Draft", "Terbit", and "Aktif" follow `status` and `is_active`.
- T21.6 Terbitkan, request: the confirm dialog shows the effective date. The call sends
  `expected_version` from the loaded `version` and an `idempotency_key`.
- T21.7 Terbitkan, success (AC26): the toast "Standar sampling versi 1 diterbitkan"; the page
  shows "Terbit" and "Aktif" and no draft control.
- T21.8 Terbitkan, refused: 422 `SAMPLING_STANDARD_INCOMPLETE` shows the `Alert` above "Info
  Umum" with the cause (AC26, AC7, AC8). 422 `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` shows its
  text of `ui.md` → States. 409 `STALE_VERSION` shows the stale `Alert` with "Muat Ulang". 409
  `SAMPLING_STANDARD_PUBLISHED` reloads the page as a published version (AC33).
- T21.9 Hapus Draft: the call sends `expected_version` and the key in the query. Success shows
  the toast "Draft dihapus" and opens the list (AC6). 409 `STALE_VERSION` keeps the draft.
- T21.10 Lost answer of publish and of delete (DS-M07): the dialog with the `Alert` and "Kirim
  Ulang"; the resend sends the same key and body. A resend answered with 422
  `SAMPLING_STANDARD_INCOMPLETE` or `SAMPLING_STANDARD_EFFECTIVE_DATE_PAST` is a confirmed
  failure. A resend answered with the generic 404 or a 422 `VALIDATION_ERROR` keeps the
  uncertain state (AB8).
- T21.11 Opened by a create answer (AC29, N12): a published version shows without draft
  controls, with the `Alert` "Draft ini sudah diterbitkan di sesi lain." A deleted one shows the
  not-found state. A load that fails shows the `Alert` "Standar sampling tersimpan. Data terbaru
  gagal dimuat." with "Muat Ulang".
- T21.12 A confirmed publish whose refresh fails shows the toast and that same `Alert`.

### T20 — list

- T20.1 Route guard and search (FQ04, FD04): the list route needs `qc:incoming:read`; `status`,
  `page`, and `take` parse with their defaults.
- T20.2 Sidebar: the entry "Standar Sampling" shows with `qc:incoming:read`, after "Penyerahan
  RM", and hides without the key.
- T20.3 Row (AC24): the bold version label link ("Versi 3", "Draft"), document code, revision,
  default level, AQL, effective date, status, "Aktif" from `is_active`, publisher, and time. The
  rows keep the order of the answer. The link opens the version route.
- T20.4 Pager (AC27): page 1 shows 20 rows, the draft first; "2" asks `page` 2.
- T20.5 Status select (AC28): "Draft" sets `status` and sets `page` back to 1; a reader sees the
  draft row.
- T20.6 "Buat Versi Baru" visibility: shown with the manage key while the draft probe returns
  no row (AC3); hidden while a draft exists (AC4); shown again after the draft is deleted (AC6);
  hidden for a reader (AC23).
- T20.7 Create: the call sends an `idempotency_key`; the answer opens the version route of its
  slug with the create marker (AC1, AC3, N12).
- T20.8 Create, lost answer (AC29, first clause): the dialog with the `Alert` and "Kirim
  Ulang"; the resend sends the same key; its replay opens the version route.
- T20.9 Create, refused: a first send answered 409 `SAMPLING_STANDARD_DRAFT_EXISTS` shows the
  failure and reloads the list. A resend answered with that code is a confirmed failure. A
  resend answered with the generic 404 or a 422 `VALIDATION_ERROR` keeps the uncertain state
  (AB8).
- T20.10 Empty states: "Belum ada standar sampling", with the create action for the manage key
  only; "Standar sampling tidak ditemukan" with "Ubah filter." for a filter without a match.
- T20.11 Load states: `TableSkeleton`; the error state with "Coba lagi".

### T22 — draft edit form

- T22.1 Range helpers (AC30): the last row removed gives 2–8 and 9 "dan seterusnya". The first
  row removed gives 2–15 and 16 "dan seterusnya". A middle row removed: the row below starts
  where it started.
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
- T22.7 Row menu, by interaction (AC30): "Keluarkan Rentang" on the last row and on the first
  row gives the ranges of T22.1 on the screen; the item is hidden on the only row; "Batal"
  restores the removed row.
- T22.8 Simpan (AC5): the exact `PUT` body with the whole draft, `expected_version`, and the
  key. After success the page is in display mode, the toast reads "Perubahan disimpan", and the
  cell 281–500 × III reads "50 · 5 / 6".
- T22.9 Client validation, zero requests: n 0 and Ac −1 mark the cell (AC9); n 3 with Ac 3 shows
  "Ac harus lebih kecil dari n" (AC36); limit 1.000.001 marks the field (AC31).
- T22.10 Server errors: a 422 maps to its field or cell. 409 `STALE_VERSION` shows the stale
  `Alert` and keeps the typed values. 409 `SAMPLING_STANDARD_PUBLISHED` reloads the page as a
  published version with its `Alert`, and nothing is saved (AC33). 413 shows a page `Alert`.
- T22.11 Lost answer of "Simpan": read-only fields, the `Alert` above "Info Umum", and the
  footer primary "Kirim Ulang" with the same key and body.
- T22.12 Resend of "Simpan": a listed code is a confirmed failure; the generic 404 and a 422
  `VALIDATION_ERROR` keep the uncertain state (AB8).
- T22.13 Unsaved changes: "Batal" on a changed form asks "Buang perubahan?"; in-app navigation
  asks "Tinggalkan halaman tanpa menyimpan?"; an unchanged form asks nothing.
- T22.14 A confirmed save whose refresh fails shows the toast and the `Alert` with "Muat Ulang".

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
  the plan.
- T23.6 Full inspection in the steps: the lot of AC17 shows only "Inspeksi penuh: lot tidak
  lebih besar dari n sel." The lots of AC36 show only "Inspeksi penuh: lot tidak melebihi batas
  inspeksi penuh." and "Ac dibatasi di bawah jumlah sampel." The lot of AC17 has no Ac note.
- T23.7 Riwayat tab (AC19): a decision with a stored plan adds "· Sampel 315 pcs · Ac 21 / Re 22
  · Versi 1"; a decision without one adds nothing.
- T23.8 Calls (FQ07, FD06): a detail of five lots, with the steps opened, sends one detail read
  and no other request. A reader without the manage key sees the plan cells.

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
- T24.9 Unit change (AC38): "Satuan ROLL" becomes "Satuan ML"; "Satuan kosong" becomes "Satuan
  ROLL".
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
  Ulang" sends the first payload and key once, and its replay ends in success.
- T24.15 422 on the hidden field at a first send: the `Alert` "Keputusan tidak dapat disimpan.
  Muat ulang halaman, lalu coba lagi."
- T24.16 409 whose reload fails: the `Alert` keeps its text, its action reads "Muat Ulang", and
  the submit stays blocked. After a good reload the action reads "Tampilkan Rencana Terbaru".

Page tests (`incoming-detail-decision.test.tsx`, N10):

- T24.17 Whole HOLD, lost answer, good reload: the decision of 150 of 150 loses its answer. The
  operator closes the dialog. The reload shows no decidable lot. The "Keputusan Kualitas" entry
  still shows; a new open shows the attempt; "Kirim Ulang" sends the first payload and key.
- T24.18 The same with a failed reload: the page keeps the last loaded detail and shows the load
  error with "Coba lagi". The entry shows; a new open shows the attempt; "Kirim Ulang" sends the
  first payload and key. Without an attempt in the slot, a failed reload shows `QCError` as today.
- T24.19 A confirmed decision whose refresh fails: the toast, then the `Alert` "Keputusan
  tersimpan. Data terbaru gagal dimuat." with "Muat Ulang".
- T24.20 Permission (FQ04): the entry hides without `qc:incoming:decide`, and without the read
  key of the PO category; it shows with both.

### T27 and T28 — records

- T27.1 Full seed on a scratch migrated database:
  `env DATABASE_URL=<scratch url> SEED_TARGET_DB=<scratch name> bun run --cwd apps/api seed`.
  One SQL read then shows one published standard: version 1, IK.QC.01.01, Rev 00, Level III,
  limit 3, effective 2026-07-13, 15 ranges, 105 cells. A second full run leaves the id and the
  `version` of that row equal.
- T28.1 Postman: `GET /api/app/qc/incoming/:slug` has a response example with `sampling_plan`
  in both states and on a decision. `POST /api/app/qc/incoming/:slug/decisions` has
  `sampling_plan_key` in its body example and a 409 `SAMPLING_PLAN_CHANGED` example.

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
| AC6 | T11.11, T21.9, T20.6 | AC26 | T12.1, T12.3, T21.7, T21.8 |
| AC7 | T9.6, T12.1, T21.8 | AC27 | T6.8, T11.4, T13.4, T20.4 |
| AC8 | T9.6, T12.1, T21.8 | AC28 | T13.3, T20.5, T21.5 |
| AC9 | T6.4, T13.4, T22.9 | AC29 | T11.17, T12.12, T13.7, T19.6, T20.8, T21.11 |
| AC10 | T11.13, T14.3, T23.2 | AC30 | T22.1, T22.7 |
| AC11 | T11.13, T14.3, T23.2 | AC31 | T6.6, T10.6 G12, T13.4, T15.3, T22.9, T23.1 |
| AC12 | T10.6 G1, T14.4, T23.3 | AC32 | T10.4, T10.6 G15 and G16, T14.4, T14.8, T23.3, T23.4 |
| AC13 | T10.6 G2 and G3, T14.1, T23.1 | AC33 | T12.5, T21.8, T22.10 |
| AC14 | T10.6 G4 and G5, T14.2, T23.1 | AC34 | T15.10, T24.3, T24.14, T24.17, T24.18 |
| AC15 | T10.6 G6, T23.1 | AC35 | T15.5, T24.5, T24.6, T24.7 |
| AC16 | T10.6 G7 and G8, T23.1 | AC36 | T6.4, T10.6 G17 and G18, T13.4, T22.9, T23.1, T23.6 |
| AC17 | T10.6 G9, T23.1, T23.6 | AC37 | T15.6, T24.8 |
| AC18 | T10.6 G4, T23.5 | AC38 | T10.2, T15.6, T24.9 |
| AC19 | T15.1, T14.8, T23.4, T23.7 | AC39 | T24.10 |
| AC20 | T6.10, T15.15 | AC40 | T24.11, T24.12 |

BR coverage: BR1 T6.1–T6.7, T11.8 · BR2 T9.3, T9.4, T11.9, T12.5 · BR3 T9.2, T11.2, T11.6,
T11.7 · BR4 T11.8, T11.11 · BR5 T6.4, T9.6–T9.8, T12.1 · BR6 T11.13, T14.3 · BR7 T10.3 · BR8
T10.6 G2 and G3, T14.1 · BR9 T10.6 G4–G6 · BR10 T10.6 G6–G9, G12, G17, G18 · BR11 T23.5, T23.6 ·
BR12 T9.12, T15.1, T15.5–T15.8, T15.11 · BR13 T10.4, T14.4, T15.2 · BR14 T13.2, T13.3, T20.6,
T21.5 · BR15 T10.5, T11.1–T11.3, T37.1–T37.7, T27.1 · BR16 T11.4, T20.4.

AB coverage (T11): AB1 T9.3, T9.4, T11.9 · AB2 T12.6, T12.7 · AB3 T11.7 · AB4 T14.12, T15.16 ·
AB5 T6.10, T15.15, T15.1 · AB6 T6.1, T13.4, T10.4, T14.4 · AB7 T11.10 · AB8 T11.16–T11.18,
T12.9–T12.11, T19.4, T19.5, T20.9, T21.10, T22.12, T24.2 · AB9 T6.2, T6.7, T13.4, T13.5 · AB10
T9.1, T9.6, T9.18–T9.24 · AB11 T11.15 · AB12 T9.11, T9.12 · AB13 T15.1, T15.5, T15.7, T15.15 ·
AB14 T9.13, T11.19 · AB15 T15.13, T15.14.

Integrity classes: idempotency replay and conflict T11.16–T11.18, T12.9–T12.12, T15.10,
T15.13, T15.14. Races: two creates T11.7; create and seed T37.6, T37.7; two seeds T37.5; save
and publish T12.7; delete and save T11.15; matrix and publish T9.18–T9.21; the held-lock
decision T15.11, T15.12. No N+1: T11.5, T14.11, T15.17, T23.8.

UI coverage (L230). Each `Elements` row of `ui.md` and each permission matrix line has its
cases. T24 ends with a check of each row against the components.

| `ui.md` row | Cases |
|---|---|
| List: Table row | T20.3, T20.10, T20.11 |
| List: Status select | T20.5 |
| List: Pager | T20.4 |
| List: Buat Versi Baru | T20.6–T20.9 |
| Version: Load | T21.1, T21.2 |
| Version: Info Umum | T21.3 |
| Version: Matriks AQL (display) | T21.4 |
| Version: Ubah | T22.4, T21.5 |
| Version: Info Umum (edit) | T22.5 |
| Version: Matriks AQL (edit) | T22.6, T22.9 |
| Version: Aksi baris → Pecah Rentang | T22.2 |
| Version: Aksi baris → Keluarkan Rentang | T22.1, T22.7 |
| Version: Simpan | T22.8–T22.12, T22.14 |
| Version: Batal | T22.13 |
| Version: Terbitkan | T21.6–T21.8, T21.10, T21.12 |
| Version: Hapus Draft | T21.9, T21.10 |
| Incoming: Rencana Sampling cell, lot with HOLD | T23.1, T23.2 |
| Incoming: Rencana Sampling cell, no plan | T23.3 |
| Incoming: Rencana Sampling cell, lot without HOLD | T23.4 |
| Incoming: Langkah Hitung | T23.5, T23.6 |
| Incoming: Keputusan Kualitas dialog, line per lot | T24.1, T24.4, T24.14 |
| Incoming: Tampilkan Rencana Terbaru | T24.5–T24.13, T24.16 |
| Incoming: Riwayat tab, decision line | T23.7 |
| Matrix: see the menu, the list, and a version | T20.1, T20.2, T21.1 |
| Matrix: see the draft, read-only | T13.3, T20.5, T21.5 |
| Matrix: see the plan of a lot | T14.12, T23.8 |
| Matrix: create a draft | T13.2, T20.6 |
| Matrix: edit a draft | T13.2, T21.5, T22.4 |
| Matrix: publish a draft | T13.2, T21.5 |
| Matrix: delete a draft | T13.2, T21.5 |
| Matrix: decide a lot | T15.16, T24.20 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder (Kujangga); executor `claude:opus` | `feature/qc-aql-engine` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts`, `apps/api/src/test/setup.ts` (T7 only, after the lock). `ARC` keeps these after the lock | `apps/web/`, every other path under `apps/api/src/` |
| be | `BE` holder (Kujangga); executor `claude:opus` | `feature/qc-aql-engine-be` | `apps/api/src/modules/application/qc/sampling-standard/`, `apps/api/src/modules/application/qc/internal/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/qc/qc.route.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-sampling-standard.migration.test.ts`, `apps/api/src/test/golden/sampling-plan.json`, `apps/api/src/test/golden/sampling-plan.golden.test.ts`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/app.ts` (the `OMIT_BODY` row only), `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `apps/api/src/modules/application/app.routes.ts` (no change needed: `/qc` is mounted) |
| fe | `FE` holder (Kujangga); executor `codex:gpt-6.2-astra` | `feature/qc-aql-engine-fe` | `apps/web/src/features/qc/sampling-standard/`, `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/components/qc-labels.ts`, `apps/web/src/app/(application)/qc/sampling-standard/`, `apps/web/src/test/qc/`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`; frontend wiring (§6.3): `apps/web/src/routeTree.gen.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` | `apps/api/`, `packages/`, `apps/web/src/hooks/`, `apps/web/src/lib/` |
| docs | plan owner (`ARC`; the orchestrator session) | `feature/qc-aql-engine`: T34 before the lock; T35 and T28 after the track hand-offs | `docs/modules/qc/sampling-standard/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | `QA` holder (Mikael) | `feature/qc-aql-engine`, after the records commit | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Single-writer files (flow §6.3) in this plan: `schema.prisma`, `migrations/`, `enums.ts`,
`permissions.ts`, and `apps/api/src/test/setup.ts` → contract. `apps/api/src/app.ts` (one
`OMIT_BODY` row, T13) → be. `routeTree.gen.ts`, `sidebar.config.ts`, and `permission-scopes.ts`
→ fe. `docs/prd/README.md` → the `ARC` holder's session, in T34, T6, T35, and T28. No two
tracks list the same path.

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca`
- Orchestrator: `claude:fable` (the session of Kujangga)
- Doc author: `claude:fable` (the orchestrator session)
- Doc reviewer: `codex:gpt-6.2-sol`, effort high
- Main executor (contract): `claude:opus`
- Parallel executors: `be = claude:opus; fe = codex:gpt-6.2-astra (effort high)`. The Codex bypass flag is allowed only after probe O3, and only in an `fe` worktree without `apps/api/.env` (user 2026-12-04)
- Per-position fields (team mode): `SA executor = claude:fable; Contract executor = claude:opus; be run shape = orca worker, one large task per launch (L215); fe run shape = orca worker; Code reviewer (branch) = PENDING (QA holder; the builders propose agy:gemini-4-neon-high); QA final reviewer = PENDING (QA holder)`
- Code reviewer (track): `be = codex:gpt-6.2-sol (effort medium); fe = claude:opus`
- Review cap: 5; fallback reviewer `agy:gemini`
- Finish: stop before push
- GitHub tracking: no
- Team mode: `team` (`docs/team.md` at `origin/staging` `4199180f1`)
- Positions: `SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Mikael`
- QA report: `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` (black box AC1–AC40, white box BR1–BR16)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `4199180f1` (`origin/staging`)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (orchestrator O3)

## GitHub

Not used: `GitHub tracking: no`.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:fable | `c8426156c` → `16e92a863` | `feature-design` step 6 part A | pass | README `## Ready` → SA hand-off (2026-12-04): every user answer is in the README or `ui.md`; each assumption is an `ASSUMPTION` row; each AC is a testable case; `ui.md` has the Screen flow, the Screen design decisions before the `Elements` tables, and no empty permission cell |
| review-DESIGN | r1 | codex:gpt-6.2-sol (high) | `066b4b9f3` | Orca worker `ctx_e05ce8589491`, detached review worktree | REVISE; 5 high, 13 medium, 5 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md`; 23 accepted, fixed in `44ca2b769`; lessons L423–L427 |
| review-DESIGN | r2 | codex:gpt-6.2-sol (high) | `44ca2b769` | Orca worker `ctx_8b436590e714`, detached review worktree | REVISE; 3 high, 7 medium, 4 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md`; 14 accepted, fixed in `4f13ab235`; F4 changed BR12 after the user's answer (L022); lessons L428–L434, L423 extended |
| review-DESIGN | r3 | codex:gpt-6.2-sol (high) | `4f13ab235` | Orca worker `ctx_64976f139b46`, detached review worktree | REVISE; 1 high, 5 medium, 6 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r3.md`; 12 accepted, fixed in `39d69585a`; lessons L436, L437, L429 and L431 extended |
| review-DESIGN | r4 | codex:gpt-6.2-sol (high) | `39d69585a` | Orca worker `ctx_4f59feb7bdb5`, detached review worktree | REVISE; 1 medium, 5 low open | `docs/reviews/2026-12-04-qc-sampling-standard-design-r4.md`; 6 accepted, fixed in `ae04c970d`; L429 extended |
| review-DESIGN | r5 | codex:gpt-6.2-sol (high) | `ae04c970d` | Orca worker `ctx_e2d824c0190c`, detached review worktree | APPROVED; 4 low | `docs/reviews/2026-12-04-qc-sampling-standard-design-r5.md`; 4 accepted, fixed in `ef7663591`; the DESIGN loop is closed; PRD row `designed` |
| self-review ARC | T5 | claude:fable | `ef7663591` → `9cfa1b2e2` | `feature-plan` checklist; `feature-design` step 6 part B | pass, then superseded | First run, on the plan commit. The PLAN review r1 found 22 gaps that this run missed (lesson L439). The run after the last PLAN round replaces it |
| review-PLAN | r1 | codex:gpt-6.2-sol (high) | `9cfa1b2e2` | Orca worker `ctx_bd5ef4867980`, detached review worktree | REVISE; 2 high, 18 medium, 2 low open | `docs/reviews/2026-12-04-qc-sampling-standard-plan-r1.md`; 22 accepted, fixed in the next commit; lessons L438–L445, and L397, L400, L431 extended |
