# Plan: QC category scope keys (#1026)

Date: 2026-12-22 · Branch: `feature/item-s12d-followups` (flow §2.0) · Tier: Full (branch tier) · Plan d of 4
Modules: [qc/category-scope](../modules/qc/category-scope/README.md) ([ui](../modules/qc/category-scope/ui.md),
[api](../modules/qc/category-scope/api.md), [data](../modules/qc/category-scope/data.md),
[flow](../modules/qc/category-scope/flow.md)).
Master plan, shared `Execution Context`, and joint QA: [2026-12-22-item-s12d-followups](2026-12-22-item-s12d-followups.md).

## Change brief

Issue #1026 option 1 (user 2026-12-22): three keys `qc:category:<category>:read` replace `purchase:po:<category>:read`
in every QC category check; receive and reverse need the QC key plus the Purchase receive or reverse key (README
BR1–BR4, api.md → Server check per action). One data migration grants the keys to roles that hold the Purchase read key
of the category and a `qc:` key (BR5, data.md). The web gates and the PO number link follow (BR6, BR7). The helpers
take names that say QC (api.md). Accepted risk R1: QC receivers keep Purchase Order read through the role editor
dependency. Non-goals: QC-owned receive keys, key removal from roles, the Purchase module.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-22; ui.md | ARC (Mikael) |
| ARC | Mikael | T4–T6, T16–T17 | Contract commit (keys + grant migration), records | BE, FE; after T16: QA (master T10) |
| BE | Mikael | T7–T11 | QC checks on the new keys with tests; migration test | ARC |
| FE | Mikael | T12–T15 | QC web gates, PO link, role editor scope | ARC |
| QA | Mikael | master T10–T13 | Joint QA report | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/category-scope/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready 2026-12-22; ui.md committed `82eef69be` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | `self-review SA` row in the master ledger | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off SHA `82eef69be`, draft PR #1052 | T2 |
| T4 | contract | ARC | auth, migration | `packages/shared/src/rbac/permissions.ts` (three keys, group "QC — Kategori PO", comment `:193`), `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permissions.test.ts` (`:344-361`: 24 QC keys), `apps/api/prisma/migrations/<ts>_qc_category_scope_keys/migration.sql` (hand-made, data only, data.md) | `backend-auth`, `backend-database` | S01, S05, D01 | Shared test fails first (24 QC keys, group, dependency `[]`, level `view`): `cd packages/shared && bun test src/rbac`; `bun run --cwd packages/shared gate`. Migration: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same `migrate status`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run --cwd apps/api test:migration`. `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Plan self-review before the start bundle (`feature-plan` step 8), so it runs before T4: `self-review ARC` row in the master ledger (master T5) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA of the branch (master N3), next BE and FE | T4 |
| T7 | be | BE | auth | `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `qc/attachment/attachment.service.ts`, `qc/incoming/incoming.service.ts`, `incoming.count.service.ts`, `incoming.decision.service.ts`, `incoming.receive.service.ts`, `incoming.supplier-batch.service.ts`, `incoming/internal/incoming-lock.shared.ts`, `qc/issue/issue.service.ts`, `qc/penyerahan/penyerahan.service.ts`, `incoming/internal/quantity-difference-notification.shared.ts` (comment `:5-6` only; the keys stay, BR9), `apps/api/src/test/qc/qc.shared.categories.test.ts`, and the API test files of N1 | `backend-auth`, `backend-testing` | S01, S05, A04 | `qc.shared.categories.test.ts` fails first (read → QC key; receive → QC key + Purchase receive; reverse → QC key + Purchase reverse; lists by QC keys). Rename per api.md; remove the unused `hasPurchaseCategory`. `bun run --cwd apps/api test src/test/qc`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | tests | `apps/api/src/test/qc/category-scope.routes.test.ts` (new) | `backend-auth`, `backend-testing` | S05, T01 | AC2–AC8, AB1, AB2, AB4: QC-only user reads and decides a Fragrance Incoming; 403 on `GET /purchase/po/:slug`; Purchase-read-only user 403 on QC; list shows only the QC category; cross-category file 403 or 404; receive needs both keys; replay after key loss 403. `bun run --cwd apps/api test src/test/qc/category-scope.routes.test.ts`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | tests | `apps/api/src/test/migration/qc-category-scope-keys.test.ts` (new) | `backend-database`, `backend-testing` | D01 | AC9, AB3: roles A, B, C of AC9; only A gains `qc:category:import:read`; a second run changes nothing. `bun run --cwd apps/api test:migration` | T6 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE` with the security checklist; affected tests and `bun run --cwd apps/api typecheck` green | T8, T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s12d-followups-be-1026` merged (O7); next ARC | T10 |
| T12 | fe | FE | auth | `apps/web/src/features/qc/qc-category-permissions.ts` (new), `features/qc/incoming/components/incoming-detail.tsx`, `incoming-batch-part.tsx`, `incoming-decision-history.tsx`, `lot-documents-menu.tsx`, `features/qc/incoming/use.lot-print.ts`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/test/qc/qc-category-permissions.test.ts` (new), and the web test files of N4 | `frontend-auth`, `frontend-testing` | FS01, FS02, FA05 | AC10, AC11 fail first: QC-only user sees the Packing List preview and download, decision history, lot print; the PO number is plain text without `purchase:po:<c>:read` and a link with it; receive still needs the Purchase receive key. `bun run --cwd apps/web test:ui src/test/qc`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web test:logic src/test/rbac`; `bun run --cwd apps/web typecheck` | T6 |
| T13 | fe | FE | ui | `apps/web/src/test/rbac/` (role editor group case, AC1) | `frontend-auth`, `frontend-testing` | FS01 | AC1: the role editor lists group "QC — Kategori PO" with three keys. `bun run --cwd apps/web test:ui src/test/rbac`; visual: role editor group | T12 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; every `ui.md` Elements row and matrix line checked against the components | T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s12d-followups-fe-1026` merged; next ARC | T14 |
| T16 | docs | ARC | docs | `docs/modules/qc/category-scope/` (status `implemented`); the old-rule lines of `docs/modules/qc/arrival-sj-document/README.md` (`:104-107`, AB5 `:179`), `count-decision-ux/`, `final-decision/`, `lot-inspection/`, `lot-release/`, `arrival-document/`, `sampling-standard-simplify/`, `special-test/` (README, api.md, ui.md, flow.md), `docs/prd/README.md` (row → `qa`) | `module-documentation` | – | `rg -n -e "Purchase category read key" -e "purchase:po:<category>:read" docs/modules/qc` hits only history notes or the new rule text (N2); positive control `rg -n "qc:category" docs/modules/qc/category-scope/README.md`; Postman: `rg -c "purchase:po:" apps/api/docs/postman/erp-flamboyan.postman_collection.json` stays at its `82eef69be` count (no QC request names the key); committed before the CODE branch review | T11, T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records SHA; QA continues with master T10 | T16 |

