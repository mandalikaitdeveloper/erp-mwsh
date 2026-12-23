# Review — qc no destructive test, DESIGN r1

- Reviewed SHA: 6ff7b8b31
- Reviewer: AGY 1.6.2, model gemini-4-neon-high, effort high (part of the model id), `cli` read-only (`--mode plan --sandbox`), detached worktree `loach-review`
- Author: claude-opus-5-6 (this session)
- Verdict: REVISE (0 high, 6 medium, 3 low)

## Dispositions (claude-opus-5-6, checked against the code)

- F1: accepted. `applyLotChanges` and `statusOf` are in README → Codebase findings and api.md, with the note about raw SQL.
- F2: accepted. New AC58 covers the kept entry and the direct request; ui.md and the QA scope name it.
- F3: accepted. README → SOP decisions has a table for the change.
- F4: accepted. The field "Alasan" goes away from the card, and the request loses `reason`. The stored reason stays readable.
- F5: accepted. All three columns go away, and a corrected check has no row.
- F6: accepted. The BR48 row is back in its table; the new table says that its restriction goes away.
- F7: accepted. The findings name the API and web readers with their paths.
- F8: accepted. The lock mode, the lock order (lot first), and the drop order are in data.md.
- F9: accepted. The permission matrix, AC49, and AC57 are corrected.

## Reply (verbatim)

Verdict: REVISE
Summary: The core removal design, database object inventory against `20261221152205_qc_special_test`, REJECT counting across all paths, AC46–AC57 arithmetic, and BR30/AB14 draft/replay analysis are sound `[Certain]`. Six medium defects remain in the design docs before planning: a missed raw-SQL writer/reader of `qc_lots.special_sample_qty`, a missing acceptance criterion for BR30, an un-updated and contradictory `SOP decisions` table, an ambiguous UI requirement for `"Pindahkan ke Sortir 100%"`, an incomplete column removal spec for Laporan Kualitas, and a misplaced row in the `Rules that this change replaces` table.

Findings:
- id: F1
  severity: medium
  rule: L082, discovery.md §5
  path: docs/modules/qc/special-test/README.md:146-147
  evidence: `applyLotChanges` (`apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:86-123`) writes `special_sample_qty = lot.special_sample_qty + change.special` and evaluates `lot.accepted_qty - (lot.special_sample_qty + change.special)` inside raw SQL (`$executeRaw`) on every Goods Issue posting, loan return, settlement, and reversal. `statusOf` (`apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts:49-56`) also reads `lot.special_sample_qty`. Neither `README.md:146-147` nor `api.md:185-186` names `applyLotChanges` or `statusOf`; because `applyLotChanges` is raw SQL, dropping `qc_lots.special_sample_qty` will not be caught at compile time.
  fix: Add `applyLotChanges` (`apps/api/src/modules/application/qc/internal/goods-issue.shared.ts:86-123`) and `statusOf` (`apps/api/src/modules/application/qc/incoming/internal/incoming-decision-posting.shared.ts:49-56`) to `README.md` → `Codebase findings`, and note in `api.md` that `applyLotChanges` removes the `special` column delta and restores `lot.accepted_qty > lot.hold_qty + change.hold + lot.reject_qty + change.reject`.

- id: F2
  severity: medium
  rule: module-documentation
  path: docs/modules/qc/special-test/README.md:255
  evidence: `BR30` has no acceptance criterion in `AC46–AC57` (`README.md:314-328`), violating the `module-documentation` rule that every `BRn` has at least one `ACn`. Its first half (422 on `destructive`) appears only in `AB13`, and its second half (an old device draft with `destructive` opens as a normal special test) has neither an `ACn` nor an `ABn`. `ui.md:232` points the kept-draft row to `AC46`, but `AC46` (`README.md:316`) tests only ticking `"Ada uji khusus"` fresh and never tests restoring an old draft.
  fix: Add an `ACn` row for `BR30` (e.g., `AC58`, screen `Cek Kualitas`, covered by `FE logic test, API test`) verifying that an old draft with `destructive: true` opens with all its visual and special-test entries without the tick and that a direct request with `destructive` is refused with 422; update `ui.md:232` and `README.md:331` (`QA scope`) to reference it.

