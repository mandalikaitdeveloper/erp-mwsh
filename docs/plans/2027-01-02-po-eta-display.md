# Plan: PO arrival estimate display revision

Date: 2027-01-02 · Branch: `feature/po-eta-display` (flow §2.0) · Tier: Standard
Modules: [purchase/po-eta-lead-time](../modules/purchase/po-eta-lead-time/README.md)

## Change brief

The PO detail item row shows two arrival estimates that disagree. The `Estimasi Tiba` cell shows the global date, and the
always-open strip shows `Total —` and `Belum lengkap`. The strip also doubles every row. This revision makes `Estimasi Tiba`
one date. It is the global estimate until the segment chain is complete, then the detailed date. The global estimate becomes
a comparison. The strip opens per item and is closed by default. The print follows the same date.

- Module docs delta: README `### Revision 2027-01-02`, `## SOP decisions`, BR1, BR7, BR9 (revised), BR11–BR13, AC1, AC9, AC16, AC18–AC27,
  `### Session 2027-01-02`; `ui.md` Screen design decisions, Screen flow, Elements, States (commits b0c2c6bf5, c84845730,
  3fc997d08).
- Codebase findings: README → Codebase findings, the lines marked "revision". The detail read already returns
  `arrival_segments.total_days` and `arrival_segments.estimated_arrival_date` as `null` for an incomplete chain, next to the
  global `estimated_arrival_date` and `lead_time_days` (`packages/shared/src/purchase/po/po.schema.ts:573`).
- Inspected model: no Prisma or `@erp/shared` change. The revision picks between two values that the backend already sends
  (flow §6.2 step 1). No contract lock.
- Non-goals: README non-goals 6–9 (segment rules, backend and contract, the list view date source, the manual
  `expected_delivery_date`).

## Per position

