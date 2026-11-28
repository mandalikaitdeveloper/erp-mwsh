# PLAN review r1 — warehouse ux-flow slice 2

- Reviewed commit: 10b62dccc (plan `docs/plans/2026-11-29-warehouse-ux-flow-slice-2.md` + module docs `docs/modules/warehouse/ux-flow/`)
- Reviewer: codex:gpt-6-luna, effort high (Orca worker, review worktree detached at 10b62dccc, run
  `run_2c7b943ee43c`, dispatch `ctx_e45033d63cb2`)
- Round: 1 of cap 5 (Full)
- Review worktree `git status --short`: empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Rencana memiliki satu kekurangan verifikasi UI yang membuat AC21/AC27 tidak bisa ditutup dengan bukti UI yang diwajibkan. Pengujian akses dan kontrak secara baca-saja tidak menunjukkan kesalahan lain yang dapat dibuktikan dalam cakupan ini.

Findings:
- id: F1
  severity: medium
  rule: PLAN screen AC requires UI test
  path: docs/plans/2026-11-29-warehouse-ux-flow-slice-2.md:92,94
  evidence: AC21 requires Citra's UI to show the loss while Dedi does not (README.md:195), and AC27 requires tomorrow/today boundary behavior on the opname list (README.md:201). T14/T16 define only list UI cases for other AC clauses and logic tests for the hooks.  excludes ordinary  components (only  is included), while  includes them; no specified UI case asserts AC21 or AC27. Thus the acceptance behavior lacks the per-screen UI test required by the review brief.
  fix: Add explicit UI cases in T14 and T16 for AC21 and AC27, and keep API route cases for their server filtering.

Coverage: Read AGENTS.md, CLAUDE.md, product context, flow §§2.0.2/5/6/7, feature-plan skill, all five warehouse ux-flow module docs, slice-2 plan, backend/frontend rule catalogs, DESIGN and testing policy. Checked cited contract, services, route and permission, RBAC UI, warehouse list/detail, sidebar/navigation/stepper, and Vitest globs; reviewed all T4–T26 requirement mappings and N1–N10 for contract ordering, actor/scope/system rules, idempotency/races/N+1, ownership and verification paths.
Limitations: No commands/tests/gates were run by instruction; review was static at commit 10b62dccc.

(The empty spots in F1 evidence are inline code spans that the Orca message transport dropped; the
meaning is the logic and UI Vitest globs, `apps/web/vitest.logic.config.ts` and `vitest.ui.config.ts`.)

## Dispositions

- F1 (medium): **accepted**. `feature-plan` Checklist (L217) asks a UI test of the rendered value for each
  screen AC. The README "Covered by" column names only route tests for AC19–AC21 and AC27, so the same gap
  holds for AC19 and AC20. Fix: T14 adds UI cases for AC19–AC21 (each step label of a mocked `my_tasks`
  page renders in "Langkah Berikutnya"; an empty page shows the empty text). T16 adds UI cases for AC27
  (a `PLANNED` row with the S1 step renders "Mulai hitung"; an empty page shows the empty text). The route
  tests of T7 and T8 keep the server filter cases. No business rule or AC changes.

Candidate lessons: none new (L217 already covers it; the plan applied it to AC18 and AC26 and missed the
route-only rows of the same screens).