- id: F3
  severity: medium
  rule: module-documentation, H06
  path: docs/modules/qc/special-test/README.md:354-367
  evidence: `README.md` → `SOP decisions` was not updated for Change 2026-12-22 and directly contradicts `api.md:192` and `data.md:150-154`. `README.md:358` states `H06 | Every contract change is additive; new response fields are optional`, while `api.md:192` records `Breaking (H06): yes; accepted, because the feature is not deployed and both apps change in one release`. Rows `D11`, `D12–D14`, `S10`, and `S11` (`README.md:359-362`) still describe the removed destructive Goods Issue, deferred match trigger, server-computed destroyed quantity, and Goods Issues sharing the decision idempotency key.
  fix: Add a `Change 2026-12-22` update under `README.md` → `SOP decisions` recording the accepted `H06` breaking removal, `D11` migration abort-on-data guard (AB15), `D12–D14` removal of the destructive Goods Issue and deferred triggers, `S10` removal of server-posted destroyed units, and `S11` parse-before-replay refusal of removed `destructive` with replay preserved for stored results without special tests (AB14).

- id: F4
  severity: medium
  rule: module-documentation
  path: docs/modules/qc/special-test/ui.md:242
  evidence: `ui.md:242` states for `Pindahkan ke Sortir 100%`: `"The warning and the required reason of a destructive test go away. The reason is optional"`. On `feature/qc-full-inspection` (`full-inspection/full-inspection-move-card.tsx:76-82,114` and `full-inspection/ui.md:113`), `FullInspectionMoveCard` renders the `"Alasan"` input only when `needsReason` is true (a destructive test at Re); otherwise (as on `"Pindahkan ke Hitung 100%"`), the card has no reason field at all. The sentence in `ui.md:242` can be read either as removing the `"Alasan"` field from the card (while keeping `reason` optional on the API) or as keeping an optional `"Alasan (opsional)"` input on the card.
  fix: Clarify `ui.md:242` to state unambiguously whether the `"Alasan"` input is removed from `"Pindahkan ke Sortir 100%"` (matching `"Pindahkan ke Hitung 100%"`, with `reason` optional on the API only) or changed to an optional input in the UI.

- id: F5
  severity: medium
  rule: module-documentation
  path: docs/modules/qc/special-test/ui.md:239
  evidence: `ui.md:239` states for Laporan Kualitas: `"The column 'Unit rusak' and the Goods Issue status go away"`. In `apps/web/src/features/qc/incoming/prints/quality-report-print.ts:65-67`, the special-test table defines three columns for the destructive Goods Issue: `"Unit rusak"` (`destroyed`), `"Goods Issue"` (`issue`), and `"Status"` (`status`). Omitting `"Goods Issue"` risks leaving an always-empty column. In addition, `specialTestSection` (`quality-report-print.ts:51-59`) previously kept reversed checks (`(dikoreksi)`) only because of their `issue`; without `issue`, reversed checks drop out of the section.
  fix: Update `ui.md:239` to specify that all three columns (`"Unit rusak"`, `"Goods Issue"`, and `"Status"`) go away and that reversed checks no longer appear in the special-test table.

- id: F6
  severity: medium
  rule: module-documentation
  path: docs/modules/qc/special-test/README.md:208-219
  evidence: The `Change 2026-12-22 (no destructive test)` replacement table was inserted before the final row of the 2026-12-21 replacement table, stranding `| lot-inspection BR48 (the REJECT follow-up shows the lines of the decision) | It shows only the lines that make up REJECT (BR13) |` at the bottom of the 2026-12-22 table (`README.md:219`). Under 2026-12-22, this contradicts `BR26` (every special-test line now counts as REJECT, so the 2026-12-21 restriction on `lot-inspection BR48` goes away). Also, `README.md:217` says `"AC46–AC54 replace them"`, omitting `AC55–AC57`.
  fix: Move the `lot-inspection BR48` row back into the 2026-12-21 table above `Change 2026-12-22`, add a 2026-12-22 row stating that the 2026-12-21 restriction on `lot-inspection BR48` goes away (BR26), and update `AC46–AC54` in `README.md:217` to include `AC55–AC57` (and the new BR30 AC).

