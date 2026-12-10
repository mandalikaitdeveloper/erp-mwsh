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
| ARC | kujangga | T4–T6, T21–T22 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green and the app type errors only in the callers that the hand-off lists. Records: module docs `implemented`, PRD row `qa`, product terms, Postman | BE, FE (kujangga); after T22: QA (kujangga) |
| BE | kujangga | T7–T15 | `be` tasks in the ledger, affected tests and API type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (kujangga) |
| FE | kujangga | T16–T20 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, CODE track review `APPROVED`, merged into the branch | ARC (kujangga) |
| QA | kujangga | T23–T26 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2, in the QA holder's session. It is not a task.

## Tasks

API test paths are relative to `apps/api/src/test/`; web test paths to `apps/web/src/test/`.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/sampling-standard-simplify/README.md`, `ui.md` (Screen flow, Elements, permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-09 (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note: every BR has an AC, every rejecting rule has a negative AC, every Elements row names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready` at f73f57214; next ARC (kujangga) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/<ts>_qc_sampling_standard_simplify_enums/migration.sql`; `apps/api/prisma/migrations/<ts>_qc_sampling_standard_simplify/migration.sql`; `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts` and `.schema.test.ts`; `packages/shared/src/qc/incoming/incoming.schema.ts` and `.schema.test.ts`; `packages/shared/src/enums.ts`; `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `permissions.test.ts` | `backend-database`, `backend-auth`, `backend-endpoint` | D01, D11, D13, H01, H06, S01, L111, L115, L137, L212, L247, L261 | One commit (L111), migration in two phases (`orchestrator` O4, see N1). In `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (existing cases). In the repo root: `bun run --cwd packages/shared test src/qc src/rbac` (new cases fail first: six AQL values and AQL 3,0 refused (AC28), cell n 3 Ac 3 refused (AC4), `ARCHIVED`, the four keys with their levels and prerequisites, `qc:sampling-standard:manage` invalid (AB8), decision item fields, new plan fields optional); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers that the hand-off lists (L115) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md`, every endpoint has a consumer, every BR and AC maps to a Verification. Runs before T4 | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA and the list of type errors per caller file (L115), next BE and FE (kujangga). ARC stops until the T15 and T20 hand-offs | T4, T5 |
| T7 | be | BE | service (contract adoption) | the API caller files of the T6 list; `apps/api/src/modules/application/qc/internal/sampling-standard-seed.shared.ts` (N2); tests `qc/sampling-standard/sampling-standard.seed.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D13, L115, L121, L137 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.seed.test.ts` (fail first): a fresh seed stores the name "IK.QC.01.01 Rev 00", `iso_based` true, one default, events with `result_version` 2, and its detail read selects no version by date; `bun run --cwd apps/api typecheck:heap` green (every API error of the T6 list fixed) | T6 |
| T8 | be | BE | calculation | `apps/api/src/modules/application/qc/internal/sampling-iso.shared.ts` (new), `qc/internal/sampling-template.shared.ts` (becomes the AQL 4,0 output of the ISO file); tests `golden/sampling-iso-matrix.json`, `golden/sampling-iso-matrix.golden.test.ts`, `arch/golden-fixtures.arch.test.ts` (exact folder list), `qc/sampling-standard/sampling-template.test.ts` | `backend-dev-flow`, `backend-testing` | A09, T01, T13, L148, L267 | `bun run --cwd apps/api test src/test/golden src/test/arch/golden-fixtures.arch.test.ts src/test/qc/sampling-standard/sampling-template.test.ts` (fail first): AQL 4,0 equals the 105 template cells (AC1); AQL 1,0 501–1.200 × II gives 80 / 2 / 3 and 91–150 × II gives 13 / 0 / 1 (AC2); every arrow cell takes n of its target; the six AQL values × 15 ranges × 7 levels hold `0 ≤ Ac < n`. Golden values checked against MIL-STD-105E Table II-A (N3). `bun run --cwd apps/api typecheck:heap`; `bun run check:golden` after the commit | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts`, `sampling-standard.schema.ts`, `qc/internal/sampling-standard.shared.ts`; tests `qc/sampling-standard/sampling-standard.service.test.ts`, `.idempotency.test.ts`, `.publish.test.ts`, `.locks.test.ts`, `.database.test.ts`, `sampling-standard.fixture.ts`, `migration/qc-sampling-standard.migration.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D12, D13, D14, S10, S11, S13, S17, T07, T08, T11, L457, L460 | `bun run --cwd apps/api test src/test/qc/sampling-standard` (new cases fail first, see N7); `bun run --cwd apps/api test:migration` (role and data migration cases, N1); then `bun run --cwd apps/api typecheck:heap` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.route.ts`, `sampling-standard.controller.ts`; `apps/api/src/app.ts` (`OMIT_BODY` row stays); tests `qc/sampling-standard/sampling-standard.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S06, S22, D10, T10, L292 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.routes.test.ts` (401 and 403 fail first): every route has its key (`read`, `write`, `publish`) and 401/403 (AC21, AC22); a user with `qc:incoming:read` only gets 403 on the list (AC23); `iso-matrix` with `write`; list `status=ARCHIVED`, `search` with the exact name first beyond the list window (N5), order draft, default, published, archived (AC26); AQL 3,0 → 422 (AC28); activity log on the seven writes; `bun run --cwd apps/api typecheck:heap`. The web type check runs after the tracks merge (T21, `orchestrator` O7) | T9 |
| T11 | be | BE | calculation, service read | `apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts` (plan key tuple), `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (plan read); tests `qc/sampling-standard/sampling-plan.calc.test.ts` (the document code and revision cases at :118-119 become name and default cases), `qc/incoming/incoming.sampling-plan.test.ts`, `incoming.sampling-plan.fixture.ts` | `backend-database`, `backend-testing` | A09, D09, T09, L174, L234 | `bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-plan.calc.test.ts src/test/qc/incoming/incoming.sampling-plan.test.ts` (fail first): plan key tuple `[slug, version_number, name, is_default]`, a name or default change changes the key, a document code change does not; the lot plan uses the default and carries its name (AC13); the plan of a chosen version (AC14); a stored plan shows `name`, `was_default`, `chosen_reason`, and an old plan shows no default mark (AC17, AC31); one query per table, none per lot (D09); `bun run --cwd apps/api typecheck:heap` | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `incoming.controller.ts`; tests `qc/incoming/incoming.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S05, S10, T10 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.routes.test.ts` (fail first): `GET incoming/:slug/sampling-plans?standard` gives the plans of "Kritis AQL 1,0" (AC14); 401; 403 without `qc:incoming:sampling-choose`; 403 without the PO category grant; 409 for a version not `PUBLISHED`; 404 unknown; `bun run --cwd apps/api typecheck:heap` | T11 |
| T13 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (decision write); tests `qc/incoming/incoming.sampling-decision.test.ts`, `incoming.sampling-decision.race.test.ts` | `backend-database`, `backend-testing`, `backend-security-review` | D12, D14, S10, S11, T07, T08, H06, L459, L461 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-decision.test.ts src/test/qc/incoming/incoming.sampling-decision.race.test.ts` (fail first): a chosen version with a reason stores its plan, `was_default` false, and the reason (AC14, AC17); the item without the key → 403 (AC15, AB1); no reason or a reason above 500 → 422 (AC16, AB3); an archived, draft, or unknown version → 409 and nothing stored (AC18, AC20, AB2); default moved after the dialog → 409 `SAMPLING_PLAN_CHANGED` and nothing stored (AC19); a version on a lot without a plan → 409, a mixed request stores the plan of A only (AC29); held lock: a default move during a decision without `sampling_plan_key` stores the plan of the committed default (AB12); request hash unchanged for an item without the new fields (old retry replays); `bun run --cwd apps/api test src/test/qc` stays green (existing AB4, AB5, AB10); then `bun run --cwd apps/api typecheck:heap` | T12 |
| T14 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck:heap` green; `docs/reviews/<date>-qc-sampling-standard-simplify-be-security.md`; ledger row `self-review BE`. No full gate here | T13 |
| T15 | be | BE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED` (`orchestrator` O6); track merged into the branch; next ARC (kujangga). BE stops | T14 |
| T16 | fe | FE | api-client | `apps/web/src/features/qc/sampling-standard/sampling-standard.service.ts`, `.queries.ts`, `use.sampling-standard.ts`, `sampling-standard.labels.ts`, `sampling-standard-form.ts`, `sampling-standard.schema.ts`; `apps/web/src/features/qc/incoming/incoming.service.ts`, `incoming.queries.ts`, `use.incoming.ts`, `qc-mutation.ts`; `apps/web/src/features/rbac/permission/permission-scopes.ts`; the web caller files of the T6 list; tests `qc/sampling-standard/sampling-standard.service.test.ts`, `sampling-standard.queries.test.ts`, `use.sampling-standard.test.tsx`, `sampling-standard-form.test.ts`, `qc/incoming/incoming.service.test.ts`, `incoming.queries.test.ts`, `use.incoming.test.tsx`, `qc-mutation.test.ts`, `rbac/permission-scopes.test.ts` | `frontend-api-client`, `frontend-auth`, `frontend-testing` | FA02, FS10, FS12, FT02, FD06, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/qc/incoming src/test/rbac` (fail first): exact `apiFetch` calls for create, iso-matrix, set-default, archive, restore, list with `search`, `sampling-plans`, and the decision body with `sampling_standard_slug` and `sampling_reason`; one idempotency key per dialog open; the post-replay codes of `flow.md` per write; `IDEMPOTENCY_REPLAY_UNAVAILABLE` stays uncertain (AC32); `ARCHIVED` label; the four keys have scopes; `bun run --cwd apps/web typecheck` green (every web error of the T6 list fixed) | T6 |
| T17 | fe | FE | ui | `apps/web/src/features/qc/sampling-standard/components/` (list page, list table, create dialog, version page, actions, info, matrix, matrix edit, edit form); `apps/web/src/app/(application)/qc/sampling-standard/` (route guards to `read`); `apps/web/src/components/layout/sidebar.config.ts`; tests `qc/sampling-standard/sampling-standard-list-page.test.tsx`, `sampling-standard-page.test.tsx`, `sampling-standard-edit.test.tsx`, `sampling-standard-access.test.tsx`, `sampling-standard-shell.test.tsx`, `sampling-standard.route.test.ts`, `sampling-standard-version.route.test.ts`, `layout/sidebar.permissions.test.ts` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-route`, `frontend-auth`, `frontend-testing` | FU04, FU08, FS01, FS12, DS-F01, DS-F04, DS-B01, DS-M03, DS-M07, DS-O02, DS-W04 | `bun run --cwd apps/web test:ui src/test/qc/sampling-standard` (fail first, see N8); `bun run --cwd apps/web test:logic src/test/qc/sampling-standard src/test/layout/sidebar.permissions.test.ts` (menu by `read`, AC23); `bun run --cwd apps/web typecheck` | T16 |
| T18 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx`, `incoming-sampling-plan.tsx`, `incoming-lots.tsx`, `incoming-detail.tsx` (Riwayat line); a new combobox component under `apps/web/src/features/qc/incoming/components/` when needed; tests `qc/incoming/incoming-decision-dialog.test.tsx`, `incoming-sampling-plan.test.tsx`, `incoming-detail-decision.test.tsx`, `incoming-detail.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | FU04, FS10, FS12, DS-O02, DS-M01, DS-M04, DS-M07, L461 | `bun run --cwd apps/web test:ui src/test/qc/incoming` (fail first, see N9); `bun run --cwd apps/web test:logic src/test/qc/incoming`; `bun run --cwd apps/web typecheck`; `bun run check:parity`; each `ui.md` Elements row and permission matrix line checked against its component (L230) | T17 |
| T19 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `docs/reviews/<date>-qc-sampling-standard-simplify-fe-security.md`; ledger row `self-review FE`. No full gate here | T18 |
| T20 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review `APPROVED`; track merged into the branch; next ARC (kujangga). FE stops | T19 |
| T21 | docs | ARC | docs | `docs/modules/qc/sampling-standard-simplify/`, `docs/modules/qc/sampling-standard/` (status lines of the replaced rules), `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md` (terms of N6), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | L055 | After both merges: `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green on the branch; links resolve; statuses `implemented`; PRD row `qa` with `Next: QA`; no runtime use of `qc:sampling-standard:manage`: `rg -n -e 'sampling-standard:manage' apps/api/src/modules apps/web/src/features apps/web/src/app apps/web/src/components packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permission-levels.ts packages/shared/src/rbac/permission-dependencies.ts docs/product-context.md` finds nothing. Allowed hits elsewhere: negative tests (AB8), the migration of BR16, history docs, and the module docs that describe the change; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T15, T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (kujangga). ARC stops | T21 |
| T23 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC33 with negative, boundary, and permission cases; every row PASS | T22 |
| T24 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR20 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T23, T24 |
| T26 | qa | QA | hand-off | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T25 |