Notes:
- N1 (T7): these API test files grant `purchase:po:<category>:read` or name `PERMISSIONS.purchase.<category>Read`
  (`rg -l -e "purchase:po:" -e "purchase\.(fragrance|import|local)Read" -e "CATEGORY_PERMISSIONS" apps/api/src/test/qc`, 27 files at
  `82eef69be`): `attachment/attachment.service.test.ts`; `incoming/incoming.arrival.test.ts`, `incoming.count-notification.test.ts`,
  `incoming.count-outcome.test.ts`, `incoming.count.routes.test.ts`, `incoming.coverage.fixture.ts`,
  `incoming.decision-photos.routes.test.ts`, `incoming.decision.routes.test.ts`, `incoming.fixture.ts`,
  `incoming.internal-batch-suggestion.routes.test.ts`, `incoming.internal-batch.test.ts`, `incoming.receive-notification.test.ts`,
  `incoming.routes.test.ts`, `incoming.sampling-decision.test.ts`, `incoming.sampling-plan.test.ts`, `incoming.service.test.ts`,
  `incoming.special-test-followup.test.ts`, `incoming.special-test.routes.test.ts`, `incoming.supplier-batch.routes.test.ts`,
  `incoming.supplier-batch.test.ts`; `issue/issue.item.fixture.ts`, `issue.service.test.ts`; `penyerahan/penyerahan.create.test.ts`,
  `penyerahan.list.test.ts`, `penyerahan.receive.test.ts`, `penyerahan.reverse.test.ts`, `penyerahan.routes.test.ts`. Swap each
  read grant to the QC key; keep the receive and reverse grants and the notification recipients (BR9). A file that only names the
  key for a notification recipient stays as it is. The be track writes no other file under `apps/api/src/test/qc/incoming/`.
