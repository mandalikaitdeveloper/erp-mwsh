# Plan: arrival with Surat Jalan document

Date: 2026-11-20 · Branch: `feature/purchase-arrival-sj-upload` (flow §2.0) · Tier: Full
Modules: [qc — arrival-sj-document](../modules/qc/arrival-sj-document/README.md)

## Change brief

`Catat Kedatangan` saves an arrival (`QCIncoming`) without a file today. This change makes at
least one Surat Jalan file part of the create request, adds a document type to arrival
attachments, and fills `Qty SJ` from `Dapat dicatat`.

- Rules and examples: [README](../modules/qc/arrival-sj-document/README.md) → BR1–BR9, AC1–AC15, AB1–AB6.
- Screens: [ui.md](../modules/qc/arrival-sj-document/ui.md). Endpoints: [api.md](../modules/qc/arrival-sj-document/api.md).
- Data: [data.md](../modules/qc/arrival-sj-document/data.md). Flows: [flow.md](../modules/qc/arrival-sj-document/flow.md).
- Breaking contract change (H06): `POST /api/app/qc/incoming` takes multipart only. One consumer,
  updated in the `fe` track.
- Non-goals: the moment the PO open quantity falls; the receive, count, decision, issue, and
  handover flows; a mandatory Packing List; OCR; a document type for Issue and Handover.
- No new permission key.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Mode
`solo`: Mikael holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2026-11-20); SA hand-off note with the self-review | ARC (Mikael) |
| ARC | Mikael | T4–T6, T18–T19 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green. Records: module docs `implemented`, PRD row, Postman | BE (Mikael), FE (Mikael); after T18: QA (Mikael) |
| BE | Mikael | T7–T11, T24 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, track merged into the branch | ARC (Mikael) for records |
| FE | Mikael | T12–T17 | `fe` tasks in the ledger, affected tests and web type check green, security evidence file, track merged into the branch | ARC (Mikael) for records |
| QA | Mikael | T20–T23 | CODE branch review `APPROVED`, QA report PASS or PENDING (user black box sign-off), no open high or medium finding | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/arrival-sj-document/README.md` (BR, AC, abuse cases), `ui.md` (Screen flow, Elements) | `feature-discovery`, `module-documentation` | – | Ready stop recorded (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting rule has a negative case, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the README `## Ready`; next ARC (Mikael) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_arrival_sj_document/migration.sql`, `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts`, `packages/shared/src/enums.ts`, `packages/shared/src/qc/attachment/attachment.schema.ts`, `packages/shared/src/qc/attachment/attachment.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/qc/incoming/incoming.schema.test.ts`, `apps/web/src/test/qc/qc.fixtures.ts` (see N1) | `file-upload`, `backend-database`, `backend-module` | D01, D11, D13, H01, H06, H07, S11 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit, then `migrate dev --create-only` by the main session, then the worker adds the CHECK and the constraint trigger (see N2) and reviews the SQL. Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`, the same with `migrate status`, `bunx prisma generate`, `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`, `bun run test:migration` (the new migration test fails first). Then `cd packages/shared && bun test src/qc` (fails first), `bun run --cwd packages/shared gate`, `bun run check:parity`, `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in `Execution Context`; next BE and FE (Mikael) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/qc/internal/qc.shared.ts` (`toQcAttachment`), `apps/api/src/modules/application/qc/attachment/attachment.service.ts`, `apps/api/src/test/qc/attachment/attachment.service.test.ts`, `apps/api/src/test/qc/qc.fixture.ts` | `file-upload`, `backend-endpoint`, `backend-testing` | A04, D03, D12, D14, S05, S11, S13, S19, T01, T07, T08, T09, T11 | `bun run --cwd apps/api test src/test/qc/attachment/attachment.service.test.ts` (fails first): AC6, AC10–AC13, AB3–AB6, upload refused on `CANCELLED`, `document_type` stored and returned. The present replay cases stay green with the new field in the request hash: replay returns the first result, another payload gets 409, parallel identical uploads make one row. N+1 (T09): the arrival detail still reads attachments through one `include` (`incoming.service.ts:180`); the delete guard uses one `count`; record the check in the ledger row | T6 |
| T24 | be | BE | endpoint | `apps/api/src/modules/application/qc/attachment/attachment.schema.ts`, `attachment.controller.ts`, `attachment.route.ts`, `apps/api/src/test/qc/attachment/attachment.routes.test.ts` | `file-upload`, `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S02, S06, T02 | `bun run --cwd apps/api test src/test/qc/attachment/attachment.routes.test.ts` (fails first): upload with `document_type` 201, missing type for `INCOMING` 400, type other than `OTHER` for `ISSUE` 400, delete after the receive 409, 401 and 403 unchanged. The upload and the delete still write the activity log (assert it the way `apps/api/src/test/qc/attachment/attachment.routes.test.ts` asserts it today; add the assertion when it is missing) | T7 |
| T8 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.schema.ts`, `incoming.service.ts` (`create`), `apps/api/src/test/qc/incoming/incoming.fixture.ts`, `apps/api/src/test/qc/qc-flow.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.service.test.ts`; the callers of `incomingService.create` listed in N3 | `file-upload`, `backend-endpoint`, `backend-database`, `backend-testing` | A04, A05, D03, D13, D14, S11, S19, T01, T07, T08, T11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.service.test.ts` (fails first): AC1–AC5, AC14, AC15, AB1, AB2. Idempotency (T08): replay with the same files returns the first arrival and stores no object, another file content gets 409 `IDEMPOTENCY_CONFLICT`, two parallel identical calls make one arrival. Then `bun run --cwd apps/api test src/test/qc/ src/test/purchase/po/po.cancel-incoming.test.ts src/test/purchase/receipt/receipt.routes.test.ts src/test/warehouse/warehouse.service.test.ts src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts` | T24 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `incoming.controller.ts`, `apps/api/src/test/qc/incoming/incoming.routes.test.ts` | `file-upload`, `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H05, S01, S02, S06, S22, T02 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.routes.test.ts` (fails first): 401, 403, 201 multipart, 400 without `sj_files`, 400 on a sixth file, 413 over the body limit, 400 on a JSON body. The create still writes the activity log (same assertion as T24). Then `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; evidence file `docs/reviews/2026-11-20-arrival-sj-document-be-security.md`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/purchase-arrival-sj-upload-be` settled; CODE track review `APPROVED`; next ARC (Mikael) for records | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/qc/attachment/attachment.service.ts`, `use.attachment.ts`, `qc-attachment-files.ts`, `apps/web/src/features/qc/components/qc-labels.ts` (document type labels), `apps/web/src/test/qc/attachment/qc-attachment-files.test.ts`, `attachment.service.test.ts`, `use.attachment.test.tsx` | `file-upload`, `frontend-api-client`, `frontend-testing` | FA02, FD02, FT02, FU07, FQ01, FQ03, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/attachment` (fails first): the upload sends `document_type`; the label map covers the three values | T6 |
| T13 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming.service.ts` (`create` as `FormData`), `use.incoming.ts`, `incoming-forms.ts` (default `sj_qty`, file limits), `apps/web/src/test/qc/incoming/incoming.service.test.ts`, `use.incoming.test.tsx`, `apps/web/src/test/qc/incoming/incoming-forms.test.ts` | `file-upload`, `frontend-api-client`, `frontend-testing` | FA02, FD02, FD05, FS10, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/qc/incoming` (fails first): exact multipart call, one key per payload, a new key when a file is chosen again (N5), AC7 default quantity 40 | T12 |
| T14 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-create-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-create-files.tsx` (new, two file areas), `apps/web/src/test/qc/incoming/incoming-create-dialog.test.tsx`, `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | `file-upload`, `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF05, FF06, FU01, FU08, FU10, FA08, FQ02, DS-N01–N04 | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-create-dialog.test.tsx src/test/purchase/po/components/po-detail.test.tsx` (fails first): AC2 message, AC7–AC9, sixth file refused, total over 100 MB refused. `visual: Catat Kedatangan dialog idle, file chosen, invalid, saving` | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/qc/attachment/components/attachment-list.tsx`, `attachment-upload-dialog.tsx`, `attachment-delete-dialog.tsx`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx`, `apps/web/src/test/qc/attachment/attachment-dialogs.test.tsx` | `file-upload`, `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | FF06, FF08, FS01, FU01, FU07, FU08, FQ02, FQ04 | `bun run --cwd apps/web test:ui src/test/qc/attachment` (fails first): type column, `Tipe dokumen` only for `INCOMING`, `Hapus` hidden after the receive, `Hapus` disabled on the last Surat Jalan row. `visual: section Lampiran before and after the receive` | T14 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity`; evidence file `docs/reviews/2026-11-20-arrival-sj-document-fe-security.md`; ledger row `self-review FE` | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/purchase-arrival-sj-upload-fe` settled; CODE track review `APPROVED`; next ARC (Mikael) for records | T16 |
| T18 | docs | ARC | docs | `docs/modules/qc/arrival-sj-document/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael) | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-11-20-arrival-sj-document.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC1–AC15, with the permission cases of the `ui.md` matrix | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-11-20-arrival-sj-document.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR1–BR9 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-11-20-arrival-sj-document.md` → Sign-off | none (hand-off) | – | Result PASS or PENDING (user black box sign-off), then `branch-finish`, end stop to the user | T22 |