Hand-off order: SA → ARC → FE → ARC (records) → QA (`docs/team.md` → Hand-offs). BE is `n/a`: no backend change.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99 | T1–T3 | Ready stop passed; SA hand-off note (3fc997d08) | ARC (mikaeladityan.99) |
| ARC | mikaeladityan.99 | T4–T5, T11–T12 | Start bundle approved, `self-review ARC` row, approved plan commit as the Fork SHA. Records: module docs `implemented`, PRD row | FE (mikaeladityan.99); after T12: QA (mikaeladityan.99) |
| FE | mikaeladityan.99 | T6–T10 | `fe` tasks in the ledger, affected tests and web type check green, security self-review, track merged into `feature/po-eta-display` | ARC (mikaeladityan.99) for records |
| QA | mikaeladityan.99 | T13–T16 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-eta-lead-time/README.md`, `docs/modules/purchase/po-eta-lead-time/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (b0c2c6bf5) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the README (3fc997d08), next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit = Fork SHA; next FE (mikaeladityan.99). ARC stops until T10 | T4 |
| T6 | fe | FE | api-client | `apps/web/src/features/purchase/po/po-arrival-estimate.ts` (new), `apps/web/src/features/purchase/po/po-arrival-segment-text.ts`, `apps/web/src/test/purchase/po/po-arrival-estimate.test.ts` (new), `apps/web/src/test/purchase/po/po-arrival-segment-text.test.ts` | `frontend-api-client`, `frontend-testing` | FA01, FA10, FT02, FD08 | see N1. `bun run --cwd apps/web test:logic src/test/purchase/po` (the new cases for AC1 and AC20–AC24 fail first); `bun run --cwd apps/web typecheck` | T5 |
| T7 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-arrival-segments.tsx`, `apps/web/src/features/purchase/po/components/po-detail-items.tsx`, `apps/web/src/features/purchase/po/components/po-lines-table.tsx`, `apps/web/src/test/purchase/po/components/po-arrival-segments.test.tsx`, `apps/web/src/test/purchase/po/components/po-detail-items.test.tsx`, `apps/web/src/test/purchase/po/components/po-lines-table.test.tsx`, `docs/DESIGN.md` (Known Deviations: the `po-lines-table.tsx` entry) | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU02, FU05, FU08, FU10, FT05, FT06, FT08, DS-B01, DS-C08, DS-N02 | see N2, N3. `bun run --cwd apps/web test:ui src/test/purchase/po` (AC1 and AC20–AC25 cases fail first); `bun run --cwd apps/web typecheck`; visual: PO detail with a closed strip, an open incomplete strip, and an open complete strip on desktop and at 390 px | T6 |
| T8 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-item-view-table.tsx`, `apps/web/src/test/purchase/po/components/po-item-view-table.test.tsx`, `docs/DESIGN.md` (Known Deviations: the `po-item-view-table.tsx` entry) | `frontend-ui`, `frontend-testing` | FU01, FU05, FU08, DS-N02 | AC27 case fails first; `bun run --cwd apps/web test:ui src/test/purchase/po`; `bun run --cwd apps/web typecheck`; visual: PO list view `Item PO` | T6 |
| T9 | fe | FE | ui (print) | `apps/web/src/features/purchase/po/components/po-print.ts`, `apps/web/src/test/purchase/po/components/po-print.test.ts`, `apps/web/src/test/purchase/po/po-print-preview.test.ts` | `print-report`, `frontend-testing` | FS03, FU08, DS-P01 | AC18, AC19, AC26 and the revision print case fail first; `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web typecheck`; visual: the printed PO | T6 |
| T10 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2027-01-02-po-eta-display-fe-security.md`; ledger row `self-review FE`; each `ui.md` `Elements` row and state checked against the components (L230). Then hand-off: merge `feature/po-eta-display-fe` into `feature/po-eta-display`, next ARC | T7, T8, T9 |
| T11 | docs | ARC | docs | `docs/modules/purchase/po-eta-lead-time/README.md`, `docs/modules/purchase/po-eta-lead-time/ui.md`, `docs/prd/README.md` | `module-documentation` | – | revision items `implemented` with the plan link; PRD row `qa`, `Next: QA`; links resolve; committed before the CODE branch review | T10 |
| T12 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit, next QA (mikaeladityan.99). ARC stops | T11 |
| T13 | qa | QA | black box | `docs/qa/2027-01-02-po-eta-display.md` → Black box | `frontend-testing` | – | One BB case per AC1, AC9, AC16, AC18–AC27 on a dev database with sample POs (complete chain, incomplete chain, partial chain, no master lead time), desktop and 390 px; before and after screenshots outside the repo for the PR description (AGENTS.md → Testing policy) | T12 |
| T14 | qa | QA | white box | `docs/qa/2027-01-02-po-eta-display.md` → White box, Security review | `frontend-security-review`, `frontend-code-review` | – | One WB row per BR1, BR7, BR9, BR11–BR13 with `path:line` and its test; security evidence PASS; CODE branch review `APPROVED` | T12 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T13, T14 |
| T16 | qa | QA | hand-off | `docs/qa/2027-01-02-po-eta-display.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, PR to staging, CI, merge per `POLICY.md` → Manual merge rule | T15 |

Notes:
- N1 (T6): `po-detail-items.tsx:96-97` and `po-lines-table.tsx:148-149` show `estimated_arrival_date` today. T6 adds one
  pure helper that returns, for an item line: the date, the basis (`DETAIL` or `GLOBAL`, or none), the days (`total_days` or
  `lead_time_days`), and the comparison (global date and `lead_time_days`, only with the `DETAIL` basis). It selects between
  backend values by `null`; it computes no date and no sum, so FA10 holds. Labels: `Rinci`, `LT global`. Callers: T7, T8, T9.
- N2 (T7): the toggle `Tahapan` follows the `Lihat Rincian` toggle of `po-detail-items.tsx:154-157` (`Button` ghost,
  `aria-expanded`, `aria-controls`). The open item slugs are component state of each table (FT05: no effect). The strip row
  renders only for an open item. Accessible name: "Tahapan estimasi tiba <item>".
- N3 (T7): `po-lines-table.tsx` moves from raw `<table>` elements to the `Table*` primitives of
  `apps/web/src/components/ui/table.tsx` with the same classes and the same DOM order, so its existing tests keep their
  queries. Remove its entry from `docs/DESIGN.md` → Known Deviations (DS-N02 raw table row).
- N4 (T8): `po-item-view-table.tsx` replaces its `title` attribute with `Tooltip`; remove its entry from the DS-N02 `title`
  row of Known Deviations.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | claude:sonnet-5-6 (FE holder mikaeladityan.99) | `../ERP-FLAMBOYAN-po-eta-display-fe`, `feature/po-eta-display-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/`, `docs/DESIGN.md` (the two Known Deviations entries only), `docs/reviews/2027-01-02-po-eta-display-fe-security.md` | `apps/api/`, `packages/`, `docs/modules/`, the plan |