- id: F7
  severity: low
  rule: discovery.md §5
  path: docs/modules/qc/special-test/README.md:136-163
  evidence: The `Change 2026-12-22` bullets in `## Codebase findings` omit `path:line` citations (unlike the 2026-12-21 findings) and omit affected web callers of the removed fields and helpers: `sortMissesDestructiveTest` (`full-inspection/incoming-decision-forms.ts:435`), `FullInspectionMoveCard` (`full-inspection/full-inspection-move-card.tsx:48-90`), `incoming-lot-quantities.tsx:86`, `issue-list-table.tsx:39`, `issue-detail.tsx:48,88-90`, `use.incoming-decide.ts:22`, and `use.issue.ts:81`.
  fix: Add `path:line` references to the `Change 2026-12-22` findings and include the omitted web callers.

- id: F8
  severity: low
  rule: D14
  path: docs/modules/qc/special-test/data.md:150
  evidence: `data.md:150` lists the migration lock order as `qc_decision_special_tests`, `qc_issues`, `qc_issue_items`, `qc_lots` without specifying `ACCESS EXCLUSIVE` mode. In PostgreSQL, `LOCK TABLE` acquires locks sequentially in the listed order; application transactions lock `qc_lots` before `qc_decision_special_tests` and `qc_issues` (`qc.shared.ts:365`, `issue.service.ts:280`), so locking `qc_lots` last can deadlock (`40P01`) against concurrent traffic, and omitting `ACCESS EXCLUSIVE` risks a lock-upgrade deadlock when `ALTER TABLE` runs. Also, `qc_lots_quality_status_check` references `special_sample_qty`, so triggers/functions must be dropped and that CHECK restored before dropping columns without `CASCADE`.
  fix: Specify `LOCK TABLE qc_lots, qc_decision_special_tests, qc_issues, qc_issue_items IN ACCESS EXCLUSIVE MODE` as the first statement of the migration transaction, and note that triggers/functions are dropped and `qc_lots_quality_status_check` is restored before dropping the three columns.

- id: F9
  severity: low
  rule: module-documentation
  path: docs/modules/qc/special-test/ui.md:217-218
  evidence: Three minor alignment gaps across `ui.md` and `README.md`: (1) `ui.md:217-218` removes `"Reverse a destructive Goods Issue"` from the Permission matrix, leaving column `"Goods Issue reverser"` all `deny` even though `ui.md:240` and `AC57` test `qc:issue:reverse` for `LOT_SORTED`, and `Pindahkan ke Sortir 100%` (`ui.md:242`) is not reflected in the matrix; (2) `AC49` (`README.md:319`) says `"when Kepala QC opens the follow-up, then 'Hasil sortir' shows Diperiksa 996"`, whereas in `incoming-decision-lot.tsx:123` (`asksTotal = !held || values.result === "RELEASED"`) `"Hasil sortir"` shows only after Kepala QC selects `"Release"`; (3) `AC57` (`README.md:327`) does not state that the lot is on a `COUNT` or `LEGACY` incoming, whereas a `DIRECT` lot refuses `HOLD`-source Goods Issues once `specialTestHold` is removed (`goods-issue.shared.ts:162`).
  fix: Update the Permission matrix note in `ui.md:217-218` (retain a Goods Issue reversal row for `LOT_SORTED` or point to `full-inspection/ui.md`, and note `Pindahkan ke Sortir 100%` under `qc:incoming:release`), add `"and chooses Release"` to `AC49`, and specify a `COUNT` or `LEGACY` incoming in `AC57`.

