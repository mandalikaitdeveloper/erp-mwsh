# Plan: remove the "opsional" mark of the defect line photo button, and the "sisa" count of Cek ulang

Date: 2026-12-19 · Branch: `feature/qc-receiving-final-decision` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: the user asked to remove "(opsional)" from the photo button of a defect line (2026-12-19).
  The Cek Kualitas dialog shows "Tambah Foto (opsional)" on each issue line.
- Scope added by the user during T1 (2026-12-19, "sisa 3 ini dihapus aja"): the outcome "Cek ulang (sisa 3)" becomes "Cek ulang".
- Expected result: the button reads "Tambah Foto". Its aria-label reads "Tambah Foto issue N".
  The outcome radio reads "Cek ulang" in Cek Kualitas and Cek Kuantitas. It is still off after 3 rechecks.
- Non-goals: no backend or `@erp/shared` change. "Catatan (opsional)" and other labels stay.
  No new hint for the disabled "Cek ulang" (open point for the user).

## Design

- T1: `decision-defect-lines.tsx:118-119` holds the aria-label and the button text. Drop " (opsional)" from both.
  DS-O01: the form marks the required fields, so an unmarked control reads as optional.
- T1: `lot-outcome-field.tsx:14` `checkOutcomes` builds "Cek ulang (sisa N)" for both dialogs. The label becomes "Cek ulang".
- No UI test names the old button text. T1 adds a case to "the photos of a line" in
  `incoming-decision-defects.test.tsx`: the button "Tambah Foto issue 1" has the text "Tambah Foto". It fails first.
  The "Cek ulang (sisa N)" names in the two dialog tests become "Cek ulang"; they fail first.
- T2: `docs/modules/qc/final-decision/ui.md` wireframes: line 157 "Foto (opsional)" becomes "Tambah Foto",
  line 159 "Cek ulang (sisa 3)" becomes "Cek ulang", line 138 drops "(sisa 3)". The Elements row at line 148 said
  "names what is left"; it now says that the button shows no count. These sections are not "change 2026-12-19" sections.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/decision-defect-lines.tsx`, `apps/web/src/features/qc/incoming/components/lot-outcome-field.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-defects.test.tsx`, `apps/web/src/test/qc/incoming/incoming-count-dialog.test.tsx` | `frontend-ui`, `frontend-testing` | `bunx vitest run --config vitest.ui.config.ts --maxWorkers=2 src/test/qc/incoming/incoming-decision-defects.test.tsx src/test/qc/incoming/incoming-count-dialog.test.tsx` (the changed cases fail first), then the same for `src/test/qc/incoming/`; `typecheck` deferred by the user | – |
| T2 | docs | ARC | docs | `docs/modules/qc/final-decision/ui.md` (lines 138, 148, 157, 159 only), this plan | `module-documentation` | `grep -rn -e "Foto (opsional)" -e "(sisa " docs/modules/qc apps/web/src` finds nothing; hand-off to the user for the check on local | T1 |

## Execution Context

- Plan approved: user, 2026-12-19 (Plan stop, flow §5); the "sisa" scope added by the user's message during T1
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:opus-5.5 | daca00714 → this commit | `bunx vitest run --config vitest.ui.config.ts --maxWorkers=2 src/test/qc/incoming/incoming-decision-defects.test.tsx` | RED 1 fail (Tambah Foto), then GREEN 0 | 20 tests pass |
| build | T1 | claude:opus-5.5 | daca00714 → this commit | same, with `src/test/qc/incoming/incoming-count-dialog.test.tsx` | RED 4 fail (Cek ulang names) | the label still had "(sisa N)" |
| build | T1 | claude:opus-5.5 | daca00714 → 52a2073c0 | `bunx vitest run --config vitest.ui.config.ts --maxWorkers=2 src/test/qc/incoming/` | GREEN 0 | 26 files, 545 tests pass (load 9.3). An earlier run of the photo change alone had 1 failure, detail not captured; two reruns passed (L513) |
| docs | T2 | claude:opus-5.5 | 52a2073c0 → this commit | `grep -rn -e "Foto (opsional)" -e "(sisa " docs/modules/qc apps/web/src` | 1 (no hit) | `ui.md` 4 lines changed |
| hand-off | T2 | claude:opus-5.5 | this commit | – | – | to the user (FE, ARC holder Kujangga) for the check on local; not pushed |

## Record

Verify: `typecheck` and the rest of `frontend-verify` deferred by the user on 2026-12-19, not run.

QA report: n/a — Fast UI text change; the user checks it by hand on the local deploy.

Lessons: none new — the first failure was rerun before its cause was read; L513 already covers it.