Notes (only decisions a skill template cannot show):

- N1b: `fe` never edits `apps/web/src/test/qc/qc.fixtures.ts`. A test that needs other attachment
  data builds it in its own test file from the shared fixture.
- N1: The lock makes `document_type` required in the attachment response schema. The literal
  in `apps/web/src/test/qc/qc.fixtures.ts` then fails the web type check, so its fix is part of
  the lock (L115, solo mode). `toQcAttachment` builds its object for `Schema.parse`, so the API
  type check stays green; T7 adds the field, and the API tests are red between T4 and T7.
- N2: Prisma cannot express the CHECK or the constraint trigger. The worker adds both to the
  created `migration.sql` by hand, with the names from `data.md` → Data rules. Precedent:
  `apps/api/prisma/migrations/20261112090000_fg_rm_pair_invariant/migration.sql`. The trigger is
  `DEFERRABLE INITIALLY DEFERRED`, so the create can insert the arrival before its attachments.
- N3: `create` writes to storage after this change. Today `createInput`
  (`apps/api/src/test/qc/incoming/incoming.fixture.ts:113`) builds the payload only: it has no
  file and no storage fake. T8 changes the fixture: `createInput` gets one small valid PDF as
  the default Surat Jalan file, and the fixture module gets a helper that fakes `putObject` and
  `deleteObject` of `src/lib/s3.ts` with `spyOn`. After T8, the 22 test files that call
  `incomingService.create` need no S3. Files outside `apps/api/src/test/qc/` that `be` may edit for this reason only:
  `apps/api/src/test/purchase/po/po.cancel-incoming.test.ts`,
  `apps/api/src/test/purchase/receipt/receipt.routes.test.ts`,
  `apps/api/src/test/warehouse/warehouse.service.test.ts`,
  `apps/api/src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts`.
- N4: The document type labels go into the present labels file
  `apps/web/src/features/qc/components/qc-labels.ts`, typed by the shared enum DTO (FU07).
- N5: `useQCMutation` tells files apart by name, size, type, and last change
  (`apps/web/src/features/qc/incoming/qc-mutation.ts:28`). The dialog adds a random selection id
  per chosen file to the mutation variables (`ui.md` → `Catat Kedatangan` dialog). The service
  drops the id before it builds the `FormData`.
- N6: Lock order in `create` and in the attachment guards stays the documented one: PO, then
  Incoming, then documents (`qc.shared.ts:264`).
- N8 (added 2026-11-20 during execution, be security finding SF4): the deferred trigger of T4
  makes `resetDatabase` in `apps/api/src/test/setup.ts` fail when a crashed run leaves an arrival
  with `sj_document_required = true` and no file. The be track gets this §6.3 file for one
  change: the QC part of `resetDatabase` runs in one `prisma.$transaction`. No other writer
  touches the file in this plan.
- N7: A 429 case is QA black box only; `rateLimiter` skips under `NODE_ENV=test` (L190).

### AC and BR coverage

| Rows | Task |
|---|---|
| AC1–AC5, AC14, AC15; BR1, BR2, BR8, BR9; AB1, AB2 | T8, T9 |
| AC6, AC10–AC13; BR3, BR6, BR7; AB3–AB6 | T7, T24 |
| AC7–AC9; BR4, BR5 | T13, T14 |
| AC5, AC10–AC13 on the screen | T15 |
| Trigger and CHECK of `data.md` (D13) | T4 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:sonnet` (Main executor) | `feature/purchase-arrival-sj-upload` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts`, `packages/shared/src/qc/attachment/`, `packages/shared/src/qc/incoming/`, `packages/shared/src/enums.ts`, `apps/web/src/test/qc/qc.fixtures.ts` (N1; `contract` is its only writer in this change) | `apps/api/src/modules/`, `apps/web/src/features/`, `apps/web/src/app/` |
| be | `claude:sonnet` (Main executor) | `feature/purchase-arrival-sj-upload-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/test/qc/`, the four test files of N3, `apps/api/src/test/setup.ts` (N8 only). After the lock: the contract paths above, through a new contract SHA only | `apps/web/`, `apps/api/src/lib/`, `apps/api/src/modules/application/purchase/` |
| fe | `claude:sonnet` | `feature/purchase-arrival-sj-upload-fe` | `apps/web/src/features/qc/`, `apps/web/src/test/qc/` except `qc.fixtures.ts`, `apps/web/src/test/purchase/po/components/po-detail.test.tsx` | `apps/web/src/test/qc/qc.fixtures.ts`, `apps/api/`, `packages/`, `apps/web/src/features/purchase/`, `apps/web/src/components/ui/`, `apps/web/src/lib/` |
| docs | orchestrator (`claude:fable`) | `feature/purchase-arrival-sj-upload`, after the tracks merge | `docs/modules/qc/arrival-sj-document/`, `docs/prd/README.md`, the Postman collection, the plan's ledger, `docs/reviews/`, `docs/lessons/` | `apps/*/src/`, `packages/` |
| qa | QA session (Mikael) | `feature/purchase-arrival-sj-upload`, after the records commit | `docs/qa/2026-11-20-arrival-sj-document.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No task touches a §6.3 wiring file: no new route file, no `app.routes.ts` change, no new
permission key, and no `routeTree.gen.ts` change. `apps/web/src/features/purchase/po/components/po-detail.tsx`
keeps its present props to `IncomingCreateDialog`, so `fe` does not edit it.

## Rework 2026-11-22 (after the receipt flow)

`main` merged the receipt flow (PR #378) while this branch waited. It removed `Catat Kedatangan`,
closed `POST /api/app/qc/incoming` (409 `ARRIVAL_VIA_TRACKING`), and made `Tandai Tiba` the one
arrival command. The user moved the file rules to `Tandai Tiba` (README → Session 2026-11-22, Q7–Q9).

- Merge commit `3cf64b4b0`: `main` wins on the create path (route, controller, `create`, web dialog,
  web service and hook). This branch keeps the attachment layer: migration (renamed to
  `20261122140000_qc_arrival_sj_document`, L138), `document_type`, upload and delete guards, the
  `Lampiran` section, `qc-file-selection.ts`, `incoming-create-files.tsx`, `validateArrivalFile`.
- Tasks T8, T9, T13, T14 are superseded by T26, T27, T30, T31. Their ledger rows stay as history.
- Lessons of this branch moved from L202–L211 to L223–L232 (L118).
- Red after the merge, owned by T26: 21 tests in `apps/api/src/test/qc/attachment/` and
  `apps/api/src/test/qc/reset-database.test.ts`. Their fixtures took the Surat Jalan file from the
  old create.
- Removed in the merge with the old create path: the create-with-files tests of
  `incoming.routes.test.ts`, `incoming.service.test.ts`, and the web tests of `incomingService.create`,
  `useIncomingCreate`, and `incoming-create-dialog`. T26, T27, T30, and T31 write their arrival forms.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T25 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` (part names `payload`, `sj_files`, `packing_list_files` as constants); `packages/shared/src/qc/incoming/incoming.schema.ts`, `incoming.schema.test.ts` (remove `RequestQCIncomingCreatePayloadSchema` and the three `QC_INCOMING_CREATE_*_FIELD` constants; keep the three limits) | `backend-endpoint` | H01, H02, H06 | RED first: `tracking.schema.test.ts` names the three parts. `bun run --cwd packages/shared gate`; API and web type checks green | – |
