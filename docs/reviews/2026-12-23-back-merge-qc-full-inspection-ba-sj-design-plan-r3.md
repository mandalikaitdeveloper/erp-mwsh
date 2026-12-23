# Review DESIGN+PLAN r3 — addendum for main #1085

- Reviewed commit: `5d8ae09470`, then `a650165d55` (delta `3eabe49fdb..a650165d55`)
- Reviewer: codex:gpt-6-luna, effort medium, one delta slice (Orca `worker-start`)
- Earlier rounds: [r1](2026-12-23-back-merge-qc-full-inspection-ba-sj-design-plan-r1.md), [r2](2026-12-23-back-merge-qc-full-inspection-ba-sj-design-plan-r2.md)

## First answer

Verdict: REVISE (a summary only)

- F1 (no severity given): T21 does not name `qc/incoming/internal/incoming-count-posting.shared.ts`, a #1085 path.
  - Author: partly accepted. The file is in `paths-1085.txt` but not in `conflicts-1085.txt`, so the T20 merge commit takes its one-line main hunk without a conflict. The branch file has no `special_sample_qty`, `special_test_id`, or `destructive` reference. Commit `a650165d55` adds the #1085 module files without a conflict to the T21 Files column.

## Second answer (after the fix)

Verdict: APPROVED

Summary (reviewer): F1 is addressed in the revised T21. The plan puts the renamed repair folder after the #1085 migration, and AC12 counts the five new folders correctly. Findings: none.
Limitations (reviewer): no migration command run, no application code read; AC14 stays a build Verification.
