# Plan: remove the fixed Prodev sample line

Date: 2026-12-22 · Branch: `feature/qc-remove-prodev-sample` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: "Keputusan Akhir" always shows a Prodev line that QC does not want.
- Expected result: "Pengambilan barang" shows only "Sampel QC" and "Tambah Pengambilan".
- Non-goals: the API, `@erp/shared`, the `PRODEV` enum value, and saved Prodev samples stay as they are.

## Design

- `incoming-final-form.schema.ts`: remove the Prodev line from `blankFinalValues` and set `FIXED_SAMPLES` to 1.
- An added line offers Lainnya or QC (`final-samples.tsx`). QC types Prodev as the recipient when needed (user, Plan stop).
- Entries stored on a device before this change can hold the old Prodev line. `parseFinalDraft` drops it when it is
  untouched. Without this, its filled Penerima makes the form ask for a quantity. A filled line becomes a line for Lainnya.
- Module docs: BR16 and the Card 2 row and wireframe of `ui.md` change. AC16 keeps its numbers; Prodev is then an added line.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | schema, component | `apps/web/src/features/qc/incoming/incoming-final-form.schema.ts`, `apps/web/src/features/qc/incoming/components/final-samples.tsx`, `apps/web/src/test/qc/incoming/incoming-final-form.schema.test.ts`, `apps/web/src/test/qc/incoming/incoming-final-dialog.test.tsx` | `frontend-forms` | `cd apps/web && bunx vitest run src/test/qc/incoming/incoming-final-form.schema.test.ts src/test/qc/incoming/incoming-final-dialog.test.tsx` (fails first) | – |
| T2 | docs | ARC | docs | `docs/modules/qc/final-decision/README.md`, `docs/modules/qc/final-decision/ui.md` | `module-documentation` | `git diff --check` | T1 |

## Execution Context

- Plan approved: user, 2026-12-22 (Plan stop, flow §5), without the Prodev choice
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6 (this session)
- Code reviewer: none
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=kujangga; ARC=kujangga; BE=n/a; FE=kujangga; QA=kujangga

## Ledger

Format: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:claude-opus-5-6 | 63743280d → this commit | `bunx vitest run src/test/qc/incoming/` | 0 | RED: 6 failed; GREEN: 70 files, 1439 passed |
| build | T2 | claude:claude-opus-5-6 | 63743280d → this commit | `git diff --check` | 0 | BR16, AC16, `ui.md` updated |
| self-review FE | T1 | claude:claude-opus-5-6 | this commit | `frontend-security-review` checklist | – | no finding |
| self-review ARC | T2 | claude:claude-opus-5-6 | this commit | docs read against the diff | – | no contract change |
| finish | – | claude:claude-opus-5-6 | this commit | `bun run check:plan-gate` | 1 → 0 | plan and code shared one unpushed commit; split into two; existing lesson L347 |

## Record

Verify: conventions 0 errors, 2 warnings in untouched files; arch 11 passed; typecheck passed; logic 5424 passed;
greps 6a–6i no hit. The full `test:ui` did not run locally: the affected QC incoming tests passed, and CI runs the rest.
Build skipped: no route, config, or dependency change.

QA report: n/a — Fast tier

Lessons: none — no mistake or incident
