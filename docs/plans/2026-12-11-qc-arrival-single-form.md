# Plan: qc-arrival-single-form

Date: 2026-12-11 · Branch: `feature/qc-arrival-single-form` (flow §2.0) · Tier: Full
Modules: [purchase/shipment-arrival](../modules/purchase/shipment-arrival/README.md) (changes [tracking](../modules/purchase/tracking/README.md), [receipt-flow](../modules/purchase/receipt-flow/README.md), [qc/arrival-document](../modules/qc/arrival-document/README.md))

Staging note (back-merge 2026-12-11): lesson IDs in this file use the `staging` numbers; `main` L524–L526 are `staging` L545–L547.

## Change brief

- The PO Tracking shipment sheet holds the items, quantities, documents (SJ or Packing List), SJ
  data, destination, and a note; the first save with a document creates the QC incoming
  ([README](../modules/purchase/shipment-arrival/README.md) BR1–BR4; [ui.md](../modules/purchase/shipment-arrival/ui.md) → Shipment sheet).
- `Tandai Tiba` is removed (BR9). Until `Terima Fisik`, a shipment edit syncs its incoming; after it,
  the posted fields lock (BR5, BR6). QC `PATCH` and `Batal` refuse a linked incoming (BR8, BR10, BR20).
- ATA = the `Terima Fisik` date for every shipment; a data migration moves old rows (BR15, BR16,
  [data.md](../modules/purchase/shipment-arrival/data.md) → Data migration).
- ETA, ATA, the delay alert, and "Dalam Perjalanan" on the PO Tracking and QC lists (BR17–BR19).
- One editable PO remark `Keterangan` with history (BR21–BR23, [api.md](../modules/purchase/shipment-arrival/api.md) → PO remark).
- Each quantity counts once in the shippable quantity (BR13). Lock order: [flow.md](../modules/purchase/shipment-arrival/flow.md) → Lock order.
- Non-goals: QC Berita Acara with Purchasing approval (separate PRD row), shipment cancel or delete,
  forecast and PO Open rules, OCR.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder
