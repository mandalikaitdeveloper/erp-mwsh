# Plan: QC form templates

Date: 2026-12-22 · Branch: `feature/qc-ba-corrective-action` (flow §2.0, base `staging`) · Tier: Full
Modules: [qc/form-templates](../modules/qc/form-templates/README.md)

## Change brief

- QC types Akar Permasalahan, Tindakan Perbaikan, and Tindakan Pencegahan of a Hold in ERP. The Berita Acara prints them in part IV, and
  part V becomes "Kesimpulan" ([README](../modules/qc/form-templates/README.md) BR1–BR10, BR18–BR20).
- A lot with a final result gets the new print "Pemeriksaan Barang Datang" from the existing detail response (BR5, BR11–BR17).
- The note field of Cek Kualitas loses "opsional" (BR21).
- One new append-only table holds the texts ([data.md](../modules/qc/form-templates/data.md)). Two PATCH endpoints change them
  ([api.md](../modules/qc/form-templates/api.md)). Lock order, replay, and print marks: [flow.md](../modules/qc/form-templates/flow.md).
  Screens and states: [ui.md](../modules/qc/form-templates/ui.md).
- No new permission key, enum value, job, or list screen.
- Non-goals: README → Scope.
- Entry condition, met on 2026-12-22: the back-merge of PR #1027 and #1037 is in `staging` (#1049), and this branch has it (merge
  `8ef0e56a1`). "Uji Khusus" of the form reads `decisions[].special_tests[]`.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed; hand-off note in the README | ARC (Kujangga) |