T4 is the contract lock: one task and one commit. It removes `qc:sampling-standard:manage` and
`is_active`, and makes `name` required. Those breaks are deliberate (H06, `api.md` → Contract
changes): T4 lists each type error per caller file in the T6 hand-off, and T7 (API) and T16
(web) fix them first (L115). The lock changes no column to nullable (L212). The tracks run in
separate worktrees, so each track checks only its own app; T21 runs both type checks after the
merges.

Notes:
- N1 (migration order): `data.md` → Migration. Folder 1 holds only the enum values. Folder 2
  runs expand → guard replacement → backfill (names, default, `iso_based` false on old rows,
  role arrays) → validate. T4 checks that `prisma migrate deploy` runs each file in one
  transaction; if not, the file opens and commits its own (precedent:
  `apps/api/prisma/migrations/20261113090000_supplier_material_currency_guard/migration.sql:2`).
  `migration/qc-sampling-standard.migration.test.ts` is a BE file (`docs/team.md` → Path
  ownership: `apps/api/**`). T9 adds its cases on a database with a published version, a draft,
  and a decision plan: role keys (AC24, AC25, BR16), names "Versi <n>" and "Draft", the default
  from the old active read (BR17), stored plans unchanged, `effective_from` of old rows unchanged,
  `iso_based` false on old rows. T4 runs the existing migration tests.