holds every position (mikaeladityan); each worker runs only the tasks of the position its spec names.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan | T1–T3 | Ready stop passed (5f2d083a8); SA self-review in the ledger | ARC (mikaeladityan) |
| ARC | mikaeladityan | T4–T6, T20–T22 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green and type errors only in the N2 callers. Records: module docs `implemented`, PRD row `qa`, Postman; contract cleanup T20 | BE, FE (mikaeladityan); after T22: QA (mikaeladityan) |
| BE | mikaeladityan | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged | ARC (mikaeladityan) for records |
| FE | mikaeladityan | T14–T19 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track merged | ARC (mikaeladityan) for records |
| QA | mikaeladityan | T23–T26 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2, in the QA holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/shipment-arrival/README.md`, `ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-11 (5f2d083a8); DESIGN review APPROVED (5b4284cd8) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, rejecting rules have a negative AC, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready`; next ARC (mikaeladityan). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_shipment_arrival/migration.sql`, `apps/api/src/test/migration/shipment-arrival.migration.test.ts`, `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `incoming.schema.test.ts` | `backend-database`, `backend-endpoint`, `file-upload` | D01, D11, D12, H01, H06, S06, S13 | One contract-lock commit (L111), see N1, N2. Two phases (`orchestrator` O4): schema edit → `migrate dev --create-only` (or `migrate diff`, L085) by the main session → data SQL hand-written in the same file (data.md steps 1–4) → SQL reviewed (no unintended `DROP`). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (the new migration test fails first: received shipment gets `arrived_on = received_on`, awaiting and cancelled get NULL, `received_on < shipped_on` raises, AC22). Then `cd packages/shared && bun test src/purchase/tracking src/qc/incoming` (fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (errors only in N2 callers, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `plan-checks.md` greps, every endpoint in api.md has a consumer in ui.md | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, next BE and FE (mikaeladityan). ARC stops until T13 and T19 | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts`, `incoming-arrival-files.shared.ts`, `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (`loadOpenShippedByItem` only), `apps/api/src/test/qc/incoming/incoming.shipment-sync.test.ts`, `apps/api/src/test/purchase/tracking/tracking.shippable.test.ts` | `backend-database`, `backend-testing`, `file-upload` | D12, D13, D14, S10 | New sync of a shipment incoming (create, replace items, `sj_qty`, `allocated_qty`, destinations, SJ fields, `version` +1) under the N3 lock order; shippable quantity excludes shipments with an `AWAITING_RECEIPT` incoming (BR13, AC8). `bun run --cwd apps/api test src/test/qc/incoming/incoming.shipment-sync.test.ts src/test/purchase/tracking/tracking.shippable.test.ts` (fails first); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.{route,controller,service,shared}.ts`, `apps/api/src/test/purchase/tracking/tracking.shipment-documents.test.ts`, `tracking.write.test.ts`, `tracking.routes.test.ts`, `tracking.routes.limits.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `file-upload` | A01, S01, S02, S05, S06, S11, S13, S22, D13, D14 | Multipart shipment create and edit (api.md → Shipment create and edit): BR1–BR6, BR12, key check before file read (X1), replay with file hashes (X2), lock order N3, `logActivity`. Tests first: AC1–AC7, AC9–AC11, AC15–AC17, AC27 (parallel saves), 401 and 403, 413 body limit, replay. `bun run --cwd apps/api test src/test/purchase/tracking/` (new cases fail first); `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.{service,controller}.ts`, `internal/incoming-arrival.shared.ts` (receive ATA write; remove `reopenArrivalShipment`), `internal/incoming-receive.shared.ts`, `apps/api/src/test/qc/incoming/incoming.shipment-guard.test.ts`, `incoming.direct-receive.test.ts`, `incoming.arrival.test.ts` | `backend-endpoint`, `backend-testing` | D13, S13, H06 | QC `PATCH` and cancel refuse a linked incoming (BR8, BR10, BR20; AC12, AC14, AC26); receive locks the shipment (N3), refuses `received_on < shipped_on` (BR15, AC20), sets `arrived_on` (BR16, AC21); list row `shipment.eta_date`, `shipment.overdue_days` (BR19, AC24). `bun run --cwd apps/api test src/test/qc/incoming/` (new cases fail first); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.{route,controller,service,shared}.ts`, `apps/api/src/test/purchase/tracking/tracking.remark.test.ts`, `tracking.read.test.ts`, `tracking.read.snapshot.test.ts`, `tracking.quantities.test.ts`, `apps/api/src/test/setup.ts` (remark table in the reset order, data.md → Test and script deletes) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S13, D12 | `PATCH /:poSlug/remark` (BR21, BR22; AC28–AC33, 401, 403, stale version); list `eta_date`, `ata_date`, `remark` (BR17, BR18; AC23, AC25); detail `remark`; shipment DTO `note`, `sj_number`, `sj_date`, `destination`, `documents`, `is_received`; open = no ATA (AC21). `bun run --cwd apps/api test src/test/purchase/tracking/` (new cases fail first); `bun run --cwd apps/api typecheck` | T8 |
| T11 | be | BE | tests | `apps/api/src/modules/application/purchase/tracking/tracking.{route,controller,service}.ts` (remove the arrival route and service, BR9), the N4 test and fixture files | `backend-testing`, `backend-endpoint` | T01, H06 | Arrival route answers 404 (AC13). Every N4 fixture builds incomings through the shipment save; every rule the removed arrival tests proved is named in a new test (L234, N4). `bun run --cwd apps/api test src/test/purchase/ src/test/qc/ src/test/forecast/rm/`; `bun run --cwd apps/api typecheck`; `rg -n -e "/arrival" -e "runArriveShipment" -e "reopenArrivalShipment" apps/api/src` prints nothing | T9, T10 |
| T12 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; `docs/reviews/2026-12-11-qc-arrival-single-form-be-security.md`; ledger row `self-review BE`. No full gate here | T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/qc-arrival-single-form-be` settled; CODE track review `APPROVED`; merged by the orchestrator (O7); next ARC (mikaeladityan). BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts`, `tracking.queries.ts`, `use.tracking.ts`, `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `use.tracking.test.tsx`, `tracking.queries.test.ts` | `frontend-api-client`, `frontend-testing`, `file-upload` | FA02, FT02, FS10 | Multipart shipment save (payload + `sj_files` + `packing_list_files`, one idempotency key per sheet open, same files on resend); `useFormTrackingRemark` (`PATCH /remark`); arrival service and hook removed. `bun run --cwd apps/web test:logic src/test/purchase/tracking` (fails first); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | form | `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `components/tracking-shipment-sheet.tsx`, `components/tracking-shipment-form-body.tsx` (split into `tracking-shipment-documents.tsx` when over 400 lines), `components/tracking-shipment-card.tsx`, `components/tracking-shipments-section.tsx`; remove `tracking-arrival-sheet.tsx`, `tracking-arrival-form.schema.ts`; `apps/web/src/test/purchase/tracking/tracking-form.test.ts`, `tracking-shipment-sheet.test.tsx`, `tracking-shipment-documents.test.tsx`; remove the N4 web arrival tests | `frontend-forms`, `frontend-ui`, `frontend-testing`, `file-upload` | FF01, FS10, DS-F04, DS-N01, DS-M07 | ui.md → Shipment sheet and object page cards: documents group, note rule, locked state, no `Tandai Tiba`; AC2, AC3, AC5 (no upload control without `qc:incoming:create`), AC7, AC8 ("Sisa dapat dikirim" 40), AC9, AC11, AC13, AC15, AC16, AC19, AC21 (card step Tiba with ATA) as UI tests of the rendered value; uncertain save keeps files. `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts`; `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first); `bun run --cwd apps/web typecheck` | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-list.tsx`, `components/tracking-detail.tsx`, new `components/tracking-remark-section.tsx`, `components/tracking-remark-dialog.tsx`, `tracking-remark-form.schema.ts`; `apps/web/src/test/purchase/tracking/tracking-list.test.tsx`, `tracking-detail.test.tsx`, `tracking-remark.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | DS-G02, DS-N04, DS-B01, FA03 | List columns ETA, ATA, Keterangan with `Popover` (AC21 list ATA, AC23, AC25, AC34); section and dialog Keterangan (AC28–AC33; hidden without write, read-only on cancelled). `bun run --cwd apps/web test:ui src/test/purchase/tracking` (fails first); `bun run --cwd apps/web typecheck` | T15 |
| T17 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx`, `components/incoming-detail.tsx`, `components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/use.incoming.ts` (cancel gate), `apps/web/src/test/qc/incoming/incoming-list-table.test.tsx`, `incoming-detail.test.tsx`, `incoming-receive-dialog.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-M01, FF03 | "Dalam Perjalanan" + ETA + delay pill (AC24); no `Batal` and the hint on a linked incoming (AC14); Terima Fisik lists all documents and maps the `received_on` field error (AC18–AC20). `bun run --cwd apps/web test:ui src/test/qc/incoming` (fails first); `bun run --cwd apps/web typecheck` | T14 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; each ui.md `Elements` row and permission matrix line checked against its component (L230); `bun run check:parity`; `docs/reviews/2026-12-11-qc-arrival-single-form-fe-security.md`; ledger row `self-review FE` | T16, T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/qc-arrival-single-form-fe` settled; CODE track review `APPROVED`; merged (O7); next ARC (mikaeladityan). FE stops | T18 |
| T20 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts` | `backend-endpoint` | H06 | Remove `RequestPurchaseTrackingArrivalSchema` and the shipment `reason` field after both tracks merged (L246). `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green | T13, T19 |
| T21 | docs | ARC | docs | `docs/modules/purchase/shipment-arrival/`, `docs/modules/purchase/tracking/README.md` (BR10 replaced), `docs/modules/purchase/receipt-flow/README.md` (BR2, BR13 replaced), `docs/modules/qc/arrival-document/README.md` (BR1, BR2, BR12 moved), `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented`; replaced rules point here; PRD row `qa`, `Next: QA`; Postman: shipment requests multipart, arrival removed, remark added; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (mikaeladityan). ARC stops | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-12-11-qc-arrival-single-form.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC of the QA scope (README), with negative and permission cases; live browser QA; every row PASS | T22 |
| T24 | qa | QA | white box | same → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR23 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T23, T24 |
| T26 | qa | QA | hand-off | same → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` and the end stop. QA stops | T25 |

Notes:
- N1 (T4 schema): `purchase_tracking_shipments.note VARCHAR(500)` with CHECK not blank; table
  `purchase_tracking_po_remarks` (data.md → Changes); the data steps of data.md → Data migration
  in the same migration, after the DDL. Rehearse the migration on a production clone before
  the deploy (Rollout note in the PR; the user owns the deploy).
- N2 (T4 contract, additive for `apps/api`, L212): the shipment create and update payload schemas
  add `note?`, `sj_number?`, `sj_date?`, `destination_warehouse_slug?`, `items[].destination_warehouse_slug?`
  and keep `reason?` until T20. New `RequestPurchaseTrackingRemarkSchema` and
  `ResponsePurchaseTrackingRemarkDTO`. Response additions are optional: shipment `note`,
  `sj_number`, `sj_date`, `destination`, `items[].destination`, `documents`, `is_received`,
  `qc_incoming.incoming_number`, `incoming_created`; list row `eta_date`, `ata_date`, `remark`;
  detail `remark`; QC list `shipment.eta_date`, `shipment.overdue_days`. Expected type errors after
  the lock: none (all additions optional). `be` tasks make the fields present.
- N3 (T7–T10 lock order): `flow.md` → Lock order. Present code: receive locks PO → incoming
  (`incoming.service.ts:959-961`), cancel PO → shipment → incoming (`:872-876`), patch PO → incoming
  (`:808-810`). T9 adds the shipment lock to receive and patch.
- N4 (T11, T15 test moves, L234): API files that call the arrival route or service:
  `apps/api/src/test/purchase/tracking/{tracking.arrival, tracking.arrival-files, tracking.routes,
  tracking.routes.limits, tracking.quantities, tracking.shippable}.test.ts`,
  `apps/api/src/test/forecast/rm/rm-open-po.received.test.ts`,
  `apps/api/src/test/qc/incoming/{incoming.arrival, incoming.coverage, incoming.count-over-receipt-rows,
  incoming.count-correction.coverage, incoming.direct-destination, incoming.direct-receive,
  incoming.reject-followup}.test.ts`; fixtures `apps/api/src/test/qc/incoming/{incoming.fixture,
  incoming.direct.fixture, incoming.coverage.fixture, incoming.sampling-plan.fixture}.ts`,
  `apps/api/src/test/purchase/po/reject-followup.fixture.ts`. Rules the arrival tests prove and their
  new home: file count, size, type, and part name (→ `tracking.shipment-documents.test.ts`); keys
  and PO category grant before file read (→ same); replay with file hashes (→ same); room cap
  (→ `tracking.shipment-documents.test.ts`, `tracking.shippable.test.ts`); destination rules
  arrival-document BR12, BR13 (→ `incoming.direct-destination.test.ts` through the shipment save).
  Web files removed in T15: `apps/web/src/test/purchase/tracking/{tracking.arrival.service.test.ts,
  tracking-arrival-form.test.ts, use.tracking-arrival.test.tsx, tracking-arrival-sheet.test.tsx,
  tracking-shipments-arrival.test.tsx}`; their rules (file area, `Jenis`, destination select,
  uncertain save) move to `tracking-shipment-documents.test.tsx` and `tracking-shipment-sheet.test.tsx`.
- N5 (T8, T10 file ownership): T8 and T10 both edit `tracking.{route,controller,service,shared}.ts`
  in the `be` track; T10 starts after T8 commits. T7 edits only `loadOpenShippedByItem` in
  `tracking.service.ts`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (`claude:sonnet`) | `Fix-PO-QC-Incoming-flow` / `feature/qc-arrival-single-form` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/shipment-arrival.migration.test.ts`, `packages/shared/src/purchase/tracking/`, `packages/shared/src/qc/incoming/` (ARC keeps these after the lock; T20) | `apps/web/`, `apps/api/src/modules/` |
