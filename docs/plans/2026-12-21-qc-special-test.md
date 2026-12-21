# Plan: QC special test (Uji Khusus)

Date: 2026-12-21 · Branch: `feature/qc-special-test` (flow §2.0) · Tier: Full
Modules: [qc/special-test](../modules/qc/special-test/README.md); touches
[qc/final-decision](../modules/qc/final-decision/README.md), [qc/lot-inspection](../modules/qc/lot-inspection/README.md),
[qc/sampling-standard-simplify](../modules/qc/sampling-standard-simplify/README.md), and the Purchasing REJECT follow-up (`purchase`)

## Change brief

- "Cek Kualitas" adds the tick "Ada uji khusus" and 1–3 special tests next to the visual test (README BR1–BR4). Each special test
  has its own plan from the sampling standard version that holds the new mark "Default Uji Khusus", or a chosen version with a reason
  (BR5–BR7).
- The recommendation, the outcome choice, and the photo rules read every test (BR9, BR10, BR24). REJECT and the sorting base count
  the visual and the non-destructive lines only (BR13, BR14).
- A destructive test ("Uji merusak sampel") posts its units as one `CONSUMPTION` Goods Issue at the save (BR11). It waits for the
  count and is refused for a lot in the destination warehouse or a full-inspection plan (BR12). The samples of all tests fit the
  undecided quantity (BR21).
- Follow-ups: "Tolak seluruh lot" with a special balance (BR22), a correction keeps the Goods Issue (BR19), a reversal only while the
  lot is undecided (BR23), the Purchasing follow-up shows only REJECT lines (BR13).
- Design: [ui.md](../modules/qc/special-test/ui.md), [api.md](../modules/qc/special-test/api.md),
  [data.md](../modules/qc/special-test/data.md), [flow.md](../modules/qc/special-test/flow.md). DESIGN review closed APPROVED in
  round 5 (`docs/reviews/2026-12-21-qc-special-test-design-r1.md` … `-r5.md`).
