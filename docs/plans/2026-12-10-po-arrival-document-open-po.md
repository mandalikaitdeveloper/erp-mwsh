# Plan: po-arrival-document-open-po

Date: 2026-12-10 · Branch: `bugfix/po-arrival-document-open-po` (flow §2.0; bugfix escalated to Full) · Tier: Full
Modules: [qc/arrival-document](../modules/qc/arrival-document/README.md) (changes [arrival-sj-document](../modules/qc/arrival-sj-document/README.md) BR1, BR4, BR6 and [handover-to-fg](../modules/qc/handover-to-fg/README.md) BR10)

## Change brief

- `Tandai Tiba` takes an SJ or a Packing List file in one upload area; SJ number and SJ date become
  optional ([README](../modules/qc/arrival-document/README.md) BR1, BR2; [ui.md](../modules/qc/arrival-document/ui.md) → `Tandai Tiba` sheet).
- `Terima Fisik` requires the SJ number, the SJ date, and an SJ file; the warehouse enters them in
  its dialog with `qc:incoming:receive` (BR3, BR4; [api.md](../modules/qc/arrival-document/api.md) → Receive request).
- The delete guard keeps one SJ or Packing List file before the receive (BR5; [data.md](../modules/qc/arrival-document/data.md) I2).
- The forecast Open PO excludes the received but not counted quantity; Purchase, Tracking, and QC
  keep their Open (BR6, BR7; [flow.md](../modules/qc/arrival-document/flow.md) → Forecast Open PO).
- Discontinue adds Di QC to its supply (BR8, A3).
- The visible name "Pelacakan PO" becomes "PO Tracking" (BR10). The object page header stays above
  a sticky table head (BR11).
- Non-goals: the Purchase Open quantity, OCR, FG forecast, route paths and permission keys.
- Origin: `bug-fix` capture of 2026-12-10 (double count of Open PO and Di QC between `Terima Fisik`
  and the QC count, [Certain] from `incoming.service.ts:913` and `rm-planning.read.shared.ts:165-177`).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder
