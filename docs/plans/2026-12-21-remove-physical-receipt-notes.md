# Plan: Remove the optional note from Terima Fisik

Date: 2026-12-21 · Branch: `feature/remove-physical-receipt-notes` · Tier: Fast · Job: feature
Modules: [QC Incoming](../modules/qc/final-decision/README.md)

## Brief

- Remove the general Catatan field from the QC Incoming receipt dialog for both DIRECT and COUNT.
- Submit new receipts without `notes`. Keep the separate reason for excess quantities.
- Preserve other forms, existing records, the shared contract, and the API.

## Design

The current [dialog specification](../modules/qc/final-decision/ui.md#terima-fisik-dialog) keeps the note. This request changes that choice.
The shared request accepts omitted notes (`packages/shared/src/qc/incoming/incoming.schema.ts:258`).
The server stores null on the new purchase receipt when the note is absent (`incoming.receive.service.ts:255`).
Remove the textarea, form field, default, restoration, validation, error mapping, and request property in the receipt dialog.
Keep retry behavior and [BR26](../modules/qc/lot-inspection/README.md#business-rules) unchanged.
Coverage: Check field absence and request omission. Retain AC28 and AC29 for normal, excess, and refused quantities.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Regression | `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` | `frontend-testing` (FF05, FS12) | Run `bun run --cwd apps/web test:ui incoming-receive-dialog.test.tsx`. Confirm failure for Catatan and the notes property. | – |
| T2 | fe | FE | Form | `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, sibling `receive-item.tsx` | `frontend-design`, `frontend-forms`, `frontend-ui` (FF02, FF05, FS12, DS-M07) | Run `bun run --cwd apps/web test:ui incoming-receive-dialog.test.tsx incoming-receive-outcome.test.tsx`. Check retries and BR26. | T1 |
| T3 | fe | FE | UI documentation and hand-off | `docs/modules/qc/arrival-document/ui.md`, `docs/modules/qc/final-decision/ui.md` | `module-documentation`, `frontend-security-review`, `frontend-verify` (FS12) | Check the receipt wireframe and field list. Run Fast security checks and frontend verification. Hand off to QA. | T2 |

## Execution Context

- Plan approved: user, 2026-12-21 (Plan stop)
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: claude:opus high
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=Kujangga, ARC=Kujangga, BE=n/a, FE=Kujangga, QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review ARC | Plan | codex:gpt-6 | ed062d6ff → aa8dd20f0 | Source and test review | 0 | The receive schema accepts omission. The receipt and item reason use separate fields. |
| RED | T1 | codex:gpt-6 | aa8dd20f0 → 4762bf6e6 | bun run --cwd apps/web test:ui incoming-receive-dialog.test.tsx | 1 | Expected failures in DIRECT, COUNT and request omission. |
| GREEN | T2 | codex:gpt-6 | 4762bf6e6 → 46fef70b0 | bun run --cwd apps/web test:ui incoming-receive-dialog.test.tsx incoming-receive-outcome.test.tsx | 0 | All 48 tests passed, including BR26 and retry cases. |

## Record

Baseline at `ed062d6ff`: 48 tests passed across the receipt dialog and outcome suites.
CodeGraph was unavailable. Text search located the dialog caller, request, storage, and validation.
Development data: not read.
Preflight at `aa8dd20f0`: 636 QC Incoming UI tests, 11 architecture tests and 5,152 logic tests passed. Conventions, types and greps passed.
Browser verification: skipped at the user's request.

QA report: n/a — Fast tier (docs/qa/README.md).

Lessons: none — no new incident.
