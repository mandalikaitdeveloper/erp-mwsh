# Plan: QC Error Focus

Date: 2026-12-22 · Branch: `hotfix/qc-error-focus` (from `main` `63743280d`, flow §2.0) · Tier: Fast · Job: feature, urgent
Modules: [qc/final-decision](../modules/qc/final-decision/ui.md)

Urgent: the user chose `main` as the base of this change and accepted the port to `staging` (user, 2026-12-22).

## Brief

- Goal: After a refused save, some QC dialogs show the error but leave the focus on the save button. The user must search for the field.
- Expected result: A refused save moves the focus to the first field with an error, in reading order. The browser then scrolls to it.
  Without a field error, the focus goes to the form message. This holds for a check in the form and for a refusal of the server.
- Non-goals:
  - "Hasil sortir" at a Release after a Hold. It waits for the 100% sorting feature (user, 2026-12-22).
  - The automatic SJ number and the removal of the destructive special test. They are a separate Full change, also from `main`.
  - The dialogs that focus already: Hitung, Cek Kualitas, Keputusan Akhir, Ubah Terima Fisik, Serahkan. Their local copies stay.
  - Tambah Lampiran, Hapus Lampiran, Selesaikan Pinjaman, and `QCReasonDialog` (user, 2026-12-22, after CODE r1). They still show a
    lost answer as a failure, so they need DS-M07 and FS12 in their own change.
  - The Standar Sampling pages. No API, contract, validation, or text change.

## Design

- Rule: `docs/DESIGN.md` DS-O04. `Terima Fisik` focuses no error: its `shouldFocus` of a box line runs while the fieldset is disabled (`incoming-receive-dialog.tsx`, `lineProblems`).
- N1: Add the hook `use.focus-first-error.ts` in `features/qc/`. It takes the form body and `locked`, and returns `focusFirstError`.
- N2: The hook focuses in an effect, after the render that shows the error and enables the fields (L590). `locked` delays it.
- N3: The target is the first enabled `[aria-invalid=true]`, `[data-field-error]`, or `SelectForm` trigger with an error text, else `[data-form-error]`. The shared `SelectForm` sets no `aria-invalid` and stays unchanged.
- N4: "Pilih file" of `ArrivalFileAreaField` gets `data-field-error` while its area has a message. The hidden file input takes no focus.
- N5: In `Terima Fisik`, the hook replaces `shouldFocus` of the box lines, so a document error above them comes first.
- N6: The focus of a taken "Nomor tanpa batch" and of the 110% question stays as it is (final-decision BR59).
- Port: `staging` changed at most 7 lines in `incoming-receive-dialog.tsx`; open the back-merge PR after the merge into `main`.
- Coverage: Clear — one feature folder, presentation behavior only, no Fast-path trigger.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | form | `apps/web/src/features/qc/use.focus-first-error.ts`, `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx`, `apps/web/src/features/qc/incoming/components/arrival-files.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-focus.test.tsx` | `frontend-forms`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-receive && bun run --cwd apps/web typecheck` (fails first): empty Packing List, SJ number, SJ date, SJ file, box line, and a server refusal, each with `toBe` on the exact element (L583) | – |
| T2 | fe | FE | form | `apps/web/src/features/qc/issue/components/issue-dialog.tsx`, `apps/web/src/features/qc/issue/components/issue-return-dialog.tsx`, `apps/web/src/features/qc/components/qc-ui.tsx`, `apps/web/src/features/qc/penyerahan/components/receive-dialog.tsx`, `apps/web/src/features/qc/penyerahan/components/reverse-dialog.tsx`, `apps/web/src/test/qc/` | `frontend-forms`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/qc/issue src/test/qc/components src/test/qc/penyerahan src/test/qc/attachment && bun run --cwd apps/web typecheck` (fails first): one form refusal and one server refusal per dialog | T1 |
| T3 | fe | FE | self-review | `docs/reviews/2026-12-22-qc-error-focus-fe-security.md`, `docs/plans/2026-12-22-qc-error-focus.md` | `frontend-security-review`, `frontend-verify` | `bun run --cwd apps/web gate && bun run check:security`; CI runs the full `test:ui`; self-review FE and hand-off to the user | T2 |