Coverage:
- Policy & conventions: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/conventions/discovery.md`, `.agents/skills/module-documentation/SKILL.md`.
- Diff & module docs: `/private/tmp/claude-501/s/443015880968/scratchpad/review/design-6ff7b8b31.diff`, `docs/modules/qc/special-test/{README,data,flow,api,ui}.md`, `docs/plans/2026-12-22-qc-no-destructive-test.md`, `docs/prd/README.md`.
- Database & migrations: `apps/api/prisma/migrations/20261221152205_qc_special_test/migration.sql`, `apps/api/prisma/migrations/20261216094251_qc_lot_quality/migration.sql`, `apps/api/prisma/schema.prisma` (`QCLot`, `QCDecision`, `QCIssue`, `QCSamplingStandard`, `QCDecisionSpecialTest`, `QCDecisionDefect`).
- Shared & backend: `packages/shared/src/qc/incoming/{decision-calculation,final-decision-calculation,incoming-decision.schema,incoming.schema,decision-defect.schema}.ts`, `packages/shared/src/qc/issue/issue.schema.ts`, `apps/api/src/modules/application/qc/incoming/{incoming.decision.service,incoming.decision.controller,incoming.decision.route,incoming.final-decision.service,incoming.service,incoming.route}.ts`, `apps/api/src/modules/application/qc/incoming/internal/{incoming-decision-rules,incoming-decision-posting,incoming-decision-view,incoming-decision-correction,incoming-decision-photos,incoming-lock,incoming-stored-result,incoming-read,incoming-count-posting,incoming-multipart}.shared.ts`, `apps/api/src/modules/application/qc/internal/{goods-issue,qc,decision-defect}.shared.ts`, `apps/api/src/modules/application/qc/issue/{issue.service,issue.route,issue.schema}.ts`, `apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts`, `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts`.
- Frontend: `apps/web/src/features/qc/incoming/{incoming-decision-form.schema,incoming-decision-forms,incoming-decision-plans,incoming-final-form.schema,incoming-errors,use.incoming-decide,use.incoming-decision-form}.ts`, `apps/web/src/features/qc/incoming/components/{special-test-card,decision-hold-panel,incoming-decision-history,incoming-decision-lot,incoming-decision-dialog,incoming-final-dialog,incoming-detail,incoming-lots,incoming-lot-quantities,incoming-lot-work,incoming-lot-status,lot-check-view,decision-recommendation}.tsx`, `apps/web/src/features/qc/incoming/prints/{ba-hold-print,quality-report-print,lot-document}.ts`, `apps/web/src/features/qc/issue/{use.issue.ts,components/index.tsx,components/issue-list-table.tsx,components/issue-detail.tsx}`.
- `feature/qc-full-inspection` copies: `/private/tmp/claude-501/s/443015880968/scratchpad/review/full-inspection/{README,api,data,flow,ui}.md`, `migration.sql`, `decision-calculation.ts`, `incoming.full-inspection.service.ts`, `recheck-issue.shared.ts`, `issue.service.ts`, `incoming-decision-forms.ts`, `decision-hold-panel.tsx`, `full-inspection-move-card.tsx`.
- Questions 1–6 verified: (1) readers/writers audited (F1, F5, F7); (2) DB objects complete and match `20261221152205_qc_special_test` and `20261216094251_qc_lot_quality`, guard race safety checked (F8); (3) REJECT single-count verified across Hold, sorting, recheck, final decision, and Purchasing follow-up (no defect found); (4) AC46–AC57 math verified (BR30 missing AC → F2, minor AC49/AC57 wording → F9); (5) BR30 draft stripping and AB14 stored-result replay verified (no logic defect found); (6) `full-inspection` branch destructive parts audited (F4, F7, F9).

Limitations:
- Read-only review without shell or repository-wide text search (`rg`/CodeGraph CLI): readers/writers were checked by reading the listed source files and their imported modules rather than running a full-repo grep (e.g., test fixtures, seeds, Postman collection, and other unimported files in `apps/api/src/` or `apps/web/src/` were not scanned).
- Only the copied files present in `/private/tmp/claude-501/s/443015880968/scratchpad/review/full-inspection/` were readable (`incoming.decision.service.ts`, `incoming-decision-rules.shared.ts`, `incoming-decision-form.schema.ts`, `incoming-decision-dialog.tsx`, `incoming-decision-lot.tsx`, `issue.schema.ts`, and `reject-followup.shared.ts` were not present in that directory, so `full-inspection` edits in those files could not be verified directly).