- N4 (T12): these web test files grant `purchase:po:<category>:read` (same grep on `apps/web/src/test/qc`, 23 files at
  `82eef69be`): `incoming/decision.render.tsx`, `incoming-batch-dialog.test.tsx`, `incoming-batch-stored-number.test.tsx`,
  `incoming-count-dialog.test.tsx`, `incoming-count-to-decision.test.tsx`, `incoming-decision-dialog.test.tsx`,
  `incoming-decision-history.test.tsx`, `incoming-detail-decision.test.tsx`, `incoming-detail-session.test.tsx`,
  `incoming-detail.test.tsx`, `incoming-lots.test.tsx`, `incoming-receive-dialog.test.tsx`, `incoming-receive-outcome.test.tsx`,
  `incoming-sampling-plan.test.tsx`, `incoming-scope.test.ts`, `lot-documents-menu.test.tsx`, `receive-stored-sj.test.tsx`,
  `use.incoming.test.tsx`; `penyerahan/penyerahan-ready.test.tsx`, `penyerahan-receive.test.tsx`, `penyerahan.render.tsx`;
  `qc-permission-gates.test.tsx`. Change a grant only where the test asserts a QC read gate (the five components of T12).
  `incoming-scope.test.ts` uses the key only to change the auth scope; it stays. Plan c T13 owns
  `use.incoming-decision-form.test.tsx` and the new special-test file; this track does not write them.
- N2 (T16): a QC doc line that states the old rule is history when it belongs to an approved, implemented change; add one
  line "Changed by qc/category-scope (2026-12-22)" next to it instead of rewriting the old design.
- N3 (cross-plan): plan c adds `apps/api/src/test/qc/incoming/incoming.special-test-required.test.ts` and
  `apps/web/src/test/qc/incoming/incoming-special-test-required.test.tsx` on a base without the T7 checks. Their actors hold
  both `purchase:po:<category>:read` and `qc:category:<category>:read` (the key exists at the contract SHA), so they pass
  before and after this plan's merge.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (`claude:sonnet`) | `feature/item-s12d-followups` | the T4 files | `apps/web/`, `apps/api/src/` |
| be | BE (`claude:sonnet`) | `feature/item-s12d-followups-be-1026` | the T7, T8, T9 files (N1 list included) | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/qc/incoming/incoming.special-test-required.test.ts` (plan c) |
| fe | FE (`claude:sonnet`) | `feature/item-s12d-followups-fe-1026` | the T12, T13 files (N4 list included) | `apps/api/`, `packages/`, the T12 and T13 files of plan c |
| docs | ARC (orchestrator) | `feature/item-s12d-followups` | the T16 files | `apps/*/src/`, `packages/` |

## Execution Context

See the [master plan](2026-12-22-item-s12d-followups.md#execution-context). QA report: the joint report (master
T10–T13), cases AC1–AC12, BR1–BR9.

## Ledger

Rows go to the [master plan ledger](2026-12-22-item-s12d-followups.md#ledger), tagged `plan d`.
