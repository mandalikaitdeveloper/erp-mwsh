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
| ARC | Kujangga | T4–T8, T27–T29 | Start bundle approved, `self-review ARC` row, contract SHA (T6) with the `packages/shared` gate green, test reset (T7). Records: seed, module docs `implemented`, PRD row, Postman, product terms | BE (Kujangga), FE (Kujangga); after T28: QA (Mikael) |
| BE | Kujangga | T9–T17 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track CODE review `APPROVED`, track PR merged into `feature/qc-aql-engine` | ARC (Kujangga) for records |
| FE | Kujangga | T18–T26 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review, track CODE review `APPROVED`, track PR merged into `feature/qc-aql-engine` | ARC (Kujangga) for records |
| QA | Mikael | T30–T33 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2, in the QA holder's session (flow §1 principle 8). It is not a task.

One holder holds `BE` and `FE`. So the agent reviewer of another model family is the track CODE
reviewer alone (`docs/team.md` → Review rules, item 2).

## Tasks

One table. Rows are grouped by position in hand-off order. `self-review` and `hand-off` rows are
administrative: the holder's session runs them, never a worker. Paths under `qc/` in the `be`
rows start at `apps/api/src/modules/application/`. Test paths of the `be` rows start at
`apps/api/src/test/`. Paths of the `fe` rows start at `apps/web/src/` unless they show a full path.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/sampling-standard/README.md` (BR, AC, abuse cases), `docs/modules/qc/sampling-standard/ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation`, `frontend-design` | – | Ready stop recorded 2026-12-04; commits `c8426156c`, `16e92a863` (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-design` | – | Ledger row `self-review SA`, copied by ARC from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`: commit `16e92a863`, next ARC (Kujangga). SA stops | T2 |
| T4 | docs | ARC | docs | `docs/modules/qc/sampling-standard/{api,data,flow}.md`, README `SOP decisions`, `docs/modules/README.md`, `docs/prd/README.md` | `feature-design`, `module-documentation` | D10–D14, S06, S10, S11, S14, S22, H06 | DESIGN review loop `APPROVED` (ledger rows `review-DESIGN`); commits `066b4b9f3`, `44ca2b769`, `4f13ab235`, `39d69585a`, `ae04c970d`, `ef7663591` (done before this plan) | T3 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, `feature-design` step 6 part B | T4 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_sampling_standard/migration.sql`, `packages/shared/src/enums.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts` | `backend-database`, `backend-module`, `backend-auth` | D01, D11, D13, D14, G12, H01, H06, H07, S01, S22, L111, L212, L339, L397 | One contract-lock commit. Two phases (`orchestrator` O4): schema edit, then `migrate dev --create-only` by the main session, then SQL review (no unintended `DROP`; the CHECK rules, the partial unique index, and the six trigger functions of `data.md` are hand-written, see N1). From `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; the same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/qc src/rbac` (fails first: AC9, AC36 cell bounds, AC31 limit 1.000.001, AB6 51 ranges, AB9 eight cells and a level twice and long text, AC27 window, AC20 strict item, `plan_key` on both plan states, `unit` on the `UNIT_NOT_PCS` state, `sampling_plan_key` on the item (64 lower-case hexadecimal characters; another form fails), `lot_qty` as a whole JSON number at 999.999.999.999); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T7 | contract | ARC | tests | `apps/api/src/test/setup.ts` | `backend-database`, `backend-testing` | D11, L144, L290 | `resetDatabase()` truncates the five new tables before it deletes `qc_decisions` (N2). `bun run --cwd apps/api test src/test/setup.reset.test.ts src/test/qc/reset-database.test.ts`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA (T6), fork SHA (T7), next BE (Kujangga) and FE (Kujangga). PRD row `contract-locked`, `Next: BE, FE`. ARC stops until the T17 and T26 hand-offs | T6, T7 |
| T9 | be | BE | tests (database) | `qc/sampling-standard/sampling-standard.fixture.ts` (test), `qc/sampling-standard/sampling-standard.database.test.ts` (test), `qc/qc.fixture.ts` (test) | `backend-database`, `backend-testing` | D13, D14, S17, T07, T11, L036, L133, L153, L428, L430, L434, L436 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts`: AB1, AB10 (insert as `PUBLISHED`; publish with a gap, a missing cell, no range, 51 ranges; publish with 50 ranges passes; with two connections, a cell write against a held save, delete, or publish lock fails at once with SQLSTATE 55P03 and no deadlock; a publish from a `REPEATABLE READ` transaction after a committed cell delete is refused; with two connections, a range insert under a standard of an open creating transaction is refused with the error of the matrix guard, not the FK error 23503; a draft delete removes its matrix by the cascade; a moved row), AB12 (plan update, plan delete, decision delete), AB14 (event update and delete), the CHECK rules (Ac below n unit, limit 1.000.000, whole `lot_qty`, the event states per type), the second draft (P2002). Prove one guard by a probe without it (L036). A failing guard goes back to ARC as a contract change. `bun run --cwd apps/api test src/test/qc src/test/purchase/tracking` still green; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | calculation | `qc/internal/sampling-plan.calc.utils.ts`, `qc/internal/sampling-template.shared.ts`, `qc/sampling-standard/sampling-plan.calc.test.ts` (test), `qc/sampling-standard/sampling-template.test.ts` (test), `golden/sampling-plan.json` (test), `golden/sampling-plan.golden.test.ts` (test), `arch/golden-fixtures.arch.test.ts` (test, the exact folder list at :262) | `backend-dev-flow`, `backend-testing` | A09, T01, T13, L148 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-plan.calc.test.ts src/test/qc/sampling-standard/sampling-template.test.ts src/test/golden` (fails first): AC12, AC14, AC15, AC16, AC17 (the cause `LOT_NOT_ABOVE_SAMPLE`), AC18, AC25, AC31, AC32 (the order of reasons), AC36 (the cause `LIMIT` when both conditions hold); the plan key is 64 lower-case hexadecimal characters, is equal for equal plans, differs when one shown value differs (also `ROLL` against `ML`, and an empty unit against `ROLL`), and keeps an empty value apart from the text "null" (L267); the template has 15 ranges and 105 cells, the cell 3.201–10.000 × III is 315 and 21, and every cell has Ac below n unit. Expected values are literals from the AC rows, never an import of the template. `bun run --cwd apps/api check:arch` (P1 finds the `*.calc.utils.ts` file); `bun run check:golden`; `bun run --cwd apps/api typecheck` | T8 |
| T11 | be | BE | service | `qc/sampling-standard/sampling-standard.schema.ts`, `qc/sampling-standard/sampling-standard.service.ts`, `qc/internal/sampling-standard.shared.ts`, `qc/sampling-standard/sampling-standard.service.test.ts` (test) | `backend-module`, `backend-database`, `backend-testing` | A02, D03, D09, D10, D12, D13, E03, S11, S14, T01, T07, T08, L232, L423, L437 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.service.test.ts` (fails first): list, detail, create, save, and delete. AC1, AC2, AC3, AC4, AC5, AC6, AC10 and AC11 (the reader takes the date as an argument), AC24 (order and `is_active`), AC27, AC29 first clause, AB3 (two parallel creates), AB7, AB8 (replay; another body; another slug; two parallel sends of one key for create, save, and delete give one effect and the first result; one key in upper and in lower case is one key; a state refusal only after the key check; a missing standard answers 404 `SAMPLING_STANDARD_NOT_FOUND`), the event row of each write (`before_state` of a save holds the old header and matrix, `before_state` of a delete holds the matrix), a create that waits for a held table lock copies the version that was published meanwhile, AB11 (held lock, N3). `bun run --cwd apps/api typecheck` | T9, T10 |
| T12 | be | BE | service (publish) | `qc/sampling-standard/sampling-standard.service.ts`, `qc/sampling-standard/sampling-standard.publish.test.ts` (test) | `backend-database`, `backend-testing` | D12, D14, S11, T01, T07, T08, L036, L381 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.publish.test.ts` (fails first): AC7, AC8, AC26, AC29 second and third clause (replay of the create after a publish and after a delete), AC33 (save after a publish answers 409 `SAMPLING_STANDARD_PUBLISHED`), AB2 (two parallel publishes; one held-lock race of save against publish), AB8 for publish (two parallel sends of one key), a past effective date, the next `version_number`. `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | endpoint | `qc/sampling-standard/sampling-standard.controller.ts`, `qc/sampling-standard/sampling-standard.route.ts`, `qc/qc.route.ts`, `apps/api/src/app.ts` (`OMIT_BODY`), `qc/sampling-standard/sampling-standard.routes.test.ts` (test) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S03, S06, T02, T11 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts` (401 and 403 fail first): each of the six endpoints answers 401 and 403; AC23; AC28 (a reader gets the draft in the list, the filter, and by slug); AC9 and AC36 through the route (422); AC27 (422 outside the window); AB9 (413 above 64 KiB); 201 for the first create and 200 for its replay; one activity log row per write; the request log of an accepted and of a refused `PUT` has no body (S03). `bun run --cwd apps/api build`, then `bun run --cwd apps/web typecheck` | T12 |
| T14 | be | BE | service (Incoming read) | `qc/incoming/incoming.service.ts`, `qc/incoming/incoming.sampling-plan.test.ts` (test), the exact-object assertions of a lot or a detail under `qc/incoming/` (test, N4) | `backend-endpoint`, `backend-database`, `backend-testing` | D09, H06, T01, L174, L414 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-plan.test.ts` (fails first): AC10, AC11, AC13, AC14, AC21 and AC22 (the reason on the read), AC32 (a lot counted as 0 has no plan field), `plan_key` on each plan of a lot with HOLD and none on a stored plan, an equal key for two reads of an unchanged lot, the list answer without the two fields, one read of the standard for several lots (D09). `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T11 |
| T15 | be | BE | service (decision write) | `qc/incoming/incoming.service.ts`, `qc/internal/qc.shared.ts`, `qc/incoming/incoming.sampling-decision.test.ts` (test) | `backend-endpoint`, `backend-database`, `backend-testing`, `backend-security-review` | D03, D09, S10, S11, T08, T11, L167, L222, L429, L432 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-decision.test.ts` (fails first): AC19, AC20 and AB5 (422; no decision, no stock posting, no plan), AC21 and AC22 (the decision succeeds without a plan), AC31 (the plan of 1.000.000 is stored), AC35 and AB13 (409 `SAMPLING_PLAN_CHANGED`, nothing stored for any item; an invented lower-case key; the right digest with capital letters answers 422; the next request stores version 2), AC37 and AC38 (a unit rename with an empty `uom_snapshot`, from `PCS` to `ROLL` and from `ROLL` to `ML`: 409, then a decision without a plan), a `sampling_plan_key` in a wrong form answers 422, an item without the key skips the check, AB15 (one key with another plan key or another presence answers 409 `IDEMPOTENCY_CONFLICT`; a request without the field keeps the hash of the present code), a replay stores one plan, lots with an empty `uom_snapshot` in one request (N5). `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T14 |
| T16 | be | BE | self-review | `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; the security evidence file; ledger row `self-review BE` with the security checklist. No full gate here | T13, T15 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Track CODE review `APPROVED` (agent reviewer of another model family). Track PR `feature/qc-aql-engine-be` → `feature/qc-aql-engine`; the push needs the user's go-ahead (L173). Merged; next ARC (Kujangga) for records. BE stops | T16 |
| T18 | fe | FE | auth | `features/rbac/permission/permission-scopes.ts`, `test/rbac/permission-scopes.test.ts` | `frontend-auth`, `frontend-testing` | FS01, FQ01 | `bun run --cwd apps/web test:logic src/test/rbac/permission-scopes.test.ts` (red at the contract SHA, then green): the key `qc:sampling-standard:manage` has the scope "QC — Standar Sampling". `bun run --cwd apps/web typecheck` | T8 |
| T19 | fe | FE | api-client | `features/qc/sampling-standard/sampling-standard.service.ts`, `features/qc/sampling-standard/sampling-standard.queries.ts`, `features/qc/sampling-standard/use.sampling-standard.ts`, `test/qc/sampling-standard/sampling-standard.service.test.ts`, `test/qc/sampling-standard/sampling-standard.queries.test.ts`, `test/qc/sampling-standard/use.sampling-standard.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FA04, FD05, FT02, FT09, FS10, FS12, FQ01, FQ03, FQ07, FQ08, L396 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard` (fails first): the exact call list of each of the six service calls; the list query is paged with take 20 and `staleTime` 30 s; each of the four write hooks on the FQ08 paths; AC29 (a resend keeps the key and the body). `bun run --cwd apps/web typecheck` | T18 |
| T20 | fe | FE | route, ui (list) | `app/(application)/qc/sampling-standard/index.tsx`, `routeTree.gen.ts`, `components/layout/sidebar.config.ts`, `features/qc/sampling-standard/sampling-standard.labels.ts`, `features/qc/sampling-standard/components/sampling-standard-list-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-list-table.tsx`, `test/qc/sampling-standard/sampling-standard-list-page.test.tsx`, `test/qc/sampling-standard/sampling-standard.route.test.ts`, `test/layout/sidebar.permissions.test.ts` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-F01, DS-G02, DS-G06, DS-B01, FD04, FS01, FU04, FU07, FQ04 | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx` and `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard.route.test.ts src/test/layout/sidebar.permissions.test.ts` (fail first): AC24, AC27 (the pager, and `page` 1 after a filter change), AC28 (list and filter), AC23 (no "Buat Versi Baru"), AC3 and AC6 (the button shows only without a draft), a create answer opens the version route, the two empty states, the route guard. `bun run --cwd apps/web typecheck`; `visual: /qc/sampling-standard` | T19 |
| T21 | fe | FE | route, ui (version page) | `app/(application)/qc/sampling-standard/$slug/index.tsx`, `routeTree.gen.ts`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `features/qc/sampling-standard/components/sampling-standard-info.tsx`, `features/qc/sampling-standard/components/sampling-standard-matrix.tsx`, `features/qc/sampling-standard/components/sampling-standard-actions.tsx`, `test/qc/sampling-standard/sampling-standard-page.test.tsx` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-F03, DS-B01, DS-B02, DS-M02, DS-M03, DS-M07, FF08, FS01, FS12, FU04, FU05 | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-page.test.tsx` (fails first): AC1 (15 rows × 7 levels, the cell 3.201–10.000 × III shows 315 · 21 / 22, empty "Kode Dokumen" and "Revisi"), AC23 and AC28 (no draft control for a reader), AC26 (the 422 `Alert`), AC6 (delete, then the list), AC29 (a draft opens in edit mode from the loaded `status`; a create replay of a published version shows no draft control; a deleted one shows the not-found state), the stale `Alert` of publish and delete, the uncertain outcome of publish and delete, the `postReplayCodes` of `flow.md` → Idempotency, a generic 404 answer to a resend keeps the outcome uncertain, and a 422 `SAMPLING_STANDARD_INCOMPLETE` answer to a publish resend is a confirmed failure (AB8). `bun run --cwd apps/web typecheck`; `visual: /qc/sampling-standard/$slug` in display mode | T20 |
| T22 | fe | FE | form | `features/qc/sampling-standard/sampling-standard.schema.ts`, `features/qc/sampling-standard/sampling-standard-form.ts`, `features/qc/sampling-standard/components/sampling-standard-edit-form.tsx`, `features/qc/sampling-standard/components/sampling-standard-matrix-edit.tsx`, `features/qc/sampling-standard/components/sampling-standard-page.tsx`, `test/qc/sampling-standard/sampling-standard-form.test.ts`, `test/qc/sampling-standard/sampling-standard-edit.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | DS-O02, DS-O03, DS-O05, DS-M07, FA08, FF01, FF02, FF04, FF06, FF07, FD09, FQ01, FQ08 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard/sampling-standard-form.test.ts` (fails first): AC30, "Pecah Rentang", the derived "Dari", the converter to the request DTO. `bun run --cwd apps/web test:ui src/test/qc/sampling-standard/sampling-standard-edit.test.tsx` (fails first): AC5, AC9 and AC36 (the error on the cell), AC31 (the limit error), AC33, the hint under "Catatan", the stale `Alert`, the two unsaved-change questions, the uncertain outcome of "Simpan". `bun run --cwd apps/web typecheck`; `visual: /qc/sampling-standard/$slug` in edit mode, desktop and phone width | T21 |
| T23 | fe | FE | ui (Incoming plan) | `features/qc/incoming/components/incoming-lots.tsx`, `features/qc/incoming/components/incoming-sampling-plan.tsx`, `features/qc/incoming/components/incoming-detail.tsx`, `features/qc/components/qc-labels.ts`, `test/qc/incoming/incoming-lots.test.tsx`, `test/qc/incoming/incoming-detail.test.tsx`, `test/qc/incoming/incoming-sampling-plan.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-G03, DS-B03, FD08, FD09, FU05, FU07, FQ02 | `bun run --cwd apps/web test:ui src/test/qc/incoming` (fails first): AC12, AC13, AC17 and AC18 (the steps and the cause of a full inspection), AC19 (the stored plan with "Versi 1", and "—"), AC21, AC22, AC32, AC36 (the Ac note). `bun run --cwd apps/web typecheck`; `visual: /qc/incoming/$slug` tab Pemeriksaan | T19 |
| T24 | fe | FE | form (decision dialog) | `features/qc/incoming/incoming.service.ts`, `features/qc/incoming/use.incoming.ts`, `features/qc/incoming/components/incoming-decision-dialog.tsx`, `test/qc/incoming/incoming.service.test.ts`, `test/qc/incoming/use.incoming.test.tsx`, `test/qc/incoming/incoming-decision-dialog.test.tsx` | `frontend-forms`, `frontend-api-client`, `frontend-testing`, `frontend-security-review` | DS-M07, FS09, FS10, FS12, FQ07, FQ08, L229, L230, L135, L429 | `bun run --cwd apps/web test:logic src/test/qc/incoming` (fails first): the exact decision body with `sampling_plan_key` per item, from the confirmed plans; the decide hook on the FQ08 paths, with `SAMPLING_PLAN_CHANGED` as a post-replay code; the key stays after a close and a new open (AC34). `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-decision-dialog.test.tsx` (fails first): the plan line per lot, AC35 (after a 409 and after a background reload: the lines keep 315 pcs, the `Alert` shows, "Simpan" sends no request; "Tampilkan Rencana Terbaru" shows 200 pcs with "Rencana berubah" and keeps the quantities), AC37 and AC38 (the unit line from `unit` of the confirmed plan), AC39 (lot B without HOLD after a reload: both lots stay, "Simpan" sends no request, then lot A only), AC40 (case 1: a lot that is not counted stays outside, no warning, and the request holds A only; case 2: after its count the warning shows, then it enters unchecked), a reversed count of a shown lot raises the warning, a 422 `VALIDATION_ERROR` and a generic 404 answer to a resend keep the uncertain state, the key, and the payload (AB8), the `Alert` of a 422 on the hidden field, AC34 (the uncertain attempt and the close question). Check each `ui.md` `Elements` row and each permission matrix line against the components (L230). `bun run --cwd apps/web typecheck`; `bun run --cwd apps/web build`; `bun run check:parity` (`bun scripts/check-parity.ts --strict` after the `be` merge); `visual: Keputusan Kualitas dialog` | T22, T23 |
| T25 | fe | FE | self-review | `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; the security evidence file; ledger row `self-review FE` with the security checklist. No full gate here | T24 |
| T26 | fe | FE | hand-off | – | none (hand-off) | – | Track CODE review `APPROVED` (agent reviewer of another model family). Track PR `feature/qc-aql-engine-fe` → `feature/qc-aql-engine`; the push needs the user's go-ahead (L173). Merged; next ARC (Kujangga) for records. FE stops | T25 |
| T27 | contract | ARC | seed | `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts` | `backend-database` | D03, D13, D14, BR15, L431 | The four start states of `data.md` → Seed, each on a scratch database (N6). Empty: `SEED_TARGET_DB=<db> bun run --cwd apps/api seed`, then one SQL read shows one published standard, version 1, IK.QC.01.01, Rev 00, Level III, limit 3, effective 2026-07-13, 15 ranges, 105 cells. A second run changes nothing. Draft only: the draft stays and no version is published. Two seeds at once on an empty database: one version 1. A draft created first: the seed changes nothing. `bun run --cwd apps/api typecheck` | T17 |
| T28 | docs | ARC | docs | `docs/modules/qc/sampling-standard/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` (the UI terms, L366), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; items `implemented` with this plan path; PRD row `qa`, `Next: QA`; the six endpoints and the new decision field in Postman; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T17, T26, T27 |
| T29 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Mikael). ARC stops | T28 |
| T30 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC (AC1–AC40), with negative, boundary, and permission cases; every row PASS | T29 |
| T31 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR (BR1–BR16) with `path:line` and its test; one row per AB (AB1–AB15); security evidence files PASS; CODE branch review `APPROVED` | T29 |
| T32 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T30, T31 |
| T33 | qa | QA | hand-off | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T32 |

T6 is the contract lock: one task and one commit for the migration, the enums, the shared
schemas, and the permission key (L111). It registers no route (flow §6.2). It stays additive for
`apps/api` and `apps/web`: every new response field and the new request field are optional (L212).

Notes (only decisions a skill template cannot show):

- N1 (T6): Prisma cannot declare a CHECK, a partial unique index, or a trigger. The migration SQL
  adds them by hand after the generated tables: the partial unique index on the draft status, the
  CHECK rules of `data.md` → Models, and six trigger functions (insert guard, published and
  publish guard, range guard, cell guard, frozen plan guard, append-only event guard). The four
  standard guards refuse an isolation level that is not `read committed`; the range and cell
  guards lock the parent `FOR SHARE NOWAIT`. ARC cannot write
  `apps/api/src/test/` (`docs/team.md` → Path ownership), so ARC probes the guards with SQL under
  `/tmp/qc-sampling-standard/`, and T9 holds the permanent tests.
- N2 (T7): present code: `apps/api/src/test/setup.ts:45` deletes `qc_decisions` inside one
  transaction. Change: one `TRUNCATE` of the five new tables runs before that delete, in the same
  transaction. A row trigger does not fire on `TRUNCATE`. `cleanupQcRows` at
  `apps/api/src/test/qc/qc.fixture.ts:9` removes every QC row and deletes `qc_decisions` at
  `:26`; T9 gives it the same truncate. `cleanupTracking`
  (`apps/api/src/test/purchase/tracking/tracking.fixture.ts:42-75`) is scoped to its own POs and
  does not change: a Tracking test publishes no standard, so its decisions store no plan (L430).
- N3 (T11, T12): one held-lock race per write path that takes a state gate (L381): save against
  publish (T12) and delete against save (T11). The other races use `Promise.all`. The parallel
  sends of one key also use `Promise.all`; the key lock is `pg_advisory_xact_lock` on scope and
  key, taken first in the transaction (`flow.md` → Idempotency). A create then takes the table
  lock `SHARE ROW EXCLUSIVE` before it reads its copy source; its held-lock test is in T11.
- N4 (T14): present code: `mapLot` at `incoming.service.ts:273` and the decision map at `:303`.
  Change: both add `sampling_plan`. Before the edit, grep `toEqual` and `toStrictEqual` on a lot,
  a decision, or the detail under `apps/api/src/test/qc/` and
  `apps/api/src/test/purchase/`; each hit is a file of T14 (L174).
- N5 (T15): present code: `recordDecisions` at `incoming.service.ts:1469` writes the decisions
  with `createMany` at `:1509`, the only writer of `qc_decisions` in `apps/api/src` (L167). It
  reads the replay under the Incoming lock at `:1485`. `decisionItemsHash` at `:1455-1463` builds
  the item hash. `lockLots` at `qc.shared.ts:272-280` loads no unit. The item schema is strict,
  so the route needs no new pick. Change: after the stale checks and the lot locks, the service
  loads the unit source of all locked lots in one query and reads the active version once. It
  computes each plan and its key, compares the key of each item that has one, and inserts the
  plan rows in the same transaction. `decisionItemsHash` adds `sampling_plan_key` only for an
  item that has the field.
- N6 (T27): the seed imports the template constant of T10, as
  `apps/api/prisma/seed-data/forecast-percentages.ts:6` imports from `src/modules`. In one
  transaction it locks the table in `SHARE ROW EXCLUSIVE` mode, stops when any version exists,
  else inserts the draft, then the matrix, then updates the status. The scratch databases of the
  Verification need `createdb` from the main session (`ask` list); the draft-only state comes
  from one SQL insert.
- N7 (T24): present code: `useIncomingDecide` at `use.incoming.ts:87-94` uses `useQCMutation`, and
  `useIncomingMutationSession` at `:20-25` gives a new session id on each open. Change: only
  `useIncomingDecide` moves to `@/hooks/use-command-outcome`; `useQCMutation` and the other
  Incoming hooks do not change. Present code: the dialog follows each reload of the detail at
  `incoming-decision-dialog.tsx:74-91`. Change: the plan lines and the sent keys come from the
  confirmed plans, a dialog state that only its open and "Tampilkan Rencana Terbaru" write. Before the edit, run `codegraph callers useIncomingDecide` and
  `codegraph callers useIncomingMutationSession`, and list every caller in the task report (L229).
- N8 (T10): the golden cases are AC12, AC14–AC18, AC25, AC31, AC32, and AC36. `approved_by` is
  the user of the start bundle, and `approved_on` is its date. `rules_doc` is the module README.
- N9 (T20–T24): `visual:` checks use the dev server and the browser only after the user says
  yes (FQ06). Without a yes, the task records the UI test output and marks the visual check open
  for the QA black box.

AC coverage (L007). Every AC has a test task; a screen AC also has a UI test of its rendered
value (L217):

| AC | Tasks | AC | Tasks | AC | Tasks |
|---|---|---|---|---|---|
| AC1 | T11, T21 | AC13 | T14, T23 | AC25 | T10 |
| AC2 | T9, T11 | AC14 | T10, T14 | AC26 | T12, T21 |
| AC3 | T11, T20 | AC15 | T10 | AC27 | T6, T11, T13, T20 |
| AC4 | T11 | AC16 | T10 | AC28 | T13, T20, T21 |
| AC5 | T11, T22 | AC17 | T10, T23 | AC29 | T11, T12, T19, T21 |
| AC6 | T11, T20, T21 | AC18 | T10, T23 | AC30 | T22 |
| AC7 | T12 | AC19 | T15, T23 | AC31 | T6, T10, T15, T22 |
| AC8 | T12 | AC20 | T6, T15 | AC32 | T10, T14, T23 |
| AC9 | T6, T13, T22 | AC21 | T14, T15, T23 | AC33 | T12, T22 |
| AC10 | T11, T14 | AC22 | T14, T15, T23 | AC34 | T24 |
| AC11 | T11, T14 | AC23 | T13, T20, T21 | AC35 | T15, T24 |
| AC12 | T10, T23 | AC24 | T11, T20 | AC36 | T6, T10, T13, T22, T23 |
| AC37 | T15, T24 | AC38 | T10, T15, T24 | AC39 | T24 |
| AC40 | T24 | | | | |

BR coverage: BR1 T6, T11 · BR2 T9, T11, T12 · BR3 T9, T11 · BR4 T11 · BR5 T6, T9, T12 · BR6 T11,
T14 · BR7–BR11 T10 · BR12 T9, T15 · BR13 T10, T14, T15 · BR14 T13, T20, T21 · BR15 T10, T11, T27
· BR16 T11, T20. AB coverage: AB1 T9, T11 · AB2 T12 · AB3 T11 · AB4 existing Incoming tests ·
AB5 T15 · AB6 T6, T10 · AB7 T11 · AB8 T11, T12, T21, T24 · AB9 T6, T13 · AB10 T9 · AB11 T11 · AB12 T9 · AB13 T15
· AB14 T9 · AB15 T15.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder (Kujangga); executor `claude:opus` | `feature/qc-aql-engine` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/qc-sampling-standard.ts`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permissions.test.ts`, `apps/api/src/test/setup.ts` (no route, flow §6.2). `ARC` keeps these after the lock | `apps/web/`, every other path under `apps/api/src/` |
| be | `BE` holder (Kujangga); executor `claude:opus` | `feature/qc-aql-engine-be` | `apps/api/src/modules/application/qc/sampling-standard/`, `apps/api/src/modules/application/qc/internal/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/qc/qc.route.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/golden/sampling-plan.json`, `apps/api/src/test/golden/sampling-plan.golden.test.ts`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/app.ts` (the `OMIT_BODY` row only), `docs/reviews/2026-12-04-qc-sampling-standard-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `apps/api/src/modules/application/app.routes.ts` (no change needed: `/qc` is mounted) |
| fe | `FE` holder (Kujangga); executor `codex:gpt-6.2-astra` | `feature/qc-aql-engine-fe` | `apps/web/src/features/qc/sampling-standard/`, `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/components/qc-labels.ts`, `apps/web/src/app/(application)/qc/sampling-standard/`, `apps/web/src/test/qc/`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`; frontend wiring (§6.3): `apps/web/src/routeTree.gen.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `docs/reviews/2026-12-04-qc-sampling-standard-fe-security.md` | `apps/api/`, `packages/`, `apps/web/src/hooks/use-command-outcome.ts`, `apps/web/src/lib/` |
| docs | plan owner (`ARC`; the orchestrator session) | `feature/qc-aql-engine`, after the tracks merge | `docs/modules/qc/sampling-standard/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | `QA` holder (Mikael) | `feature/qc-aql-engine`, after the records commit | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

Single-writer files (flow §6.3) in this plan: `schema.prisma`, `migrations/`, `enums.ts`,
`permissions.ts`, and `apps/api/src/test/setup.ts` → contract. `apps/api/src/app.ts` (one
`OMIT_BODY` row, T13) → be. `routeTree.gen.ts`,
`sidebar.config.ts`, and `permission-scopes.ts` → fe. `docs/prd/README.md` → the orchestrator
session. No two tracks list the same path.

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
| self-review ARC | T5 | claude:fable | `066b4b9f3` → `ef7663591` | `feature-design` step 6 part B; `feature-plan` checklist | pass | Each of the 33 tasks has an owner, a skill, rules, and a Verification. AC1–AC40 each map to a task; AB1–AB15 map to a task or to the existing Incoming tests (AB4). Each of the eight endpoints has an `Elements` row in `ui.md`. No two tracks list one path; each §6.3 file has one owner. The contract lock is one additive task (T6) and no `fe` task starts before it |