- N2 (seed): `apps/api/prisma/seed-data/qc-sampling-standard.ts:35` passes its header to
  `publishFirstSamplingStandard`. The writes are in
  `qc/internal/sampling-standard-seed.shared.ts:61-91`: the insert sets no name and no
  `iso_based`, the publish sets no default, and `:91` reads `findActiveSamplingStandardId`. T7
  derives the name "IK.QC.01.01 Rev 00" from the header document code and revision, sets
  `iso_based` true and `is_default` true, and drops the date read. The seed-data file does not
  change.
- N3 (ISO values): the source of the table is MIL-STD-105E Table I and Table II-A, which equal
  ISO 2859-1 for normal single sampling. The 105 cells of
  `qc/internal/sampling-template.shared.ts:56-71` are the AQL 4,0 check.
- N4 (locks): present code takes the draft row lock before its update
  (`qc/sampling-standard/sampling-standard.service.ts:306-309`) and the decision takes no standard
  lock. T9 adds the table lock `SHARE ROW EXCLUSIVE` to every standard write; T13 adds the
  table lock `SHARE` after the lot locks of the decision (`flow.md` → Locks).
- N5 (search): the list query keeps `withListWindow` (`packages/shared/src/lib/boundary.ts:117`);
  with `search`, the exact match (`lower(btrim(name))`) sorts first. The trigram index is in T4.
- N6 (terms): `docs/product-context.md:56-69`. Rows "Standar Sampling" (:56), "Versi" (:57),
  "Draft" (:58), "Aktif" (:59), "Level inspeksi" (:61), "Rencana Sampling" (:63), "Tidak
  berlaku" (:67), and "Kepala QC" (:68, now the holder of `read`, `write`, and `publish`)
  change. New rows: "Default", "Arsip", "Nama versi", "Dikoreksi". It is not a planning path, so
  T21 writes it.
- N7 (T9 cases): create from name, AQL, and level fills the ISO cells; name taken → 409 (AC1,
  AC7). A new version stores its creation date in Asia/Jakarta as `effective_from`, and a save
  keeps it. Save accepts only the ISO ranges; a legacy draft is refused until refill (AC3, AC5,
  AC30). Publish with an empty name → refused; with an empty document code → succeeds (AC6).
  The first publish sets the default (AC8). Set default, archive, and restore, each with its 409
  codes (AC9–AC11, AB7). Edit and delete of a `PUBLISHED` and of an `ARCHIVED` version → refused,
  row unchanged (AC12). `is_corrected` and the ISO cell fields; a legacy version without them
  (AC3, AC30). Two parallel set-default calls give one default (AB6). Archive of the default
  refused through the API, by direct SQL in one and in two statements, and when it races a set
  default of the same version (AB7). A direct SQL insert or publish of a non-ISO new version →
  refused (AB11). The lock protocol of `flow.md`, with held-lock cases for save vs publish and
  default move vs decision (N4). For each of set default, archive, and restore: resend after a
  held lock gives the first result (AB9), the same key with another body → 409, another actor's
  key → no replay, and two identical parallel requests give one effect (T08). A `result_version`
  1 event → `IDEMPOTENCY_REPLAY_UNAVAILABLE`, also in the old request shape (AC32, AC33, BR20);
  the old create body with a key without an event → 422 and nothing written (AC33).
- N8 (T17 UI cases): the matrix renders 3.201–10.000 × III as 315 / 21 / 22 after AQL 4,0 (AC1)
  and 501–1.200 × II as 80 / 2 / 3 and 91–150 × II as 13 / 0 / 1 after AQL 1,0 (AC2), from a
  mocked `iso-matrix` answer; the cell error "Ac harus lebih kecil dari n" (AC4); the
  "Dikoreksi" pill and the ISO tooltip (AC3); the AQL change confirm refills, and "Batal" keeps
  AQL 4,0 and the correction (AC5); publish with an empty document code shows "Terbit" (AC6); the
  first publish shows "Terbit" and "Default" (AC8); "Jadikan Default" moves the "Default" pill
  (AC9); "Arsipkan" shows "Arsip" and "Pulihkan" shows "Terbit" (AC10, AC11); actions per status
  and key (AC21, AC22); the create dialog with three fields (AC1, AC7, AC28); statuses and the
  default pill in the list (AC26); the maintainer note (AC27); the legacy note, "Tanggal berlaku
  (lama)" only on a legacy version, and the legacy draft refusal (AC30); a lost "Terbitkan"
  answer, then `IDEMPOTENCY_REPLAY_UNAVAILABLE`, keeps the uncertain state with "Muat ulang
  halaman untuk memeriksa hasil" and its reload action (AC32).