| ARC | Kujangga | T4–T9, T28–T31 | Start bundle approved, base checked, contract SHA, and the sync commit T8. Track merges and records after both tracks | BE, FE (Kujangga); after T31: QA (Kujangga) |
| BE | Kujangga | T10–T17 | `be` tasks in the ledger, affected tests and type check green, track review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T18–T27 | `fe` tasks in the ledger, affected tests and type check green, track review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T32–T36 | Integrated gate, CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/form-templates/README.md`, `docs/modules/qc/form-templates/ui.md` | `feature-discovery`, `module-documentation` | – | Done before this plan: Ready stop 2026-12-22, DESIGN review r3 `APPROVED` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready. SA stops. The draft PR rule (#1051) landed after this hand-off: T6 opens the draft PR | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | PLAN review `APPROVED`; ledger row `self-review ARC`: plan checklist, each endpoint has a consumer | T3 |
| T5 | docs | ARC | docs | only when `staging` moved: its merge commit, and this plan and `docs/modules/qc/form-templates/` when a claim changed | `backend-dev-flow`, `frontend-dev-flow` | H06 | After the user approves the start bundle: `bun scripts/base-branch.ts --fetch --require`; compare `origin/staging` with the Base commit. No new commit: a ledger row, no change. New commits: merge, read new ADRs, and check each path and claim of N1 again. A changed claim gets a delta DESIGN and PLAN review; a changed rule goes to the user | T4 |
| T6 | docs | ARC | docs | this plan, `docs/prd/README.md`, `docs/modules/qc/form-templates/` | `feature-plan` | – | Approval commit after T5: PRD row `planned`, mode and executors recorded, module docs link this plan. Then the push of this branch and the draft PR into `staging` with the modules and `Next: ARC` (`docs/team.md` → Hand-offs), only with the push permission of the user | T5 |
| T7 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `docs/prd/README.md` (row `contract-locked`, `Next: BE, FE`), `packages/shared/src/qc/incoming/incoming-hold-action.schema.ts` and its `.schema.test.ts`, `packages/shared/src/qc/incoming/incoming-count.schema.ts`, `incoming-decision.schema.ts`, `incoming.schema.ts`, and their `.schema.test.ts` files | `backend-database`, `backend-endpoint`, `backend-testing` | D11, D13, S13, S17, H01, H06, S10, S22 | One lock commit. Two phases (`orchestrator` O4). `bun test src/qc/incoming` in `packages/shared` fails first: BR20 limit, blank to null, a missing or unknown PATCH key, a NUL character, `hold_action` refused outside HOLD, an old stored answer still parses (N2, N3). `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `prisma migrate deploy` and `migrate status` on the track databases | T6 |
| T8 | contract | ARC | backend data (test reset) | `apps/api/src/test/setup.ts` | `backend-testing`, `backend-database` | T01, D11 | Not part of the lock (flow §6.2): one commit after T7. The Fork SHA stays the contract SHA of T7 (`orchestrator` O5); T9 brings this commit into the `be` worktree. A probe in `/tmp/ba-template/` inserts one `qc_hold_actions` row on the track test database and calls `resetDatabase`: it fails before the edit and passes after it. `bun run --cwd apps/api typecheck:heap` | T7 |
| T9 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA, Fork SHA (the same commit), and the sync commit T8 in Execution Context. Before the BE launch, the orchestrator creates the `be` worktree at T7 and fast-forwards it to T8 (`git merge --ff-only`); `git log -1` there shows T8. The `fe` worktree stays at T7. ARC stops until T17 and T27 are both done | T8 |
| T10 | be | BE | tests | `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/issue/issue.item.fixture.ts`, `apps/api/src/test/qc/reset-database.test.ts`, `apps/api/src/test/migration/qc-hold-actions.migration.test.ts` | `backend-testing`, `backend-database` | D11, D13, S17, T07 | `cd apps/api && NODE_ENV=test bun test --serial src/test/migration/qc-hold-actions.migration.test.ts` with one case per I1 to I6; `bun run --cwd apps/api test src/test/qc/reset-database.test.ts` with a row in the new table, for `resetDatabase` and for `cleanupQcRows` (the second fails first); `bun run --cwd apps/api typecheck:heap` | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/qc/internal/hold-state.shared.ts`, `apps/api/src/modules/application/qc/attachment/attachment.service.ts` | `backend-endpoint`, `backend-testing` | A04, D14 | Move only, no behavior change: `bun run --cwd apps/api test src/test/qc/attachment/` stays green; `typecheck:heap` | T10 |
| T12 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-hold-action.shared.ts`, `internal/incoming-count-posting.shared.ts`, `internal/incoming-decision-posting.shared.ts`, `incoming.count.service.ts`, `incoming.decision.service.ts`, `incoming.service.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action-save.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | S10, S11, D03, T08 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.hold-action-save.test.ts` fails first: AC1, AC3, AC6 for decision, count, and count correction; same key with other texts gives 409 on all three; an old key without `hold_action` replays (N3); a Hold with visual Total Issue 0 and one special-test issue saves its special test and its texts. Then `incoming.legacy-replay.test.ts`, `incoming.body-limit.test.ts`, `incoming.count-correction.test.ts`, `incoming.decision-hold.test.ts`; `bun run --cwd apps/api typecheck:heap` | T11 |
| T13 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `internal/incoming-count-view.shared.ts`, `internal/incoming-decision-view.shared.ts`, `internal/incoming-stored-result.shared.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts` | `backend-database`, `backend-testing` | D09, S22, H06, T09 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.hold-action-read.test.ts` fails first: newest revision per Hold, AC19, AC27, one history query for all lots, the SQL returns at most 20 changes per lot with more in the table, a stable order at equal times, the right old text when the revision before is outside the window, no `QC_HOLD_ACTION` event in the timeline while the other events stay, no history in a stored answer. Then `incoming.supplier-batch-read.test.ts`, `incoming-stored-result.shared.test.ts`; `bun run --cwd apps/api typecheck:heap` | T12 |
| T14 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts`, `apps/api/src/modules/application/qc/internal/qc.shared.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | S05, S22, T01, S11, S13, D12, D14, T07, T08, T11 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.hold-action.test.ts` fails first: AC7, AC8, AC9, AC25, AC29, AB1, AB2, AB3, AB4, AB6. Each business refusal of `api.md` (the 400, 403 of the PO category, 404, and 409 rows), `QC_HOLD_ACTION_UNCHANGED` included, leaves no revision, the same lot version, and no audit event. Three null texts clear a filled Hold, and the history shows it. Held-lock tests (N4): BA upload, Hold correction, receive correction, a check that ends the Hold, a change to the same texts, and the same key twice; each asserts the answer, the revisions, the lot version, and the keyed event; `bun run --cwd apps/api typecheck:heap` | T13 |
| T15 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.route.ts`, `incoming.controller.ts`, `incoming.schema.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, H05, T02 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.hold-action.routes.test.ts` fails first: on both PATCH routes: 401, 403 per key (AC18), and 404. Each request-validation failure answers 422 `VALIDATION_ERROR`: 2.001 characters per text (AC20), a NUL character, each missing key, an unknown key, and a text that is no string; no revision, the same lot version, and no activity log follow. The activity log once on a success, and none on a replay or a refusal. `bun run --cwd apps/api gate` with the 8192 heap; `bun run --cwd apps/api build`, then the web type check (`worktree-env.md` step 7) | T14 |
| T16 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api test src/test/qc/` and `typecheck:heap` green; security evidence file; ledger row `self-review BE` | T15 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | Track PR into this branch with the CODE track review `APPROVED` (N10); next ARC (Kujangga). BE stops | T16 |
| T18 | fe | FE | ui | `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/lib/print-report.test.ts` | `print-report`, `frontend-testing` | FS03, DS-P01 | `bun run --cwd apps/web test:logic src/test/lib src/test/qc` fails first: a column group gives two header rows, a document without a group has the same HTML as before, a block label stays at the first line of a long text, line breaks stay, markup is escaped (AB5). See N5; `bun run --cwd apps/web typecheck:heap` | T9 |
| T19 | fe | FE | ui | `apps/web/src/features/qc/incoming/prints/lot-document.ts`, `prints/ba-hold-print.ts`, `prints/count-report-print.ts`, `apps/web/src/test/qc/incoming/ba-hold-print.test.ts`, `count-report-print.test.ts` | `print-report`, `frontend-testing` | FS03, DS-P01 | `bun run --cwd apps/web test:logic src/test/qc/incoming` fails first: AC1, AC2, AC5, AC6; a BA with special tests keeps its tables, its photos, and the row of the destroyed units (special-test AC34). Visual: BA print with long texts and with empty texts; `bun run --cwd apps/web typecheck:heap` | T18 |
| T20 | fe | FE | ui | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts`, `apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx`, `apps/web/src/test/qc/incoming/inspection-form-print.test.ts`, `lot-documents-menu.test.tsx` | `print-report`, `frontend-ui`, `frontend-testing` | FS01, FS03, DS-P01, DS-G04 | `bun run --cwd apps/web test:logic src/test/qc/incoming` fails first: AC13, AC14, AC15, AC16, AC23, AC24, AC28, AC30, each row of the case table in `flow.md`, the marks of N8, and the cases of N11. The content of N9 as HTML assertions. `bun run --cwd apps/web test:ui src/test/qc/incoming`: AC10, AC11, AC12, AC17, AC22. Visual: one page in A4 portrait beside the sample form; `bun run --cwd apps/web typecheck:heap` | T19 |
| T21 | fe | FE | form | `apps/web/src/features/qc/incoming/components/hold-action-fields.tsx`, `incoming-decision-lot.tsx`, `count-lot-dialog.tsx`, `incoming-count-correction-dialog.tsx`, `apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts`, `incoming-decision-forms.ts`, `incoming-count-form.schema.ts`, `incoming-count-forms.ts`, and under `apps/web/src/test/qc/incoming/`: `incoming-hold-action-fields.test.tsx`, `incoming-decision-form.schema.test.ts`, `incoming-count-forms.test.ts`, `incoming-lot-drafts.test.tsx`, `incoming-decision-dialog.test.tsx`, `incoming-detail-decision.test.tsx`, `incoming-count-correction-dialog.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF02, FF03, FF06, DS-O01, DS-O04 | `test:logic src/test/qc/incoming` and `test:ui src/test/qc/incoming` fail first: AC3, AC4, AC20, AC21; the fields show only for Hold, another outcome sends no `hold_action`, a kept draft restores the texts, an old draft without them still opens, Hold to another outcome and back to Hold keeps the typed texts, a new check after "Cek lagi" starts empty, a replacement count sends them; with visual Total Issue 0 and one special-test issue, Hold shows the fields and the multipart payload has `special_tests` and `hold_action`, and a change to Release drops `hold_action` only; and a 422 lands on each of the three fields in each dialog. Visual: both check dialogs with Hold; `bun run --cwd apps/web typecheck:heap` | T20 |
| T22 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming-hold-action.service.ts`, `use.incoming-hold-action.ts`, `incoming-hold-action-form.schema.ts`, and their tests under `apps/web/src/test/qc/incoming/` | `frontend-api-client`, `frontend-testing` | FA02, FS10, FS12, FQ08 | `test:logic src/test/qc/incoming` fails first: exact call per kind of Hold, one key per attempt, the FQ08 paths, the four sure refusals of `ui.md` → States, the merge per field of AC25; `bun run --cwd apps/web typecheck:heap` | T21 |
| T23 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/hold-action-sheet.tsx`, `hold-action-provider.tsx`, `lot-ba-section.tsx`, `decision-hold-panel.tsx`, `count-hold-panel.tsx`, `incoming-detail.tsx`, `incoming-decision-dialog.tsx`, `count-lot-dialog.tsx`, and under `apps/web/src/test/qc/incoming/`: `hold-action-sheet.test.tsx`, `incoming-decision-hold.test.tsx`, `incoming-count-dialog.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-auth`, `frontend-testing` | FS01, FS12, DS-F04, DS-M01, DS-M04, DS-M07, DS-O04, DS-O05 | `test:ui src/test/qc/incoming` fails first: AC7, AC8, AC25, "Ubah" hidden without the keys, the notice opens the attempt again while "Ubah" is hidden, "Buang perubahan?" also on navigation, "Tutup tanpa memastikan status?" on an uncertain close, refresh failed after a save. An unchanged save shows "Belum ada perubahan" and sends nothing. Only the panel is busy. Two edits of one field keep the own text, show "Teks tersimpan", and wait for "Simpan". While a change is in flight or uncertain, the save and "Cek lagi" of both follow-up dialogs wait, also with Enter, and a sure answer releases them. Visual: panel on desktop and phone; `bun run --cwd apps/web typecheck:heap` | T22 |
| T24 | fe | FE | ui | `apps/web/src/features/qc/incoming/use.ba-upload.ts`, `apps/web/src/features/qc/incoming/incoming-decision-forms.ts`, `apps/web/src/features/qc/penyerahan/use.penyerahan.ts`, `apps/web/src/test/qc/incoming/use.ba-upload.test.tsx`, `apps/web/src/test/qc/incoming/decision-ba-upload-dialog.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx` | `frontend-api-client`, `frontend-testing` | FS10, D12 | `test:logic src/test/qc` and `test:ui src/test/qc` fail first: AC26 on both screens, with the sent version and the message that asks for a new print; a newer version with the same revision still uploads. See N6. Visual: the message in "Unggah BA" of Incoming and of Penyerahan; `bun run --cwd apps/web typecheck:heap` | T23 |
| T25 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/test/qc/incoming/incoming-count-history.test.tsx` | `frontend-ui`, `frontend-testing` | FT08 | `test:ui src/test/qc/incoming` fails first: AC19 and AC27 as shown text, "-" for an empty old text. Visual: the history with a long text. Then each `Elements` row and matrix line of `ui.md` checked against the component; `bun run check:parity`; `bun run --cwd apps/web typecheck:heap` | T24 |
| T26 | fe | FE | self-review | – | `frontend-security-review` | – | `test:logic src/test/qc`, `test:ui src/test/qc`, and `typecheck:heap` green; security evidence file; ledger row `self-review FE` | T25 |
| T27 | fe | FE | hand-off | – | none (hand-off) | – | Track PR into this branch with the CODE track review `APPROVED` (N10); next ARC (Kujangga). FE stops | T26 |
| T28 | docs | ARC | docs | merge commit of the `be` track PR; `docs/prd/README.md`, this ledger | `orchestrator` | – | Starts after both hand-offs. Ledger row `hand-off be`. The PRD row stays `contract-locked`, now with `Next: ARC`, because only the `fe` merge is open | T17, T27 |
| T29 | docs | ARC | docs | merge commit of the `fe` track PR; `docs/prd/README.md`, this ledger | `orchestrator` | – | Ledger row `hand-off fe`, and the PRD row `built`, `Next: ARC`, in one commit; then `bun scripts/check-parity.ts --strict` | T28 |
| T30 | docs | ARC | docs | `docs/modules/qc/form-templates/`, `docs/modules/qc/final-decision/ui.md`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented`; the BA text of final-decision points to this module; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; before the CODE branch review | T29 |
| T31 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Kujangga). ARC stops | T30 |
| T32 | qa | QA | baseline | the review records in `docs/reviews/` | `backend-verify`, `frontend-verify`, `backend-security-review`, `frontend-security-review` | – | The integrated gate once (`docs/team.md` → Hand-offs), with `check:security`, `check-parity --strict`, and `test:migration`: every step has a passing output in the ledger. Only then the CODE branch review, until `APPROVED`. A step without a passing output blocks the review and the QA cases (N7) | T31 |
| T33 | qa | QA | black box | `docs/qa/2026-12-22-qc-form-templates.md` | `frontend-testing`, `backend-testing` | – | One case per AC1 to AC30 and AB1 to AB6, with negative and permission cases. A browser run only after the user says yes | T32 |
| T34 | qa | QA | white box | `docs/qa/2026-12-22-qc-form-templates.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1 to BR21 with `path:line` and its test | T32 |
| T35 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review `APPROVED` | T33, T34 |
| T36 | qa | QA | hand-off | `docs/qa/2026-12-22-qc-form-templates.md` | none (hand-off) | – | Sign-off, then `branch-finish` and the end stop. QA stops | T35 |

Notes:

- N1 (T5): facts read on `92821e287`, to check again when `staging` moves:
  - `ResponseQCDecisionSpecialTestSchema` (`incoming.schema.ts`): `name`, `sampling_plan`, `defect_qty`. A test is at Re when `defect_qty`
    is above `sampling_plan.ac`, as `specialTestsAtRe` (`decision-calculation.ts:73`). The tests stand only on the check that took
    the sample. A decision that reuses the sample has an empty `special_tests` and names the owner in `sample_decision_slug`
    (`docs/modules/qc/special-test/api.md`), so the form resolves the owner first, as `firstDecision` in `ba-hold-print.ts:18` does.
  - `decisionHash` (`incoming.decision.service.ts:189`) hashes the whole item, and `countItemHash` lists its properties.
  - `baForm` (`lot-document.ts`) still builds parts IV and V for both BA. `buildBaHoldDocument` adds one table per special test.
  - `lotSourceFields` marks an internal batch and keeps its spaces. The form reuses it.
  - `lotSteps` and `quality_status` need no change for destroyed units.
  - The reset lists of `setup.ts` and `qc.fixture.ts` have one `TRUNCATE` with the special tests. The new table joins it.
  - Newest migration: `20261222090400_qc_special_test`. The new one sorts after it.
  - "Catatan (opsional)" stands in `incoming-decision-lot.tsx:197`, and in two tests of T21: `incoming-decision-dialog.test.tsx:103` and
    `incoming-detail-decision.test.tsx:88`. The one in `incoming-final-dialog.tsx:216` stays.
- N2 (T7): `RequestQCIncomingHoldActionSchema` is a strict object. Export its unrefined base for the form (L397). The two PATCH routes
  share it. The rule "only with HOLD" stands in the refinement of the count item and of the decision item.
- N3 (T7, T12): today `countItemHash` lists each property by hand (`incoming.count.service.ts:38-49`). It gets `hold_action` only when
  the normalized texts have at least one value. The decision hash and the correction hash follow the same rule (L464).
- N4 (T14): order in the transaction: lock the Incoming and the lot, look up the key again, PO category keys, owner in this Incoming,
  `isClosedUnderLock`, `isOpenHold`, active BA file, lot version, unchanged texts, insert, lot version + 1, keyed audit event. The audit
  `source_type` is `QC_HOLD_ACTION`. Tests hold the lock with a second connection (L381).
- N5 (T18): callers of `renderDocumentPrintHtml`: `count-report-print.ts:82`, `ba-hold-print.ts:104`, `quality-report-print.ts:137`,
  `arrival-print.ts:56`, `penyerahan/penyerahan-print.ts:61`, and `warehouse/transfer/transfer-print.ts:79`. The new option is optional,
  so no caller changes. The label position changes only for documents with `blocks`, which only `baForm` gives.
- N6 (T24): today the upload takes the larger of its own version and the version of the page (`use.ba-upload.ts:82`). It keeps that only
  while the page shows the revision of the start. The Penyerahan page gives no revision, so it uses the version of the opening.
  Part callers: `use.ba-upload.ts:141` and `penyerahan/use.penyerahan.ts:115`. Openers: `lot-documents-menu.tsx:62` and `:68`,
  `lot-ba-section.tsx:55`, and `penyerahan/components/waiting-actions.tsx:72`. The openers keep their interface: `baHoldOf` and
  `baCountHoldOf` add the revision for the Incoming page.
- N7: the user's computer cannot run full suites. A track task runs its feature folder. T32 needs a passing output of every step of the
  integrated gate. The user chooses the place of the full suites in the start bundle, because a draft PR runs no CI job (`docs/team.md`).
  Until a full run passed there, T32 stays open. A CI job without a result is no evidence. Never run `test:setup` in a worktree (L091).
- N8 (T20), marks of a lot that "Tolak seluruh lot" ended, each with every mark and Status asserted: the visual test exactly at Re, and
  above Re; one special test exactly at Re, and above Re; two tests at or above Re; no test at Re; no Re at all. In every case a done test
  below its Re prints "✓", except the visual test when no test reached its Re. A test that was not done prints "-" in its result, Level,
  Qty, Ac, and Re, also in a rejected lot.
- N9 (T20), content of the inspection form: each identity field of `ui.md`, the header "RELEASE" and "ISSUE", the two header rows, the
  legend without "Reject", three signature boxes without role and name, and the date and the Catatan from the right check when the sample
  and the final decision have other dates and notes, also for an older lot. An internal batch prints its mark. A supplier
  batch "B  1" keeps both spaces: the HTML has the exact value in an element with the class `keep-spaces`.
- N11 (T20), special tests in the inspection form, each as its own case (print: `test:logic`):
  - Sample owner: a Hold with a visual test below Re and one of two special tests above Re, then "Tolak seluruh lot". The fixture has the
    tests only on the Hold, and an empty `special_tests` with `sample_decision_slug` on the later decision. The form prints visual "✓",
    the failed special test "x", the other one "✓", and Status "x". "Sampling kualiti", each name, and each plan come from the Hold, and
    each test prints once. The same fixture with a Release and Keputusan Akhir prints "✓" for each test.
  - Destroyed units (special-test AC41): 1.000 received, 13 destroyed, 987 rejected, `quality_status` REJECT. The menu offers the form
    (`test:ui`, `lot-documents-menu.test.tsx`). The form prints Jumlah Barang 1.000, the header "ISSUE", Status "x", and the mark of each test, without another subtraction.
- N10 (T17, T27): a track PR into this branch is mandatory in team mode (`docs/team.md` → Hand-offs). "Finish" covers only the last PR into
  `staging`. Without the push permission the track stops with its approved branch, and T28, T29, and the status `built` wait.

Coverage of the criteria: API tests T12 (AC1, AC3, AC6), T13 (AC19, AC27), T14 (AC7–AC9, AC25, AC29, AB1–AB4, AB6), T15 (AC18, AC20).
Print tests T18 (AB5), T19 (AC1, AC2, AC5, AC6), T20 (AC13–AC16, AC23, AC24, AC28, AC30). Screen tests T20 (AC10–AC12, AC17, AC22), T21
(AC3, AC4, AC20, AC21), T23 (AC7, AC8, AC25), T24 (AC26), T25 (AC19, AC27).

## Resume here

State on 2026-12-22 after T9, on the second device. Branch `feature/qc-ba-corrective-action`, draft PR #1068. The contract is locked.

1. **Next.** The boundary question ARC → BE and FE (`docs/team.md` → Boundary question). Then the `be` worktree from `c9dc3d939`, forwarded to
   `47c6ecda1`, and the `fe` worktree from `c9dc3d939`. The roster is approved: do not ask it again. `QA final reviewer` is still open, for the QA phase.
2. **PostgreSQL 18.** The migration `20261221150100_item_s12f_english_names`, already on `staging`, renames a named NOT NULL constraint
   that only PostgreSQL 18 has. It fails on 14 (seen), and CI uses the image `postgres:16`. The file belongs to item S12f: do not change
   it in this branch. The user decides with its owner. The CI jobs of this PR stay red until that is solved.
3. **Port.** `test:migration` and the parallel runner accept only `localhost:5432` (`apps/api/src/test/test-environment.ts`), except the CI
   database on 55439. See Execution Context for this device.

Lesson candidates for the close-out: the PostgreSQL version of a migration, and two heavy type checks at once on 8 GB.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Kujangga) | `feature/qc-ba-corrective-action` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/qc/incoming/`, `apps/api/src/test/setup.ts` (T8), `docs/prd/README.md` | other `apps/api/src/`, `apps/web/` |
| be | BE (Kujangga) | `feature/qc-ba-corrective-action-be` | `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/qc/internal/`, `apps/api/src/modules/application/qc/attachment/attachment.service.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/migration/qc-hold-actions.migration.test.ts`, its security evidence file, the table `Ledger: be` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | FE (Kujangga) | `feature/qc-ba-corrective-action-fe` | `apps/web/src/features/qc/incoming/`, `apps/web/src/features/qc/penyerahan/use.penyerahan.ts`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/qc/`, `apps/web/src/test/lib/print-report.test.ts`, its security evidence file, the table `Ledger: fe` | `apps/api/`, `packages/` |
| docs | ARC (Kujangga) | `feature/qc-ba-corrective-action`, after the tracks merge | `docs/modules/qc/`, `docs/modules/README.md`, `docs/prd/README.md`, the Postman collection, this ledger | `apps/*/src/`, `packages/` |
| qa | QA (Kujangga) | `feature/qc-ba-corrective-action`, after the records commit | `docs/qa/2026-12-22-qc-form-templates.md`, its review records, this ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Plan approved: 2026-12-22, user (Kujangga), design and plan together
- Execution mode: 1 = Full execution
- Run shape: pipeline (user 2026-12-22)
- Transport: `orca` for the `be` and `fe` workers; `cli` for every reviewer, because Orca can cut a long reply (L526)
- Orchestrator: claude:opus-5.6 (this session)
- Doc author: claude:opus-5.6 (this session)
- Doc reviewer: codex:gpt-6.3-astra effort high (user 2026-12-22)
- Main executor (contract): claude:opus-5.6 (one session; from 2026-12-22 on another device of the user)
- Parallel executors: `be = claude:opus-5.6 (new worker); fe = claude:opus-5.6 (new worker)`
- Per-position fields: `SA executor = claude:opus-5.6 (this session); Contract executor = claude:opus-5.6 (this session); be run shape = worker; fe run shape = worker; Code reviewer (branch) = codex:gpt-6.3-astra effort high; QA final reviewer = PENDING`
- Code reviewer: codex:gpt-6.3-astra effort high; fallback, only when its quota ends: agy:gemini-4-neon-high (smoke test before its first use)
- Review cap: 5 per stage (DESIGN used 3, PLAN used 4)
- Finish: push + PR into `staging` at T32. The user continues the full check on another device. The user merges
- GitHub tracking: no (user 2026-12-22)
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-22-qc-form-templates.md`; black box AC1–AC30, white box BR1–BR21
- Entry condition of T7: met. The back-merge of #1027 and #1037 is in `staging` (#1049)
- Place of the full suites of T32: another device of the user (user 2026-12-22). This computer runs the affected tests only
- Push permission: yes, from the approval on, for this branch, its draft PR, and the track PRs (user 2026-12-22). No merge into `staging`
- Contract SHA: `c9dc3d939` (the schema and the shared contract are in `6f5e61336`; this commit adds the type checks and the PRD row)
- Fork SHA (the contract SHA; both track worktrees start here): `c9dc3d939`
- Sync commit (T8; the orchestrator fast-forwards the `be` worktree to it in T9): `47c6ecda1`
- Base commit: `92821e287` (`origin/staging`, 2026-12-22); T5 checks it again
- Environment per track (first device; the databases and env files are local, so another device creates its own; PostgreSQL 18, see Resume here):
  - contract: `flamboyan_qcft_contract`, `flamboyan_qcft_contract_test`, `REDIS_DB` 8 (development) and 5 (test), API port 3110
  - be: `flamboyan_qcft_be`, `flamboyan_qcft_be_test`, `REDIS_DB` 9 (development) and 6 (test), API port 3120
  - fe: Vitest only, no database and no Redis; Vite port 3131 for the visual checks
- Second device (2026-12-22, 38 GB of memory): the same database names, `REDIS_DB` indexes, and ports, in PostgreSQL 18.6 on `127.0.0.1:55441`
  (container `erp-local-pg18`). Development Redis on 56390, test Redis on 6380. Port 5432 holds a PostgreSQL 17 with databases of other
  work. `test:migration` (T10, T32) and the parallel runner (T32) need PostgreSQL 18 on 5432 first. Scoped runs work on 55441.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.6 | `a01a0b93f` → `1473b6d82` | `feature-design` step 6 part A | pass | README → Ready, hand-off note |
| review-DESIGN | r1 | codex:gpt-6.3-astra high | `4968fd8d9` | `codex exec -s read-only` | REVISE, 17 high or medium | `docs/reviews/2026-12-22-qc-form-templates-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6.3-astra high | `082004beb` | `codex exec -s read-only` | REVISE, 5 medium | `docs/reviews/2026-12-22-qc-form-templates-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6.3-astra high | `1473b6d82` | `codex exec -s read-only` | APPROVED, 0 | `docs/reviews/2026-12-22-qc-form-templates-design-r3.md` |
| review-PLAN | r1 | codex:gpt-6.3-astra high | `9ed00f49b` | `codex exec -s read-only`, stopped by the 1 h launcher limit, then `codex exec resume` in the same session | REVISE, 15 high or medium | `docs/reviews/2026-12-22-qc-form-templates-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6.3-astra high | `5b1c7a6a8` | `codex exec resume`, read-only sandbox | REVISE, 6 medium | `docs/reviews/2026-12-22-qc-form-templates-plan-r2.md` |
| base refresh | – | claude:opus-5.6 | `5b1c7a6a8` → `8ef0e56a1` | `git merge --no-ff origin/staging` (`92821e287`) | pass | One conflict, in `docs/modules/README.md` (index row); facts of N1 read again |
| review-PLAN + DESIGN delta | r3 | codex:gpt-6.3-astra high | `30907587c` | `codex exec resume`, read-only sandbox | REVISE, 1 high, 3 medium | `docs/reviews/2026-12-22-qc-form-templates-plan-r3.md` |
| review-PLAN + DESIGN delta | r4 | codex:gpt-6.3-astra high | `7484e081b` | `codex exec resume`, read-only sandbox | APPROVED, 2 low (fixed) | `docs/reviews/2026-12-22-qc-form-templates-plan-r4.md` |
| self-review ARC | T4 | claude:opus-5.6 | `7484e081b` → this commit | `feature-plan` checklist | pass | Every AC, AB, and BR has a task; each endpoint has a consumer in `ui.md`; one owner per file; roster fields without an answer are `PENDING` |
| base check | T5 | claude:opus-5.6 | `58154a384` | `bun scripts/base-branch.ts --fetch --require` | 0 | `origin/staging` is still `92821e287`: no merge, no changed claim |
| approval | T6 | claude:opus-5.6 | `58154a384` → `36a084356` | `git push`, `gh.ts pr create --draft` | 0 | Draft PR #1068 into `staging` |
| contract | T7 | claude:opus-5.6 | `36a084356` → the commit with this row | RED: `bun test src/qc/incoming` 14 fail. GREEN: 315 pass. `packages/shared gate`; `check:parity`; `migrate deploy` and `status` on two databases | 0 | 3,259 shared tests pass, parity 0 errors, PostgreSQL 18.7 up to date. OPEN: the API and web type checks. They were stopped without a result, because the computer (8 GB) ran out of memory |
| contract | T7, type checks | claude:opus-5.6 (second device) | `6f5e61336` → the commit with this row | `bun run --cwd apps/api typecheck:heap`; `bun run --cwd apps/api build`; `bun run --cwd apps/web typecheck:heap`; `migrate deploy` and `status` on two new databases | 0 | No type error in a caller, so the hand-off list is empty. PostgreSQL 18.6, 235 migrations, up to date. PRD row `contract-locked`. No lesson |
| contract | T8 | claude:opus-5.6 | `c9dc3d939` → `47c6ecda1` | probe `/tmp/ba-template/reset-probe.test.ts`; `bun run test` on `reset-database.test.ts` and `setup.reset.test.ts`; `typecheck:heap` | 0 | RED: `qc_hold_actions_decision_id_fkey` refuses the reset. GREEN: probe 1 pass, reset tests 22 pass. No lesson |
| hand-off ARC | T9 | claude:opus-5.6 | `47c6ecda1` → the commit with this row | – | – | Contract SHA and Fork SHA `c9dc3d939`, sync commit `47c6ecda1`. Next: BE, FE (Kujangga) |

### Ledger: be

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger: fe

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
