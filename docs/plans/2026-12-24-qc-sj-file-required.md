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
- Code reviewer: codex:gpt-6-luna, effort high, chosen by the user
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1–T3 | claude:claude-opus-5-6 | `6ce6ff131` → `8b70e4923` | `bun test` and `bunx vitest run`, before the fix | 1 | RED: the BR66 tests fail (API 1, web 4) |
| verify | T1–T3 | claude:claude-opus-5-6 | `8b70e4923` | `bun test src/test/qc/incoming/`; `bunx vitest run src/test/qc/incoming` | 0 | API 1181 pass; web 2261 pass |
| verify | T1–T3 | claude:claude-opus-5-6 | `8b70e4923` | `apps/api gate`; `apps/web gate`; parity; `verify-greps`; `check:security` | 0 | API arch 74 pass; web logic 5765 pass; security PASS |
| self-review ARC, BE, FE | T1–T3 | claude:claude-opus-5-6 | `8b70e4923` | – | – | BR66 and AC102 match the server check, the form check, and the hint |
| review-CODE | branch r1 | codex:gpt-6-luna | `8b70e4923` | `codex exec -s read-only` | 0 | [r1](../reviews/2026-12-24-qc-sj-file-required-code-branch-r1.md): F1 low, fixed. The review ran through `codex exec`, not through an Orca worker as L274 asks. The reviewer sandbox was read-only, and the tree stayed clean. |

## Record

- Result: the Surat Jalan file is required at Terima Fisik in both SJ modes, on the server and in the form.
- Not run: the full API and UI suites (left to CI, user decision), and a browser check.
- One focus test failed once under host load and passed in three runs after it. The next full QC Incoming run passed.
- Lessons: none. F1 is the case of L121 (grep every caller and fixture), which `feature-plan` already holds.
- QA report: n/a, Bug tier (`docs/qa/README.md`).
