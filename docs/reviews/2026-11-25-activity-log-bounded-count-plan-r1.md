# PLAN review r1 — activity log bounded list count (#441)

- Reviewed commit: `13a84cd9e`
- Reviewer: Codex CLI under Orca (dispatch `ctx_1b86ae0c8093`), model `gpt-6-luna`, effort `high`
- Author: Claude Code (`claude-opus-5-5`). Review worktree `git status` clean before and after.

## Reply (as received)

Verdict: REVISE
Summary: [Certain] Plan structure, track ownership, contract-first order, and listed test commands align with the workflow and current scripts. BR12 coverage is incomplete because its single service case exercises only the activity filter.

Findings:
- id: F1
  severity: medium
  rule: Testing policy — List and detail queries
  path: docs/plans/2026-11-25-activity-log-bounded-count.md:218,233
  evidence: BR12 requires “Every filter” to apply equally to rows and count, but its only mapped AC19 case checks `activity=LOGIN`; a regression that omits `search`, `email`, `date_from`, or `date_to` from the count query would still pass that case.
  fix: Add isolated service cases for the remaining filters, each asserting both returned rows and `total`, or narrow BR12 and document why the other filters are covered.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md; activity-log README/ui/api/data and approved-design delta; the full plan; backend/frontend rule catalogs, DESIGN, testing policy, flow §§5–7, feature-plan and orchestrator skills; current service, service/route/migration tests, shared schema/boundary, pagination/data components and tests, activity-log page and hook, package scripts, Vitest configs, Prisma count args excerpt, and benchmark playbook/scripts. Checked task ownership, verification paths, dependency order, BR/AC mapping, and Codebase findings citations.
Limitations: No tests or gates were run as instructed. Review is read-only; findings are based on the checked source and plan text.

## Dispositions

- F1 (medium): **accepted**. BR12 says every filter; AC19 covers only `activity`. Fix: new AC26 in the
  module README and the Discovery record (`search`, `email`, date range, one case each, rows and
  `total` asserted); plan T7 Verification names AC26 as three cases. BR12 itself is unchanged.