- N9 (T18 UI cases): the default is preselected, and after a default move the new default is
  preselected (AC9); the combobox with the choose key, plain text without it (AC14, AC15); an
  archived version is absent from the list, and a restored one is present again (AC11, from the
  mocked list); "Riwayat" still shows an archived version name, the default mark, and the reason
  (AC11, AC17, AC31); the reason is required (AC16); per-lot "Ubah standar" uses the same
  combobox; a lot without a plan gets no version (AC29); the per-version comparison and the
  fallback of an archived choice with "Rencana berubah" (AC18); a 409 `SAMPLING_PLAN_CHANGED` on
  submit shows "Rencana sampling berubah" and refreshes the plans (AC19); the lot cell shows the
  version name, also for a user without `qc:sampling-standard:read` (AC13, AC23).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (kujangga), claude:claude-opus-5-5 | `feature/qc-sampling-standard-simplify` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts`, `packages/shared/src/rbac/`. Team mode: ARC keeps these after the lock | `apps/web/`, `apps/api/src/` |
| be | BE (kujangga), claude:claude-opus-5-5 | `feature/qc-sampling-standard-simplify-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-sampling-standard.migration.test.ts`, `apps/api/src/test/golden/sampling-iso-matrix.*`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts`, `apps/api/src/app.ts` (only the `OMIT_BODY` row); the API caller fixes of the T6 list | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (kujangga), claude:claude-opus-5-5 | `feature/qc-sampling-standard-simplify-fe` | `apps/web/src/features/qc/`, `apps/web/src/app/(application)/qc/sampling-standard/`, `apps/web/src/test/qc/`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/rbac/permission-scopes.test.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/routeTree.gen.ts`; the web caller fixes of the T6 list | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | branch, after the tracks merge | `docs/modules/qc/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/product-context.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (kujangga) | branch, after the records commit | `docs/qa/<YYYY-MM-DD>-qc-sampling-standard-simplify.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-09)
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
- Contract SHA: eb43dcb2b
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):
  - contract (worktree `cusk`): `flamboyan_qcss_contract`, `flamboyan_qcss_contract_test`, dev `REDIS_DB` 5, test `REDIS_DB` 3; no server
  - be (worktree `cusk-be`, created at O5): `flamboyan_qcss_be`, `flamboyan_qcss_be_test`, dev `REDIS_DB` 6, test `REDIS_DB` 4; no server
  - fe (worktree `cusk-fe`): Vitest only, no database and no Redis
  - Parallel API suite (`bun run --cwd apps/api test`, Redis 6380, index per worker): one runner at a time; contract first, then be, then the QA baseline
- Fallback code reviewer: agy is not usable on Orca 1.4.284 (`agent_unconfigured`, probe 2026-12-09). If codex fails twice, the orchestrator stops and asks the user

## Contract hand-off (T6)

Contract SHA: eb43dcb2b (`feat(qc): contract lock for sampling standard simplify`). The type
check of both apps fails only in these caller files (L115). T7 fixes the `apps/api` list first,
T16 the `apps/web` list. Full compiler text: the T4 worker report (Orca message
msg_36d21161d67b).

apps/api (40):
- src/modules/application/qc/internal/sampling-standard-seed.shared.ts:62 TS2322 create data lacks required name (QCSamplingStandardCreateInput)
- src/modules/application/qc/internal/sampling-standard.shared.ts:154 TS2353 is_active unknown in the version DTO; :174 TS2322 cells lack iso_sample_size/iso_ac/is_corrected; :187 TS2339 is_active
- src/modules/application/qc/sampling-standard/sampling-standard.route.ts:43,51,59,67 TS2551 PERMISSIONS.qc.samplingStandardManage gone
- src/modules/application/qc/sampling-standard/sampling-standard.service.ts:281 TS2322 create data lacks name; :318 TS2339 effective_from not on the save DTO
- src/test/qc/sampling-standard/sampling-standard.fixture.ts:469 TS2322 number not assignable to the six-AQL literal
- src/test/qc/sampling-standard/sampling-standard.idempotency.test.ts:57 TS2345 old create body {idempotency_key}; :90 TS2339 is_active
- src/test/qc/sampling-standard/sampling-standard.publish.test.ts:73 TS2345 old create body; :78,252,499 TS2353 effective_from in the save DTO; :130,239 TS2339 is_active; :414,415,416 TS2769 cells lack the ISO fields
- src/test/qc/sampling-standard/sampling-standard.routes.test.ts:56,58 TS2551 samplingStandardManage
- src/test/qc/sampling-standard/sampling-standard.seed.test.ts:206 TS2345 old create body; :456 TS2769 overload (cells/aql)
- src/test/qc/sampling-standard/sampling-standard.service.test.ts:67 TS2345 old create body; :118,120,172,205,386,388,411,415,587 TS2769 cells lack the ISO fields or aql literal; :134,247,748,752 TS2339 is_active
apps/web (31):
- src/features/qc/sampling-standard/components/sampling-standard-actions.tsx:23,44 TS2551 samplingStandardManage
- …/components/sampling-standard-create.tsx:18,49 TS2551 samplingStandardManage
- …/components/sampling-standard-edit-form.tsx:51 TS2322 "effective_from" not a save field; :52 TS2339 errors.effective_from
- …/components/sampling-standard-list-page.tsx:29 TS2551 samplingStandardManage; :95 TS7053 status map lacks ARCHIVED
- …/components/sampling-standard-list-table.tsx:33 TS7053 status map lacks ARCHIVED; :34 TS2339 is_active
- …/components/sampling-standard-page.tsx:59 TS2551 samplingStandardManage; :212 TS7053 status map lacks ARCHIVED; :213 TS2339 is_active
- src/features/qc/sampling-standard/sampling-standard-form.ts:28 TS2322 number not assignable to the six-AQL literal
- src/features/qc/sampling-standard/sampling-standard.labels.ts:7 TS1360 standardStatus misses ARCHIVED for Record<status>
- src/features/qc/sampling-standard/use.sampling-standard.ts:76 TS2345 old create body {idempotency_key}
- src/test/layout/sidebar.permissions.test.ts:98 TS2551 samplingStandardManage
- src/test/qc/sampling-standard/sampling-standard-access.test.tsx:29 TS2322 cells lack the ISO fields
- src/test/qc/sampling-standard/sampling-standard-edit.test.tsx:43,86 TS2322 cells lack the ISO fields; :53 TS2353 is_active
- src/test/qc/sampling-standard/sampling-standard-form.test.ts:37 TS2345 form value vs new save body
- src/test/qc/sampling-standard/sampling-standard-list-page.test.tsx:27,33 TS2353 is_active
- src/test/qc/sampling-standard/sampling-standard-page.test.tsx:28 TS2322 cells lack the ISO fields; :36,205 TS2353 is_active
- src/test/qc/sampling-standard/sampling-standard.service.test.ts:24 TS2353, :30 TS2339 effective_from; :53 TS2345 old create body
- src/test/qc/sampling-standard/use.sampling-standard.test.tsx:28 TS2353 effective_from
No incoming caller breaks: the incoming change is additive.

Exact-list and narrowing hits (L148, from the T4 report):
- Fixed in T4: packages/shared/src/rbac/permissions.test.ts (qc key count 22→25; T6.13 manage test replaced); sampling-standard.schema.test.ts (T6.5 aql range, T6.8 ARCHIVED false → true, response fixtures).
- FE T16: apps/web/src/test/rbac/permission-scopes.test.ts:79 toHaveLength(22) fails, verified by vitest. Line :74 classifies the removed manage key by prefix and still passes; "covers the static registry" passes.
- FE T16: apps/web/src/test/layout/sidebar.permissions.test.ts:98; apps/web/src/features/qc/sampling-standard/sampling-standard.labels.ts standardStatus Record (TS1360/TS7053).
- BE T9, semantic, no type error: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:107. lockDraft checks only status === "PUBLISHED", so an ARCHIVED row passes as a draft. The DB guard still refuses the write with published_frozen.
- BE T7/T9: qc/internal/sampling-standard.shared.ts computes is_active from effective_from (the old active rule). The service maps published_fields_check and publish_ranges; both names are kept (the check is recreated with the same name).
- L137: only apps/api/prisma/seed-data/qc-sampling-standard.ts (effective_from, calls the seed shared function; BE T7). Only roles.permissions stores app keys.
- No break: database.test.ts T9.11 lists FKs only; the qc-incoming migration test QC_ENUMS excludes the sampling enums; qc-sampling-standard.migration.test.ts runs only the old migration in a scratch schema.

Deviations recorded for the records task (T21):
- The trigram index `qc_sampling_standards_name_trgm` is on `name`, not `lower(name)`; the list
  `search` uses `ILIKE`. `data.md` → Data rules changes to match.
- `qc:incoming:sampling-choose` also depends on `qc:incoming:read` (rbac scope read key), on top
  of A3. The README → Actors and permissions changes to match.
- Deploy note: an access token keeps its permission list for up to 900 s, so a role that held
  `qc:sampling-standard:manage` gets the three new keys at its next token refresh.

## Addendum 2026-12-10 — merge `main` after PR #879

Staging note (back-merge 2026-12-11): lesson IDs in this file use the `staging` numbers; `main` L505–L524 are `staging` L526–L545.

PR #879 (PO arrival document, DIRECT lots) merged into `main` on 2026-12-10. This branch is 151 commits
behind `main`, and the merge has 10 conflicts. The user approved these choices on 2026-12-10: the PR
stays on base `main` (a staging back-merge follows in its own PR), the migrations get a timestamp after
`20261210082458`, the CODE branch reviewer is codex:gpt-6-luna medium, and the finish is a push to the
PR branch with the PR kept as a draft until QA sign-off.

Positions: `SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan`
(`bun run team:whoami`, 2026-12-10). Executor: claude:claude-opus-5-5 (this session, inline).

| ID | Track | Owner | Work | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T27 | merge | ARC | Merge `origin/main`. Resolve the 10 conflicts. Keep the DIRECT lot behavior of #879 and the default version and version choice of this branch. Rename the two migrations to `20261210090000_…` and `20261210090100_…`. Renumber the branch lessons after the lessons of `main` and update their references (on `staging` they are L531–L545) | conflict files; `apps/api/prisma/migrations/`; `docs/lessons/`; references in `docs/plans/`, `docs/reviews/`, `docs/modules/` | `backend-dev-flow`, `frontend-dev-flow`, `backend-database` | `git diff --check`; no conflict marker (`rg -n '^(<<<<<<<\|>>>>>>>)'`); `bunx prisma validate`; migrate status dev and test after `migrate reset` of the branch test database | T22 |
| T28 | be | BE | Adapt the DIRECT lot paths of #879 (count, decision, correction) to `readDefaultSamplingStandard` and the per-lot version choice. Add a failing test first: a DIRECT lot decision with `sampling_standard_slug` stores the chosen version, `was_default` false, and the reason | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`; `apps/api/src/test/qc/incoming/` | `backend-endpoint`, `backend-testing` | RED then GREEN of the new test; `bun run --cwd apps/api test src/test/qc` green; API gate green | T27 |
| T29 | fe | FE | Combine the receive slot of #879 and `useIncomingDecisionRecovery` of this branch in `incoming-detail.tsx`. Keep FS12-1 (receive attempt outlives the dialog) and the decision recovery of L472 | `apps/web/src/features/qc/incoming/`; `apps/web/src/test/qc/incoming/` | `frontend-forms`, `frontend-testing` | web gate green; `test:ui` qc/incoming green; logic tests of both PRs green | T27 |
| T30 | verify | ARC | Full baseline on the merge result (O7 baseline) | – | `backend-verify`, `frontend-verify` | the backend and frontend Definition of done in `AGENTS.md`, `test:migration`, `check:parity --strict`, `check:security` | T28, T29 |
| T31 | review | ARC | Whole-branch CODE review (O7), slices of five files or less in parallel, then the security delta of T27–T29 | `docs/reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r<n>.md` | `.agents/prompt-review.md` | codex:gpt-6-luna medium `APPROVED`; security evidence PASS | T30 |
| T32 | fe | FE | Fix the duplicate React key `Rekomendasi` in the sidebar that live QA found (Q5); user decision 2026-12-11: fix it on this branch | `apps/web/src/components/layout/sidebar-nav.tsx`; `apps/web/src/test/layout/sidebar-nav.test.tsx` | `frontend-testing` | RED then GREEN of the UI test "QA Q5 …"; web gate green; delta CODE review | T31 |

