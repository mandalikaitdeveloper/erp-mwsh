# Plan: one outcome control for both QC checks, and focus on the first missing field of Terima Fisik

Date: 2026-12-18 · Branch: `feature/qc-receiving-final-decision` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: "Kelanjutan lot" is a radio group in Cek Kualitas but three save buttons in Cek Kuantitas.
  A save of Terima Fisik with a missing field shows the message but leaves the focus on the button.
- Expected result: both checks show the radio group "Kelanjutan lot" with "Cek ulang (sisa N)", "Release",
  and "Hold", and one footer: "Simpan & Lanjut", "Simpan", "Tutup". A save of Terima Fisik with a missing
  or wrong field moves the focus to the first such field in reading order, the file areas included.
- Non-goals: no backend or `@erp/shared` change. The follow-up of a Hold ("Tindak Lanjut Hold") keeps its
  controls. The other dialogs keep their own focus code.

## Design

- Standard: `docs/DESIGN.md` DS-O02 (radio group for up to 8 options), DS-B01 (one primary action per
  dialog), DS-O04 (validate on save, message at the field, focus the first error). The radio group is
  correct, so Cek Kuantitas follows Cek Kualitas, not the reverse.
- T1: `count-lot-dialog.tsx:198-226` shows `CountOutcomeActions` while `choosing`. Replace it with
  `LotOutcomeField` (`lot-outcome-field.tsx`, `checkOutcomes`) on the field `outcome`, and keep
  `LotSaveActions` as the footer. Release is a disabled option when `releasable` is false (BR36).
  The hint follows the chosen option. The release and surplus reasons show only when Release is chosen.
  `send` already sets "stay" or "held" for Cek ulang and Hold. Remove `count-outcome-actions.tsx`.
- T2: `incoming-receive-dialog.tsx:216-232` sets the errors, but focuses only a box row (`shouldFocus`).
  After the client check or a server refusal, focus the first `[aria-invalid=true]` of the form, else the
  form error. `arrival-files.tsx:72` "Pilih file" gets `aria-invalid` and `aria-describedby` for its error.
- T3: `docs/modules/qc/final-decision/ui.md` → Cek Kuantitas wireframe and rows, `README.md` BR4 wording.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/count-lot-dialog.tsx`, `apps/web/src/features/qc/incoming/components/count-outcome-actions.tsx` (removed), `apps/web/src/test/qc/incoming/incoming-count-dialog.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-count-dialog.test.tsx` (the radio cases fail first), then `bun run --cwd apps/web typecheck` | – |
| T2 | fe | FE | form | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/arrival-files.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` | `frontend-forms`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive-dialog.test.tsx` (the focus cases fail first), then `bun run --cwd apps/web typecheck` | – |
| T3 | docs | ARC | docs | `docs/modules/qc/final-decision/ui.md`, `docs/modules/qc/final-decision/README.md`, this plan | `module-documentation` | `rg -n -e "Ulangi Pengecekan" docs/modules/qc/final-decision` finds nothing; `frontend-verify`; hand-off to the user for the manual check on local | T1, T2 |

## Execution Context

- Plan approved: user, 2026-12-18 (Plan stop, flow §5)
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
| build | T1 | claude:opus-5.5 | 6a2f119ab → this commit | `bunx vitest run --config vitest.ui.config.ts src/test/qc/incoming/` | RED 24 fail, then GREEN 0 | 26 files, 544 tests pass; `typecheck` still running at commit time, result PENDING |

## Record

QA report: n/a — Fast UI change; the user checks it by hand on the local deploy of PR #995.

Lessons: PENDING
