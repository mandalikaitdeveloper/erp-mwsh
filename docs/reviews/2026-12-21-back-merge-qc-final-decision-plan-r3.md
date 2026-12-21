# PLAN review r3 — back-merge QC final decision (#995) into staging (delta after the T1 merge)

Reviewed SHA: 0e450a11f (delta b1926b525..0e450a11f) · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: N7 ownership still overlaps across T2 and T22. `apps/api/package.json` has two BE task owners, so parallel task scope is not disjoint.

Findings:
- id: P9
  severity: high
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:291,304
  evidence: T2 owns `packages/shared/src/enums.ts` and all `packages/shared/src/qc/**`, while T22 also owns `packages/shared/src/enums.ts` and `packages/shared/src/qc/incoming/incoming.schema.test.ts`. N7 assigns `enums.ts` to T2; this violates one-owner-per-file and makes parallel contract edits overlap.
  fix: Narrow T2 and T22 file scopes so each path has one owner. Keep T22 S4-2c cleanup in a separate owned delta or move it into T2.
- id: P10
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:299,301
  evidence: T8b and T10 both list `apps/api/package.json`; T8b restores #995 scripts and T10 adds `qc:hold-backfill`. Parallel BE tasks can overwrite each other's edits.
  fix: Assign `apps/api/package.json` to one task, or split script edits into sequential tasks with explicit dependency.

Coverage: Checked changed Design row against BR9 and T1 resolution; traced N7 files through T2, T6, T8, T8b, T10, T13, T15, and T22; checked T8b verification criteria, T11 dependencies, approvals, environment entries, and ledger rows 9–12. T8b verification names test areas and a typecheck command, but gives no explicit test command or expected assertions for the restored hunks.
Limitations: Did not run tests or inspect runtime behavior, per task instructions.


## Dispositions

- P9 rejected. T2 and T22 are both `contract` track tasks with Owner `ARC`, and they run in sequence: T22 depends on T12 and T17, which depend on T4 → T2 (plan Tasks). The ownership rule forbids two tracks sharing a file (`.agents/skills/feature-plan/SKILL.md` → Ownership rules: "Two tracks never share a file"); one track editing a file in two sequential tasks is the normal case.
- P10 accepted. T10 now depends on T8b, so the two `apps/api/package.json` edits run in sequence in one track.
- Coverage note (T8b has no explicit test command) accepted: T8b names its test folders and `test:migration`.