| docs | plan owner (ARC, this session) | `feature/po-eta-display` | `docs/modules/purchase/po-eta-lead-time/`, `docs/prd/README.md`, the plan | `apps/*/src/`, `packages/` |
| qa | QA holder (this session) | `feature/po-eta-display`, after the records commit | `docs/qa/2027-01-02-po-eta-display.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: 1 (Full execution) — user 2027-01-02: "lanjut semuanya sampai selesai dan merge"
- Transport: orca
- Orchestrator: claude:opus-5-5 (this session)
- Doc author: claude:opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna high (Orca), one combined DESIGN+PLAN review
- Main executor: none (no contract track)
- Parallel executors: `be = none; fe = claude:sonnet-5-6 (Orca)`
- Per-position fields: `SA executor = claude:opus-5-5; Contract executor = none; be run shape = n/a; fe run shape = one Orca worker, worktree per track; Code reviewer (branch) = codex:gpt-6-luna high (Orca); QA final reviewer = codex:gpt-6-luna high (Orca)`
- Code reviewer: codex:gpt-6-luna high (Orca)
- Review cap: 5
- Finish: push + PR to staging + CI + merge per `POLICY.md` → Manual merge rule (user 2027-01-02)
- GitHub tracking: no
- Team mode: team
- Positions: `SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=n/a; FE=mikaeladityan.99; QA=mikaeladityan.99`
- QA report: `docs/qa/2027-01-02-po-eta-display.md` (README QA scope, revision 2027-01-02: black box AC1, AC9, AC16, AC18–AC27; white box BR1, BR7, BR9, BR11–BR13)
- Contract SHA: n/a
- Fork SHA (track worktrees start here): the approval commit `docs(plan): PO arrival estimate display approved` (recorded in the ledger)
- Base commit: aff8dd79f (origin/staging)
- Environment per track: fe — no database; web test suites only (`test:logic`, `test:ui`); QA live check: dev database of the main checkout read-only, API and Vite ports chosen at T13

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 (SA) | 3fc997d08 | SA hand-off note | 0 | part A PASS: every 2027-01-02 answer in the README and `ui.md`; 0 ASSUMPTION; AC20–AC27 testable; Screen design decisions before the `Elements` tables |
| self-review ARC | – | claude:opus-5-5 (ARC) | 9aa9df7b9 | `feature-plan` checklist; `references/plan-checks.md` greps (callers and tests of the changed labels and helpers) | 0 | every task has Owner, REQUIRED SKILL, Rules, Verification; BE n/a; no contract lock (no Prisma or `@erp/shared` change, inspected in the brief); `po-print-preview.test.ts` added to T9 from the grep |
| review DESIGN+PLAN r1 | – | codex:gpt-6-luna high (Orca ctx_0d596e1897c6) | 9aa9df7b9 | docs delta aff8dd79f..9aa9df7b9 | 0 | REVISE: F1 medium (AC1 vs BR11), F2 low (no SOP decisions). Both accepted and fixed in d37c8d3e8. Record `docs/reviews/2027-01-02-po-eta-display-plan-r1.md`. No lesson: a revised rule left one old AC; L178 already says to grep the README after a rule change |
| review DESIGN+PLAN r2 | – | codex:gpt-6-luna high (Orca ctx_5dd78b831cbf) | d37c8d3e8 | delta 9aa9df7b9..d37c8d3e8 | 0 | REVISE: F1 medium (AC1 must exclude the BR7 ATA exception). Accepted, fixed in 6138153b4. Record `-plan-r2.md`. No lesson: same AC as r1 |
| review DESIGN+PLAN r3 | – | codex:gpt-6-luna high (Orca ctx_a9f14b5ea6c9) | 6138153b4 | delta d37c8d3e8..6138153b4 | 0 | APPROVED, 0 findings. Record `-plan-r3.md` |
| start bundle | – | user | 6138153b4 | module docs delta + plan, execution mode, executors | – | user 2027-01-02: "lanjut semuanya sampai selesai dan merge" = approve docs and plan, mode 1, roster "Sama" (asked before discovery) |
| build | T6–T9 | claude:sonnet-5-6 (Orca ctx_89e101b721d7) | ef53a00ef → 1ac49ca6d (feature/po-eta-display-fe) | T6 e23a5546b, T7 b68cf1342, T8 776565e14, T9 1ac49ca6d: `test:logic src/test/purchase/po`; `test:ui src/test/purchase/po`; web typecheck; web gate; verify-greps --include-ui | 1 → 0 | RED: T6 missing module (22 new cases), T7 17 failed, T8 AC27 1 failed, T9 4 failed; GREEN logic 1491 passed 6 skipped, ui 1668 passed; gate 8353 passed; greps 0 hits. Orchestrator rerun: logic 1491/6 skipped, ui 1668 passed. Notes: N4 `Tooltip` n/a, the `title` attribute left in 12a4b51ac, the Known Deviations entry removed; the wide table cell now uses the detail date format (one `po-detail.test.tsx` assertion changed). Visual checks pending (T13) |
| security FE | T10 | claude:sonnet-5-6 (Orca ctx_89e101b721d7) | 1ac49ca6d → 49d6d5b5d | `frontend-security-review`; `check:security --base aff8dd79f --head HEAD` | 0 | PASS, 0 findings; `docs/reviews/2027-01-02-po-eta-display-fe-security.md` |
| decision | T7 | claude:opus-5-5 (ARC) | 49d6d5b5d | worker question: `ui.md` row 2 named the list items dialog under the wide table | – | The dialog stays unchanged (user Q "Detail + cetak dulu"); `ui.md` row fixed in the records commit. No lesson: a one-row doc slip that the worker caught |
| self-review FE | T6–T10 | claude:opus-5-5 (FE) | 49d6d5b5d | `frontend-security-review` checklist; test content read | 0 | each AC1, AC9, AC16, AC18–AC27 has a named case that asserts the rendered value; the helper only selects by `null` (FA10); no effect for the open state (FT05); tokens only; components ≤ 400 lines (po-lines-table 253); security evidence PASS; L230 Elements and States check in the worker report, one gap (dialog) decided above |
| merge fe track | T10 | claude:opus-5-5 | ef53a00ef → e58c9075e | `git merge --no-ff feature/po-eta-display-fe` | 0 | no conflict |
| records | T11 | claude:opus-5-5 (ARC) | e58c9075e | module README and `ui.md` revision items `implemented`; `ui.md` dialog row; PRD row `qa`, `Next: QA` | 0 | links to the plan resolve |
| hand-off ARC | T12 | claude:opus-5-5 (ARC) | 56d135ac0 | records commit | – | next QA (mikaeladityan.99); ARC stops |
| review CODE r1 | – | codex:gpt-6-luna high (Orca ctx_eabc4f8f12cb) | 56d135ac0 | aff8dd79f..56d135ac0 | 0 | APPROVED, 0 findings. Record `-code-branch-r1.md` |
| QA live | T13 | claude:haiku (browser) + claude:opus-5-5 (QA) | 16dbef312 | live check on `flamboyan_ped_qa`, web :3294 (after) and :3295 (before, `aff8dd79f`), desktop 1280 px, 390 px, print HTML, list `Item PO` | 0 | all AC cases PASS; finding Q1 (low): the wide table basis line wrapped onto three lines. Phone click under touch emulation lands 72 px above the button (Orca CLI limit; a click without touch emulation toggles). No lesson: a one-class layout slip that QA caught |
| fix Q1 | QA Q1 | claude:sonnet-5-6 (Orca ctx_48b176109ac7) | 16dbef312 → a38a83db5 (feature/po-eta-display-fe) | `test:ui src/test/purchase/po`; `test:logic src/test/purchase/po`; web typecheck | 0 | `whitespace-nowrap` on the date and the basis line; ui 1668 passed, logic 1491 passed 6 skipped, typecheck clean |
| merge fe track | QA Q1 | claude:opus-5-5 | 16dbef312 → bd4bf3b7d | `git merge --no-ff feature/po-eta-display-fe`; orchestrator rerun `test:ui src/test/purchase/po`; visual 1280 px wide table | 0 | no conflict; ui 1668 passed; `after-desktop-A-wide-fixed.png` shows one line |
| review CODE r2 | – | codex:gpt-6-luna high (Orca ctx_e16add0d0984) | 7c88a99b1 | delta 56d135ac0..7c88a99b1 | 0 | APPROVED, 0 findings. Record `-code-branch-r2.md` |
| verify FE | – | claude:opus-5-5 (QA) | e85f6b198 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | 1 → 0 | first run: 1 F008 error in `apps/api/src/.../draft-action.history.shared.ts:88`, a file this branch does not touch; the feature worktree had no `apps/api/dist`, so the web project read API sources (L024). After `bun run --cwd apps/api build`: conventions 0 error 3 warn, arch 13 passed, logic 8353 passed 6 skipped. Lesson L024 (existing) |
| review QA final r1 | T15 | codex:gpt-6-luna high (Orca ctx_f9639cd0ec78) | e85f6b198 | QA final review (`.agents/prompt-review.md` → Team mode) | 0 | APPROVED with F1 low (FU05: `aria-controls` names unmounted strips). Accepted; fix dispatched to FE (ctx_e01c74a5c006). Record `-qa-final-r1.md`. No lesson: a one-attribute slip the review caught |
| fix F1 | QA final F1 | claude:sonnet-5-6 (Orca ctx_e01c74a5c006) | a38a83db5 → 9a4a73fbf (feature/po-eta-display-fe) | `test:ui src/test/purchase/po`; `test:logic src/test/purchase/po`; web typecheck | 1 → 0 | RED: 2 failed (new F1 case, both tables); GREEN: ui 1670 passed, logic 1491 passed 6 skipped, typecheck 0. `aria-controls` only while open |
| merge fe track | QA final F1 | claude:opus-5-5 | c5d666f82 → ea8a3b693 | `git merge --no-ff feature/po-eta-display-fe`; live DOM read on :3294 | 0 | no conflict; closed: no `aria-controls`; open: card and row ids both resolve. QA report BB17 and finding F1 added |
| review CODE r3 | – | codex:gpt-6-luna high (Orca ctx_9aba02ed1e5a) | 12e23598b | delta 7c88a99b1..12e23598b | 0 | APPROVED, 0 findings: F1 fixed. Record `-code-branch-r3.md` |
| review QA final r2 | T15 | codex:gpt-6-luna high (Orca ctx_bd19ed184c8a) | 12e23598b | delta e85f6b198..12e23598b | 0 | APPROVED with F2 low (QA report UI count 1668 vs 1670). Accepted: report gives the final run. Record `-qa-final-r2.md`. No lesson: a stale count the review caught |
| verify FE (final) | – | claude:opus-5-5 (QA) | 12e23598b | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `check:security --base aff8dd79f --head HEAD`; no build (no route, config, or dependency change) | 0 | gate: conventions 0 error 3 warn, arch 13, logic 8353 passed 6 skipped; ui 537 files 8167 passed; security-quality PASS (26 changed files, 1 security scope). The FE evidence file (range aff8dd79f..1ac49ca6d) predates Q1 and F1; both are presentation fixes that CODE r2 and r3 covered with OWASP rows |
| repo checks | – | claude:opus-5-5 (QA) | c5d666f82 | check:bun, check-protected-branch, check-commit-msg, check:positions, check:plan-gate, check:golden, check-parity --strict, lessons check | 0 | all ok; lessons warns 151 active (fold due, own branch) |
| review QA final r3 | T15 | codex:gpt-6-luna high (Orca ctx_f3f59b98fcdc) | 2ede266f5 | delta 12e23598b..2ede266f5 (docs) | 0 | APPROVED, 0 findings: F2 fixed. Record `-qa-final-r3.md` |
| self-review QA | T15 | claude:opus-5-5 (QA) | 2ede266f5 | QA checklist (`docs/qa/README.md`) | 0 | AC1, AC9, AC16, AC18–AC27 each have a BB case (BB1–BB17); BR1, BR7, BR9, BR11–BR13 each have a WB row (WB1–WB10); Q1, F1, F2 fixed; evidence under `.design-board/qa/po-eta-display/`; no password, token, or cookie in the evidence |
| hand-off QA | T16 | claude:opus-5-5 (QA) | 2ede266f5 | QA sign-off; `branch-finish` | – | QA report PASS, signed mikaeladityan.99 2027-01-02; CODE r3 and QA final r3 APPROVED; finish per the user: push, PR to staging, CI, merge. Lessons: L024 (existing, API build before the web gate in a new worktree); no new lesson |
