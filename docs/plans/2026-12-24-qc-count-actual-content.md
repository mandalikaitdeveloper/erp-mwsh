# Plan: actual box contents in Cek Kuantitas

Date: 2026-12-24 · Branch: `feature/qc-count-actual-content` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: the column Issue asks for the missing pcs and calls them "Jumlah isi". QC staff read that as the contents of the box.
- Expected result: QC types what a box really holds, and the form shows the Selisih at once (BR72).
- Non-goals: the API, the contract, the stock calculation, the weights of a KG lot, and the prints.

## Design

- The request already holds `findings[].content_qty`, so only `apps/web` changes. The form field `reject_qty` becomes `content_qty`.
- `countColumns` adds `reject_content_qty`. The column shows it as "Jumlah isi", with `difference_qty` as "Selisih lot".
- A stored draft of the old form holds the missing pcs. `parseCountDraft` converts it, so an old "2" never reads as contents of 2.
- The two columns stay (BR2, BR31). A value on the wrong side of Isi per Box is refused at its field.
- Risk: staff who still type "2" for "2 missing" record a box with 2 pcs. The Selisih of the row (−23) shows it before the save.

Coverage: C1–C10 Clear. The user confirmed the example table and the refusals on 2026-12-24.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | schema | `apps/web/src/features/qc/incoming/incoming-count-form.schema.ts`, `incoming-count-forms.ts` | `frontend-testing` | `bunx vitest run src/test/qc/incoming/incoming-count-form.schema.test.ts` (fails first) | – |
| T2 | fe | FE | ui | `components/count-columns.tsx`, `components/lot-check-view.tsx`, `components/count-lot-dialog.tsx` | `frontend-ui` | `bunx vitest run src/test/qc/incoming/incoming-count` (fails first) | T1 |
| T3 | docs | ARC | docs | `docs/modules/qc/final-decision/` | `module-documentation` | BR72 and AC103–AC105 match the code | T2 |

## Execution Context

- Plan approved: user, 2026-12-24 (Plan stop, flow §5)
- Execution mode: 1
- Transport: inline
- Main executor: claude:claude-opus-5-6 (this session)
- Code reviewer: codex:gpt-6-luna, effort high, chosen by the user
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1–T3 | claude:claude-opus-5-6 | `6ce6ff131` → `34f087b6c` | `bunx vitest run` on three count files, before the source change | 1 | RED: 37 fail, 101 pass |
| verify | T1–T3 | claude:claude-opus-5-6 | `34f087b6c` | `bunx vitest run src/test/qc` | 1 | 3174 pass, 9 fail in two files of Penyerahan under host load. The two files pass alone (46 pass), and this change does not touch them |
| verify | T1–T3 | claude:claude-opus-5-6 | `34f087b6c` | `apps/web gate`; parity; `verify-greps`; `check:security` | 0 | web logic 5768 pass; security PASS |
| self-review ARC, FE | T1–T3 | claude:claude-opus-5-6 | `34f087b6c` | – | – | BR72 and AC103–AC105 match the form, the columns, and the draft parser |
| review-CODE | branch r1 | codex:gpt-6-luna | `34f087b6c` | `codex exec -s read-only` | 0 | [r1](../reviews/2026-12-24-qc-count-actual-content-code-branch-r1.md): APPROVED. The review ran through `codex exec`, not through an Orca worker as L274 asks. The reviewer sandbox was read-only, and the tree stayed clean. |
| ci-fix | – | claude:claude-opus-5-6 | `f200dd7fc` → this commit | `bun test --serial` in the CI file order | 0 | PR #1088 `backend-integration`: 4 S3 tests failed on a fake that another test file left. 4 fail before the fix, 88 pass after. The branch also holds `bugfix/qc-sj-file-required` (user decision: one PR) |

## Record

- Result: Cek Kuantitas and Koreksi Hitung take the actual contents of a box and show the Selisih at once.
- Not run: the full UI suite (left to CI, user decision), and a browser check. The look of the columns is not checked.
- Lessons: L617 (the CI failure). L201 already covers a test that times out under host load.
- QA report: n/a, Fast tier (`docs/qa/README.md`).
