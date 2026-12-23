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
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: PENDING

Lessons: PENDING
