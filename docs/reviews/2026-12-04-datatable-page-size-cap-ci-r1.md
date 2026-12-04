# CODE review r1 — CI sop-gate heap (#694)

Reviewed commit: 07501b40c
Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`

Verdict: REVISE
Summary: [Certain] `--concurrency=1` preserves the gate tasks, and the `gate` scripts still run the same checks. [Certain] The workflow comment’s Prisma race explanation is unsupported: `apps/api#build` runs `prisma generate`, but the `gate` task does not depend on that package’s own `build` task.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .github/workflows/sop-gate.yml:180
  evidence: `apps/api#build` runs `prisma generate`, but `gate` depends only on `^build`; that dependency selects builds of dependency packages, not `apps/api#build`. The workflow also runs `prisma generate` explicitly before the gate.
  fix: Remove the claim that the parallel `prisma generate` of `@erp/api#build` races R013, or cite evidence that establishes that race.

Coverage: Read the workflow, `turbo.json`, all three package `gate` scripts, `scripts/check-workflow.ts`, the lessons skill, and L386. Confirmed concurrency is set to 1 and the gate task scripts are unchanged.
Limitations: Did not run Git or tests, per instruction. Could not independently verify the hosted runner’s memory behavior or the reported local run.

## Dispositions

- F1: accepted. The R013 race claim is removed from the workflow comment, the commit message, and the L386 keywords (amended as d12e59d18).