## Execution Context

- Plan approved: user, 2026-12-22 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:claude-opus-5-6 (this session; user, 2026-12-22)
- Code reviewer: codex:gpt-6.3-astra, effort high (user, 2026-12-22)
- Review cap: 2; round 3 on the delta of the r2 fixes added (user, 2026-12-22)
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:claude-opus-5-6 | `ad876936c` → `f611f1fde` | `test:ui` on the `incoming-receive` files and `stored-sj`; web `typecheck` | 0 | RED 9 failed; GREEN 120 passed; the later 110% question case passes too |
| task | T2 | claude:claude-opus-5-6 | `f611f1fde` → `aa186d23b` | `test:ui` on issue, components, attachment, penyerahan, receive focus, purchase tracking; web `typecheck` with an 8 GB heap | 0 | RED 8 failed; GREEN 103 and 580 passed. The settlement and delete tests came after the change, so they have no RED run |
| security | T3 | claude:claude-opus-5-6 | `aa186d23b` | `frontend-security-review` | 0 | `docs/reviews/2026-12-22-qc-error-focus-fe-security.md`, no finding |
| review-CODE | r1 | codex:gpt-6.3-astra high (Orca) | `9fcabe374` | two slices, 10 and 9 files | REVISE; 3 high, 6 medium | `docs/reviews/2026-12-22-qc-error-focus-code-r1.md` |
| task | r1 fixes | claude:claude-opus-5-6 | `9fcabe374` → r1 fix commit | `test:ui` on receive, issue, penyerahan, attachment, components; web `typecheck` with an 8 GB heap | 0 | RED 2 failed; GREEN 276 passed. Mutation of each focus call: 11, 9, and 2 tests failed (L009) |
| review-CODE | r2 | codex:gpt-6.3-astra high (Orca) | `75d443b2b` | delta of r1 | REVISE; 1 high, 1 medium | `docs/reviews/2026-12-22-qc-error-focus-code-r2.md`; review cap used |
| task | r2 fixes | claude:claude-opus-5-6 | `75d443b2b` → r2 fix commit | `test:ui` on `incoming-receive*` and attachment; web `typecheck` with an 8 GB heap | 0 | RED 1 failed; GREEN 172 passed; mutation of the new paths (L009) |
| review-CODE | r3 | codex:gpt-6.3-astra high (Orca) | `a936dce1a` | delta of the r2 fixes | REVISE; 2 high (FT06, FQ03), r2 findings closed | `docs/reviews/2026-12-22-qc-error-focus-code-r3.md` |
| task | r3 fixes | claude:claude-opus-5-6 | `a936dce1a` → r3 fix commit | `test:ui` on receive focus, receive dialog, attachment; web `typecheck` with an 8 GB heap | 0 | 14 and 143 passed; mutation result unchanged |
| verify | T3 | claude:claude-opus-5-6 | `d3cca3f00` | web `check:conventions`, `check:arch`, `typecheck` (8 GB heap), `test:logic`; `check:security` | 0 | 0 error and 2 old warnings; 11 passed; tsc clean; 5422 passed; PASS (23 files). The full `test:ui` runs in CI |
| self-review FE | – | claude:claude-opus-5-6 | `d3cca3f00` | `git diff origin/main..HEAD -- apps/web` | 0 | 14 app and test files, all in the plan scope plus the optional `onCloseAutoFocus` of the preview (r2 F2). No API, contract, or text change |
| finish | – | user | `d3cca3f00` | push and PR to `main` | – | user, 2026-12-22: no round 4. The r3 fixes (props type name, test mock) have no review |

## Record

QA report: n/a — Fast tier, focus behavior covered by component tests

Known gap: the select "Gudang tujuan" in Keputusan Akhir gets no focus. That dialog uses its own query, and the shared `SelectForm` sets no `aria-invalid`. It is outside this plan.

Lessons: L608, L609; L456 extended