Then T23–T26 (QA) run as planned, and `branch-finish` pushes to `feature/qc-sampling-standard-simplify`.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:claude-opus-5-5 | 4b7371613 | `orca status --json`; CLI detection | 0 | orca 1.4.284 running; claude 2.1.339, codex 0.172.0, agy 1.5.18, opencode 1.18.31 |
| self-review SA | T2 | claude:claude-opus-5-5 | f73f57214 | `feature-design` step 6 part A | 0 | SA hand-off note in README `## Ready`: answers in docs, ASSUMPTION rows A3, A6–A11, ACs testable, ui.md complete |
| review-DESIGN | 1 | codex:gpt-6.1-sol high | 57cf2ed0e | Orca worker ctx_3153ca28d76a | REVISE, 12 | 4 high, 8 medium, 2 low; all accepted ([r1](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r1.md)); 4 rule changes asked to the user |
| review-DESIGN | 2 | codex:gpt-6.1-sol high | cc3f33f2c | Orca worker ctx_8e9aa630c82e | REVISE, 4 | 4 medium, 1 low; all accepted ([r2](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r2.md)) |
| review-DESIGN | 3 | codex:gpt-6.1-sol high | a035486f9 | Orca worker ctx_4bc7ffe24809 | APPROVED, 0 | [r3](../reviews/2026-12-09-qc-sampling-standard-simplify-design-r3.md) |
| self-review ARC | T5 | claude:claude-opus-5-5 | f73f57214 → plan commit | `feature-plan` checklist; `references/plan-checks.md` greps (manage key callers, `is_active` and `effective_from` readers, golden folder list, seed, migration test owner, pg_trgm) | 0 | Every task has Owner, skill, rules, Verification; AC1–AC33 and AB1–AB12 map to a Verification; no path in two tracks; contract lock lists its caller breaks (L115) and makes no column nullable (L212) |
| review-PLAN | 1 | codex:gpt-6.1-sol high | 52bd6ca09 | Orca worker ctx_1a5f0f4bcf16 | REVISE, 8 | 8 medium, 3 low; all accepted ([r1](../reviews/2026-12-09-qc-sampling-standard-simplify-plan-r1.md)) |
| review-PLAN | 2 | codex:gpt-6.1-sol high | a5df2da99 | Orca worker ctx_e21f3eef5fc3 | APPROVED, 0 | 2 low (F9 citations, F12 grep scope), fixed after the round ([r2](../reviews/2026-12-09-qc-sampling-standard-simplify-plan-r2.md)) |
| launch | O3 | claude:claude-opus-5-5 | 93cbc46db | readiness probes on Orca 1.4.284 | 0 | claude opus-5-5 worker pass; codex gpt-6.2-sol reviewer pass; codex gpt-6.1-sol pass in use; agy fail (`agent_unconfigured`); `docs/testing/agent-transport-probes.md` |
| launch | T4 (phase A) | claude:claude-opus-5-5 | 489f70981 → uncommitted | Orca ctx_12d31af077d1; then orchestrator `prisma migrate diff` into two folders | 0 | schema.prisma matches data.md; first turn lost to ENOTFOUND, resumed in the same terminal; `worker_done` lost to a host sleep, diff checked by the orchestrator; raw diff held 3 unintended DROP INDEX statements, removed in phase B |
| task | T4 | claude:claude-opus-5-5 | 489f70981 → eb43dcb2b | Orca ctx_adbd1e37738f: migrate deploy dev and test; migrate status; prisma generate; test:migration; shared test src/qc src/rbac; shared gate; check:parity; api build; turbo typecheck api+web (8 GB heap) | 0 (build and typecheck 2: caller errors only, api 40, web 31, shared 0) | RED 7 fail + 2 load errors → GREEN 285 pass; test:migration 498 pass; migration probe 18 refusals; orchestrator rerun: shared 285 pass, check:parity 0 |
| hand-off | T6 | claude:claude-opus-5-5 | eb43dcb2b | contract hand-off section | 0 | next BE and FE (kujangga) |
| task | T7 | claude:claude-opus-5-5 | 1b7a57979 → 4d25e4550 (be) | Orca ctx_75749576a87c: seed test; typecheck:heap; check:conventions; check:arch | 0 | RED 21 fail → GREEN 23 pass; API errors 40 → 0; arch 74 pass; orchestrator rerun seed test 23 pass |
| task | T16 | claude:claude-opus-5-5 | 1b7a57979 → 08f4ddd37 (fe) | Orca ctx_3762f027530c: test:logic sampling-standard, incoming, rbac; test:logic sidebar.permissions; test:logic all; web typecheck; check:conventions; check:arch; check:parity | 0 | RED 201 fail → GREEN 574 pass; logic all 4664 pass; web errors 31 → 0; test:ui 21 known red screen cases handed to T17; orchestrator rerun 574 pass |
| task | T8 | claude:claude-opus-5-5 | 4d25e4550 → 0b362ac76 (be) | Orca ctx_fd3f9a28cb20: test golden, golden-fixtures arch, sampling-template; typecheck:heap; check:conventions; check:arch; check:golden | 0 | RED 3 groups → GREEN 122 pass; mutation check failed 3 then restored; golden ok; orchestrator rerun 122 pass. Open: CI label golden-fixture-approved at finish |
| task | T17 | claude:claude-opus-5-5 | 08f4ddd37 → 8b0855c9d (fe) | Orca ctx_35c2672d4dbe: test:ui sampling-standard; test:logic sampling-standard + sidebar.permissions; web typecheck; check:conventions; check:arch; check:parity; test:logic all | 0 | RED 228 fail → GREEN 240 pass (ui), 311 pass (logic), logic all 4668 pass; rendered values checked (AC2 80/2/Re 3, 13/0/Re 1); orchestrator rerun 240 pass. Open for the FE continuation: remove splitRange and removeRange that this change left unused |
| task | T9 | claude:claude-opus-5-5 | 0b362ac76 → 1c56496a1 (be) | Orca ctx_13b0e0c7983a: test src/test/qc/sampling-standard; test:migration; typecheck:heap; calc-purity arch | 0 | RED 67 fail → GREEN 487 pass; test:migration 503 pass. Process breaks: REQUIRED SKILL not loaded; RED proofs disabled triggers and dropped checks by hand in the test slot (L214). Orchestrator rebuilt flamboyan_qcss_be_test from the migrations and reran: 487 pass, test:migration 503 pass. Env fix: comment-only values in the copied .env files (S3_ENDPOINT, POSTMAN_COLLECTION_UID) cleared |
| task | T18 | claude:claude-opus-5-5 | 8b0855c9d → 47a312301 (fe) | Orca ctx_d1ac81780adc: test:ui incoming; test:logic incoming; web typecheck; check:parity; check:conventions; check:arch | 0 | RED 21 ui + 5 logic fail → GREEN 211 ui, 147 logic; L230 Elements and permission matrix rows checked in the report; orchestrator rerun 211 and 147 pass. Process break: one `sed -i` and python rewrites |
| security | T19 | claude:claude-opus-5-5 | 47a312301 → 4238fea41 (fe) | Orca ctx_e7679b033f26: frontend-security-review over 1b7a57979..47a312301; check:security | 0 | Status: PASS, 1 low (F1 combobox search without debounce, accepted); FD05 hits (F2) and dead code (F3) accepted; continuation dispatched |
| task | T10 | claude:claude-opus-5-5 | 1c56496a1 → f4d849700 (be) | Orca ctx_8f511b028a22: routes test RED, GREEN; key-swap break run; typecheck:heap; check:arch; check:conventions | 0 (conventions 1: two R003 errors in T9 code, fixed as the pre-step of the T11 launch) | RED 57 fail → GREEN 135 pass; break run 4 fail; orchestrator rerun 135 pass. Open for CODE review: in-transaction DISABLE TRIGGER in test fixtures (precedent 33cd5ba6c) |
| task | FE continuation | claude:claude-opus-5-5 | 4238fea41 → b7006814e (fe; code b53ca77f4) | web gate; test:ui src/test/qc; verify-greps --include-ui; check:parity; check:security | 0 (test:ui runs 1–2 timed out under host load 15–25 from the parallel be gate; run 3 green) | F1 debounce: RED 4 reads → GREEN 1 read; F2 FD05 3 hits → 0; F3 splitRange and removeRange removed with their tests named (L234); logic 4682, ui 531 pass; security PASS; orchestrator rerun test:logic qc 539 pass |
| review-CODE (fe) | 1 | codex:gpt-6.2-sol high | b7006814e | Orca worker, detached `cusk-review` | REVISE, 6 | 6 medium, 4 low; F1–F4, F6–F9 to the fe fix dispatch, F10 to T21, F5 rejected with evidence ([r1](../reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r1.md)) |
| task | T11 | claude:claude-opus-5-5 | f4d849700 → 50b1e0764 → abc11c721 (be) | Orca ctx_926a4cf6b542: check:conventions; test sampling-standard; test calc + incoming sampling-plan; test qc + golden; typecheck:heap; check:arch | 0 | pre-step R003 2 errors → 0; T11 RED 30 fail → GREEN 101 pass; qc + golden 991 pass; break run 9 fail then restored; orchestrator rerun 101 pass. Collateral test updates in T9, T12, T13 files (BR11 default replaces the date read). Lesson candidate: toMatchObject with a matcher hid a plan key compare |
| task | T12 | claude:claude-opus-5-5 | abc11c721 → 151e268c0 (be) | routes test T12 RED, GREEN; routes file; typecheck:heap; check:conventions; build | 0 | RED 5 fail → GREEN 5 pass; file 34 pass; 401, 403 (choose key, read key, PO grant), 404, 409, 422 covered; orchestrator rerun 34 pass |
| task | T13 | claude:claude-opus-5-5 | 151e268c0 → 18f0baf1a (be) | decision tests RED, GREEN; test src/test/qc; typecheck:heap; check:conventions; 4 mutation runs | 0 | RED 19 fail → GREEN 55 pass; src/test/qc 944 pass; old retry hash unchanged (mutation proof); held-lock AB12 and AC19; orchestrator rerun 55 pass. Open for T14: a slug that names the default stores chosen_reason (data.md says only for a non-default version) |
| security | T14 | claude:claude-opus-5-5 | 18f0baf1a → 464ef1054 (be) | backend-security-review over 1b7a57979..18f0baf1a; test qc + golden + arch; migration test; typecheck:heap; schema probe test vs dev; check:security | 0 | Status: PASS, 0 high, 0 medium, 3 low: L1 fixture savepoint (accepted), L2 default slug stores a reason (accepted, code aligns to data.md), P1 L214 breach in T9 (lesson); test slot equals the dev schema on 69 objects; continuation dispatched |
| task | FE-fix-r1 | claude:claude-opus-5-5 | b7006814e → 7a73f7ec3 (fe; code dde53b51c) | gate; test:ui qc + components (2 runs); verify-greps; check:parity; check:security | 0 (test:ui 1 and 1: host-load timeouts at load 12–84) | 15 cases in 8 groups, 14 RED → GREEN, 1 guard proven by a break; gate 4683 pass; security PASS. Orchestrator rerun test:ui qc at load 8–20: 544 pass, 1 timeout (T17 AC5 Batal, ~8 s); that file alone 65 pass |
| review-CODE (fe) | 2 | codex:gpt-6.2-sol high | 7a73f7ec3 | Orca worker, detached `cusk-review`, delta b7006814e..7a73f7ec3 | REVISE, 5 | 5 medium, 1 low, 1 test note, all accepted to fe fix dispatch r2; r1 F3, F6, F8, F9 verified ([r2](../reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r2.md)) |
| task | BE-continuation | claude:claude-opus-5-5 | 464ef1054 → a45589ba4 → 0203062c6 (be) | gate; test qc + golden + arch golden-fixtures; migration test --serial; build; check:parity; check:security | 0 | L1 savepoint RED 2 fail → GREEN; L2 RED 1 fail → GREEN, hash guard proven by a break; qc + golden 1035 pass; migration 10 pass; security PASS (60 files); slot probe: 8 triggers enabled, 0 rows; orchestrator rerun 177 pass. be track settled |
| review-CODE (be) | 1 | codex:gpt-6.2-sol high | 0203062c6 | Orca worker, detached `cusk-review` | REVISE, 3 | 3 medium, 3 low; F1 ISO part rejected with evidence, F1 legacy part accepted after a user decision (BR19 exact ISO cells), F2 (contract, ARC), F3, F4 to the be fix dispatch; F5, F6 recorded here ([r1](../reviews/2026-12-09-qc-sampling-standard-simplify-code-be-r1.md)) |
| record | T9 deviation | orchestrator | 1c56496a1 | L214 | - | T9 RED evidence changed guards and constraints by hand on flamboyan_qcss_be_test (/tmp/qcss-be/break-guards.sql, break-name.sql). The slot was rebuilt from migrations before T10; T14 probe equal to dev on 69 objects. Lesson in T21 |
| record | T8 path | orchestrator | - | - | - | T8 also added apps/api/src/test/arch/calc-purity.arch.test.ts (A09 purity check of the ISO calc); inside BE ownership |
| task | FE-fix-r2 | claude:claude-opus-5-5 | 7a73f7ec3 → f98d1bfc9 → cb1332119 (fe) | gate; test:ui qc + components --maxWorkers=2 (twice); verify-greps; check:parity; check:security; SelectFilter caller tests | 0 (test:ui 1 and 1: edit-file timeouts at load 16–23, ~56 MB free) | 7 dialog, 1 F5, 2 select, 1 BR19 RED → GREEN, 1 guard proven by a break; callers 267 pass; security PASS 82 files. Orchestrator rerun edit file alone at load 4–7: 67 pass, slowest 10.2 s of 30 s |
| task | BE-fix-r1 | claude:claude-opus-5-5 | 0203062c6 → 85da942b3 → d4196b214 (be) | api gate; shared gate; test qc + golden + arch; build; check:parity; check:security | 0 (api gate run 1 arch timeout under its own parallel shared gate, L069; rerun 0) | 10 tests, 8 RED → GREEN, 2 guards; 1044 pass; shared 2358 pass; security PASS 61 files; orchestrator rerun 115 pass. Deviation: one heredoc append to a test file (Edit rule), lesson in T21 |
| review-CODE (fe) | 3 | codex:gpt-6.2-sol high | cb1332119 | Orca worker, detached `cusk-review`, delta 7a73f7ec3..cb1332119 | REVISE, 2 | 2 medium, 2 low, all accepted; r2 F2, F5, F6 and the test narrowing verified; structural fix dispatched (one refresh cycle, one snapshot apply point) ([r3](../reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r3.md)) |
| review-CODE (be) | 2 | codex:gpt-6.2-sol high | d4196b214 | Orca worker, detached `cusk-review2`, delta 0203062c6..d4196b214 | APPROVED, 0 | 1 low (api.md log rule and NUL 422) to T21; r1 F1 legacy part, F2–F4 verified; F1 ISO rejection supported ([r2](../reviews/2026-12-09-qc-sampling-standard-simplify-code-be-r2.md)) |
| hand-off | T15 | orchestrator | 08f989866 | git merge --no-ff feature/qc-sampling-standard-simplify-be | 0 | be track merged after CODE be r2 APPROVED (d4196b214); no conflict |
| task | FE-fix-r3 | claude:claude-opus-5-5 | cb1332119 → 79b547dac → 899197c80 (fe) | gate; test:ui qc + components --maxWorkers=2; verify-greps; check:parity; check:security | 0 | structural fix: one refresh cycle hook, one snapshot apply point; 12-row response-order group, refresh hook 12, settleChoice 6, F4 2 (break proof); logic 4701, ui 723 pass at load 52–74; security PASS 85 files |
| review-CODE (fe) | 4 | codex:gpt-6.2-sol high | 899197c80 | Orca worker, detached `cusk-review`, delta cb1332119..899197c80 | REVISE, 1 | 1 medium, 5 low; r3 F1–F4 verified; F1–F5 to fe fix dispatch r4, F6 to T21 ([r4](../reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r4.md)) |
| task | FE-fix-r4 | claude:claude-opus-5-5 | 899197c80 → d8758b5b7 → df67743fd (fe) | gate; test:ui qc + components --maxWorkers=2; verify-greps; check:parity; check:security | 0 | RED 7 fail → GREEN 9 pass; page recovery hook (409 STALE_VERSION keeps the dialog through a 503; 403, 404 close); ui 730, logic 4701 pass at load 24–83; security PASS 86 files. Recurs L472 (evidence for T21) |
| review-CODE (fe) | 5 | codex:gpt-6.2-sol high | df67743fd | Orca worker, detached `cusk-review`, delta 899197c80..df67743fd | APPROVED, 0 | 1 low (CellField duplicates InputForm, FF01) as accepted risk; r4 F1–F5 verified ([r5](../reviews/2026-12-09-qc-sampling-standard-simplify-code-fe-r5.md)) |
| hand-off | T20 | orchestrator | 73c46b75d | git merge --no-ff feature/qc-sampling-standard-simplify-fe | 0 | fe track merged after CODE fe r5 APPROVED (df67743fd); no conflict. Accepted risk (low): CODE fe r5 F1, CellField duplicates part of InputForm (FF01) |
| task | T21 | claude:claude-opus-5-5 | 73c46b75d → d7b6e6658 → 0b27421f9 | Orca ctx_8ec61edc13da: turbo typecheck api + web; manage-key rg gate with a positive control; postman:validate; link check; lessons check | 0 (rg 1 = no match) | items 1–14 done; statuses implemented; PRD row qa / QA; Postman +6 requests; 187 links, 0 broken; lessons L531–L542 new, L472 evidence; orchestrator rerun: manage-key grep no match, postman valid |
| hand-off | T22 | orchestrator (ARC) | 0b27421f9 | – | – | ARC records hand-off to QA (kujangga): records commit 0b27421f9; next O7 baseline, whole-branch CODE review, then QA T23–T26 |
| task | T27 | claude:claude-opus-5-5 | 131cc3c19 → b15fa9e38 | git merge --no-ff origin/main; prisma validate; migrate deploy dev and test; api and web typecheck | 0 | 10 conflicts resolved; branch lessons renumbered after the lessons of `main` (on `staging`: L531–L545); migrations → 20261210090000/090100; detail page keeps the receive slot of #879 through `useIncomingDecisionRecovery(slug, { pending, onReloaded })` |
| task | T28 | claude:claude-opus-5-5 | b15fa9e38 → ee9153283 → 77c5efcb4 | `bun test src/test/qc/incoming/incoming.direct-sampling.test.ts`; api typecheck | 0 | No RED: the merged decision path already stored the chosen and the default plan on a DIRECT lot. First commit used `s.incoming.id` (undefined, false green); fixed in 77c5efcb4 (L543) |
| task | T29 | claude:claude-opus-5-5 | b15fa9e38 | web gate; test:ui qc, components, layout `--maxWorkers=2` | 0 | logic 4745 pass; ui 840 pass (58 files) |
| verify | T30 | claude:claude-opus-5-5 | ee9153283, 77c5efcb4 | check:bun; api gate (rerun after the L543 fix: typecheck 0); shared gate; check:parity --strict; test:migration; check:security; `bun run --cwd apps/api test` | 0 | api full suite 9848 pass, 0 fail (608 files) on 77c5efcb4; security-quality PASS (144 files) |
| review-CODE (branch) | 1 | codex:gpt-6-luna medium | ee9153283 | 11 slices, cli reviewer row, 6 in parallel | REVISE, 2 | 9 APPROVED; s01-F1 accepted (fix a5c2dd2b4, L544); s02-F1 rejected with evidence ([r1](../reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r1.md)) |
| review-CODE (branch) | 2 | codex:gpt-6-luna medium | 67858bb4e | delta ee9153283..67858bb4e | APPROVED, 0 | ([r2](../reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r2.md)) |
| self-review ARC | T27 | claude:claude-opus-5-5 | b15fa9e38 | `docs/team.md` → Self-review checklist (ARC) | – | Merge keeps the contract of both PRs; no new route or key; migrations ordered after #879; lessons renumbered with references |
| self-review BE | T28, s01-F1 | claude:claude-opus-5-5 | a5c2dd2b4 | Self-review checklist (BE) | – | Test-first for s01-F1 (RED shared test, then GREEN); DIRECT path covered; L543 and L544 recorded |
| self-review FE | T29 | claude:claude-opus-5-5 | b15fa9e38 | Self-review checklist (FE) | – | Receive slot (FS12-1) and decision recovery (L472) in one page hook option; no wire schema copy |
| task | T23, T24 | claude:claude-opus-5-5 (QA mikaeladityan) | 80d22783b → 7366d6abb | QA report; AC23 API test added | 0 | BB1–BB37 and WB1–WB22 PASS; Q1–Q3 fixed; no live browser (policy) |
| self-review QA | T25 | claude:claude-opus-5-5 | 7366d6abb | `docs/qa/README.md` checklist | – | Every AC and BR has a row with a grep-able test title; findings match the review records |
| verify | T30 (final) | claude:claude-opus-5-5 | 95747b63e (+ test-only 80d22783b) | /tmp/qcss-merge/verify.sh: check:bun, test:ui, api gate, shared gate, parity, test:migration, check:security, web gate, api test | 0 | ui 840; api gate 74; shared 2377; migration 527 pass, 3 skip (pre-existing, purchase-index-plans); security PASS (148 files); web logic 4745; api 9850 pass, 0 fail (includes the s01-F1 row and the QA AC23 test) |
| review-QA (final) | 1 | codex:gpt-6-luna medium | 7366d6abb | QA report, ledger, records | REVISE, 1 | F1 (WB evidence without exact titles and paths) accepted, fixed in 91e90875f ([r1](../reviews/2026-12-10-qc-sampling-standard-simplify-qa-final-r1.md)) |
| review-QA (final) | 2 | codex:gpt-6-luna medium | 91e90875f | delta | APPROVED, 0 | ([r2](../reviews/2026-12-10-qc-sampling-standard-simplify-qa-final-r2.md)); QA sign-off waits for the end stop (T26) |

