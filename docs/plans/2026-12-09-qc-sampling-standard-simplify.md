# Plan: QC sampling standard simplified (slice S1)

Date: 2026-12-09 · Branch: `feature/qc-sampling-standard-simplify` (flow §2.0) · Tier: Full
Modules: [qc/sampling-standard-simplify](../modules/qc/sampling-standard-simplify/README.md) (changes [qc/sampling-standard](../modules/qc/sampling-standard/README.md))

## Change brief

- What: the sampling standard becomes named versions built from an AQL value (ISO 2859-1 matrix,
  cell corrections marked), with one default version, archive and restore, and three keys
  `read`, `write`, `publish`. In "Keputusan Kualitas" a user with `qc:incoming:sampling-choose`
  picks another published version per lot, with a reason
  ([README → Business rules](../modules/qc/sampling-standard-simplify/README.md#business-rules), BR1–BR20).
- Why: one bundled key, a typed 105-cell matrix, and no version choice made the standard hard to
  maintain and inflexible (user 2026-12-08, README → Problem and impact).
- Screens: [ui.md](../modules/qc/sampling-standard-simplify/ui.md). Endpoints:
  [api.md](../modules/qc/sampling-standard-simplify/api.md). Data and migration:
  [data.md](../modules/qc/sampling-standard-simplify/data.md). Lifecycle, locks, post-replay
  codes: [flow.md](../modules/qc/sampling-standard-simplify/flow.md).
- Non-goals: slice S2 (count and decision in one flow, defect count, worklist) and S3 (handover);
  switching rules; a default per RM category; a level choice apart from the version.
- DESIGN review: APPROVED at a035486f9 (r3,
  [record](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r3.md)). After it, f73f57214
  closed the review and the plan commit keeps `effective_from` required (`data.md`), so the lock
  makes no column nullable (L212). The PLAN review covers that delta.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One
holder (kujangga) holds every position in this run.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga | T1–T3 | Ready stop passed (2026-12-09); SA hand-off note in the README `## Ready` | ARC (kujangga) |
| ARC | kujangga | T4–T6, T19–T20 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green and the app type errors only in the callers that the hand-off lists. Records: module docs `implemented`, PRD row `qa`, product terms, Postman | BE, FE (kujangga); after T20: QA (kujangga) |
| BE | kujangga | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (kujangga) |
| FE | kujangga | T14–T18 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (kujangga) |
| QA | kujangga | T21–T24 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2, in the QA holder's session. It is not a task.

## Tasks

API test paths are relative to `apps/api/src/test/`; web test paths to `apps/web/src/test/`.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/sampling-standard-simplify/README.md`, `ui.md` (Screen flow, Elements, permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-09 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note: every BR has an AC, every rejecting rule has a negative AC, every Elements row names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready` at f73f57214; next ARC (kujangga) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/<ts>_qc_sampling_standard_simplify_enums/migration.sql`; `apps/api/prisma/migrations/<ts>_qc_sampling_standard_simplify/migration.sql`; `apps/api/prisma/seed-data/qc-sampling-standard.ts`; `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts` and `.schema.test.ts`; `packages/shared/src/qc/incoming/incoming.schema.ts` and `.schema.test.ts`; `packages/shared/src/enums.ts`; `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `permissions.test.ts` | `backend-database`, `backend-auth`, `backend-endpoint` | D01, D11, D13, H01, H06, S01, L111, L115, L137, L212, L247, L261 | One commit (L111), migration in two phases (`orchestrator` O4, see N1, N2). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/qc src/rbac` (new cases fail first: six AQL values and AQL 3,0 refused (AC28), cell n 3 Ac 3 refused (AC4), `ARCHIVED`, the four keys and their levels and prerequisites, `qc:sampling-standard:manage` invalid (AB8), decision item fields, plan fields optional); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers that the hand-off lists (L115) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md`, every endpoint has a consumer, every BR and AC maps to a Verification. Runs before T4 | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA and the list of type errors per caller file (L115), next BE and FE (kujangga). ARC stops until the T13 and T18 hand-offs | T4, T5 |
| T7 | be | BE | calculation | `apps/api/src/modules/application/qc/internal/sampling-iso.shared.ts` (new), `qc/internal/sampling-template.shared.ts` (becomes the AQL 4,0 output of the ISO file); tests `golden/sampling-iso-matrix.json`, `golden/sampling-iso-matrix.golden.test.ts`, `arch/golden-fixtures.arch.test.ts` (exact folder list), `qc/sampling-standard/sampling-template.test.ts`; plus the API caller fixes of the T6 list | `backend-dev-flow`, `backend-testing` | A09, T01, T13, L148, L267 | First the T6 type fixes: `bun run --cwd apps/api typecheck:heap` green. Then `bun run --cwd apps/api test src/test/golden src/test/qc/sampling-standard/sampling-template.test.ts` (fail first): AQL 4,0 equals the 105 template cells (AC1); AQL 1,0 501–1.200 × II gives 80 / 2 / 3 and 91–150 × II gives 13 / 0 / 1 (AC2); every arrow cell takes n of its target; the six AQL values × 15 ranges × 7 levels hold `0 ≤ Ac < n`. Golden values checked against MIL-STD-105E Table II-A (N3). `bun run check:golden` after the commit | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts`, `sampling-standard.schema.ts`, `qc/internal/sampling-standard.shared.ts`; tests `qc/sampling-standard/sampling-standard.service.test.ts`, `.idempotency.test.ts`, `.publish.test.ts`, `.locks.test.ts`, `.database.test.ts`, `sampling-standard.fixture.ts`, `.seed.test.ts`, `migration/qc-sampling-standard.migration.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D12, D13, D14, S10, S11, S13, S17, T07, T08, T11, L457, L460 | `bun run --cwd apps/api test src/test/qc/sampling-standard` (new cases fail first): create from name, AQL, level fills ISO cells, name taken 409 (AC1, AC7); save with ISO ranges only, legacy draft refused until refill (AC3, AC5, AC30); publish without document code, first publish sets default (AC6, AC8); set default, archive, restore with their 409 codes (AC9–AC11, AB7); published content frozen (AC12); `is_corrected` and ISO cell fields, legacy version without them (AC3, AC30); two parallel set-default give one default (AB6); archive of the default refused also by direct SQL in one and in two statements (AB7); direct SQL insert or publish of a non-ISO new version refused (AB11); the lock protocol of `flow.md` with held-lock cases for save vs publish and default move vs decision (N4); replay of the three new writes (AB9) and of a `result_version` 1 event, also in the old request shape (AC32, AC33, BR20); seed sets name, default, `iso_based` (N2); `bun run --cwd apps/api test:migration` with the role and data migration cases (AC24, AC25, N1); then `bun run --cwd apps/api typecheck:heap` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.route.ts`, `sampling-standard.controller.ts`; `apps/api/src/app.ts` (`OMIT_BODY` row stays); tests `qc/sampling-standard/sampling-standard.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S06, S22, D10, T10, L292 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts` (401 and 403 fail first): every route has its key (`read`, `write`, `publish`) and 401/403 (AC21, AC22); `iso-matrix` with `write`; list `status=ARCHIVED`, `search` with the exact name first beyond the list window (N5), order draft, default, published, archived (AC26); AQL 3,0 → 422 (AC28); activity log on the seven writes; `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/web typecheck` | T8 |
| T10 | be | BE | service, endpoint | `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (plan read), `incoming.route.ts`, `incoming.controller.ts`, `qc/internal/sampling-plan.calc.utils.ts` (plan key tuple); tests `qc/incoming/incoming.sampling-plan.test.ts`, `incoming.sampling-plan.fixture.ts`, `incoming.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, D09, S01, S05, S10, T09, T10 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-plan.test.ts src/test/qc/incoming/incoming.routes.test.ts` (fail first): the lot plan uses the default and carries its name (AC13); `GET incoming/:slug/sampling-plans?standard` gives the plans of "Kritis AQL 1,0" (AC14), 403 without `qc:incoming:sampling-choose`, 403 without the PO category grant, 409 for a version not `PUBLISHED`, 404 unknown; one query per table, none per lot (D09); a stored plan shows `name`, `was_default`, `chosen_reason`, and an old plan shows no default mark (AC17, AC31); plan key tuple `[slug, version_number, name, is_default]`; `bun run --cwd apps/api typecheck:heap` | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (decision write); tests `qc/incoming/incoming.sampling-decision.test.ts`, `incoming.sampling-decision.race.test.ts` | `backend-database`, `backend-testing`, `backend-security-review` | D12, D14, S10, S11, T07, T08, H06, L459, L461 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-decision.test.ts src/test/qc/incoming/incoming.sampling-decision.race.test.ts` (fail first): a chosen version with a reason stores its plan, `was_default` false, and the reason (AC14, AC17); the item without the key → 403 (AC15, AB1); no reason or a reason above 500 → 422 (AC16, AB3); an archived, draft, or unknown version → 409 and nothing stored (AC18, AC20, AB2); default moved after the dialog → 409 (AC19); a version on a lot without a plan → 409, a mixed request stores the plan of A only (AC29); held lock: a default move during a decision without `sampling_plan_key` stores the plan of the committed default (AB12); request hash unchanged for an item without the new fields (old retry replays); `bun run --cwd apps/api test src/test/qc` stays green (existing AB4, AB5, AB10); then `bun run --cwd apps/api typecheck:heap` | T10 |
| T12 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck:heap` green; `docs/reviews/<date>-qc-sampling-standard-simplify-be-security.md`; ledger row `self-review BE`. No full gate here | T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED` (`orchestrator` O6); track merged into the branch; next ARC (kujangga). BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/qc/sampling-standard/sampling-standard.service.ts`, `.queries.ts`, `use.sampling-standard.ts`, `sampling-standard.labels.ts`, `sampling-standard-form.ts`, `sampling-standard.schema.ts`; `apps/web/src/features/qc/incoming/incoming.service.ts`, `incoming.queries.ts`, `use.incoming.ts`, `qc-mutation.ts`; `apps/web/src/features/rbac/permission/permission-scopes.ts`; plus the web caller fixes of the T6 list; tests `qc/sampling-standard/sampling-standard.service.test.ts`, `sampling-standard.queries.test.ts`, `use.sampling-standard.test.tsx`, `sampling-standard-form.test.ts`, `rbac/permission-scopes.test.ts` | `frontend-api-client`, `frontend-auth`, `frontend-testing` | FA02, FS10, FS12, FT02, FD06, FQ07 | First the T6 type fixes: `bun run --cwd apps/web typecheck` green. Then `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/rbac` (fail first): exact `apiFetch` calls for create, iso-matrix, set-default, archive, restore, list with `search`, and `sampling-plans`; one idempotency key per dialog open; the post-replay codes of `flow.md` per write; `IDEMPOTENCY_REPLAY_UNAVAILABLE` stays uncertain (AC32); the four keys have scopes | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/qc/sampling-standard/components/` (list page, list table, create dialog, version page, actions, info, matrix, matrix edit, edit form); `apps/web/src/app/(application)/qc/sampling-standard/` (route guards to `read`); `apps/web/src/components/layout/sidebar.config.ts`; tests `qc/sampling-standard/sampling-standard-list-page.test.tsx`, `sampling-standard-page.test.tsx`, `sampling-standard-edit.test.tsx`, `sampling-standard-access.test.tsx`, `sampling-standard-shell.test.tsx`, `sampling-standard.route.test.ts`, `sampling-standard-version.route.test.ts`, `layout/sidebar.permissions.test.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-route`, `frontend-auth`, `frontend-testing` | FU04, FU08, FS01, DS-F01, DS-F04, DS-B01, DS-M03, DS-M07, DS-O02, DS-W04 | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard src/test/layout` (fail first): dialog with three fields (AC1, AC7, AC28); cell error "Ac harus lebih kecil dari n" (AC4); version page actions per status and key (AC21, AC22, AC10); "Dikoreksi" pill and ISO tooltip (AC3); AQL change confirm and refill (AC5); legacy note and legacy draft refusal (AC30); statuses and default pill (AC26); maintainer note (AC27); menu by `read` (AC23); `bun run --cwd apps/web test:logic src/test/qc/sampling-standard`; `bun run --cwd apps/web typecheck` | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `incoming-sampling-plan.tsx`, `incoming-lots.tsx`, `incoming-detail.tsx` (Riwayat line); a new combobox component under `apps/web/src/features/qc/incoming/components/` when needed; tests `qc/incoming/incoming-decision-dialog.test.tsx`, `incoming-sampling-plan.test.tsx`, `incoming-detail-decision.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU04, FS10, FS12, DS-O02, DS-M01, DS-M04, DS-M07, L461 | `bun run --cwd apps/web test:ui src/test/qc/incoming` (fail first): default preselected and a moved default preselects the new one (AC9), the combobox reads only `PUBLISHED` versions so an archived one is absent (AC11), combobox with the choose key, text without it (AC14, AC15); reason required (AC16); per-lot "Ubah standar" uses the same combobox; a lot without a plan gets no version (AC29); per-version comparison and fallback of an archived choice with "Rencana berubah" (AC18); Riwayat shows name, default mark, reason (AC17, AC31); cell shows the version name (AC13); `bun run --cwd apps/web test:logic src/test/qc/incoming`; `bun run --cwd apps/web typecheck`; `bun run check:parity`; each `ui.md` Elements row and permission matrix line checked against its component (L230) | T15 |
| T17 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `docs/reviews/<date>-qc-sampling-standard-simplify-fe-security.md`; ledger row `self-review FE`. No full gate here | T16 |
| T18 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; track merged into the branch; next ARC (kujangga). FE stops | T17 |
| T19 | docs | ARC | docs | `docs/modules/qc/sampling-standard-simplify/`, `docs/modules/qc/sampling-standard/` (status lines of the replaced rules), `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` (terms of N6), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; statuses `implemented`; PRD row `qa` with `Next: QA`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T13, T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (kujangga). ARC stops | T19 |
| T21 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC33 with negative, boundary, and permission cases; every row PASS | T20 |
| T22 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR20 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T23 |

T4 is the contract lock: one task and one commit. It removes `qc:sampling-standard:manage` and
`is_active`, and makes `name` required. Those breaks are deliberate (H06, `api.md` → Contract
changes): T4 lists each type error per caller file in the T6 hand-off, and T7 (API) and T14
(web) fix them first (L115). The lock changes no column to nullable (L212).

Notes:
- N1 (migration order): `data.md` → Migration. Folder 1 holds only the enum values. Folder 2
  runs expand → guard replacement → backfill (names, default, `iso_based` false on old rows,
  role arrays) → validate. The task checks that `prisma migrate deploy` runs each file in one
  transaction; if not, the file opens and commits its own (precedent:
  `apps/api/prisma/migrations/20261113090000_supplier_material_currency_guard/migration.sql:2`).
  `migration/qc-sampling-standard.migration.test.ts` is a BE file (`docs/team.md` → Path
  ownership: `apps/api/**`): T8 adds the cases of AC24 and AC25 on a database with a published
  version, a draft, and a decision plan. T4 runs the existing migration tests.
- N2 (seed): `apps/api/prisma/seed-data/qc-sampling-standard.ts` publishes IK.QC.01.01 Rev 00 as
  version 1; it now sets the name "IK.QC.01.01 Rev 00", `is_default`, and `iso_based` true. Its
  test `qc/sampling-standard/sampling-standard.seed.test.ts` is a BE file: T8 updates it.
- N3 (ISO values): the source of the table is MIL-STD-105E Table I and Table II-A, which equal
  ISO 2859-1 for normal single sampling. The 105 cells of
  `qc/internal/sampling-template.shared.ts:56-71` are the AQL 4,0 check.
- N4 (locks): present code takes the draft row lock before its update
  (`qc/sampling-standard/sampling-standard.service.ts:306-309`) and the decision takes no standard
  lock. T8 adds the table lock `SHARE ROW EXCLUSIVE` to every standard write; T11 adds the
  table lock `SHARE` after the lot locks of the decision (`flow.md` → Locks).
- N5 (search): the list query keeps `withListWindow` (`packages/shared/src/lib/boundary.ts:117`);
  with `search`, the exact match (`lower(btrim(name))`) sorts first. The trigram index is in T4.
- N6 (terms): `docs/product-context.md` rows "Standar Sampling", "Versi", "Draft", "Aktif",
  "Level inspeksi", "Rencana Sampling" change; new rows "Default", "Arsip", "Nama versi",
  "Dikoreksi". It is not a planning path, so T19 writes it.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (kujangga), claude:claude-opus-5-5 | `feature/qc-sampling-standard-simplify` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/prisma/seed-data/qc-sampling-standard.ts`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/`. Team mode: ARC keeps these after the lock | `apps/web/`, `apps/api/src/` |
| be | BE (kujangga), claude:claude-opus-5-5 | `feature/qc-sampling-standard-simplify-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-sampling-standard.migration.test.ts`, `apps/api/src/test/golden/sampling-iso-matrix.*`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/app.ts` (only the `OMIT_BODY` row); the API caller fixes of the T6 list | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (kujangga), claude:claude-opus-5-5 | `feature/qc-sampling-standard-simplify-fe` | `apps/web/src/features/qc/`, `apps/web/src/app/(application)/qc/sampling-standard/`, `apps/web/src/test/qc/`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`; the web caller fixes of the T6 list | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | branch, after the tracks merge | `docs/modules/qc/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (kujangga) | branch, after the records commit | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca` (Orca 1.4.284, session terminal `term_9ae6273b`)
- Orchestrator: claude:claude-opus-5-5 (this session)
- Doc author: claude:claude-opus-5-5 (this session; SA and ARC = kujangga)
- Doc reviewer: codex:gpt-6.1-sol, effort high
- Main executor (contract): ARC = kujangga (claude:claude-opus-5-5)
- Parallel executors: `be = BE kujangga (claude:claude-opus-5-5); fe = FE kujangga (claude:claude-opus-5-5)`
- Code reviewer: codex:gpt-6.2-sol, effort high; fallback agy:gemini-4-neon-high
- Review cap: 5 per stage (Full)
- Finish: push + draft PR + CI check
- GitHub tracking: no
- Team mode: team (from `docs/team.md` at `origin/main`)
- Positions: `SA=kujangga; ARC=kujangga; BE=kujangga; FE=kujangga; QA=kujangga`
- QA report: `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` (black box AC1–AC33, white box BR1–BR20)
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 4b7371613 | `orca status --json`; CLI detection | 0 | orca 1.4.284 running; claude 2.1.339, codex 0.172.0, agy 1.5.18, opencode 1.18.31 |
| self-review SA | T2 | claude:claude-opus-5-5 | f73f57214 | `feature-design` step 6 part A | 0 | SA hand-off note in README `## Ready`: answers in docs, ASSUMPTION rows A3, A6–A11, ACs testable, ui.md complete |
| review DESIGN r1 | – | codex:gpt-6.1-sol high | 57cf2ed0e | Orca worker ctx_3153ca28d76a | 0 | REVISE, 4 high, 8 medium, 2 low; all accepted ([r1](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r1.md)); 4 rule changes asked to the user |
| review DESIGN r2 | – | codex:gpt-6.1-sol high | cc3f33f2c | Orca worker ctx_8e9aa630c82e | 0 | REVISE, 4 medium, 1 low; all accepted ([r2](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r2.md)) |
| review DESIGN r3 | – | codex:gpt-6.1-sol high | a035486f9 | Orca worker ctx_4bc7ffe24809 | 0 | APPROVED ([r3](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r3.md)) |
| self-review ARC | T5 | claude:claude-opus-5-5 | f73f57214 → plan commit | `feature-plan` checklist; `references/plan-checks.md` greps (manage key callers, `is_active` and `effective_from` readers, golden folder list, seed, migration test owner, pg_trgm) | 0 | Every task has Owner, skill, rules, Verification; AC1–AC33 and AB1–AB12 map to a Verification; no path in two tracks; contract lock lists its caller breaks (L115) and makes no column nullable (L212) |
