# Plan: QC batch Alert opens "Ubah Terima Fisik"

Date: 2026-12-24 · Branch: `bugfix/qc-reload-button` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [qc/final-decision](../modules/qc/final-decision/ui.md)

## Brief

- Goal: "Muat Ulang" in the Alert "Batch supplier belum diisi" gives the user no way to fill the batch.
- Expected result: the Alert button "Ubah Terima Fisik" closes the decision dialog and opens the "Ubah Terima Fisik" dialog.
- Non-goals: no API, contract, or permission change. The decision dialogs still do not edit the batch (BR43).

## Design

- Symptom: a click on "Muat Ulang" shows no change while the lot has no batch. Expected result: user, 2026-12-24.
- Root cause: `supplier-batch-alert.tsx:41` only reads the Incoming again, as `ui.md` → Batch gate specifies.
  The text names "Ubah Terima Fisik", but the Alert has no action that opens it.
- With the receive keys (BR46), the Alert shows "Ubah Terima Fisik". "Muat Ulang" then shows only after a failed read.
- Without the keys, the Alert keeps "Muat Ulang", because another account fills the batch.
- The page passes the opener from `incoming-detail.tsx` through `IncomingDecisionDialogs` to both dialogs.
- Entries follow the dialog guard: a kept draft stays on the device; entries that are not kept ask first (BR21).
- The same Alert in "Tindak Lanjut Hold" ("Tolak seluruh lot") gets the same button.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/{supplier-batch-alert,incoming-final-dialog,incoming-decision-dialog,incoming-decision-actions,incoming-batch-part,incoming-detail}.tsx`, `apps/web/src/test/qc/incoming/` | `frontend-ui`, `frontend-testing` | Fails first: the button opens "Ubah Terima Fisik" from both dialogs and keeps the draft; without the receive keys only "Muat Ulang" shows. `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web typecheck:heap` | – |
| T2 | docs | ARC | docs | `docs/modules/qc/final-decision/ui.md` → Batch gate | `module-documentation` | The Alert rows match T1; `bun run check:workflow` | T1 |
| T3 | qa | QA | review, hand-off | `docs/reviews/`, `docs/qa/` | `frontend-security-review`, `frontend-verify` | Security evidence, CODE review `APPROVED`, QA sign-off; hand-off to the user | T2 |

## Execution Context

- Plan approved: user, 2026-12-24 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6
- Code reviewer: codex:gpt-6-luna high
- Review cap: 5
- Finish: push + PR; the user skipped the remaining local checks (2026-12-24)
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1, T2 | claude:claude-opus-5-6 | `d64882e09` → this commit | `bun run --cwd apps/web test:ui src/test/qc/incoming` | 0 | RED 4 fail, 1 pass; GREEN 5 pass; 47 files, 1,345 tests pass |
| self-review FE | T1 | claude:claude-opus-5-6 | this commit | `check:security` | – | `docs/reviews/2026-12-24-qc-batch-alert-action-fe-security.md` |
| skipped | T3 | – | – | typecheck, `check:arch`, conventions, `test:logic`, full `test:ui` | – | Not completed locally: stopped at the user's request; CI runs them |
| CI | T1, T2 | GitHub Actions | `2fc3808f1` | PR #1087 checks | 0 | `sop-gate`, `frontend-ui`, `SECURITY QUALITY`, `workflow`, `positions` pass |
| review CODE r1 | T3 | codex:gpt-6-luna high | `2fc3808f1` | `codex exec -s read-only` | APPROVED; 0 findings | `docs/reviews/2026-12-24-qc-batch-alert-action-code-branch-r1.md` |

## Record

Bug: "Muat Ulang" in the batch Alert gives no way to fill the batch.
Root cause: the Alert only read the Incoming again (`supplier-batch-alert.tsx`), as `ui.md` specified.
Fix: with the receive keys the Alert opens "Ubah Terima Fisik".
Test: `incoming-batch-alert-action.test.tsx` failed before and passes after.
Review: `docs/reviews/2026-12-24-qc-batch-alert-action-code-branch-r1.md`, APPROVED.

QA report: n/a — Bug tier

Lessons: none — a product decision about the action of the Alert
