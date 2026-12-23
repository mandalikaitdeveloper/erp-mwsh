# Plan: the Surat Jalan file is required without an SJ number

Date: 2026-12-24 · Branch: `bugfix/qc-sj-file-required` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: `Terima Fisik` accepts goods without a Surat Jalan file when "Tidak ada nomor SJ" is checked. The user wants the file required.
- Expected result: the form and the API refuse the receive until a Surat Jalan file is stored or new, with or without the check.
- Non-goals: the internal number, the SJ date, the Packing List rule, old receipts, and "Ubah Terima Fisik".

## Design

- Source of the expected result: user 2026-12-23 ("opsional di file itu diganti wajib"). It replaces BR66 of 2026-12-22.
- Cause: `incoming.receive.service.ts` counts the `SURAT_JALAN` files only without the mark. `receiveDocumentProblems` returns before the
  file check with the mark.
- Fix: both checks run always. No migration, no contract change, and no new error code (`QC_SJ_REQUIRED` exists).
- The replay look-up runs before the check, so a resend of a saved receive without a file still replays.
- Tier: the change touches `apps/api` and `apps/web`, so flow §2 asks for Full. The user chose the short plan on 2026-12-24.
- Risk: goods without any paper cannot be received without a photo of a replacement document.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts` | `backend-testing` | `bun run --cwd apps/api test src/test/qc/incoming/incoming.internal-sj.receive.test.ts` (fails first) | – |
| T2 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-forms.ts`, `components/receive-documents.tsx` | `frontend-forms` | `bunx vitest run src/test/qc/incoming/incoming-forms.test.ts src/test/qc/incoming/incoming-receive-dialog.test.tsx` (fails first) | T1 |
| T3 | docs | ARC | docs | `docs/modules/qc/final-decision/` | `module-documentation` | BR66, AC89, and AC102 match the code | T2 |

## Execution Context

- Plan approved: user, 2026-12-24 (Plan stop, flow §5)
- Execution mode: 1
- Transport: inline
- Main executor: claude:claude-opus-5-6 (this session)
- Code reviewer: codex, chosen by the user
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

PENDING