| be | BE holder (`claude:sonnet`) | `Fix-PO-QC-Incoming-flow-be` / `feature/qc-arrival-single-form-be` | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/test/purchase/`, `apps/api/src/test/qc/incoming/`, `apps/api/src/test/qc/attachment/` (added 2026-12-11: its seed cancels an arrival incoming, T11 checkpoint), `apps/api/src/test/forecast/rm/rm-open-po.received.test.ts`, `apps/api/src/test/setup.ts` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE holder (`claude:sonnet`) | `Fix-PO-QC-Incoming-flow-fe` / `feature/qc-arrival-single-form-fe` | `apps/web/src/features/purchase/tracking/`, `apps/web/src/features/qc/incoming/`, `apps/web/src/test/purchase/tracking/`, `apps/web/src/test/qc/incoming/` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator) | `feature/qc-arrival-single-form`, after the tracks merge | `docs/modules/`, `docs/prd/README.md`, Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA holder | `feature/qc-arrival-single-form`, after the records commit | `docs/qa/2026-12-11-qc-arrival-single-form.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-11, A1–A5 included)
- Transport: `orca` (Orca chat, `orca-provider-exec`); reviewers as Orca workers in a detached review worktree (L274)
- Orchestrator: `claude:opus` (this Orca chat)
- Doc author: `claude:opus` (orchestrator; SA and ARC)
- Doc reviewer: `codex:gpt-6-luna`, effort `high`
- Main executor (contract): `claude:sonnet` (ARC)
- Parallel executors: `be = claude:sonnet (BE); fe = claude:sonnet (FE)` (user first chose haiku, then sonnet after the Model fit warning)
- Code reviewer: `codex:gpt-6-luna`, effort `medium`; fallback `agy:gemini-4-neon-high` (probe in O3)
- Review cap: 5 per stage
- Finish: push + draft PR + CI check
- GitHub tracking: `yes`
- Team mode: `team` (from `docs/team.md` at `origin/main`)
- Positions: `SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan`
- QA report: `docs/qa/2026-12-11-qc-arrival-single-form.md` (README → QA scope: black box AC1–AC3, AC7, AC8, AC11, AC13–AC16, AC18, AC19, AC21, AC23–AC25, AC28, AC29, AC34; white box BR1–BR23)
- Contract SHA: `392e64820`, follow-up `bf95f632b` (optional `qc_incoming.version`; merged into the tracks before T10 and the FE fix) (amended from 69b24b57d to add the `REMARK` change target; expected type errors only in `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts:398` (T7 fixes) and `apps/web/src/features/purchase/tracking/tracking-change.ts:9` (T14 fixes), L115)
- Fork SHA (track worktrees start here): `392e64820`
- Base commit: `acc7bc61d` (origin/main at branch creation)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): job Redis `127.0.0.1:6383` (no persistence; indexes 0–3 empty at O3)

  | Owner | Worktree | Dev DB | Test DB | Redis 6383 index (dev / test) | Command scope |
  |---|---|---|---|---|---|
  | contract (ARC, sonnet) | `Fix-PO-QC-Incoming-flow` | `flamboyan_qcasf_contract` | `flamboyan_qcasf_contract_test` | 0 / 1 | migration, `test:migration`, `packages/shared` tests |
  | be (BE, sonnet) | `Fix-PO-QC-Incoming-flow-be` | `flamboyan_qcasf_be` | `flamboyan_qcasf_be_test` | 2 / 3 | scoped `bun run --cwd apps/api test <path>` |
  | fe (FE, sonnet) | `Fix-PO-QC-Incoming-flow-fe` | – | – | – | Vitest only |
  | orchestrator O7 baseline, QA | `Fix-PO-QC-Incoming-flow` | reuses the contract slot after the tracks settle | – | 0 / 1 | full gate (parallel suite on 6380) |