- Non-goals: a mandatory special test per RM item (issue 1028), measured values or pass/fail per unit, a clear action for the mark,
  a migration of the other `useQCMutation` hooks (FS12 backlog B5 moves only "Balik").

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready stop passed (2026-12-21, again after review r1); SA self-review row | ARC (Kujangga) |
| ARC | Kujangga | T4–T8, T26, T27 | `self-review ARC` row; approval record; contract SHA (migration, shared schemas, shared rules) with the shared gate, parity, migration tests, and both app type checks green; records commit | BE, FE (Kujangga); after T27: QA (Kujangga) |
| BE | Kujangga | T9–T17 | `be` tasks in the ledger, affected API tests and the API type check green, BE security evidence file, `be` CODE review `APPROVED` | ARC (Kujangga) |
| FE | Kujangga | T18–T25 | `fe` tasks in the ledger, affected web tests and the web type check green, FE security evidence file, `fe` CODE review `APPROVED` | ARC (Kujangga) |
| QA | Kujangga | T28–T31 | Full gate on the final commit, CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA part. It is not
a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/special-test/README.md` (BR1–BR24, AC1–AC45, AB1–AB12), `docs/modules/qc/special-test/ui.md` (Screen flow, Elements, Permission matrix) | `feature-discovery`, `module-documentation` | – | Ready stop in README `## Ready` (`5a1cafdf7`; again after review r1 at `ff8028711`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rule that refuses has a negative AC, every Elements row names its data and endpoint | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger row `hand-off SA`, next ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` on the plan commit that the PLAN review approves: plan checklist, every endpoint has a consumer, plan-checks greps (N7) | T3 |
| T5 | docs | ARC | docs (approval) | this plan (`Execution Context`: mode, approval), `docs/prd/README.md` (the row: `planned`, `Next: ARC`), `docs/modules/qc/special-test/` (the `planned` placeholders get this plan path) | `feature-plan`, `github-tracking` | – | After the PLAN review `APPROVED` and the start bundle. One commit `docs(plan): qc special test approved`; `## GitHub` filled (milestone, one issue per track) | T4 |
| T6 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_qc_special_test/migration.sql`, `apps/api/src/test/setup.ts` (reset, N6), `packages/shared/src/enums.ts`, `packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts` and `.schema.test.ts`, `packages/shared/src/qc/incoming/incoming-decision.schema.ts` and `.schema.test.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts` and `.schema.test.ts`, `packages/shared/src/qc/issue/issue.schema.ts` and `.schema.test.ts` | `backend-database`, `backend-endpoint`, `file-upload` | D01, D11, D12, D13, D14, H01, H06, H07, S06, S10, S13, S19, L111, L212, L599 | One contract-lock commit (L111), migration in the two phases of `orchestrator` O4 (N1). Shared tests fail first: the special test item (1–3, strict, name 1–100 trimmed and unique ignoring case, `total_issue_qty` whole 0..n, whole lines above 0 that sum to it, reason only with a slug; AC4–AC9, AB1), the optional response fields (`is_special_default`, `special_default_slug`, `special_plan`, `special_test_blockers`, `special_sample_qty`, `special_tests`, `special_test_position`, `lot_code`, `special_test`, `reversal_blocked`), `purpose` on the plan query, `SPECIAL_DEFAULT_SET` in the exact event list (N7). Then from `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T7 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/decision-calculation.ts` and `.test.ts`, `packages/shared/src/qc/incoming/final-decision-calculation.ts` and `.test.ts`, `packages/shared/src/qc/incoming/incoming-decision.schema.ts` (the item rule function) and `.schema.test.ts` | `backend-endpoint`, `backend-testing` | S10, D14, L235 | Shared tests fail first (N2): the outcome rule opens with an issue in any test (AC43, BR24); REJECT and the sorting base count visual and non-destructive lines once on the sample owner, never reference lines (AC30, AC31 numbers, BR13, BR14: L1 → Issue Kualitas 3, base 984); the recommendation is HOLD at Re of any test (AC19, AC20); `canRejectLot` and `lotQualityStatus` use `accepted_qty − special_sample_qty` (AC41: 987 + 13 = 1.000 is REJECT); `rejectedByCount` keeps `accepted_qty` (AC31 Issue Kuantitas 0); BR21 sum check (AC29: 39 refused, 26 passes). Then `bun run --cwd packages/shared gate`, `bun run check:parity`, `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T6 |
| T8 | contract | ARC | hand-off | this plan (`Execution Context`: Contract SHA) | none (hand-off) | – | T6 and T7 green. One metadata commit `docs(plan): record the contract SHA`; ledger row `hand-off ARC`, next BE and FE (Kujangga), with the caller list of N7. ARC stops | T7 |
| T9 | be | BE | tests (database) | `apps/api/src/test/qc/qc.fixture.ts` (reset order, N6), `apps/api/src/test/migration/qc-special-test.migration.test.ts` (new), `apps/api/src/test/qc/sampling-standard/sampling-standard.database.test.ts` | `backend-database`, `backend-testing` | D13, D14, T01, L137, L290, L599 | New database tests fail first on a DB without T6 and pass on it: AB12 (each forged write fails at commit: an issue on a non-destructive test, a changed item condition, a second item, a lot inserted with `special_sample_qty` 13, a special issue without the balance, a balance without an issue), a valid post then reversal passes, the unique name index (BR3), the frozen special test row (S13), a published version may change `is_special_default` and may not be archived while marked (BR6), the `SPECIAL_DEFAULT_SET` event insert, the lot REJECT CHECK with the balance (BR22). Then `bun run --cwd apps/api test src/test/qc/sampling-standard src/test/migration/qc-special-test.migration.test.ts` and `bun run --cwd apps/api typecheck` (L319) | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.{service,controller,route}.ts`, `apps/api/src/modules/application/qc/internal/sampling-standard.shared.ts`, `apps/api/src/test/qc/sampling-standard/sampling-standard.{routes,service,idempotency,locks}.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S05, S10, S11, D12, D14, A01, T02, T09 | New cases fail first: AC11 (the mark moves A → B; one `SPECIAL_DEFAULT_SET` event; activity log), AC12 (403 without `qc:sampling-standard:publish`; 401 without a token), AC13 (archive of the marked version 409 `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT`), AC14 (DRAFT 409 `SAMPLING_STANDARD_NOT_PUBLISHED`), replay 200 with the same key, `STALE_VERSION` after replay, `IDEMPOTENCY_CONFLICT` for another body, a parallel move keeps one mark, `special_default_slug` on the detail and `is_special_default` on the list. Then `bun run --cwd apps/api test src/test/qc/sampling-standard` and `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service (reads, plans) | `apps/api/src/modules/application/qc/internal/sampling-plan.calc.utils.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts` (plan read), `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-view.shared.ts`, `apps/api/src/test/qc/incoming/incoming.sampling-plan.test.ts`, `apps/api/src/test/qc/incoming/incoming.decision-view.test.ts`, `apps/api/src/test/qc/sampling-standard/sampling-plan.calc.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | S10, D09, H06, T01, L174 | New cases fail first: the special plan key (N5) differs from the visual key and changes when the mark moves (AC10 key part); `sampling-plans?purpose=SPECIAL` with its permissions (403 without `qc:incoming:sampling-choose`, 401); the lot read gives `special_plan` (AC2: 13 pcs, Ac 0) or null without a mark, `special_test_blockers` (`NOT_COUNTED`, `DESTINATION`; a `DIRECT` lot in Gudang QC has none), `special_sample_qty`; a lot without a plan has no `special_plan` (AC18 read part); the decision view gives `special_tests` and `special_test_position` and keeps special Goods Issues out of `samples` (N8); a stored result from before the change still parses (H06). Then `bun run --cwd apps/api test src/test/qc/incoming/incoming.sampling-plan.test.ts src/test/qc/incoming/incoming.decision-view.test.ts src/test/qc/sampling-standard/sampling-plan.calc.test.ts` and `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | service (write) | `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-photos.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-lock.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-stored-result.shared.ts`, `apps/api/src/test/qc/incoming/incoming.decision-body.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.special-test.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.special-test.routes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing`, `file-upload` | S01, S05, S06, S10, S11, S13, S19, D12, D14, T01, T08, T11, L121 | New cases fail first, through the route and the service: AC4, AC5 (empty array), AC6, AC7, AC8, AC9, AB1 (unknown field 422); AC15 (chosen version stored with reason), AC16 and AB3 (403, nothing saved), AB4 (403 without the PO category grant), AC17 (422 `QC_SPECIAL_DEFAULT_MISSING`), AC18 (422 `QC_SPECIAL_TEST_NOT_ALLOWED`; also on `REJECT_LOT` and on a follow-up without a new sample), AC10 and AB7 (409 `SAMPLING_PLAN_CHANGED`), AC19–AC21 (recommendation and deviation reason), AC43 (outcome with an issue in a special test only), AC22 (5 + 5 photos), AC23 and AB5 (6 photos in one test or 4 tests refused before any upload: the storage spy sees no call), AC24 (HOLD line of a special test without a photo), AC29 (422 `QC_SPECIAL_SAMPLE_ABOVE_LOT`), AC37 (no tick: as today, the visual key only), the check order of N4 (an old stored request with 6 photos over two lines replays; a new code after the replay lookup), positions visual first then tests 1–3 (N2). Then `bun run --cwd apps/api test src/test/qc/incoming` and `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | service (stock) | `apps/api/src/modules/application/qc/internal/goods-issue.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.decision.service.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts`, `apps/api/src/test/qc/incoming/incoming.special-test-issue.test.ts` (new), `apps/api/src/test/qc/incoming/incoming.special-test.race.test.ts` (new), `apps/api/src/test/qc/issue/issue.service.test.ts` | `backend-database`, `backend-testing` | D12, D13, D14, S10, S11, S12, T07, T08, L167 | New cases fail first (N3): AC25 (one `CONSUMPTION` `SAMPLING` Goods Issue of 13 from HOLD in Gudang QC, server `recipient_name`, `reason`, `purpose_detail`; `hold_qty` 987; `special_sample_qty` 13), AC27 (no `qc:issue` key needed), AC28 and AC38 and AC39 (422 `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` with the reasons `FULL_INSPECTION`, `NOT_COUNTED`, `DESTINATION`; BR12 before BR21 on the lot of 10), AC39 positive (a `DIRECT` lot in Gudang QC posts from HOLD; a manual Goods Issue of HOLD on the same lot is still refused), two destructive tests share one number allocation, AB2 (same key twice and in parallel: one decision, one Goods Issue per test), AB9 (a manual Goods Issue and a destructive check in parallel: `hold_qty` never below 0), AB6 (no Goods Issue on a refusal). Then `bun run --cwd apps/api test src/test/qc/incoming src/test/qc/issue` and `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | service (follow-ups) | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-correction.shared.ts`, `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts`, `apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts`, `apps/api/src/modules/application/qc/issue/issue.{service,schema}.ts`, `apps/api/src/test/qc/incoming/incoming.special-test-followup.test.ts` (new), `apps/api/src/test/qc/issue/issue.routes.test.ts`, `apps/api/src/test/qc/issue/issue.service.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D12, D14, S10, S12, T01, T09, L174 | New cases fail first: AC33 (Mulai Cek 2 takes a new sample and a new Goods Issue), AC40 (Release from the follow-up posts nothing; 987 stays), AC41 (Tolak seluruh lot: REJECT 987, lot REJECT; also after the AC35 correction and a new HOLD), AC35 and AB8 (correction succeeds; the Goods Issue stays `POSTED`; `hold_qty` stays 987), AC42 and AB10 (reversal before the final decision: 1.000 undecided and balance 0; after the final decision or Tolak seluruh lot: 409 `QC_SPECIAL_SAMPLE_LOT_DECIDED`), the Goods Issue list gives `lot_code` and `special_test` in one batched query, the detail gives `special_test` and `reversal_blocked`; 401 on both reads. Then `bun run --cwd apps/api test src/test/qc` and `bun run --cwd apps/api typecheck` | T13 |
| T15 | be-purchase | BE | service (REJECT lines) | `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `apps/api/src/test/purchase/po/po.reject-followup.test.ts`, `apps/api/src/test/purchase/po/reject-followup.fixture.ts`, `apps/api/src/test/qc/incoming/incoming.reject-followup.test.ts`, `apps/api/src/test/qc/incoming/incoming.final-decision.test.ts` | `backend-endpoint`, `backend-testing` | S10, D09, T01, L174 | New cases fail first: AC44 and AB11 (the follow-up of the AC31 lot shows the 3 visual lines and their photos, not the destructive line); AC30 (REJECT counts a non-destructive line); AC31 API (Keputusan Akhir: Issue Kualitas 3, Issue Kuantitas 0, Good 984, no special line in `samples`); AC36 (stored tests unchanged after a version archive and a mark move). Then `bun run --cwd apps/api test src/test/purchase/po src/test/qc/incoming/incoming.reject-followup.test.ts src/test/qc/incoming/incoming.final-decision.test.ts` and `bun run --cwd apps/api typecheck` | T14 |
| T16 | be | BE | self-review | `docs/reviews/2026-12-21-qc-special-test-be-security.md` | `backend-security-review` | – | Ledger row `self-review BE`: evidence file written (the internal `specialTestHold` option, the strict item, the photo count before upload, the triggers of AB12), `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T15 |
| T17 | be | BE | hand-off | – | none (hand-off) | – | `be` CODE review loop `APPROVED`; ledger row `hand-off BE`, next ARC (Kujangga). BE stops | T16 |
| T18 | fe | FE | api-client | `apps/web/src/features/qc/sampling-standard/{sampling-standard.service,sampling-standard.queries,use.sampling-standard}.ts`, `apps/web/src/features/qc/incoming/{incoming-decision.service,incoming.queries,use.incoming-decide}.ts`, `apps/web/src/features/qc/issue/{issue.service,issue.queries,use.issue}.ts`, `apps/web/src/test/qc/sampling-standard/{sampling-standard.service.test.ts,use.sampling-standard.test.tsx}`, `apps/web/src/test/qc/incoming/{incoming-decision.service.test.ts,use.incoming-decide.test.tsx}`, `apps/web/src/test/qc/issue/{issue.service.test.ts,use.issue.test.tsx}` | `frontend-api-client`, `frontend-testing` | FA02, FD05, FQ07, FQ08, FS10, FS12, L229 | Logic tests fail first: the service calls of `set-special-default` and `sampling-plans?purpose=SPECIAL` (whole call list with path and `isCurrent`); `set-special-default` uses `useCommandOutcome` with the post-replay codes of `set-default`, 429 and `IDEMPOTENCY_CONFLICT` stay uncertain, a replay success refetches the detail (ui.md States); `archive` adds `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT`; the decide hook adds the four new post-replay codes; `useIssueReverse` becomes a page-owned `useQCCommand` with `isCurrent` and its post-replay codes, and a lost answer keeps reason, version, and key (N9). Then `bun run --cwd apps/web test:logic src/test/qc` and `bun run --cwd apps/web typecheck` | T8 |
| T19 | fe | FE | ui | `apps/web/src/features/qc/sampling-standard/components/{sampling-standard-page,sampling-standard-actions,sampling-standard-list-table,sampling-standard-info}.tsx`, `apps/web/src/features/qc/sampling-standard/sampling-standard.labels.ts`, `apps/web/src/test/qc/sampling-standard/{sampling-standard-page,sampling-standard-list-page}.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-B01, DS-M03, DS-W04, FU08, FD06 | UI tests fail first: AC11 UI (badge "Default Uji Khusus" moves), AC45 (first mark asks the ConfirmDialog with "Jadikan Default Uji Khusus" and "Batal"; a move asks nothing), the action hidden without `qc:sampling-standard:publish`, archive refusal message (AC13). Then `bun run --cwd apps/web test:ui src/test/qc/sampling-standard` and `bun run --cwd apps/web typecheck`; `visual: Standar Sampling` | T18 |
| T20 | fe | FE | form | `apps/web/src/features/qc/incoming/{incoming-decision-form.schema,incoming-decision-forms,incoming-decision-plans,use.incoming-decision-form,defect-photo-copy}.ts`, `apps/web/src/test/qc/incoming/{incoming-decision-form.schema.test.ts,incoming-forms.test.ts,incoming-decision-plans.test.ts,use.incoming-decision-form.test.tsx,defect-photo-copy.test.ts}` | `frontend-forms`, `frontend-api-client`, `frontend-testing`, `file-upload` | FF01, FF05, FD05, FA02, FS10, L216 | Logic tests fail first: the form extends the shared item; the converter sends `special_tests` only with the tick and never a quantity (AB1); AC5 (tick without a card: "Tambahkan minimal satu uji khusus"), AC6, AC7, the photo cap per test (AC23 count), the plan cache per purpose and version with a gone version clearing only its card (`isSamplingVersionGone`), the blockers map to the tick reasons (AC28, AC38, AC39), the outcome and recommendation from the T7 rules (AC19, AC43), the draft keeps the special tests. Then `bun run --cwd apps/web test:logic src/test/qc` and `bun run --cwd apps/web typecheck` | T18 |
| T21 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/special-test-card.tsx` (new), `apps/web/src/features/qc/incoming/components/{incoming-decision-dialog,incoming-decision-lot,decision-recommendation,decision-defect-lines,lot-outcome-field,incoming-decision-standard}.tsx`, `apps/web/src/test/qc/incoming/incoming-special-test.test.tsx` (new), `apps/web/src/test/qc/incoming/{incoming-decision-dialog,incoming-decision-defects,incoming-decision-hold}.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing`, `file-upload` | DS-F04, DS-O01, DS-O02, DS-M01, DS-M07, DS-W01, FU01, FU04, FU08, FU10 | UI tests fail first: AC1, AC2 (13 pcs, Diterima 0, Ditahan 1), AC3 ("Paling banyak 3 uji khusus"), AC5–AC7 messages at their fields, AC10 ("Tampilkan Rencana Terbaru" refreshes every card), AC15 (Ubah Standar with reason), AC17 (tick off with its hint), AC18 (no tick for a lot without a plan), AC19 (recommendation names the test), AC23 and AC24 messages, AC28, AC38, AC39 (tick off with each reason), AC29 message, AC43 (outcome shows with a special issue only), a lost answer keeps the form locked with "Kirim Ulang". Then `bun run --cwd apps/web test:ui src/test/qc/incoming` and `bun run --cwd apps/web typecheck`; `visual: Cek Kualitas` | T20 |
| T22 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/{incoming-decision-history,decision-hold-panel,hold-recheck-card,final-samples,incoming-final-dialog,lot-check-view}.tsx`, `apps/web/src/features/qc/incoming/incoming-final-form.schema.ts`, `apps/web/src/features/qc/incoming/prints/{ba-hold-print,quality-report-print}.ts`, `apps/web/src/test/qc/incoming/{incoming-decision-history,incoming-final-dialog,incoming-detail-decision}.test.tsx`, `apps/web/src/test/qc/incoming/{ba-hold-print,quality-report-print,incoming-final-form.schema}.test.ts` | `frontend-ui`, `frontend-testing`, `print-report` | FS03, FS06, FU04, FU08, DS-G03, L217 | Tests fail first: AC30 and AC31 UI (Issue Kualitas 3, Issue Kuantitas 0, Good 984, no "Sampel uji khusus" line), AC32 (Hold: base 984, hint of BR15), AC33 (Mulai Cek 2 form empty), AC34 (BA: held 987, the test with version, 13 pcs, Ac 0 / Re 1, Jumlah cacat 1, its photo, "Unit rusak karena uji: 13 pcs"), AC35 Riwayat text "Goods Issue uji khusus tetap keluar: 13 Pcs", AC36 (Riwayat and Laporan Kualitas show the stored tests), AC41 (BA after Tolak seluruh lot), Laporan Kualitas rows per test with escaped values (FS03). Then `bun run --cwd apps/web test:ui src/test/qc/incoming`, `bun run --cwd apps/web test:logic src/test/qc/incoming`, and `bun run --cwd apps/web typecheck`; `visual: Keputusan Akhir, BA, Laporan Kualitas` | T21 |
| T23 | fe | FE | ui | `apps/web/src/features/qc/issue/components/{issue-list-table,issue-detail}.tsx`, `apps/web/src/features/purchase/po/components/{po-reject-followups,po-reject-followup-dialog}.tsx`, `apps/web/src/test/qc/issue/issue-detail.test.tsx`, `apps/web/src/test/qc/issue/issue-list-table.test.tsx` (new), `apps/web/src/test/purchase/po/po-reject-followup.test.ts` | `frontend-ui`, `frontend-testing` | FU04, FU08, FS12, DS-G02, DS-M07, L230 | UI tests fail first: AC42 FE ("Balik" off with "Lot sudah diputuskan" from `reversal_blocked`; a refusal reloads the detail), the list row shows the lot code and the mark "Uji khusus", AC44 UI (the follow-up shows only REJECT lines). Each `ui.md` Elements row and each permission matrix line is checked against its component (L230). Then `bun run --cwd apps/web test:ui src/test/qc/issue src/test/purchase/po`, `bun run --cwd apps/web test:logic src/test/purchase/po`, `bun run check:parity`, and `bun run --cwd apps/web typecheck`; `visual: Goods Issue list and detail, PO REJECT follow-up` | T19, T22 |
| T24 | fe | FE | self-review | `docs/reviews/2026-12-21-qc-special-test-fe-security.md` | `frontend-security-review` | – | Ledger row `self-review FE`: evidence file written (no quantity from the client, print escaping, `isCurrent` on the moved reversal), `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` PASS after its commit | T23 |
| T25 | fe | FE | hand-off | – | none (hand-off) | – | `fe` CODE review loop `APPROVED`; ledger row `hand-off FE`, next ARC (Kujangga). FE stops | T24 |
| T26 | docs | ARC | docs | `docs/modules/qc/special-test/` (planned items to `implemented`), `docs/modules/qc/final-decision/README.md` and `docs/modules/qc/lot-inspection/README.md` (each replaced rule points to special-test, N8), `docs/prd/README.md` (the row: `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (`set-special-default`), `docs/product-context.md` (Uji Visual, Uji Khusus, Uji merusak sampel, Default Uji Khusus), `docs/DESIGN.md` (Known Deviations: Cek Kualitas dialog, DS-F04), `docs/testing/agent-transport-probes.md` (Codex 0.179.0 reviewer on Orca 1.4.314, pass in use) | `module-documentation` | – | `rg -n "planned \(docs/plans/2026-12-21-qc-special-test" docs/modules/qc` has no hit; `bun run --cwd apps/api postman:validate` passes; the four terms and the DS-F04 row exist | T17, T25 |
| T27 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger row `hand-off ARC (records)`, next QA (Kujangga). ARC stops | T26 |
| T28 | qa | QA | black box | `docs/qa/2026-12-21-qc-special-test.md` → Black box | `frontend-testing`, `backend-testing` | – | After the full gate and the CODE branch review `APPROVED`. One row per AC1–AC45 and AB1–AB12, plus the re-run rows of N8; every row PASS | T27 |
| T29 | qa | QA | white box | `docs/qa/2026-12-21-qc-special-test.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One row per BR1–BR24 and per replaced rule of N8, with the code path and its test; security evidence files PASS | T27 |
| T30 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T28, T29 |
| T31 | qa | QA | hand-off | `docs/qa/2026-12-21-qc-special-test.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR + CI check); end stop to the user | T30 |

T6 is the contract lock: one task and one commit for the migration, the enum, and the shared schemas (L111). T7 adds the shared
pure rules before the hand-off SHA, because `packages/shared` belongs to `ARC` (`docs/team.md` → Path ownership).

### AC map (L007, L217, L268)

| AC or AB | Tasks and tests |
|---|---|
| AC1, AC3 | T21 FE UI |
| AC2 | T11 API (plan), T21 FE UI |
| AC4, AC8, AC9 | T6 shared, T12 API |
| AC5, AC6, AC7 | T6 shared, T12 API, T20 FE logic, T21 FE UI |
| AC10, AB7 | T11 API (key), T12 API (409), T21 FE UI |
| AC11 | T10 API, T19 FE UI |
| AC12, AC14 | T10 API |
| AC13 | T9 DB, T10 API, T19 FE UI |
| AC15 | T12 API, T21 FE UI |
| AC16, AB3, AB4 | T12 API |
| AC17, AC18 | T11 API (read), T12 API, T21 FE UI |
| AC19 | T7 shared, T12 API, T20 FE logic, T21 FE UI |
| AC20, AC21, AC22 | T7 shared (AC20), T12 API |
| AC23, AB5 | T12 API, T20 FE logic, T21 FE UI |
| AC24 | T12 API, T21 FE UI |
| AC25, AC27, AB2, AB6, AB9 | T13 API |
| AC26, AB1 | T6 shared, T12 API, T20 FE logic |
| AC28, AC38, AC39 | T13 API, T20 FE logic, T21 FE UI |
| AC29 | T7 shared, T12 API, T21 FE UI |
| AC30, AC31 | T7 shared, T15 API, T22 FE UI |
| AC32, AC34 | T22 FE (UI, print) |
| AC33, AC40 | T14 API, T22 FE UI (AC33) |
| AC35, AB8 | T14 API, T22 FE UI (Riwayat) |
| AC36 | T15 API, T22 FE UI |
| AC37 | T12 API |
| AC41 | T7 shared, T9 DB, T14 API, T22 FE print |
| AC42, AB10 | T14 API, T23 FE UI |
| AC43 | T7 shared, T12 API, T20 FE logic, T21 FE UI |
| AC44, AB11 | T15 API, T23 FE UI |
| AC45 | T18 FE logic, T19 FE UI |
| AB12 | T9 DB |

### Notes

- **N1 (T6).** Today `qc_decision_sampling_plans` holds one plan per decision (`schema.prisma:4125-4148`), the published-frozen
  trigger compares every column but five (migration `20261210090100_qc_sampling_standard_simplify:115-127`), and the event states
  CHECK lists each type (`:268-282`). T6 writes the Prisma part (new model, four columns, enum value), then the main session runs
  `migrate dev --create-only` (or `migrate diff` when non-interactive, L085). The worker adds by hand, in the same `migration.sql`:
  the unique name index, the partial unique index and the published CHECK of `is_special_default`, the CHECKs of data.md → Data
  rules, the `qc_issues` CHECK, the replaced trigger function and event CHECK, the `qc_lots` REJECT CHECK, and the deferred
  constraint triggers of data.md (insert of tests; insert and update of `qc_issues`; insert, update, delete of `qc_issue_items`;
  the balance match). Phase B removes any `DROP` outside the change. L599 applies.
- **N2 (T7, T12).** Today `decision-calculation.ts:89-95,111-117` counts every line of the sample owner, `:131-139` and `:163-167`
  compare with `accepted_qty`, and the item rule at `incoming-decision.schema.ts:104-106` opens the outcome only on a visual Total
  Reject. T7 gives each line its test identity, filters destructive lines, subtracts `special_sample_qty` only in the reject and
  status rules, and reads any test in the item rule. `final-decision-calculation.ts:62` keeps `accepted_qty`. T12 numbers the lines
  once per decision, visual first.
- **N3 (T13).** Today `postGoodsIssues` runs `assertNoFinalDecisionWaits` for non-`DIRECT` HOLD lines (`goods-issue.shared.ts:158`)
  and refuses non-GOOD lines of a `DIRECT` lot (`:162-165`); `postGoodsIssueBatch` (`:236-237`) passes no option. T13 adds one
  internal option, `specialTestHold`, that the decision service alone passes: it skips the wait check for the issues of this check
  and allows HOLD for a `DIRECT` lot with `stock_place = QC_WAREHOUSE`. The Goods Issue routes never pass it (a route test proves
  it). The same transaction raises `special_sample_qty`. The issue fields follow `incoming-decision-posting.shared.ts:137-140`.
- **N4 (T12).** Today the service parses, checks access, hashes, and looks up the replay before the photo checks
  (`incoming.decision.service.ts:184-196`), and `lockDecidableLot` reads the replay again under the locks
  (`incoming-lock.shared.ts:78`). T12 keeps that order: the new photo counts run after the first lookup and before the upload; BR12,
  BR21, the default and allowed checks run under the lot lock. The request hash adds `special_tests` only when present (S11).
- **N5 (T11).** Today the visual plan key is built from `[slug, version_number, name, is_default]` in `sampling-plan.calc.utils.ts`.
  T11 builds the special key as `["SPECIAL", slug, version_number, name, is_special_default]`. The visual key is unchanged (H06).
- **N6 (T6, T9).** Today `apps/api/src/test/setup.ts:58-61` truncates the decision child tables and deletes issues before decisions;
  `apps/api/src/test/qc/qc.fixture.ts` deletes the same rows. T6 adds `qc_decision_special_tests` to the setup reset before
  `qc_decisions` and after `qc_issues` (ARC owns `setup.ts`). T9 does the same in `qc.fixture.ts` (BE). L290.
- **N7 (T4, T6, T8).** Plan-checks greps (2026-12-21): the exact event list is asserted in
  `packages/shared/src/qc/sampling-standard/sampling-standard.schema.test.ts:71` (T6). The API writes each event type by name
  (`sampling-standard.service.ts:593`); the web app has no narrowing of the event list. Test resets of the new FK targets:
  `apps/api/src/test/setup.ts` (T6), `apps/api/src/test/qc/qc.fixture.ts` (T9). Constraint-name lists: the migration tests read
  their own scratch schemas and do not list the new objects. No permission key is added, so `permission-scopes.ts` is not touched.
  `useIssueReverse` callers: `issue-detail.tsx:40`, `use.issue.test.tsx:83`, `issue-detail.test.tsx:22` (T18, T23).
- **N8 (T26, T28, T29).** Replaced rules (README → Rules that this change replaces): final-decision BR12, BR13, BR14–BR17, BR53;
  lot-inspection BR48, BR55. T26 marks each in its module README with a pointer to special-test. QA re-runs one case per replaced rule.
- **N9 (T18).** Today `useIssueReverse` is a `useQCMutation` (`use.issue.ts:81-87`) and its key changes with the payload
  (`qc-mutation.ts:15-18`). FS12 backlog B5 asks a touched hook to adopt the outcome layer. T18 moves only this hook to a page-owned
  `useQCCommand`, as `useIssueReturn` (`use.issue.ts:57-69`); `useIssueReverseReturn` and `useIssueReverseSettlement` stay.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder (Kujangga); executor claude:claude-opus-5-5 | `feature/qc-special-test` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `packages/shared/src/qc/`, `packages/shared/src/enums.ts` (no route, flow §6.2). `ARC` keeps these after the lock | `apps/web/`, `apps/api/src/modules/`, other `apps/api/src/test/` paths |
| be | `BE` holder (Kujangga); executor claude:claude-opus-5-5 | `feature/qc-special-test-be` | `apps/api/src/modules/application/qc/`, `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`, `apps/api/src/test/qc/`, `apps/api/src/test/purchase/po/` (the reject follow-up files), `apps/api/src/test/migration/qc-special-test.migration.test.ts` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/setup.ts` |
| fe | `FE` holder (Kujangga); executor claude:claude-opus-5-5 | `feature/qc-special-test-fe` | `apps/web/src/features/qc/`, `apps/web/src/features/purchase/po/components/po-reject-followup*.tsx`, `apps/web/src/test/qc/`, `apps/web/src/test/purchase/po/po-reject-followup.test.ts` | `apps/api/`, `packages/` |
| docs | plan owner (`ARC`, this orchestrator session) | `feature/qc-special-test`, after the tracks merge | `docs/modules/qc/`, `docs/prd/README.md`, `docs/product-context.md`, `docs/DESIGN.md`, `docs/testing/agent-transport-probes.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | `QA` holder (Kujangga) | `feature/qc-special-test`, after the records commit | `docs/qa/2026-12-21-qc-special-test.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

T15 is a second backend module (`purchase`) on the same `be` worktree: one BE worker, no shared file with another track.

## Execution Context

- Execution mode: `PENDING`
- Transport: orca (Orca 1.4.314; run `run_f7e7b8776990`; orchestrator terminal `term_3bc0743a-9306-4038-aca3-2843b5f6da55`)
- Orchestrator: this session, claude:claude-opus-5-5
- Doc author: this session, claude:claude-opus-5-5
- Doc reviewer: codex:gpt-6.3-astra effort high, read-only through a detached review worktree (`jawfish-review`, L274)
- Main executor (contract): claude:claude-opus-5-5 (user 2026-12-21)
- Parallel executors: `be = claude:claude-opus-5-5; fe = claude:claude-opus-5-5` (user 2026-12-21)
- Code reviewer: codex:gpt-6.3-astra effort high; fallback agy:gemini-4-neon-high (user 2026-12-21)
- Review cap: 5
- Finish: push + draft PR + CI check (push over HTTPS with the `gh` credential helper)
- GitHub tracking: yes
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-21-qc-special-test.md`; scope from README `## Acceptance criteria`: black box AC1–AC45 and AB1–AB12,
  white box BR1–BR24, plus the re-run rows of N8
- Contract SHA: `PENDING`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (O3)

## GitHub

- Milestone: `PENDING`
- Issues: `PENDING`
- Branch cleanup: `PENDING`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `5a1cafdf7` → `ff8028711` | – | – | Every BR has an AC; each refusing rule has a negative AC (AC4, AC5, AC9, AC16, AC28, AC29, AC38, AC39, AC42); every Elements row names its data and endpoint; Ready again after review r1 |
| DESIGN r1 | – | codex:gpt-6.3-astra high | `820d3ac71` | orca worker-start | 0 | REVISE, 30 findings, all accepted (`docs/reviews/2026-12-21-qc-special-test-design-r1.md`) |
| DESIGN r2 | – | codex:gpt-6.3-astra high | `ff8028711` | orca worker-start | 0 | REVISE, 12 findings, all accepted (`-design-r2.md`) |
| DESIGN r3 | – | codex:gpt-6.3-astra high | `2aaae2937` | orca worker-start | 0 | REVISE, 7 findings (F6 partly rejected) (`-design-r3.md`) |
| DESIGN r4 | – | codex:gpt-6.3-astra high | `e54c486a5` | orca worker-start | 0 | REVISE, 3 medium, all accepted (`-design-r4.md`) |
| DESIGN r5 | – | codex:gpt-6.3-astra high | `a17973a9c` → `fa17ad939` | orca worker-start | 0 | APPROVED, 1 low fixed (`-design-r5.md`) |