holds every position (mikaeladityan); the workers run only the tasks of the position named in
their spec.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan | T1–T3 | Ready stop passed (bebf5e14e, scope add 41ef33194); SA self-review in the ledger | ARC (mikaeladityan) |
| ARC | mikaeladityan | T4–T6, T20–T21 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green and the type errors only in the N1 callers. Records: module docs `implemented`, PRD row `qa`, Postman | BE, FE (mikaeladityan); after T21: QA (mikaeladityan) |
| BE | mikaeladityan | T7–T12, T26, T28 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged into the branch | ARC (mikaeladityan) for records |
| FE | mikaeladityan | T13–T19, T27 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track merged into the branch | ARC (mikaeladityan) for records |
| QA | mikaeladityan | T22–T25 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2, in the QA holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/arrival-document/README.md`, `docs/modules/qc/arrival-document/ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded (bebf5e14e; scope add 41ef33194) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`: commit, self-review, next ARC (mikaeladityan). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_arrival_document_optional_sj/migration.sql`, `packages/shared/src/purchase/tracking/tracking.schema.ts`, `packages/shared/src/purchase/tracking/tracking.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `packages/shared/src/forecast/discontinue/discontinue.schema.ts`, `packages/shared/src/forecast/discontinue/discontinue.schema.test.ts`, `packages/shared/src/rbac/permissions.ts` | `backend-database`, `backend-endpoint`, `file-upload` | D01, D11, D12, H01, H06, S06, S22 | One contract-lock commit (L111), see N1. Two phases (`orchestrator` O4): schema edit → main session writes `migration.sql` with `migrate diff` → SQL reviewed (no unintended `DROP`; CHECK and trigger of data.md I1–I4 present). Then from `apps/api`, one per call: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; `env DATABASE_URL=<contract dev db> bunx prisma migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `bun test packages/shared/src/purchase/tracking packages/shared/src/qc/incoming packages/shared/src/forecast/discontinue` (new cases fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N1 caller list (flow §6.2 step 4, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md`, every endpoint in api.md has a consumer in ui.md | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, N1 caller list with its type errors, next BE and FE (mikaeladityan). ARC stops until T12 and T19 | T4, T5 |
| T7 | be | BE | migration | `apps/api/src/test/migration/qc-arrival-document.migration.test.ts` (new), `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts` (lines 276 and 288 still assert that a Packing List delete queues no trigger event; the new attachment trigger covers `PACKING_LIST`), N1 backend callers: `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `qc/incoming/incoming.controller.ts`, `qc/incoming/incoming.route.ts`, `qc/incoming/internal/incoming-arrival.shared.ts`, `qc/internal/qc.shared.ts`, `qc/handover/handover.service.ts`, `purchase/tracking/tracking.service.ts`, `forecast/discontinue/material/material.service.ts` | `backend-database`, `backend-testing` | D12, D13, D14, T07 | `bun run --cwd apps/api test:migration` (new cases for CHECK I1, trigger I2/I3 with status branch, legacy flag `false`, attachment WHEN with `PACKING_LIST` fail first on the pre-migration DB, then pass); `bun run --cwd apps/api typecheck` green | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival-files.shared.ts`, `qc/incoming/internal/incoming-arrival.shared.ts`, `qc/internal/qc.shared.ts`, `qc/attachment/attachment.service.ts`, `purchase/tracking/tracking.service.ts`; tests `apps/api/src/test/purchase/tracking/tracking.arrival-files.test.ts`, `tracking.arrival.test.ts`, `tracking.routes.test.ts`, `apps/api/src/test/qc/attachment/attachment.service.test.ts`, `attachment.routes.test.ts`, `apps/api/src/test/qc/incoming/incoming.routes.test.ts`, `incoming.fixture.ts` | `backend-endpoint`, `file-upload`, `backend-testing` | S02, S11, S13, D12, A05 | `bun run --cwd apps/api test src/test/purchase/tracking src/test/qc/attachment src/test/qc/incoming/incoming.routes.test.ts` with AC1–AC3, AC5, AC6, AC13, AC14, AB5 as named service cases (fail first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `qc/incoming/internal/incoming-arrival-files.shared.ts` (shared file checks); tests `apps/api/src/test/qc/incoming/incoming.receive.test.ts`, `incoming.fixture.ts`, `apps/api/src/test/qc/qc-flow.fixture.ts` | `backend-module`, `file-upload`, `backend-testing` | S02, S11, S13, D12, D14, T07, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.receive.test.ts` with AC7–AC10, AC12, AC21, AB1, AB3 as named service cases (fail first); the other suites turn green in T28 and T26 (see N2); `bun run --cwd apps/api typecheck` | T8 |
| T28 | be | BE | tests | `apps/api/src/test/qc/qc.fixture.ts` (new helper that gives an incoming one active Surat Jalan attachment row; no S3 call), `apps/api/src/test/qc/qc-flow.fixture.ts`, and every suite that creates an incoming without an SJ file before a receive: `apps/api/src/test/qc/incoming/{incoming.count,incoming.count-correction,incoming.count-over-receipt-rows,incoming.fg,incoming.service,incoming.coverage,incoming.decision}.test.ts`, `incoming.coverage.fixture.ts`, `apps/api/src/test/qc/qc.session-time-zone.test.ts`, `apps/api/src/test/qc/handover/`, `apps/api/src/test/qc/issue/`, `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`, `apps/api/src/test/purchase/po/{po.coverage,po.cancel-incoming,amend/amend.service}.test.ts`, `apps/api/src/test/integration/purchase-order.service.test.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts` | `backend-testing` | T01, T07 | `bun run --cwd apps/api test src/test/qc src/test/purchase src/test/integration src/test/warehouse` green except the route-level JSON receive cases that T26 moves to multipart (listed in the report); no assertion weakened; `bun run --cwd apps/api typecheck` | T9 |
| T26 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `incoming.controller.ts`, `apps/api/src/modules/application/purchase/tracking/tracking.route.ts`, `tracking.controller.ts` (BR10 texts); tests `apps/api/src/test/qc/incoming/incoming.routes.test.ts`, `incoming.body-limit.test.ts`, `apps/api/src/test/middleware/forbid-act-as.routes.test.ts`, `apps/api/src/test/qc/handover/handover.routes.test.ts`, `apps/api/src/test/purchase/tracking/tracking.routes.test.ts` | `backend-endpoint`, `backend-auth`, `file-upload`, `backend-testing` | A01, S01, S02, S06, S22 | `bun run --cwd apps/api test src/test/qc src/test/middleware/forbid-act-as.routes.test.ts src/test/purchase/tracking` with AC4, AC9, AC11, AC24, AB2, AB4, AB6 as named route cases, 401 and 403 on the multipart receive, JSON body → 400 (fail first); `bun run --cwd apps/api typecheck` | T28 |
| T10 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts`, `forecast/rm/internal/rm-open-po.shared.ts`, `forecast/rm/internal/rm-forecast.read.shared.ts`, `forecast/discontinue/discontinue.calc.utils.ts`, `forecast/discontinue/discontinue.service.ts`, `forecast/discontinue/material/material.service.ts`; tests `apps/api/src/test/forecast/rm/rm-open-po.received.test.ts` (new), the anchor-group member cover test in `apps/api/src/test/forecast/rm/` (new case), `apps/api/src/test/forecast/discontinue/discontinue.calc.utils.test.ts`, `discontinue.service.test.ts`, `material.service.test.ts`, `material-report.service.test.ts`, `apps/api/src/test/qc/incoming/incoming.coverage.test.ts` | `backend-database`, `backend-testing`, `export-csv` | D09, D03, T09 | `bun run --cwd apps/api test src/test/forecast src/test/qc/incoming/incoming.coverage.test.ts src/test/purchase/po` with AC15–AC20, AC27, AC28 as named cases (fail first) and AC19 green; `EXPLAIN (ANALYZE, BUFFERS)` of the RM list Open PO query before and after, recorded in the ledger (see N3); `bun run --cwd apps/api typecheck` | T26 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-10-po-arrival-document-open-po-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/po-arrival-document-open-po-be` merged into the branch after its CODE review loop; next ARC (mikaeladityan). BE stops | T11 |
| T13 | fe | FE | ui | N1 web callers: `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx`, `incoming-detail.tsx`, `po-qc-coverage.tsx`, `apps/web/src/features/qc/handover/components/handover-editor.tsx`, `apps/web/src/features/forecast/discontinue/discontinue-state.ts`, `discontinue-print.ts`, `discontinue.labels.ts`; BR10 texts: `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/purchase/tracking/components/{tracking-list,tracking-detail,tracking-arrival-sheet,tracking-production-dialog,tracking-shipment-form-body,tracking-route-boundary}.tsx`, `apps/web/src/features/purchase/tracking/tracking-access.ts`, `apps/web/src/features/purchase/po/components/po-tracking-link.tsx`, `apps/web/src/features/qc/incoming/components/index.tsx`, `apps/web/src/features/rbac/permission/permission-scopes.ts`; tests `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, `apps/web/src/test/purchase/tracking/{tracking-detail,tracking-detail-send-lock}.test.tsx`, `tracking-menu.test.ts`, `apps/web/src/test/qc/incoming/{incoming-list-page,incoming-list-table,incoming-detail}.test.tsx`, `apps/web/src/test/rbac/permission-scopes.test.ts` | `frontend-ui`, `frontend-testing` | F001, FT02, DS-W | `bun run --cwd apps/web test:ui src/test/layout src/test/purchase src/test/qc/incoming` and `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-menu.test.ts src/test/rbac` with AC22, AC23 and the "-" display of AC5 as named cases (fail first); `rg -n -i -e "pelacakan" apps/web/src` returns no hit; `bun run --cwd apps/web typecheck` green | T6 |
| T14 | fe | FE | form | `apps/web/src/features/purchase/tracking/tracking-arrival-form.schema.ts`, `tracking/components/tracking-arrival-sheet.tsx`, `apps/web/src/features/qc/incoming/components/arrival-files.tsx`, `apps/web/src/features/qc/incoming/incoming-forms.ts`; tests `apps/web/src/test/purchase/tracking/tracking-arrival-form.test.ts`, `tracking-arrival-sheet.test.tsx`, `use.tracking-arrival.test.tsx`, `tracking.arrival.service.test.ts`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts` | `frontend-forms`, `file-upload`, `frontend-testing` | FF01, FT02, FS10, DS-N01 | `bun run --cwd apps/web test:logic src/test/purchase/tracking src/test/qc/incoming/incoming-forms.test.ts` and `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-arrival-sheet.test.tsx` with AC1–AC3, AC5, AC6 as named cases (fail first); `bun run --cwd apps/web typecheck` | T13 |
| T15 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming.service.ts`, `use.incoming.ts`; tests `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `use.incoming.test.tsx` | `frontend-api-client`, `file-upload`, `frontend-testing` | FA02, FT02, FS10 | `bun run --cwd apps/web test:logic src/test/qc/incoming` with the exact multipart call list (`payload` part and `sj_files` parts) and one idempotency key per dialog open (fail first); `bun run --cwd apps/web typecheck` | T14 |
| T27 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `components/incoming-detail.tsx`, `apps/web/src/features/qc/attachment/components/attachment-list.tsx`, `attachment-delete-dialog.tsx`; tests `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` (new), `incoming-detail.test.tsx`, `apps/web/src/test/qc/attachment/attachment-dialogs.test.tsx` | `frontend-forms`, `file-upload`, `frontend-testing` | FF01, FT02, FS10 | `bun run --cwd apps/web test:ui src/test/qc` with AC7–AC11, AC13 rendered as named cases (fail first); `bun run --cwd apps/web typecheck` | T15 |
| T16 | fe | FE | ui | `apps/web/src/features/forecast/discontinue/components/material-columns.tsx`, `loss-dialog.tsx`, `discontinue.labels.ts`, `discontinue-print.ts`; tests `apps/web/src/test/forecast/discontinue/components/` (material table and loss dialog), `discontinue-print.test.ts` | `frontend-ui`, `export-csv`, `frontend-testing` | F001, FT02 | `bun run --cwd apps/web test:ui src/test/forecast/discontinue` and `bun run --cwd apps/web test:logic src/test/forecast/discontinue/discontinue-print.test.ts` with AC20, AC27 rendered values (fail first); `bun run --cwd apps/web typecheck` | T27 |
| T17 | fe | FE | ui | `apps/web/src/components/ui/table/data.tsx`; test `apps/web/src/test/components/table/data-table-stacking.test.tsx` (new) | `frontend-ui`, `frontend-testing` | DS-W, F001 | `bun run --cwd apps/web test:ui src/test/components/table` (root box has `isolate`, fails first); visual: PO Tracking detail, PO detail, warehouse transfer detail, before and after (AC25, AC26), see N4 | T16 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity`; each `ui.md` Elements row and permission matrix line checked against the component (L230); security evidence file `docs/reviews/2026-12-10-po-arrival-document-open-po-fe-security.md`; ledger row `self-review FE` | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `bugfix/po-arrival-document-open-po-fe` merged into the branch after its CODE review loop; next ARC (mikaeladityan). FE stops | T18 |
| T20 | docs | ARC | docs | `docs/modules/qc/arrival-document/`, `docs/modules/qc/arrival-sj-document/README.md`, `docs/modules/qc/handover-to-fg/README.md`, `docs/modules/purchase/tracking/ui.md` (screen name), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; statuses `implemented`; PRD row `qa` with `Next: QA`; Postman receive request is multipart; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T12, T19 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (mikaeladityan). ARC stops | T20 |
| T22 | qa | QA | black box | `docs/qa/2026-12-10-po-arrival-document-open-po.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC of the README QA scope, with negative, boundary, and permission cases; AC25, AC26 with before and after screenshots in the browser; every row PASS | T21 |
| T23 | qa | QA | white box | `docs/qa/2026-12-10-po-arrival-document-open-po.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR11 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T21 |
| T24 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T22, T23 |
| T25 | qa | QA | hand-off | `docs/qa/2026-12-10-po-arrival-document-open-po.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T24 |

Notes:
- N1 (contract lock is not additive, by design; flow §6.2 step 4, team mode). The feature itself makes `qc_incomings.sj_number`
  and `sj_date` nullable, so the lock cannot follow L212. The lock leaves type errors only in these
  callers. Backend (T7): `incoming.service.ts:91-92, 174, 275-276, 461, 627-628, 663-664, 688, 851`,
  `incoming.controller.ts:30`, `incoming.route.ts:35-42`, `incoming-arrival.shared.ts:99-100, 162-198`,
  `qc.shared.ts:371, 395`, `handover.service.ts:900-901`, `tracking.service.ts:835-844, 929-930`,
  `material.service.ts:328` (report column record gets key `in_qc`). Web (T13):
  `incoming-list-table.tsx:42`, `incoming-detail.tsx:131`, `po-qc-coverage.tsx:31`,
  `qc/handover/components/handover-editor.tsx:88, 116-120` (shows "-" for a missing SJ number), the Discontinue
  report column record. The lock adds `in_qc` as an optional response field; T10 fills it.
  A lot reference and the handover print read SJ data only after the receive; the CHECK I1 makes it
  non-null there, so T7 maps it with a non-null guard that throws `AppError` 500, never a cast.
- N2 (receive service input). `incoming.service.ts:823` `receive(slug, data, actor)` keeps its
  shape and gains optional `sj_number`, `sj_date`, and `sj_files`. The service uses the stored SJ
  data when the input omits it, and refuses when the result has no SJ number, SJ date, or active SJ
  file (BR3). The route requires `sj_number` and `sj_date` in the payload (BR4). Correction (T9 report, 2026-12-10): about 100
  service-level `receive` calls in about 20 suites create the incoming through the legacy path without an SJ file, so
  A1 refuses their receive (304 `QC_SJ_DOCUMENT_REQUIRED` in the scoped run). T28 gives those incomings one SJ
  attachment through a fixture helper; no assertion changes; the 4 route-level callers
  (`incoming.routes.test.ts`, `incoming.body-limit.test.ts`, `forbid-act-as.routes.test.ts`,
  `handover.routes.test.ts`) move to multipart in T26.
- N3 (forecast Open PO fragment). `purchase.coverage.shared.ts:127-133` computes
  `uncounted_received_qty` inside `loadCoverage`. T10 moves that expression into one exported CTE
  fragment, uses it in `loadCoverage`, and subtracts it in `fetchOpenPoQuantityMap`
  (`rm-open-po.shared.ts:22-37`) and the two monthly Open PO queries (`rm-forecast.read.shared.ts:90-125, 800-880`).
  `prodevSupplySql` keeps the coverage `open_qty` (A2). `toItemQuantities` and `arrivalRoomQty` do
  not change (BR7).
- N4 (sticky layers). `data.tsx:386` gets `isolate` on the table box. The object page header stays
  `z-20` (`object-page.tsx:40`). No change to `data-table-grid.tsx`. The orchestrator takes the
  before screenshot in the Orca browser before T17 starts and the after screenshot at T22.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (mikaeladityan), executor `claude:sonnet` | `bugfix/po-arrival-document-open-po` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/purchase/tracking/`, `packages/shared/src/qc/incoming/`, `packages/shared/src/forecast/discontinue/`, `packages/shared/src/rbac/permissions.ts`. Team mode: ARC keeps these after the lock | `apps/web/`, `apps/api/src/` |
| be | BE (mikaeladityan), executor `claude:haiku` | `bugfix/po-arrival-document-open-po-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/application/forecast/`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/`, `apps/api/src/test/forecast/`, `apps/api/src/test/migration/qc-arrival-document.migration.test.ts`, `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts`, `apps/api/src/test/middleware/forbid-act-as.routes.test.ts`, `apps/api/src/test/integration/purchase-order.service.test.ts`, `apps/api/src/test/warehouse/warehouse.service.test.ts` (T28 fixture calls only) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (mikaeladityan), executor `claude:haiku` | `bugfix/po-arrival-document-open-po-fe` | `apps/web/src/features/purchase/`, `apps/web/src/features/qc/`, `apps/web/src/features/forecast/discontinue/`, `apps/web/src/features/rbac/permission/permission-scopes.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/ui/table/data.tsx`, `apps/web/src/test/` (the files of T13–T17) | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | the branch, after the tracks merge | `docs/modules/qc/`, `docs/modules/purchase/tracking/ui.md`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA (mikaeladityan) | the branch, after the records commit | `docs/qa/2026-12-10-po-arrival-document-open-po.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-10, A1–A3 included)
- Transport: `orca` (workers); reviewers on the `cli` reviewer row from design review r2 on, because Orca cut the reviewer's `worker_done` body (design review r1 record)
- Orchestrator: `claude:opus` (this Orca chat)
- Doc author: `claude:opus` (orchestrator; SA and ARC)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract): `claude:sonnet` (ARC)
- Parallel executors: `be = claude:haiku (BE); fe = claude:haiku (FE)` (user choice after the Model fit warning; the orchestrator reads every test file they write)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`; fallback `agy:gemini-4-neon-high` (probe in O3)
- Review cap: 5 per stage
- Finish: push + draft PR (CI not monitored: billing)
- GitHub tracking: `yes`
- Team mode: `team` (from `docs/team.md` at `origin/main`)
- Positions: `SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan`
- QA report: `docs/qa/2026-12-10-po-arrival-document-open-po.md` (README → QA scope: black box AC1–AC3, AC5–AC8, AC11, AC13, AC15, AC19, AC20, AC22, AC25, AC26, AC27; white box BR1–BR11)
- Contract SHA: `98f949e73`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `fab57cab9` (origin/main at branch creation)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): job Redis `127.0.0.1:6383` (no persistence; port 6379 indexes 3–15 were in use)

  | Owner | Worktree | Dev DB | Test DB | Redis 6383 index (dev / test) | Command scope |
  |---|---|---|---|---|---|
  | contract (ARC, sonnet) | `Fix-PO-QC-Incoming-flow` | `flamboyan_po_arrival_contract` | `flamboyan_po_arrival_contract_test` | 0 / 1 | migration, `test:migration`, `packages/shared` tests |
  | be (BE, haiku) | `Fix-PO-QC-Incoming-flow-be` | `flamboyan_po_arrival_be` | `flamboyan_po_arrival_be_test` | 2 / 3 | scoped `bun run --cwd apps/api test <path>` |
  | fe (FE, haiku) | `Fix-PO-QC-Incoming-flow-fe` | – | – | – | Vitest only |
  | orchestrator O7 baseline, QA | `Fix-PO-QC-Incoming-flow` | reuses the contract slot after the tracks settle | – | 0 / 1 | full gate (parallel suite on 6380 under its run lock) |

## GitHub

- Milestone: #75
- Issues: contract #868, be #869, fe #870, docs #871, qa #872
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | bebf5e14e → 41ef33194 | discovery checklist (`feature-discovery/references/coverage.md` §4) | pass | README: 11 BR, 27 AC (AC27 from design r1), 6 AB, coverage 13/13 Clear, A1–A3 |
| review-DESIGN | r1 | codex:gpt-6-luna (high), Orca worker | b84163ad5 | `.agents/prompt-review.md` DESIGN | REVISE, 1 high | `docs/reviews/2026-12-10-po-arrival-document-open-po-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6-luna (high), cli read-only | a3aab3dbc | `.agents/prompt-review.md` DESIGN, delta | APPROVED, 0 open | `docs/reviews/2026-12-10-po-arrival-document-open-po-design-r2.md` |
| review-PLAN | r1 | codex:gpt-6-luna (high), cli read-only | 261f1a49d | `.agents/prompt-review.md` PLAN | REVISE, 4 medium + 1 low; 1 rejected with evidence | `docs/reviews/2026-12-10-po-arrival-document-open-po-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna (high), cli read-only | 6a64b8d75 | `.agents/prompt-review.md` PLAN, delta | REVISE, 1 medium (F6) | `docs/reviews/2026-12-10-po-arrival-document-open-po-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna (high), cli read-only | 093dd65d3 | `.agents/prompt-review.md` PLAN, delta | APPROVED, 0 open | `docs/reviews/2026-12-10-po-arrival-document-open-po-plan-r3.md` |
| self-review ARC | – | claude:opus | 093dd65d3 | `feature-plan` checklist + `references/plan-checks.md` | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; BR1–BR11 and AC1–AC28 map to T8–T10, T13–T17, T22–T23, T26–T27; N1 callers listed (flow §6.2 step 4); no path in two tracks; every api.md endpoint has a ui.md consumer |
| readiness | O3 | claude:haiku, claude:sonnet (Orca 1.4.300, Claude 2.1.332) | 0273d5564 | worker probe spec (`transports.md` §4) | pass, pass | haiku commits 19ce9a09f/c6092bf26, sonnet 21509581b/08bbd4378, `worker_done` both; throwaway branches removed. Codex cli reviewer: pass in use (design r2, plan r1–r3) |
| contract | T4 | claude:sonnet (Orca ctx_043633524743 phase A, ctx_f26850f6ce8d phase B) | c65544e66 → 98f949e73 | migrate diff (orchestrator) → 3 unintended DROP INDEX removed by the worker; migrate deploy/status dev+test; prisma generate; shared tests; shared gate; check:parity; typecheck | succeeded | shared tests 136 pass (rerun by orchestrator: 0 fail); gate 2341 pass; parity 0 error; API typecheck errors only in N1 callers (material.service.ts:323, tracking.service.ts:835/930, handover.service.ts:901/906, incoming.service.ts:276, qc.shared.ts:395; rerun by orchestrator); web typecheck 0; test:migration 2 stale cases in qc-arrival-sj-document.migration.test.ts:276/288 moved to T7; worker piped one RED run (rule slip, no effect) |
| hand-off ARC | T6 | claude:opus | 98f949e73 | contract SHA + N1 caller list to BE and FE | done | this row; PRD `contract-locked`, Next BE, FE |
| be | T7 | claude:haiku (Orca ctx_9ee9764d34a7) | 5cd020597 → d57ac2ef0 | test:migration (RED on a disposable pre-migration copy, GREEN on the test DB); typecheck; check:parity; check:conventions | succeeded | orchestrator rerun: 2 migration test files 32 pass; tests read (real constraint and message asserts); slips: psql/createdb and a hand revert of constraints on a disposable copy (dropped; L214 spirit), DB-level tests carry API AC labels; open for T8: file title fallback `<type> <incoming_number>` (api.md) |
| fe | T13 | claude:haiku (Orca ctx_dc8ffbb9cfca) | 5cd020597 → f2f12323c | test:ui (78 files, 1303 pass), test:logic (18 files, 297 pass), check:arch, check:conventions, verify-greps, check:parity, rg pelacakan (no hit) | succeeded | orchestrator rerun: incoming-detail + list-table 42 pass; tests assert rendered text (AC5 "- · -", hint; AC22, AC23); web typecheck exit 2 only from apps/api N1 errors (fixed in T7 on the be track; green after O7) |
| be | T8 | claude:haiku (Orca ctx_c21d691a9a81) | d57ac2ef0 → a68c3a403 | scoped tests tracking + attachment; typecheck (8 GB heap); check:parity | succeeded | orchestrator rerun: 274 pass, 0 fail; tests named AC1–AC3, AC5, AC6, AC13, AC14, AB5 assert codes, paths, rows; RED 10 fail recorded |
| fe | T14 | claude:haiku (Orca ctx_070b8f648fb6, fix ctx_520bd67d5276) | f2f12323c → b959e8533 → 7a447fd84 | test:logic tracking, test:ui arrival sheet, web typecheck (apps/web 0; 7 known apps/api errors) | succeeded | orchestrator rerun: form 24 pass, sheet 23 pass; incoming-forms test moved to the shared limit 5 (contract 98f949e73); fix a (orchestrator decision from BR2/AC5): no ship date → empty SJ date, not today |
| be | T9 | claude:haiku (Orca ctx_3d07a672c693) | a68c3a403 → (uncommitted) | scoped tests qc + purchase | failed (plan gap) | 8 named cases pass; 166 fail elsewhere: legacy incomings without an SJ file (N2 under-counted the callers, orchestrator planning error) and T26 route cases. Decision: T9 commits with a narrowed Verification; new T28 fixes the fixtures; T26 depends on T28 |
| fe | T15 | claude:haiku (Orca ctx_7881060d5c96) | 7a447fd84 → 17cc43ff3 | test:logic qc/incoming; web typecheck (apps/web 0) | succeeded | orchestrator rerun: 121 pass; exact FormData call list asserted; key per dialog open (sessionId) |
| be | T9 cont | claude:haiku (Orca ctx_cefc67b94f49) | a68c3a403 → 98d6a0792 | incoming.receive.test.ts (narrowed Verification); typecheck; check:parity | succeeded | orchestrator rerun: 8 named cases pass (AC7–AC10, AC12, AC21, AB1, AB3); 11 legacy cases in the file wait for T28; review note: objects are stored before the replay lookup and discarded on a replay (api.md order is replay then store) |
| fe | T27 | claude:haiku (Orca ctx_07a5c981f86b) | 17cc43ff3 → c64244879 | test:ui qc (RED 11 fail → 469 pass); web typecheck (apps/web 0); verify-greps; check:arch; check:parity | succeeded | orchestrator rerun: 469 pass; AC7–AC11, AC13, AC14 assert sent body and rendered state; slip: feature-context-load and lessons read after the first edit, CodeGraph not used |
| be | T28 | claude:haiku (Orca ctx_ab176aabb952) | 98d6a0792 → 94695d907 | scoped qc + purchase + integration + warehouse: 3313 pass, 10 fail (all JSON receive cases in incoming.routes.test.ts, T26); typecheck; check:parity | succeeded | orchestrator check: no removed or changed assertion, no skip/only; attachSjFile inserts one SURAT_JALAN row (no S3); rerun receive + handover 83 pass. GitHub #869 has no T28 checkbox (issue created before T28) |
| fe | T16 | claude:haiku (Orca ctx_9041ab067428) | c64244879 → f40382ac9 | test:ui discontinue (42 pass), print logic (8 pass), web typecheck (apps/web 0), greps, parity | succeeded | orchestrator rerun: 42 pass; AC20/AC27 render the exact numbers; "-" when in_qc is absent |
| fe | T17 before | claude:opus (orchestrator) | – | visual evidence | – | before screenshot = the user screenshot of 2026-12-10 (PO POI20261205001, table head over the page header); after screenshot at T22 |
| fe | T17 | claude:haiku (Orca ctx_2c0da13e59ee) | f40382ac9 → e65d47046 | test:ui components/table (RED → 60 pass); web typecheck (apps/web 0) | succeeded | orchestrator rerun: 60 pass; one-line `isolate` on data.tsx:386; DataTableGrid has no other production caller |
| security fe | T18 | claude:haiku (Orca ctx_274a2ee6aad7) | e65d47046 → b5a95d485 | frontend-security-review on 5cd020597..HEAD -- apps/web | checkpoint, 2 medium | FS12-1 (receive dialog) and FS12-2 (Tandai Tiba) accepted: backlog B1/B5 screens adopt FS12 when touched; V1 → T26; V2 rejected (arrival checks qc:incoming:create in the service, api.md) |
| be | T26 | claude:haiku (Orca ctx_e73feb98e6df) | 94695d907 → fa005c65b | scoped qc + forbid-act-as + purchase: 2304 pass, 0 fail (RED 20 fail); typecheck; check:parity; check:conventions | succeeded | orchestrator rerun: route tests 74 pass; check:arch green; deviations: receive answers 201 as before (api.md said 200: doc error, fixed in T20); AB2 uses a legacy incoming (PL-only case is service AC8); shared multipart reader in qc/incoming/internal/incoming-multipart.shared.ts reused by the tracking arrival controller |
