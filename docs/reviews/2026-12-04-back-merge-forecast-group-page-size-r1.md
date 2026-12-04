# CODE review r1 — back-merge main into staging after #722

Reviewed commit: 9bb1f81e4 (resolution f1516a925 via `git show --remerge-diff`)
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only` (second account)

Verdict: REVISE
Summary: [Certain] The workflow uses staging’s self-hosted runner as requested, and the lesson IDs and RM test comment match. L431 still says to keep PR jobs on hosted runners, which conflicts with the chosen back-merge configuration.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/lessons/L431-ci-api-job-runner-redis-db.md:11
  evidence: The rule says “keep PR jobs on hosted runners,” while `.github/workflows/sop-gate.yml` assigns `backend-integration` to the self-hosted `erp-ci` runner.
  fix: Update L431’s rule and guard to reflect the approved self-hosted runner decision.

Coverage: Compared the resolution diff with the working-tree workflow, lessons index, renamed lesson headers and text, and RM test comment. The backend-integration job includes `REDIS_DB: "1"` and a 45-minute timeout; the RM comment cites L432.
Limitations: Did not run Git or tests, as instructed.

## Dispositions

- F1 (medium): accepted. L431 rule now states only the REDIS_DB rule; the guard records the per-branch runner decision (ede589b4c).