| task | merge #881 | claude:claude-opus-5-5 | 3338eab0b | git merge --no-ff origin/main; web gate; test:ui purchase po-wizard-summary + qc/incoming; check:security | 0 | lessons README conflict only; branch lessons shifted by two after the #881 lessons; web logic 4745, ui 304 pass, security PASS (151 files); the PR diff under apps/ and packages/ is unchanged, so the CODE and QA reviews stay valid (prompt-review rule 4) |
| QA live | T23 | claude:claude-haiku (orchestrated by claude-opus-5-5) | 72d987d78 | Orca browser, API :3030, web :3031, `flamboyan_qcss_live_test` | 0 | LB1–LB7 PASS (run 3); runs 1–2 blocked by a fixture account without a profile (Q4, test data); Q5 duplicate sidebar key found |
| task | T32 | claude:claude-opus-5-5 | 72d987d78 → 2e1c4ae1e → 4f0ca517f | `vitest --config vitest.ui.config.ts src/test/layout/sidebar-nav.test.tsx`; web gate; test:ui layout + qc; check:security | 0 | RED (duplicate-key call) then GREEN; layout 71, ui 687, logic 4745 pass; security PASS (154 files); L545 |
| review-CODE (branch) | 3 | codex:gpt-6-luna medium | 4f0ca517f | delta 72d987d78..4f0ca517f | APPROVED, 0 | ([r3](../reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r3.md)) |
| hand-off | T26 | QA (mikaeladityan) | – | end stop | – | QA sign-off 2026-12-11; PR #857 ready for review |