## GitHub

- Milestone: #76
- Issues: contract #883, be #884, fe #885, docs #886, qa #887
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| roster | – | claude:opus | acc7bc61d | O0: transport orca; claude 2.1.332, codex 0.172.0, agy 1.5.27, opencode 2.4.2 | 0 | /tmp/qc-arrival-single-form/HANDOFF.md |
| self-review SA | T2 | claude:opus | 5f2d083a8 | discovery checklist (`coverage.md` §4) | 0 | BR1–BR23 each with AC; negative AC for every rejecting rule; C1–C13 Clear; A1–A5 recorded |
| design | T1 | claude:opus | 5f2d083a8 → e82b6c675 | feature-design | 0 | README, ui, api, data, flow |
| review DESIGN r1 | – | codex:gpt-6-luna high | e82b6c675 | Orca dispatch ctx_8ca0c076660b | 0 | REVISE: F1 high lock order, F2 medium callers; both accepted, fixed b49826451, 572fb8a4b |
| review DESIGN r2 | – | codex:gpt-6-luna high | 572fb8a4b | Orca dispatch ctx_7ff7f77f239f | 0 | REVISE: F1 high QC patch/cancel lock order; accepted, fixed 5b4284cd8 |
| review DESIGN r3 | – | codex:gpt-6-luna high | 5b4284cd8 | Orca dispatch ctx_ffb4d14f7c64 | 0 | APPROVED; `docs/reviews/2026-12-11-qc-arrival-single-form-design-r1.md` |
| self-review ARC | T5 | claude:opus | eb65bcfb2 | plan checklist + `plan-checks.md` greps (callers of the arrival route, service, `reopenArrivalShipment`; PO deletes for the Restrict FK; test globs of `test:ui` and `test:logic`; file existence; rule IDs) | 0 | every task has Owner, REQUIRED SKILL, Rules, Verification; each AC of the README maps to a task Verification; no path in two tracks (T8/T10 same track, N5); every api.md endpoint has a ui.md consumer |
| review PLAN r1 | – | codex:gpt-6-luna high | e456b398d | Orca dispatch ctx_d53fed68c038 | 0 | REVISE: F1 medium AC21 has no UI test; accepted: AC21 added to T15 and T16, AC5, AC7, AC8 UI tests added to T15 |
| review PLAN r2 | – | codex:gpt-6-luna high | 959ef57aa | Orca dispatch ctx_2ad39d54ced3 | 0 | APPROVED; `docs/reviews/2026-12-11-qc-arrival-single-form-plan-r1.md` |
| start bundle | – | user | aa3c94837 | design + plan + A1–A5 approved; mode 1 | 0 | user answer 2026-12-11; GitHub milestone #76, issues #883–#887 |
| O3 readiness | – | claude:opus | a04013726 | createdb ×4; redis 6383; migrate deploy contract dev and test | 0 | smoke tests reused: claude sonnet orca worker pass 2026-12-10, codex gpt-6-luna orca reviewer worked in this run (DESIGN r1–r3, PLAN r1–r2), agy gemini-4-neon-high orca reviewer pass 2026-12-05 (`docs/testing/agent-transport-probes.md`); the fallback is probed again only if used |
| T4 phase A | T4 | claude:sonnet | f039c8f1a → (uncommitted) | Orca ctx_c641b9b95f4e: schema edit; `prisma validate` | 0 | schema.prisma +19; `format --check` exit 1 only on pre-existing lines |
| T4 migrate diff | T4 | claude:opus | f039c8f1a | `bunx prisma migrate diff --from-config-datasource --to-schema` (L085) | 0 | draft had 3 unintended `DROP INDEX`; phase B removed them |
| T4 phase B | T4 | claude:sonnet | f039c8f1a → 69b24b57d | Orca ctx_2f1a9c48465b: migrate deploy dev+test, generate, `test:migration` 537 pass, shared gate 2392 pass, `check:parity` 0 error, turbo typecheck 0 | 0 | migration test 10 cases (AC22, CHECKs, raise) RED → GREEN |
| T4 fix | T4 | claude:sonnet | 69b24b57d → 392e64820 | Orca ctx_5cfdfc87dcc0: `REMARK` target, amend; shared gate 2393 pass; turbo typecheck exit 2 with 2 listed caller errors | 0 | orchestrator rerun `bun test src/purchase/tracking` in packages/shared: 76 pass |
| T14 | T14 | claude:sonnet | 392e64820 → 681a5ac2d | Orca ctx_2867c2ce4028: test:logic tracking 354, web gate, test:ui tracking 306, typecheck, check:parity | 0 | RED 14 failing; service tests assert exact multipart keys and call list; orchestrator rerun web typecheck 0 |
| T7 | T7 | claude:sonnet | 392e64820 → 0ce36799b | Orca ctx_743a4f6e8fb2: sync+shippable 27 pass, regression 268 pass, api typecheck | 0 | RED twice; orchestrator rerun 27 pass; tests cover create, sync qty, version, room, rollback, parallel saves |
| launch | T8 | claude:sonnet | 0ce36799b | Orca ctx_8de858d8a2cf (be); T15 Orca ctx_fd6daac5b432 (fe) | – | running |
| T8 | T8 | claude:sonnet | 0ce36799b → 365060987 | Orca ctx_8de858d8a2cf: new tests 32, tracking 286, purchase+qc+forecast/rm 3280, API gate, typecheck | 0 | RED 28; orchestrator rerun tracking.write 59 pass. Accepted guesses: SJ data without a document → 422; destination without a document ignored (low, UI sends it only with documents); replay = HTTP 200 vs 201 (no `replayed` field) |
| T15 | T15 | claude:sonnet | 681a5ac2d → 0a508677b | Orca ctx_fd6daac5b432: test:logic 323, test:ui 310, web gate, parity | 0 | RED per group; orchestrator rerun documents test 23 pass. Gap: incoming version not in the shipment DTO → contract follow-up ctx_f58169e0c0ab. File-only save resends the destination (update schema needs one changed field) — accepted low |
| launch | T9, T16–T17 | claude:sonnet | 365060987, 0a508677b | Orca ctx_9ff5d1af5cc5 (be), ctx_89570ead1ae9 (fe) | – | running |
| contract follow-up | T4 | claude:sonnet | fefa2069b → bf95f632b | Orca ctx_f58169e0c0ab: shared gate 2394 pass; typecheck only the 2 known lock errors | 0 | optional `qc_incoming.version` on the shipment DTO (T15 gap); new contract SHA for the tracks: bf95f632b |
| T9 | T9 | claude:sonnet | 365060987 → 947a3c9e6 | Orca ctx_9ff5d1af5cc5: qc/incoming 339 pass, gate, typecheck | 0 | RED→GREEN; orchestrator rerun shipment-guard 7 pass; 4 red fixture-date tests in tracking.shipment-documents → T10; AC16 of tracking.arrival-files red by design → T11. Merge bf95f632b into be: ce9def529 |
| T16, T17 | T16, T17 | claude:sonnet | 0a508677b → 6aa7050e4, 02c65b8a1 | Orca ctx_89570ead1ae9: gate, typecheck, test:ui 349 files, parity | 0 | RED per group; AC20 break/restore; orchestrator rerun receive-dialog + remark 39 pass. Merge bf95f632b into fe |
| FE fix + T18 | T18 | claude:sonnet | merge → 719e1fd14, 7b819f55b | Orca ctx_f7fb88b82400: gate 4729, typecheck, parity; verify-greps 1 (F1) | 0 | delete uses DTO version; security evidence PASS with F1–F4 low; F1, F2 fix → continuation; F3, F4 doc amends by orchestrator |
| contract follow-up 2 | T4 | claude:sonnet | 3901061ad → f58a49a42 | Orca ctx_d2df972b158a: migrate deploy dev+test, test:migration 539, shared gate | 0 | T10 checkpoint: CHECK target_valid refused REMARK (design gap, L546); migration 20261211090100 widens it; RED 23514 → GREEN |
| FE fix 1 | T18 | claude:sonnet | 7b819f55b → 1cfb2f068, 3d8520bb0 | Orca ctx_55bb4b9272f8: gate 4729, test:ui tracking 343 + qc 302, verify-greps, parity | 0 | F1 Button in PopoverTrigger; F2 delete gate = create + category read (RED→GREEN); track settled |
| review CODE fe r1 | – | codex:gpt-6-luna medium | 3d8520bb0 | 3 slices: Orca ctx_9e0bf82ab2dd (A), ctx_e3f98766487b (B), ctx_6c15093189ee (C) | – | running |
| T10 | T10 | claude:sonnet | ce9def529 → 0bfd98e92 | Orca ctx_9a57bbbc7d9a: tracking 301 pass, 10 fail (9 remark blocked by CHECK, AC16 by design) | 0 | checkpoint: contract gap L546 → f58a49a42; worker skipped 3 REQUIRED SKILL reads → required in the continuation |
| T10 continuation | T10 | claude:sonnet | 1041c58b5 → 52cf4eb24 | Orca ctx_9bcce691a6a8: tracking 310 pass + AC16 by design; typecheck, build, gate | 0 | skills read and checklist run; PO_NOT_EDITABLE; orchestrator rerun remark 18 pass |
| review CODE fe r1 (orca) | – | codex:gpt-6-luna medium | 3d8520bb0 | 3 Orca slices + 2 retries | – | all BLOCKED: output truncation (L333); moved to the cli reviewer row |
| review CODE fe r1 (cli) | – | codex:gpt-6-luna medium | 3d8520bb0 | codex exec -s read-only, 4 slices | 0 | A1, A2 APPROVED; B REVISE (F1 medium, F2 low); C REVISE (F1 medium accepted, F2 rejected: pre-existing + approved close rule); `docs/reviews/2026-12-11-qc-arrival-single-form-code-fe-r1.md` |
| FE CODE r1 fixes | – | claude:sonnet | 3d8520bb0 → 28973d91e | Orca ctx_93c8a5254036 + ctx_0eda7fe2b65f: gate 4729, test:ui tracking 350 + qc 302, verify-greps, parity | 0 | B-F1, B-F2 RED→GREEN; C-F1 RED by break/restore (service test fails without the opt-in; 5 FS12 dialog tests fail with uncertain=false); worker used `git checkout` once to restore (forbidden, tree clean after) |
| review CODE fe r2 (cli) | – | codex:gpt-6-luna medium | 28973d91e | codex exec -s read-only, delta | 0 | REVISE: F1 medium FS12 uncertain remark hidden when write access is lost; accepted |
| FE CODE r2 fix | – | claude:sonnet | 28973d91e → dfe2f1f29 | Orca ctx_5f0ee4282ec7: test:ui tracking 352, gate, verify-greps | 0 | RED 2 → GREEN |
| review CODE fe r3 (cli) | – | codex:gpt-6-luna medium | dfe2f1f29 | codex exec -s read-only, delta | 0 | APPROVED; FE track settled and reviewed |
| T11 | T11 | claude:sonnet | 52cf4eb24 → 3e3018091 | Orca ctx_723c213510ab: purchase+qc+forecast/rm 3280 pass, 5 fail (qc/attachment seed outside ownership); typecheck, gate, parity | 0 | checkpoint: ownership gap → plan row extended; arrival route 404 (AC13 RED 422 → GREEN); fixtures via the shipment save; RED by mutation in /tmp/qc-arrival-single-form/red-*.txt |
| T11 finish + self-review BE | T11, T12 | claude:sonnet | 3e3018091 → c5166566f, c1bafedaf | Orca ctx_4907d6e0db79: purchase+qc+forecast/rm 3285 pass; typecheck | 0 | security checkpoint: BE-SEC-01, 02 medium accepted (early 403 before parse, pre-store check); 03 low accepted; 04, 05 low accepted risks (data.md note) |
| BE security fixes | T12 | claude:sonnet | c1bafedaf → 2642c5518, f2b0492f5 | Orca ctx_a66a1e832921: shipment files 46 pass, gate, build, parity | 0 | RED 9; evidence Status PASS; orchestrator rerun purchase+qc+forecast/rm 3295 pass exit 0 (worker had piped it) |
| review CODE be r1 (cli) | – | codex:gpt-6-luna medium | f2b0492f5 | codex exec -s read-only, 6 slices | 0 | BA, BB, BC, BF APPROVED; BD-F1 medium accepted; BE-F1 rejected (api.md b255865eb); `docs/reviews/2026-12-11-qc-arrival-single-form-code-be-r1.md` |
| BE CODE r1 fix | – | claude:sonnet | f2b0492f5 → eda2b7dea | Orca ctx_4eef397bf6e6: direct-receive 12 pass, typecheck | 0 | test only: the receive already rolls back the ATA and revision |
| review CODE be r2 (cli) | – | codex:gpt-6-luna medium | eda2b7dea | codex exec -s read-only, delta | 0 | APPROVED; BE track settled and reviewed |
| O7 merge | – | claude:opus | 39d3e9deb → 0c878e72a, fbe165a7c | `git merge --no-ff` be, then fe | 0 | no conflict |
| T20 | T20 | claude:sonnet | fbe165a7c → 50181bc81 | Orca ctx_4829445d7fd9: shared gate 2381 pass, parity; typecheck with 3 listed caller errors | 0 | arrival request/response schemas and the shipment `reason` removed (L246) |
| T20 callers | – | claude:sonnet | 50181bc81 → 44a89dfc9, 25751bd06 | Orca ctx_bca2c12bc9d3: api tracking 280 pass, api typecheck + build, web gate 4729, test:ui tracking 352 | 0 | BE reads `note` only, `reason` → 422 test; FE omit fixed |
| T21 | T21 | claude:opus | 25751bd06 → (this commit) | module docs implemented, replaced rules tagged (receipt-flow BR2, BR13; tracking BR10; arrival-document BR1, BR2, BR12), modules index, PRD row qa/QA, Postman (shipment multipart, arrival removed, remark added, QC receive/cancel/patch notes); `bun run --cwd apps/api postman:validate` | 0 | JSON valid |
| O7 baseline | – | claude:opus | 8d59e49df | /tmp/qc-arrival-single-form/baseline.sh: check:bun, api build, api gate, shared gate, web gate, web test:ui, parity --strict, test:migration, api test (parallel), check:security | 0 except security 1 | api test 9914 pass; migration 539 pass, 3 skip; web test:ui 350 files 3964 pass; parity 0/0; security: FE evidence missing `Findings:` line |
| evidence update | – | claude:sonnet | 8d59e49df → b9a3fb302 | Orca ctx_131fa7f7ab68: `check:security` | 0 | `security-quality: PASS (100 changed files, 2 security scope(s))`; orchestrator rerun PASS |
| review CODE branch r1 (cli) | – | codex:gpt-6-luna medium | b9a3fb302 | 4 slices W1 contract, W2 shared, W3 post-merge, W4 integration + OWASP | – | running |
| review CODE branch r1 (cli) result | – | codex:gpt-6-luna medium | b9a3fb302 | 4 slices | 0 | W2, W3 APPROVED; W1-F1 medium (pre-check after DDL) accepted; W1-F2, W4-F1 low doc fixes 6b5ee1b61; `docs/reviews/2026-12-11-qc-arrival-single-form-code-branch-r1.md` |
| migration fix | – | claude:sonnet | 6b5ee1b61 → 7cdaf221d | Orca ctx_efc464a79701: contract DBs recreated by the orchestrator; migrate deploy + status, test:migration 540 pass, parity | 0 | pre-check first; new test: a raised pre-check leaves no column and no table (RED → GREEN) |
| review CODE branch r2 (cli) | – | codex:gpt-6-luna medium | bd9c67590 | delta | 0 | APPROVED |
| T23, T24 | T23, T24 | claude:sonnet | 310a3cc12 → 37f6b0091 | Orca ctx_2ed63cebcbf4: QA report from tests | 0 | 50 BB, 23 WB PASS; Q1–Q3 low |
| live QA | T23 | claude:haiku (subagent) | 37f6b0091 | Orca browser, web :3031, API :3020, DB flamboyan_qcasf_qa, MinIO :9100 | 0 | run 1 login (env), run 2 L3 storage (env) + Q4, Q5; run 3 L1–L9 PASS; orchestrator checked shots |
| QA fixes | – | claude:sonnet | 37f6b0091 → 14c4e631e, 58419e6b6, f396b3e98 | Orca ctx_be82831d83ed: web gate 4730, test:ui tracking 352, api me+attachment 217, test:migration 540 | 0 | Q5 root cause L547 (RED → GREEN); Q4 Indonesian storage texts; Q2 history row asserted |
| review CODE branch r3 (cli) | – | codex:gpt-6-luna medium | f396b3e98 | delta bd9c67590..f396b3e98 | 0 | APPROVED |
| live QA L10 | – | claude:haiku (subagent) | f396b3e98 | edit after the Q5 fix | 0 | PASS: no refresh failure notice, fresh reopen |
| self-review QA | T25 | claude:opus | bf13a24f8 | QA checklist (`docs/qa/README.md` → Findings and result) | 0 | every AC1–AC34 has a BB case, every BR1–BR23 a WB row, live L1–L10 PASS; Q1 accepted risk (user at the end stop), Q2/Q4/Q5 fixed, Q3 closed; evidence without credentials |
| self-review BE | T12 | claude:sonnet | c1bafedaf → f2b0492f5 | backend-security-review on `git diff 392e64820..HEAD -- apps/api/src/` | 0 | `docs/reviews/2026-12-11-qc-arrival-single-form-be-security.md`, Status PASS (restated row) |
| self-review FE | T18 | claude:sonnet | 7b819f55b → 3d8520bb0 | frontend-security-review on `git diff 392e64820..HEAD -- apps/web/`; L230 table | 0 | `docs/reviews/2026-12-11-qc-arrival-single-form-fe-security.md`, Status PASS (restated row) |
| lessons close-out | – | claude:opus | 7b804319d | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | L546 (T10 checkpoint: CHECK list on a new text value), L547 (Q5: refresh target loses its observer); L545 rule shortened (pre-existing check error from main). No lesson: Orca reviewer truncation (existing L333), worker `git checkout`/pipe slips (existing L110, L304), QA login and cloud storage (QA environment, recorded in the QA report), design and plan review findings (fixed in the docs; their rules exist: D13, L234), migration pre-check order (W1-F1, existing D01) |
| QA final review r1 (cli) | T25 | codex:gpt-6-luna medium | 978fdd6c7 | QA final review (team mode) | 0 | REVISE with one low finding (L5 AC claim) fixed in 7b804319d; low only = APPROVED; `docs/reviews/2026-12-11-qc-arrival-single-form-qa-final-r1.md` |
| final verify | – | claude:opus | bf13a24f8 (code of f396b3e98) | /tmp/qc-arrival-single-form/baseline.sh | 0 | check:bun, api build, api gate, shared gate, web gate 4730, web test:ui 3964, parity --strict 0, test:migration 540, api test 9914 pass 0 fail, check:security PASS (109 files, 2 scopes); branch-finish §1 checks: protected-branch, check:positions, commit-msg, plan-gate, golden, lessons — all 0 |
| QA sign-off | T26 | claude:opus (QA holder mikaeladityan) | c4973d999 | docs/qa/2026-12-11-qc-arrival-single-form.md | 0 | Result PASS, signed |