| T26 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival-files.shared.ts` (new: the file helpers moved out of `incoming.service.ts`), `incoming-arrival.shared.ts` (`createArrivalIncoming` takes the stored files), `apps/api/src/modules/application/qc/incoming/incoming.service.ts` (helpers removed), `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`runArriveShipment`), `tracking.shared.ts` when the command runner needs it; tests `apps/api/src/test/purchase/tracking/tracking.arrival-files.test.ts` (new), the arrival callers in `apps/api/src/test/purchase/` and `apps/api/src/test/qc/` (grep `arriveShipment`), fixtures `apps/api/src/test/qc/incoming/incoming.fixture.ts`, `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/qc-flow.fixture.ts`, the 21 red tests | `file-upload`, `backend-endpoint`, `backend-database`, `backend-testing` | A02, A05, D03, D12, D14, S05, S11, S13, T07, T08, T09 | RED first: `tracking.arrival-files.test.ts` (AC1–AC5, AC14–AC16; BR9: a sixth file, a fifth Packing List file, and a total over 100 MB are refused before any object is stored, and five files are accepted; AB1 replay and parallel; storage failure; failed transaction; forbidden and stale before storage; a shipment revision that changes after the cheap read and before the transaction is refused and every stored object is deleted; a retry of the same key after the success returns the first response and stores no object; a failed delete after a refused transaction keeps the refusal and logs the key). `bun run --cwd apps/api test src/test/purchase/tracking src/test/qc`; API type check; manual N+1 check of the attachment insert | T25 |
| T27 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.route.ts`, `tracking.controller.ts`, `tracking.schema.ts`; tests `apps/api/src/test/purchase/tracking/` route test of the arrival | `file-upload`, `backend-endpoint`, `backend-auth`, `backend-testing` | A01, H02, H05, S01, S02, S06, S22, T02 | RED first: route test 401, 403 per missing key, 400 on a JSON body (AC17), 400 without `sj_files`, 422 on an unknown part, 413 over the body limit, 201 then 200 replay with one activity log. `bun run --cwd apps/api test src/test/purchase/tracking`; `bun run --cwd apps/api check:conventions` | T26 |
| T28 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API type check green; `docs/reviews/2026-11-20-arrival-sj-document-be-security.md` updated for the arrival command; ledger row `self-review BE (rework)` | T27 |
| T29 | be | BE | hand-off | – | none (hand-off) | – | Track settled; CODE track review `APPROVED`; next ARC (Mikael) | T28 |
| T30 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts` (the arrival as `FormData`), `use.tracking.ts` (key counts the selection ids), tests in `apps/web/src/test/purchase/tracking/` for the service and the hook | `file-upload`, `frontend-api-client`, `frontend-testing` | FA02, FD10, FT09, FS10 | RED first: the service test (one multipart request, part names, no selection id on the wire) and the hook test (new key when a file changes, same key on a retry). `bun run --cwd apps/web test:logic src/test/purchase/tracking` | T25 |
| T31 | fe | FE | form | `apps/web/src/features/purchase/tracking/components/tracking-arrival-dialog.tsx`, `tracking-arrival-form.schema.ts`, `tracking-form-errors.ts`; reuse `apps/web/src/features/qc/incoming/components/incoming-create-files.tsx`, `incoming-forms.ts` (`validateArrivalFile`, wording), `apps/web/src/features/qc/qc-file-selection.ts`; UI tests of the dialog in `apps/web/src/test/purchase/tracking/` | `file-upload`, `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FA03, FA05, FF05, FS01, FS10, FU01, DS-F04 | RED first: the dialog UI test (AC1–AC3, AC5, AC7, AC15, AC16; BR9: the sixth file and a file that brings the total over 100 MB are refused in the area with the `Forms` wording; L217). `validateArrivalFile` keeps its logic tests in `apps/web/src/test/qc/incoming/incoming-forms.test.ts`. `bun run --cwd apps/web test:ui src/test/purchase/tracking`; `bun run --cwd apps/web check` | T30 |
| T32 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and web type check green; `docs/reviews/2026-11-20-arrival-sj-document-fe-security.md` updated; ledger row `self-review FE (rework)` | T31 |
| T33 | fe | FE | hand-off | – | none (hand-off) | – | Track settled; CODE track review `APPROVED`; next ARC (Mikael) | T32 |
| T34 | docs | ARC | docs | `docs/modules/qc/arrival-sj-document/`, `docs/modules/purchase/receipt-flow/api.md` and `ui.md` (one link line each to this module: the arrival request is multipart), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (the arrival request as multipart; `POST /qc/incoming` body as on `main`) | `module-documentation` | – | Links resolve; status `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T29, T33 |
| T35 | qa | QA | black box, white box | `docs/qa/2026-11-20-arrival-sj-document.md` (rewritten for AC1–AC7, AC10–AC17 and BR1–BR9) | `backend-testing`, `frontend-testing` | – | Per `docs/qa/README.md`; every AC has a BB row, every BR a WB row | T34 |
| T36 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA (rework)` | T35 |
| T37 | qa | QA | hand-off | `docs/qa/2026-11-20-arrival-sj-document.md` → Sign-off | none (hand-off) | – | Result PASS or PENDING (user black box sign-off), then `branch-finish`, end stop to the user | T36 |

Notes of the rework:
- N9 (T26): present code: `runArriveShipment` hashes the JSON fields and calls `createArrivalIncoming`
  inside `executeCommand` (`tracking.service.ts:742-812`); the file helpers sit unused in
  `incoming.service.ts:545-615`. Change: the helpers move to `internal/incoming-arrival-files.shared.ts`.
  The command follows the steps of `api.md` → Order of work (eight since T40): counts and sizes, permission and
  PO category, read and hash, replay lookup, shipment read without a lock, store, transaction.
  The replay lookup comes before the shipment read (S11, L232). A failed delete of stored objects
  is logged with its key and does not change the answer. Every failure after the
  store deletes the stored objects, also a replay found inside the transaction. The cheap shipment
  read takes no lock: the checks under the shipment lock in `run` stay the authority (D12, D14).
- N10 (T26): `createArrivalIncoming` creates the attachment rows with `tx.qCAttachment.createMany`,
  sets `sj_document_required: true`, and writes one `ATTACHMENT_ADDED` audit event per file. The
  object keys need the arrival id before the transaction, so the caller passes a generated id.
- N11 (T26): the test fixtures get one helper that makes an arrival with a Surat Jalan file. Tests
  that need a LEGACY arrival keep `incomingService.create`.
- N12 (T27): the route replaces `limitBody()` and `validate("json", …)` with `bodyLimit` (100 MiB plus
  1 MiB) and controller parsing, as the attachment upload does. The removed multipart controller of
  `POST /qc/incoming` is in `git show c95a0b261:apps/api/src/modules/application/qc/incoming/incoming.controller.ts`.
- N13 (T31): `purchase/tracking` already imports from the `qc` feature
  (`tracking-arrival-dialog.tsx`, the QC warehouse options). The file areas follow that precedent;
  FA03 forbids only a cross-feature service import.

AC and BR coverage of the rework: AC1–AC5, AC14–AC16, AB1, BR9 limits → T26; BR9 limits on the screen → T31; AC17 and the route errors → T27;
AC1–AC3, AC5, AC7, AC15, AC16 on the screen → T31; FS10 key → T30. AC6, AC10–AC13, AB2–AB6, BR3, BR6,
BR7 keep their tests from T7, T24, T12, T15 (green again after T26, N11).

Ownership of the rework: `contract` writes only the T25 files. `be` writes
`apps/api/src/modules/application/qc/`, `apps/api/src/modules/application/purchase/tracking/`,
`apps/api/src/test/qc/`, and `apps/api/src/test/purchase/`. `fe` writes
`apps/web/src/features/purchase/tracking/`, `apps/web/src/features/qc/`,
`apps/web/src/test/purchase/tracking/`, and `apps/web/src/test/qc/`. `docs` and `qa` as before.
No path has two tracks.

## Debt close-out 2026-11-22 (user instruction: no development debt on this branch)

The user asked for a clean branch after the O7 baseline, and added two items outside the module
(R007 warning, the slow discontinue test). Each code task gets a delta CODE review round.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T38 | contract | ARC | migration | `apps/api/prisma/migrations/20261122140000_qc_arrival_sj_document/migration.sql` (unreleased: edit in place), `apps/api/src/test/migration/qc-arrival-sj-document.migration.test.ts` | `backend-database`, `backend-testing` | D01, D13 | RED first: a migration test proves that an insert of an arrival with `sj_document_required = false` queues no trigger event (an `ALTER TABLE "qc_incomings"` in the same transaction succeeds). `bun run --cwd apps/api test:migration` green, also `purchase-receipt-flow.test.ts` | – |
| T39 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming.schema.ts` and its test (rename `QC_INCOMING_CREATE_MAX_FILES`, `QC_INCOMING_CREATE_MAX_PACKING_LIST_FILES`, `QC_INCOMING_CREATE_MAX_TOTAL_BYTES` to `QC_ARRIVAL_MAX_*`); every importer in `apps/api` and `apps/web`; rename `apps/web/src/features/qc/incoming/components/incoming-create-files.tsx` to `arrival-files.tsx` with its importers | `backend-endpoint`, `frontend-ui` | H01, FA05, G-naming | `bun run --cwd packages/shared gate`; API and web type checks; `test:ui src/test/purchase/tracking`; no old name left (`rg`) | T38 |
| T40 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.controller.ts`, `tracking.service.ts`, tests in `apps/api/src/test/purchase/tracking/` | `backend-endpoint`, `backend-auth`, `backend-jobs`, `backend-testing` | S01, S11, S22, J03, T08 | RED first: RW-SF2 (a caller without the PO category receive key gets 403 before the body is parsed) and RW-SF3 (parallel identical requests store one set of objects). `bun run --cwd apps/api test src/test/purchase/tracking` | T39 |
| T41 | be-forecast | BE | service | `apps/api/src/modules/application/forecast/settings/settings.service.ts` (`updateForecastHorizon`), its test | `backend-endpoint`, `backend-testing` | R007, E-rules | RED first where a behavior changes. `bun run --cwd apps/api check:conventions`: 0 error, 0 warn | – |
| T42 | be-forecast | BE | service (bug) | `apps/api/src/modules/application/forecast/discontinue/` (the material report count), `apps/api/src/test/forecast/discontinue/material-report.service.test.ts` | `bug-fix`, `backend-database`, `backend-testing` | D08, D10, T05, T09 | Root cause first. `bun run --cwd apps/api test src/test/forecast/discontinue` green inside the present 180 s limit, with the 50,000-row case unchanged | – |

Notes:
- N14 (T38): present state: the constraint triggers `qc_arrival_sj_document_incoming` and
  `qc_arrival_sj_document_attachment` queue a deferred event for every row. Symptom: the receipt flow
  migration test of `main` fails with `cannot ALTER TABLE "qc_incomings" because it has pending
  trigger events` (2 tests). Change: a `WHEN` clause, so only rows that can break the invariant
  queue an event.
- N15 (T42): the stuck statement is the `COUNT(*)` over `raw_materials` with nested relation
  `EXISTS` filters; at 50,000 rows it ran 21 minutes in the O7 baseline. The test is not the cause.
- T41 and T42 are outside the module scope. They get their own commits and a line in the PR body.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-20)
- Transport: `orca`
- Orchestrator: `claude:fable` (this session)
- Doc author: `claude:fable` (this session)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract; solo: also runs `be`): `claude:sonnet`
- Parallel executors: `be = claude:sonnet` (the Main executor, user answer "contract + be"); `fe = claude:sonnet`
- Code reviewer: `codex:gpt-6-luna`, effort `high`
- Review cap: 5 per stage
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-11-20-arrival-sj-document.md` (black box AC1–AC7, AC10–AC17, white box BR1–BR9; rewritten in T35)
- Contract SHA: `9fb78626f2e716ad295e83de4092a14813146f74`
- Fork SHA (track worktrees start here): `9fb78626f2e716ad295e83de4092a14813146f74`
- Base commit: `ee56c6dbd` (merge base with `main`); approval commit `82f050c2b`
- Rework: `main` `77dc551f0` merged in `3cf64b4b0`; rework scope approved by the user 2026-11-22 (Q7–Q9); execution mode `1` stays. Rework contract SHA: `a40325ecb`. Rework fork SHA: the commit that holds this line
- Environment per track (all local, host `127.0.0.1:5432`; the main checkout `.env` points at a remote database and is never used here):

  | Owner | Worktree | Development database | Test database | `REDIS_DB` (dev / test) | Command scope |
  |---|---|---|---|---|---|
  | contract | this worktree | `flamboyan_arrival_sj_contract` | `flamboyan_arrival_sj_contract_test` | 4 / 5 | T4; the orchestrator reuses this slot for the O7 baseline |
  | be | `../ERP-FLAMBOYAN-arrival-sj-be` | `flamboyan_arrival_sj_be` | `flamboyan_arrival_sj_be_test` | 6 / 8 | T7, T24, T8, T9 |
  | fe | `../ERP-FLAMBOYAN-arrival-sj-fe` | none | none | none | T12–T15 (Vitest only; no dev server) |

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:fable | – → 7c1b6d882 | Definition of Ready (`feature-discovery/references/coverage.md` §4) | pass | 9 BR, 15 AC, each rejecting rule has a negative case (AC2, AC3, AC4, AC6, AC11, AC12, AC15); every `Elements` row names its data |
| review-DESIGN | 1 | codex:gpt-6-luna (high) | 90f4a19f0 | `codex exec -s read-only` | REVISE, 5 medium | `docs/reviews/2026-11-20-arrival-sj-document-design-r1.md` |
| review-DESIGN | 2 | codex:gpt-6-luna (high) | d9674816e | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-20-arrival-sj-document-design-r2.md` |
| review-DESIGN | 3 | codex:gpt-6-luna (high) | c0438e062 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-20-arrival-sj-document-design-r3.md` |
| review-DESIGN | 4 | codex:gpt-6-luna (high) | a41d4047f | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-design-r4.md` |
| review-PLAN | 1 | codex:gpt-6-luna (high) | 9c67413e7 | `codex exec -s read-only` | REVISE, 4 medium | `docs/reviews/2026-11-20-arrival-sj-document-plan-r1.md` |
| review-PLAN | 2 | codex:gpt-6-luna (high) | 4f366bfcf | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-plan-r2.md` |
| self-review ARC | – | claude:fable | a41d4047f → this commit | `feature-plan` checklist | pass | Every task has Owner, skill, rules, Verification; no two tracks share a path; every AC and BR maps to a task (table above); each of the 4 touched endpoints has a consumer in `ui.md` |
| launch | start bundle | user | b14878add → this commit | start bundle: docs + plan approved, mode 1, A5 and A6 confirmed | approved | this plan → Execution Context |
| launch | O3 probe | claude:sonnet (Orca 1.4.266, Claude 2.1.329) | 82f050c2b → a7ba68ee3 (throwaway branch `chore/probe-arrival-sj`, removed) | `orca orchestration worker-start --agent claude --model sonnet`, dispatch `ctx_cfd4a52acebc` | pass | Both commits, `bun --version` 1.3.14, `pg_isready` 0, `redis-cli ping` 0, `worker_done` received |
| task | T4 phase A | claude:sonnet | 82f050c2b → uncommitted | dispatch `ctx_c4090bd2cfb0`; `bunx prisma validate` | 0 | 9 added lines in `schema.prisma`. Spec breach: one `git checkout schema.prisma` in a chained command (approved in the worker terminal); it undid the worker's own `prisma format` only |
| task | T4 migration | claude:fable (orchestrator) | – | `env DATABASE_URL=<contract dev> bunx prisma migrate dev --create-only --name qc_arrival_sj_document` | 0 | `20261120140043_qc_arrival_sj_document`, not applied by this command |
| task | T4 phase B | claude:sonnet | 82f050c2b → 9fb78626f | dispatch `ctx_7756ca91c674`; `test:migration` 275 pass; shared gate 1579 pass; `check:parity` 0 error; API build; API and web `typecheck:heap` 0 errors | 0 | Orchestrator checks: commit holds the 9 planned files only; `cd packages/shared && bun test src/qc` 55 pass; migration checksum `338b1a2d…` equal in file, contract dev, and contract test databases. Spec breach: one piped test command |
| launch | O5 worktrees | claude:fable (orchestrator) | 9fb78626f | `git worktree add` for `-be` and `-fe`; `bun install --frozen-lockfile`; be: `migrate deploy` on both be databases; both: `prisma generate`, `bun run --cwd apps/api build` | 0 | `apps/api/dist/rpc.d.ts` present in both; `REDIS_DB` 6 and 8 at `dbsize` 0 |
| task | T12–T15 | claude:sonnet | 9fb78626f → c40054693 | dispatch `ctx_feb986b437cf`; web gate (3018 logic tests), `test:ui src/test/qc` (63), `po-detail.test.tsx` (52), verify-greps, `check:parity` | 0 | Commits `da31b1bb4`, `84c3320b2`, `57395003c`, `c40054693`. Orchestrator rerun: `incoming-create-dialog.test.tsx` 16 pass; test content read. Spec breach: one `sed -i` on its own test file |
| security | fe | claude:sonnet | c40054693 → 7f8776ae9 | `frontend-security-review` | PASS, 0 findings | `docs/reviews/2026-11-20-arrival-sj-document-fe-security.md`. Notes: N-1 accepted (checked in the be CODE review and QA white box); N-2 accepted, sent to the be worker (`msg_5920fadd50eb`); N-3 accepted risk (low) |
| review-CODE fe | 1 | codex:gpt-6-luna (high) | 7f8776ae9 | `codex exec -s read-only` | REVISE, 3 medium | `docs/reviews/2026-11-20-arrival-sj-document-code-fe-r1.md`; fix dispatch sent to `ctx_feb986b437cf` |
| task | T7, T24, T8, T9 | claude:sonnet | 9fb78626f → c5ffb57f2 | dispatch `ctx_68f129a11f3f`; `bun run --cwd apps/api test src/test/qc/` 175 pass; `typecheck:heap` 0 | 0; API gate not green (arch test N1 timed out twice under load) | Commits `d36f2a059` (T7), `b9472fda7` (T24), `598f20842` (T8), `c5ffb57f2` (T9). Orchestrator rerun: `incoming.routes.test.ts` 15 pass; test names read (AC1–AC5, AC15, 413, JSON body 400). N+1 (T09): one `count` for the SJ guard, one `createManyAndReturn`, detail keeps one `include` |
| security | be | claude:sonnet | c5ffb57f2 → f5ce6d7b1 | `backend-security-review` | PENDING, 0 high, 4 should-fix | `docs/reviews/2026-11-20-arrival-sj-document-be-security.md` (on the be branch). Dispositions: SF1 accepted, SF2 accepted, SF3 accepted for part (a), parts (b) semaphore and 429 rejected (behavior outside the module docs; residual memory risk accepted as low, user set 100 MB in A5), SF4 accepted with N8 |
| launch | fe fix r1 | claude:sonnet | 7f8776ae9 → f5017642f | `orchestration send` to the settled worker failed (`agent_not_in_foreground`, dispatch `ctx_ce3b60313b7b` released); fresh worker `ctx_fd179711833b` | 0 | Commits `dad4d9766`, `f5017642f`; web gate 0 (3019 logic), `test:ui src/test/qc` 68, `po-detail` 52, verify-greps, `check:parity` |
| launch | be continuation | claude:sonnet | f5ce6d7b1 → running | `worker-start` `ctx_4864e67a2f97` failed (`agent_readiness: timeout`): a stale pyenv lock `~/.pyenv/shims/.pyenv-shim` from 22:00 made each new shell wait 60 s. The orchestrator removed the stale lock and retried the same Task: `ctx_64cbd2d57048` | started | – |
| review-CODE fe | 2 | codex:gpt-6-luna (high) | f5017642f | `codex exec -s read-only` | REVISE, 2 high | `docs/reviews/2026-11-20-arrival-sj-document-code-fe-r2.md`; r1 findings F1–F3 confirmed fixed; fix dispatch to a fresh fe worker |
| launch | fe fix r2 | claude:sonnet | f5017642f → 3aade6b84 | dispatch `ctx_7f22eb876f91`; web gate 0 (3020 logic), `test:ui src/test/qc` 71, `po-detail` 52, verify-greps, `check:parity` | 0 | Commits `7c89d9589`, `3aade6b84`. Worker note: one timing failure in a handover-receive UI test, green on rerun; the change does not touch that file |
| review-CODE fe | 3 | codex:gpt-6-luna (high) | 3aade6b84 | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-code-fe-r3.md`; fe track settled |
| launch | be continuation | claude:sonnet | f5ce6d7b1 → a09080866 | dispatch `ctx_64cbd2d57048`; `src/test/qc/` 180 pass; four outside test files 1, 17, 22, 6 pass; `typecheck:heap` 0; `check:conventions` 0 error; `check:arch` 31 pass; `check:parity` | 0 | Commits `5a60fb633` (SF1–SF3a), `bdb33423e` (SF4, N8), `e3488c43f`, evidence `a09080866` (Status: PASS). Orchestrator rerun: `incoming.service.test.ts` and `reset-database.test.ts` 28 pass; `setup.ts` diff read (QC deletes in one transaction, same order). SF3 residual: about twice the body per create, accepted low risk |
| review-CODE be | 1 | codex:gpt-6-luna (high) | a09080866 | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-20-arrival-sj-document-code-be-r1.md`; fix dispatch to a fresh be worker |
| launch | be fix r1 | claude:sonnet | a09080866 → 5f0f801f4 | dispatch `ctx_59defc7cc451`; `src/test/qc/attachment/` 27 pass; `typecheck:heap` 0; `check:conventions` not completed | worker outcome `failed` | Commits `142665404`, `5f0f801f4`. The check was killed twice (SIGTERM from outside, then the low-memory reaper) while another pipeline (`ERP-FLAMBOYAN-whscope-be`) ran `tsc`; host load 36. The orchestrator reran the check (next row) |
| review-CODE be | 2 | codex:gpt-6-luna (high) | 5f0f801f4 | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-code-be-r2.md`; be track settled |
| verify | be conventions | claude:fable (orchestrator) | 5f0f801f4 | `bun run --cwd apps/api check:conventions` in the be worktree | 0 | 0 error, 1 warn (`forecast/settings/settings.service.ts:171`, R007, outside this change); 2 min 29 s at host load 21 |
| launch | O7 merge | claude:fable (orchestrator) | 99fe5511c → 4e8ce93da | `git merge --no-ff --no-edit` of `-fe` (3aade6b84), then `-be` (5f0f801f4) | 0 | Merge commits `c98cc3ec6`, `4e8ce93da`; no conflict |
| task | T18 | claude:fable (orchestrator) | 4e8ce93da → this commit | `bun run --cwd apps/api postman:validate`; `git diff --check` | 0 | Module docs `implemented`; path slip `/qc/attachments/` fixed to `/qc/attachment/` in `api.md` and `ui.md`; error `details` paths and the SF1/SF2 order added to `api.md`; SF3 accepted risk in README; PRD row `implemented`, Next `QA`; Postman: create as multipart, `document_type` on the upload (two requests, text patch) |
| verify | O7 baseline backend | claude:fable (orchestrator) | 36a5c90c2 | `bun .agents/skills/backend-verify/scripts/backend-verify.ts`, then `--only parity,web,security`, then `--only migration-test`; slot `flamboyan_arrival_sj_contract_test`, `REDIS_DB` 5 | not green: 1 test fails in the full suite | bun, prisma, migrate, conventions, arch, typecheck ✅; shared 1579 pass; API suite 6467 pass, 1 fail (`forecast/discontinue/material-report.service.test.ts`, 50,000-row case, 180 s timeout; its `COUNT(*)` stayed active 16 min and the orchestrator cancelled it with `pg_cancel_backend`, which gave the "1 error" line); the same file alone: 5 pass, 0 fail; the branch does not touch that module. parity strict ✅; web typecheck ✅; `test:migration` 275 pass |
| verify | O7 security scan | claude:fable (orchestrator) | 36a5c90c2 → a63c912b7 | `bun run check:security -- --base ee56c6dbd --head HEAD` | FAIL, then PASS | First run: `EVIDENCE Evidence is missing Re-review:` (the be worker wrote "Re-review after" without the colon). The orchestrator restored the line (`a14b78216`) and recorded the scan in both evidence files (`a63c912b7`). Rerun twice: `security-quality: PASS (80 changed files, 2 security scope(s))` |
| verify | O7 baseline frontend | claude:fable (orchestrator) | a63c912b7 | `bun run --cwd apps/web check` (8192 heap), `test:logic`, `test:ui`, route tree, `verify-greps.ts` | 0 | check 0 error, 2 warn in untouched files; logic 3020 pass (372 files); UI 2137 pass (239 files); route tree tracked and unchanged; greps no hit (1614 added lines). Build skipped: no route, config, or dependency change. `bun audit` skipped: no dependency change |
| review-CODE branch | 1 | codex:gpt-6-luna (high) | a63c912b7 | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-20-arrival-sj-document-code-branch-r1.md` |
| launch | branch fix r1 | claude:sonnet | a63c912b7 → de4511f09 | dispatch `ctx_383ecc9bfe0f`; `src/test/qc/attachment/` 30 pass; `incoming.routes.test.ts` 16 pass; `typecheck:heap` 0; `check:conventions` 0 error | 0 | F1 fixed in `de4511f09`. F2 (docs) fixed by the orchestrator in the next commit |
| review-CODE branch | 2 | codex:gpt-6-luna (high) | a6dee621c | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-code-branch-r2.md`. Orchestrator rerun on `a6dee621c`: `src/test/qc/attachment/` 30 pass; `check:security` PASS (82 changed files, 2 scopes) |
| qa | T20–T22 | claude:fable (QA row, solo) | a6dee621c → this commit | `docs/qa/README.md` checklist | PENDING (user black box sign-off) | `docs/qa/2026-11-20-arrival-sj-document.md`: 19 BB rows (automated evidence, user run pending), 14 WB rows PASS, findings Q1–Q4 low |
| self-review QA | – | claude:fable | – | `docs/qa/README.md` → Findings and result | pass | Every AC1–AC15 has a BB row; every BR1–BR9 has a WB row with a named test; every finding has a status |
| verify | branch-finish §1–§2 | claude:fable (orchestrator) | 23658c7b4 | `check-protected-branch.ts`; `check-commit-msg.ts --range origin/main..HEAD`; `check:bun`; `check-parity.ts --strict`; `lessons.ts check`; `postman:validate`; `bun run --cwd apps/api typecheck:heap`; `check:security` | 0 | Branch name ok; 48 subjects ok (one warning: T14 subject 77 chars); Bun 1.3.14; parity 0 error; lessons ok (14 active); Postman valid; tsc 0; security PASS (84 changed files, 2 scopes). Reused O7 baseline (rows above) for the full suites. Not rerun after the code fix `de4511f09`: the full API suite (rerun: `src/test/qc/attachment/` 30 pass, `incoming.routes.test.ts` 16 pass, tsc, conventions). Readiness: Implementation complete — the full API suite has one load-dependent timeout (QA finding Q1) and the user black box sign-off is pending |
| merge | main → branch | claude:fable (orchestrator); claude:sonnet (test cleanup of the removed create path) | c95a0b261 → 3cf64b4b0 | `git merge --no-ff origin/main`; 19 conflicted files | committed | `main` side on the create path; attachment layer kept; migration renamed (L138); lessons renumbered (L118). API and web type checks 0 errors; `packages/shared` gate 1669 pass; `src/test/qc/incoming` + `src/test/purchase/tracking` 264 pass; 21 fail in `src/test/qc/attachment` and `reset-database.test.ts` (fixtures of the old create; T26). Contract databases recreated and migrated |
| docs | rework delta | claude:fable | 3cf64b4b0 → this commit | module docs and plan delta | – | README Session 2026-11-22; BR1, BR2, BR5, BR8; AC1–AC5, AC7, AC14–AC17; T25–T37 |
| task | T25 contract | claude:sonnet (orca `ctx_23fec73947cb`) | 985a87c58 → a40325ecb | `bun run --cwd packages/shared gate`; API and web `typecheck:heap` | 0 | RED first: `tracking.schema.test.ts` part names. Orchestrator rerun of the shared gate: 1669 pass |
| review-DESIGN+PLAN (rework) | 1 | codex:gpt-6-luna (high) | 985a87c58 | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-20-arrival-sj-document-rework-r1.md`; F1 and F2 accepted and fixed in this commit (L233, L234) |
| review-DESIGN+PLAN (rework) | 2 | codex:gpt-6-luna (high) | 226114141 | `codex exec -s read-only` | REVISE, 2 medium | `docs/reviews/2026-11-20-arrival-sj-document-rework-r2.md`; F1 (replay before the arrived check) and F2 (failed cleanup) accepted and fixed in this commit; the running T26 worker got the change by message (`no lesson`: L232 and L233 state the rules) |
| review-DESIGN+PLAN (rework) | 3 | codex:gpt-6-luna (high) | 9e953ae5a | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-rework-r3.md` |
| task | T30, T31, T32 security row | claude:sonnet (orca `ctx_07e315af5537`) | 226114141 → b7811cd61 (fe track: d6c57b905, 175c4d75c, b7811cd61) | web gate; `test:ui src/test/purchase/tracking`; `test:ui src/test/qc`; `verify-greps.ts --include-ui`; `check:parity` | 0 | Worker report: 3444 logic tests, 216 + 70 UI tests, security 0 findings and 2 notes. Orchestrator rerun: `test:ui src/test/purchase/tracking` 216 pass; test content of the dialog checked (AC1–AC3, AC5, AC7, AC15, BR9 limits, server error mapping) |
| review-CODE fe (rework) | 1 | codex:gpt-6-luna (high) | b7811cd61 | `codex exec -s read-only` | REVISE, 1 medium rejected with evidence; 0 code findings | `docs/reviews/2026-11-20-arrival-sj-document-rework-code-fe-r1.md` (`no lesson`: the evidence commit holds only the evidence file) |
| task | T26 | claude:sonnet (orca `ctx_6d1d284f4e3f`) | 226114141 → 0cceeeda3 (be track) | `typecheck:heap`; `test src/test/purchase/tracking`; `test src/test/qc` | checkpoint | Worker report: `tracking.arrival-files.test.ts` RED 13 fail → GREEN 16 pass; `src/test/qc` 206 pass (the 21 red tests are green); `src/test/purchase/tracking` 181 pass, 8 fail (JSON route tests, owned by T27: the controller passes no files yet). Order of work follows review r2 |
| task | T27, T28 security row | claude:sonnet (orca `ctx_8bc0db829f23`; first start `ctx_7c66ec01dc61` lost: stale pyenv lock, removed, retried) | 0cceeeda3 → 4afc394de (be track: 57d327022, 4afc394de) | `typecheck:heap`; API gate; `test src/test/purchase/tracking`; `test src/test/qc` | checkpoint | Worker report: tracking 197 pass, qc 206 pass, gate 0 error. Security: RW-SF1 to RW-SF3, RW-N1 to RW-N3 |
| security dispositions | be (rework) | claude:fable (orchestrator); fix by claude:sonnet (orca `ctx_7b58012cdcc6`) | 4afc394de → 31f07219f (3b2d181c4, 31f07219f) | same four commands | 0 | RW-SF1 fixed (16 KiB payload cap, 422); RW-N2 tested (broken multipart 500 → 400); RW-SF2 and RW-SF3 accepted as low risks, as SF3 of 2026-11-20; RW-N1 checked by the orchestrator against the web dialog test (unprefixed paths). Evidence `Status: PASS`. Orchestrator rerun: `test src/test/purchase/tracking` 199 pass (`no lesson`: findings of the gate itself) |
| review-CODE be (rework) | 1 | codex:gpt-6-luna (high) | 31f07219f | `codex exec -s read-only` | REVISE, 1 medium | `docs/reviews/2026-11-20-arrival-sj-document-rework-code-be-r1.md`; F1 accepted (AC16 test), fix dispatch `ctx_fd89b1a6a7b4` (L235) |
| fix | CODE be r1 F1 | claude:sonnet (orca `ctx_fd89b1a6a7b4`) | 31f07219f → cbeee856c | `typecheck:heap`; `test src/test/purchase/tracking`; `test src/test/qc/incoming` | 0 | AC16 test (refusal without a file, owner of the new file, first file untouched); tracking 200 pass, qc/incoming 91 pass. No RED run: the behavior was already correct |
| review-CODE be (rework) | 2 | codex:gpt-6-luna (high) | cbeee856c | `codex exec -s read-only` | APPROVED, 0 open | `docs/reviews/2026-11-20-arrival-sj-document-rework-code-be-r2.md` |
| merge | be and fe tracks → branch | claude:fable (orchestrator) | dbc32ec73 → 56305359a | `git merge --no-ff` twice | 0 | no conflict |
| merge | main `88e79861f` (PR #398) → branch | claude:fable (orchestrator) | 56305359a → 5be74b173 | `git merge --no-ff origin/main`; 2 conflicted files | committed | `docs/lessons/README.md`: branch lessons moved to L223–L235 (L118). `tracking-arrival-dialog.test.tsx`: both tests kept; the #397 test of `main` chooses a Surat Jalan file (BR1). `tracking.arrival.test.ts`: the two #397 service calls of `main` pass the file helper. API and web type checks 0 errors; `test src/test/purchase src/test/qc reset-database` 1310 pass (one run without `--timeout 60000` failed the 30 s lock test of `main`; green through the package script); web UI 886 pass, logic 1111 pass (purchase, qc); shared gate 1729 pass (`no lesson`: L118 and L151 state the rules) |
| task | T34 records | claude:fable (orchestrator) | 5be74b173 → 8930bd418 and this commit | `postman:validate` | 0 | Module docs `implemented`; receipt-flow `api.md` and `ui.md` link lines; PRD row; Postman: arrival request as multipart, `POST /qc/incoming` request as on `main` |
| review-CODE branch (rework) | 1 | codex:gpt-6-luna (high) | ce5e26265 | `codex exec -s read-only` | APPROVED, 1 low | `docs/reviews/2026-11-20-arrival-sj-document-rework-code-branch-r1.md`; F1 (api.md status cells) fixed in this commit (`no lesson`) |
| verify | O7 baseline | claude:fable (orchestrator) | ce5e26265 | `check:bun`; API gate; shared gate; `apps/api test`; `test:migration`; `check-parity.ts --strict`; web gate; `test:ui`; `verify-greps.ts --include-ui`; `check:security`; `postman:validate`; `check-commit-msg.ts` | not green | Green: Bun pin, shared 1729, parity, web gate (3517 logic), UI 2444, greps, `security-quality: PASS (109 changed files, 2 security scope(s))`, Postman, commit subjects. API gate: arch N1 and AC28 timed out under load; rerun alone 33 pass (L069). API suite 6867 pass, 2 fail: the 50,000-row discontinue test (its `COUNT(*)` ran 21 min; cancelled with `pg_cancel_backend` on the contract test database) and one SSO delivery deadline test (passes alone, 114 pass). `test:migration` 309 pass, 2 fail, also alone: `purchase-receipt-flow.test.ts` → `cannot ALTER TABLE "qc_incomings" because it has pending trigger events` (the deferred trigger of this branch; T38, L236) |
| task | T38, T39 | claude:sonnet (orca `ctx_d8140a3d4c0c`) | bd5067aab → a5bd73cbc (278e32a26, a5bd73cbc) | `test:migration`; shared gate; API and web type checks; `test:ui src/test/purchase/tracking`; `test:logic src/test/qc/incoming`; two `rg` checks | 0 | WHEN clauses on the constraint triggers (split: incoming insert, incoming update, attachment); constants renamed to `QC_ARRIVAL_MAX_*`; `arrival-files.tsx`. The worker applied the SQL with `psql` (against L214); the orchestrator dropped both contract databases, ran `prisma migrate deploy`, and reran `test:migration`: 319 pass, 0 fail (`no lesson`: L214 states the rule) |
| task | T41, T42 | claude:sonnet (orca `ctx_aa3cf8fdb1b9`) | bd5067aab → 68772a1bd (be track: 03cd6453a, 68772a1bd) | `check:conventions`; `test src/test/forecast/settings`; `test src/test/forecast/discontinue`; `typecheck:heap` | 0 | T41: P2002 mapped with one retry; 0 error, 0 warn. T42: the 21-minute hang was not reproduced (old count 0.2–2 s on 50,001 rows); the seed took 47–110 s of the 180 s limit; seed by `generate_series`, count as one tagged-template UNION; S18 test 53 s, 82 pass. Root cause of the hang unproven. Orchestrator check: cap, assertions, and limit of the test unchanged |
| task | T40 | claude:sonnet (orca `ctx_a3f3408e2fb4`) | a5bd73cbc → 377c77f86 (939a4e1ba, 55df9a23d, 377c77f86) | `typecheck:heap`; `check:conventions`; `check:arch`; `test src/test/purchase/tracking`; `test src/test/qc` | 0 | RW-SF2: access check before `parseBody`. RW-SF3: Redis `SET NX PX` lock (90 s), compare-and-delete in `finally`, loser polls the replay up to 10 s, then 409 `ARRIVAL_IN_PROGRESS`; fail-open on a Redis outage. Tracking 210 pass, qc 206 pass; arch AC28 timed out once and passes alone |
| merge | be track (T41, T42) → branch | claude:fable (orchestrator) | 377c77f86 → this commit | `git merge --no-ff` | 0 | no conflict; `api.md` gets `ARRIVAL_IN_PROGRESS` and the new order of work |
| review-CODE branch (rework) | 2 | codex:gpt-6-luna (high) | 5e8ad34d5 | `codex exec -s read-only` | APPROVED, 1 low | `docs/reviews/2026-11-20-arrival-sj-document-rework-code-branch-r2.md`; F1 (order of work in `api.md`) fixed in this commit, docs only |
| verify | final | claude:fable (orchestrator) | b8e081b15 | `check:bun`; API gate; shared gate; `apps/api test`; `test:migration`; `check-parity.ts --strict`; API build; web gate; `test:ui`; `verify-greps.ts --include-ui`; `check:security`; `postman:validate`; `check-commit-msg.ts`; `check-protected-branch.ts`; `lessons.ts check` | green but 3 load timeouts | Conventions 0 error, 0 warn; arch 33; `test:migration` 319; web logic 3517; UI 2444; `security-quality: PASS (119 changed files, 2 security scope(s))`; 86 subjects ok. `apps/api test`: 6879 pass, 3 fail on time limits under host load average 28 (`forecast-group.service.test.ts`, `revocation-call-sites.test.ts`, `satellite-permission.arch.test.ts`; none in this change). Each file passes alone on the same commit: 18, 7, 10 pass (L069, `no lesson`). The 50,000-row test passed in the full run (T42) |
| task | T35 QA report (rework) | claude:fable (orchestrator) | b8e081b15 → this commit | – | written | `docs/qa/2026-11-20-arrival-sj-document.md`: BB1–BB7 and BB10–BB22 for `Tandai Tiba`, WB1–WB15, findings Q1–Q7; `Result: PENDING (user black box sign-off)` |
| self-review QA (rework) | T36 | claude:fable | this commit | `docs/qa/README.md` → Findings and result | pass | Every live AC (AC1–AC7, AC10–AC17) has a BB row; every BR1–BR9 has a WB row with a named test; every finding has a status |
| hand-off | T37 end stop | user | this commit | `Black box OK? ya / revisi`; `push + PR / revisi / tutup` | `ya`, `push + PR` | QA report `Result: PASS`, sign-off Mikael 2026-11-22. Readiness stays `Implementation complete` until CI: the full API run had 3 load timeouts (row `verify final`). Draft PR on the user's go-ahead |

Lessons: L223, L224, L225, L226 (DESIGN review); L227, L228 (PLAN review); L229, L230, L231 (CODE fe); L232 (CODE branch); L233, L234 (rework DESIGN+PLAN review); L235 (rework CODE be); L236 (O7 baseline, T38). Rows without a lesson: CODE be r1 F1 (`no lesson`: T02 states the rule); CODE fe r3, be r2, branch r2 (no finding); the launch failures `agent_not_in_foreground` and `agent_readiness: timeout` (`no lesson`: machine state, a stale pyenv lock and host load, not a repo rule); the worker spec breaches (`git checkout`, a pipe, `sed -i`) are covered by L110. `lessons.ts check` ✅. Fold due: 39 active lessons (threshold 15); the fold runs on its own branch.
