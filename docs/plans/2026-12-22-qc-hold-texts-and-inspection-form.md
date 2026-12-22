# Plan: QC Hold texts and inspection form

Date: 2026-12-22 · Branch: `feature/qc-ba-template` (flow §2.0) · Tier: Full
Modules: [qc/form-templates](../modules/qc/form-templates/README.md)

## Change brief

- QC types Akar Permasalahan, Tindakan Perbaikan, Tindakan Pencegahan, and Kesimpulan of a Hold, and the Berita Acara (FRM-QC-11) prints
  them ([README](../modules/qc/form-templates/README.md) BR1–BR11).
- Each lot gets the print "Pemeriksaan Barang Datang" in the layout of FRM-QC-02 (BR12–BR24).
- The texts are append-only revisions in a new table ([data.md](../modules/qc/form-templates/data.md)). Two `PATCH` endpoints write them
  ([api.md](../modules/qc/form-templates/api.md)). The server computes the result of the inspection form
  ([flow.md](../modules/qc/form-templates/flow.md)).
- The upload of a signed BA keeps the lot version of the moment its dialog opened (AB7). The page Penyerahan shares this hook.
- Screens and prints: [ui.md](../modules/qc/form-templates/ui.md). No new permission key, enum value, queue, or dependency.
- Non-goals: sorting 100% (another branch), a new report number, changes to Laporan Kualitas and Laporan Kuantitas, and the open item of N7.
- The code is new. It takes nothing from draft PR #1068.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed; SA hand-off note in README `## Ready` | ARC (Kujangga) |
| ARC | Kujangga | T4–T9, T21–T22 | Start bundle approved, `self-review ARC` row, contract and fork SHA. Records: module docs `implemented`, PRD row, Postman | BE and FE (Kujangga); after T22: QA (Kujangga) |
| BE | Kujangga | T10–T14 | `be` tasks in the ledger, affected tests and type check green, security evidence, CODE review `APPROVED`, track merged | ARC (Kujangga) for records |
| FE | Kujangga | T15–T20 | `fe` tasks in the ledger, affected tests and type check green, security evidence, CODE review `APPROVED`, track merged | ARC (Kujangga) for records |
| QA | Kujangga | T23–T26 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/form-templates/README.md`, `docs/modules/qc/form-templates/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop in README `## Ready` (`5910d966d`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the plan commit that the PLAN review approves | T3 |
| T5 | docs | ARC | docs (approval) | this plan, `docs/prd/README.md` (the row), `docs/modules/qc/form-templates/` (plan path) | `feature-plan`, `github-tracking` | – | After the start bundle: one commit `docs(plan): qc form templates approved`; `## GitHub` filled | T4 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_hold_actions/migration.sql`, `packages/shared/src/qc/incoming/incoming-hold-action.schema.ts` (new) and `.schema.test.ts` (new), `packages/shared/src/qc/incoming/incoming.schema.ts` and `.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, D14, H01, H06, L111, L212 | One contract-lock commit, in the two phases of `orchestrator` O4 (N1). The SQL has no `DROP`. Shared tests fail first: strict body, required nullable keys, 2.000 passes and 2.001 is refused at its field (AC14), trim before the bound, NUL refused, empty text becomes null; a stored result without the three new response fields still parses. Then `migrate deploy` and `migrate status` on the track databases, `bun run --cwd apps/api test:migration`, `bun run --cwd packages/shared gate`, `bun run check:parity`, `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T7 | contract | ARC | tests (reset) | `apps/api/src/test/setup.ts` | `backend-database`, `backend-testing` | L144, L290 | A probe under `/tmp/qc-form-templates/` inserts one text revision of a quality Hold and one of a quantity Hold on the track test database, then calls `resetDatabase`: it fails before the change and passes after (N2). Then `bun run --cwd apps/api typecheck` | T6 |
| T8 | contract | ARC | shared contract (rules) | `packages/shared/src/qc/incoming/inspection-form-calculation.ts` (new) and `.test.ts` (new) | `backend-endpoint`, `backend-testing` | FA10, D07, S10 | Shared tests fail first, one case per clause (N3): AC16, AC18 (12 and 0 issues), AC19–AC25, AC26 (corrected check), AC27, AC28 (with and without a quality check), a "Cek ulang" alone gives null, a corrected receipt gives null (AC29), a replaced Hold is not in the BA numbers, an old lot with an undecided rest is BELUM SELESAI. Then `bun run --cwd packages/shared gate` and the type check of T6 | T6 |
| T9 | contract | ARC | hand-off | this plan (Contract SHA, Fork SHA), `docs/prd/README.md` (`contract-locked`, `Next: BE, FE`) | none (hand-off) | – | One commit `docs(plan): record the contract SHA`; ledger row `hand-off ARC`, next BE and FE (Kujangga). ARC stops | T7, T8 |
| T10 | be | BE | tests (database) | `apps/api/src/test/qc/qc.fixture.ts`, `apps/api/src/test/qc/reset-database.test.ts`, `apps/api/src/test/migration/qc-hold-actions.migration.test.ts` (new) | `backend-database`, `backend-testing` | D13, D14, L009, L120, L290 | Reset cases with one revision per owner kind fail first (N2). The migration test proves I1–I6 of `data.md` by constraint or trigger name: two owners, no owner, a "Cek ulang" or Release owner, revision 1 without a text, a revision gap, an update, a delete, a text of 2.001. `bun run --cwd apps/api test src/test/qc/reset-database.test.ts`, `bun run --cwd apps/api test:migration`, `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service (reads) | `apps/api/src/modules/application/qc/incoming/internal/incoming-hold-action.shared.ts` (new), `apps/api/src/modules/application/qc/incoming/internal/{incoming-read,incoming-count-view,incoming-decision-view}.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/test/qc/incoming/incoming.hold-action-read.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.inspection-form.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | D07, D09, D10, S22, H06, L174 | New cases fail first (N4): current texts per Hold, null for a never-edited Hold, four nulls after a clear; 20 newest changes per lot across a quality and a quantity Hold, equal `changed_at`, and the previous texts of the first shown row outside the 20; the same query count for 1 and 5 lots; `inspection_form` of AC16, AC18, AC21, AC24, and AC29 from real rows; the list read and a stored result have no history and no form. `bun run --cwd apps/api test src/test/qc/incoming/` and `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/incoming.hold-action.service.ts` (new), `apps/api/src/modules/application/qc/incoming/incoming.{controller,route,schema}.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.{controller,route}.ts` (only when the route order needs it), `apps/api/src/modules/application/qc/internal/hold-lock.shared.ts` (new, N5), `apps/api/src/modules/application/qc/attachment/attachment.service.ts` (uses it), `apps/api/src/app.ts` (`OMIT_BODY`), `apps/api/src/test/qc/incoming/incoming.hold-action.{routes,}.test.ts` (new), `apps/api/src/test/middleware/request.logger.test.ts` | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | S01, S02, S03, S05, S10, S11, S26, D12, D14, A01, T01, T02, T08, L226 | New cases fail first: 401; AC11, AC12, and a missing PO category `read` 403; AC2, AC6, AC8, AC9, AC10, AC13, AC14 (422 with the field path); a corrected receipt refused; unchanged texts 400; a stale version 409 (AB3); a slug of another Incoming, a Release, and a "Cek ulang" 404 (AB4); 413 above the body limit; one activity log with the BA number and no text, none on a replay; no text in the request log for 200, 401, and 422 of both paths (AB8). `bun run --cwd apps/api test src/test/qc/incoming/ src/test/qc/attachment/ src/test/middleware/`, `bun run --cwd apps/api typecheck`, `bun run --cwd apps/web typecheck` | T11 |
| T13 | be | BE | tests (integrity) | `apps/api/src/test/qc/incoming/incoming.hold-action.race.test.ts` (new), `apps/api/src/test/qc/attachment/attachment.decision.test.ts`, and fixes in the T12 files | `backend-testing`, `backend-database` | D12, D14, S11, T07, T08, L233 | Held-lock cases: texts against a signed upload in both orders (AB2); texts against a check correction and a receipt correction in both orders (BR8), and a saved revision stays; two parallel sends of one key give one revision, one event, and one log (AB6); a replay after a lock, after a correction, and after an ended Hold gives the first result; a replay without the PO category gives 403; the same key for another Hold gives 409 `IDEMPOTENCY_CONFLICT`; an upload with the version from before a text change gives 409 and stores no file (AB7). Stock, lot status, and `held_qty` stay (AC8). `bun run --cwd apps/api test src/test/qc/incoming/ src/test/qc/attachment/` and `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | self-review, hand-off | `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`; evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit. After the CODE review loop is `APPROVED`, ARC merges the track; ledger row `hand-off BE`, next ARC (Kujangga). BE stops | T13 |
| T15 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming-hold-action.service.ts` (new), `apps/web/src/features/qc/incoming/use.incoming-hold-action.ts` (new), `apps/web/src/features/qc/incoming/incoming-hold-action-form.schema.ts` (new), `apps/web/src/features/qc/incoming/use.ba-upload.ts`, `apps/web/src/features/qc/penyerahan/use.penyerahan.ts`, their tests `apps/web/src/test/qc/incoming/{incoming-hold-action.service.test.ts,use.incoming-hold-action.test.tsx,incoming-hold-action-form.schema.test.ts,use.ba-upload.test.tsx}` (new) | `frontend-api-client`, `frontend-forms`, `frontend-testing`, `file-upload` | FA02, FD05, FF01, FF05, FQ08, FS10, FS12, L229 | Logic tests fail first: both calls with path and body; the converter trims and sends null for an empty text; 2.001 refused; a lost answer resends the same key, version, and texts; the four definite codes of `api.md` release the attempt; AB7: a refresh to version 8 behind an open upload still sends 7; the refusal ends the session and drops the files; a new opening takes 8; a change to 9 after that opening is refused again; a stored own file raises the version (N6). `bun run --cwd apps/web test:logic src/test/qc` and `bun run --cwd apps/web typecheck` | T9 |
| T16 | fe | FE | ui (texts) | `apps/web/src/features/qc/incoming/components/{hold-action-dialog,hold-action-provider}.tsx` (new), `apps/web/src/features/qc/incoming/components/{lot-ba-section,lot-documents-menu,decision-hold-panel,count-hold-panel,incoming-detail,incoming-lot-quantities,decision-ba-upload-dialog}.tsx`, `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx` (new), `apps/web/src/test/qc/incoming/{lot-documents-menu,decision-ba-upload-dialog}.test.tsx`, `apps/web/src/test/qc/penyerahan/penyerahan-ready.test.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing` | DS-O01, DS-M01, DS-M07, DS-W01, FF05, FU04, FU08, FU10, FS12, L217 | UI tests fail first: AC2 for a quantity Hold and the same for a quality Hold, AC6 (hidden with a signed file, back after the delete), AC7 on both pages, AC8 (from "Dokumen" of an ended Hold), AC10, AC14 (message at the field, a pasted 2.001 characters are not cut), AC29 (menu items), the action hidden per cell of the permission matrix, the stale state with "Tersimpan: <text>", and the notice of AB7 on both pages. `bun run --cwd apps/web test:ui src/test/qc` and `bun run --cwd apps/web typecheck` | T15 |
| T17 | fe | FE | ui (history) | `apps/web/src/features/qc/incoming/components/incoming-count-history.tsx`, `apps/web/src/features/qc/incoming/components/incoming-history-row.tsx`, `apps/web/src/test/qc/incoming/incoming-count-history.test.tsx` | `frontend-ui`, `frontend-testing` | FU04, FU08, FS03, L217 | UI tests fail first: AC13 ("A" and "B", the account, the time), a cleared text, two Holds in one lot, `<script>` shown as text (AB5). `bun run --cwd apps/web test:ui src/test/qc/incoming` and `bun run --cwd apps/web typecheck` | T16 |
| T18 | fe | FE | ui (BA print) | `apps/web/src/features/qc/incoming/prints/{lot-document,ba-hold-print,count-report-print}.ts`, `apps/web/src/features/qc/incoming/use.ba-hold-print.ts`, `apps/web/src/features/qc/penyerahan/{penyerahan-hold.ts,use.penyerahan.ts}`, `apps/web/src/lib/utils/print-report.ts` (N8), `apps/web/src/test/qc/incoming/{ba-hold-print,count-report-print}.test.ts`, `apps/web/src/test/lib/print-report.test.ts` | `print-report`, `frontend-testing` | DS-P01, FS03, L055, L272 | Logic tests fail first for both BA variants: AC1, AC2 (print part), AC3, AC4 (both clauses), AC5, four cleared texts print as AC3, "DIBATALKAN" for a corrected Hold and for a corrected receipt, `<script>` escaped (AB5 a), line breaks kept. `bun run --cwd apps/web test:logic src/test/qc src/test/lib/print-report.test.ts`, `bun run --cwd apps/web typecheck`; `visual: BA print with long texts` | T17 |
| T19 | fe | FE | ui (inspection form) | `apps/web/src/features/qc/incoming/prints/inspection-form-print.ts` (new), `apps/web/src/features/qc/incoming/use.lot-print.ts`, `apps/web/src/features/qc/incoming/components/lot-documents-menu.tsx`, `apps/web/src/test/qc/incoming/inspection-form-print.test.ts` (new), `apps/web/src/test/qc/incoming/lot-documents-menu.test.tsx` | `print-report`, `frontend-design`, `frontend-testing` | DS-P01, FA10, FS03, L217, L230 | Logic tests fail first, on the printed words of AC15, AC16, AC18–AC28, `<script>` in a note and in a test name (AB5 b), the four BA texts absent, no "√", "x", or "REJECT". UI tests: AC16 and AC17 menu item, AC29. Then each `ui.md` Elements row and permission matrix line is checked against the component. `bun run --cwd apps/web test:logic src/test/qc`, `bun run --cwd apps/web test:ui src/test/qc`, `bun run --cwd apps/web typecheck`, `bun run check:parity`; `visual: Pemeriksaan Barang Datang` | T18 |
| T20 | fe | FE | self-review, hand-off | `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`; evidence file; `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit. After the CODE review loop is `APPROVED`, ARC merges the track; ledger row `hand-off FE`, next ARC (Kujangga). FE stops | T19 |
| T21 | docs | ARC | docs | `docs/modules/qc/form-templates/` (status), `docs/modules/qc/final-decision/ui.md` (Prints: pointer to the new parts IV and V), `docs/prd/README.md` (`qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (two requests), `docs/product-context.md` (the new terms) | `module-documentation` | – | `rg -n "planned" docs/modules/qc/form-templates` has no open row; `bun run --cwd apps/api postman:validate`; links resolve; `bun scripts/check-parity.ts --strict` | T14, T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-12-22-qc-hold-texts-and-inspection-form.md` → Black box | `frontend-testing`, `backend-testing` | – | One row per AC1–AC29 and AB1–AB8, and a re-run of the signed BA upload on both pages; every row PASS | T22 |
| T24 | qa | QA | white box | the same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR24 with `path:line` and its test; evidence files PASS; CODE branch review `APPROVED` | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T23, T24 |
| T26 | qa | QA | hand-off | the same file → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push, draft PR, CI check); end stop to the user | T25 |

Notes:
- N1: `migrate dev` refuses a non-interactive session, so the main session writes the SQL with `migrate diff` (L085). The CHECKs and the
  triggers of `data.md` are added by hand in the same file. Take a timestamp after `20261221152205_qc_special_test`.
- N2: `setup.ts:39` and `qc.fixture.ts:49` truncate the frozen QC tables before the row deletes of decisions and counts. `qc_hold_actions`
  joins both lists, because its foreign keys restrict those deletes and its trigger refuses a row delete.
- N3: the function takes the lot projection and gives `inspection_form`. It uses `activeDecisions`, `lotSteps`, and
  `summarizeLotDecisions`, and copies none of them.
- N4: the history reads at most 20 rows per Hold through the unique index, then keeps 20 per lot (`data.md` → Reads).
- N5: `attachment.service.ts:190` `isClosedUnderLock` holds the correction rule. The part for a Hold, and the read of its active signed
  files, move to `qc/internal/hold-lock.shared.ts`. Both services call it. The behavior of the upload does not change.
- N6: `use.ba-upload.ts:82` sends the larger of the kept and the loaded version. The callers are `use.ba-upload.ts:143` (Incoming) and
  `use.penyerahan.ts:116`. The hook keeps the version of the opening, and only its own answers
  raise it. A stale refusal closes the session. `decision-ba-upload-dialog.test.tsx:183` proves the old retry in the open dialog; its case
  becomes the new opening (L234).
- N7: outside this plan. A review of PR #1068 reported that `count-lot-dialog.tsx` can send an older draft on the Release of a quantity Hold
  after another account changed the lot. It is reported on `staging` and not reproduced on `main`. It gets its own bugfix.
- N8: `print-report.ts` aligns the label of a line at its bottom. A long text needs its label at the top. Every other document keeps its
  print; `print-report.test.ts` proves this.

### Rule map (L007)

| Rule | Tasks |
|---|---|
| BR1, BR2, BR5–BR11 | T6, T10–T13 (server), T15–T17 (screen) |
| BR3, BR4 | T18 |
| BR12–BR24 | T8, T11 (server), T19 (print and menu) |
| AB1–AB4, AB6, AB8 | T12, T13 |
| AB5 | T17, T18, T19 |
| AB7 | T13, T15, T16 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` (Kujangga) | `feature/qc-ba-template` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `packages/shared/src/qc/incoming/` | `apps/web/`, `apps/api/src/modules/`, other test paths |
| be | `BE` (Kujangga) | `feature/qc-ba-template-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/app.ts` (`OMIT_BODY` only), `apps/api/src/test/qc/`, `apps/api/src/test/middleware/request.logger.test.ts`, `apps/api/src/test/migration/qc-hold-actions.migration.test.ts`, `docs/reviews/2026-12-22-qc-hold-texts-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts`, `docs/prd/README.md` |
| fe | `FE` (Kujangga) | `feature/qc-ba-template-fe` | `apps/web/src/features/qc/`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/qc/`, `apps/web/src/test/lib/print-report.test.ts`, `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` | `apps/api/`, `packages/`, `docs/prd/README.md` |
| docs | `ARC` (this session) | `feature/qc-ba-template`, after the tracks merge | `docs/modules/qc/`, `docs/prd/README.md`, `docs/product-context.md`, the Postman collection, the ledger | `apps/*/src/`, `packages/` |
| qa | `QA` (Kujangga) | `feature/qc-ba-template`, after the records commit | `docs/qa/2026-12-22-qc-hold-texts-and-inspection-form.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING`
- Transport: orca
- Orchestrator: this session, claude:claude-opus-5-6
- Doc author: this session, claude:claude-opus-5-6
- Doc reviewer: codex:gpt-6.3-astra effort high, read-only in a detached review worktree (L274)
- Main executor (contract): claude:claude-opus-5-6 (user 2026-12-22)
- Parallel executors: `be = claude:claude-opus-5-6; fe = claude:claude-opus-5-6` (user 2026-12-22)
- Code reviewer: codex:gpt-6.3-astra effort high; fallback agy:gemini-4-neon-high (user 2026-12-22)
- Review cap: 5
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-22-qc-hold-texts-and-inspection-form.md`; black box AC1–AC29 and AB1–AB8, white box BR1–BR24
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `63743280d`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (O3, after the approval)

## GitHub

- Milestone: `PENDING`
- Issues: `PENDING`
- Branch cleanup: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-6 | `5910d966d` → `7fd4a275a` | – | – | Every BR has an AC, each refusing rule has a negative AC, every Elements row names its data (README `## Ready`) |
| DESIGN r1 | – | codex:gpt-6.3-astra high | `7fd4a275a` → `b26035a00` | orca worker-start | 0 | REVISE, 16 findings, all accepted (`docs/reviews/2026-12-22-qc-hold-texts-design-r1.md`) |
| DESIGN r2 | – | codex:gpt-6.3-astra high | `b26035a00` → `7772b4887` | orca worker-start | 0 | REVISE, 6 findings, all accepted (`-design-r2.md`) |
