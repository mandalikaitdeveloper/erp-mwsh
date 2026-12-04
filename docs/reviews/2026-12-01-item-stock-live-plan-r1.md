# PLAN review r1 — item stock live balance

Reviewed SHA: e9b9f47bf · Reviewer: codex:gpt-6-luna, effort high (Orca worker, dispatch ctx_8f7c52b6f288, detached review worktree) · Author: claude:opus-5-5 · Round: 1
Review worktree `git status --short` before and after: clean.

Verdict: REVISE
Summary: [Certain] Plan omits task-level verification for BR11 and BR19, despite claiming the checklist passes.

Findings:
- id: F1
  severity: medium
  rule: L007 / feature-plan Checklist
  path: docs/plans/2026-12-01-item-stock-live.md:132
  evidence: Self-review assigns BR11 and BR19 coverage to the DESIGN review; no task Verification tests or checks these BRs. README BR11 describes future S7c behavior and BR19 requires the ADR policy for back-dated posting.
  fix: Map BR11 and BR19 to explicit Verification in an owned task, or mark the rules out of scope in the module docs and update the coverage claim.
  disposition: accepted. T4 tests that no item stock request schema has a date or month field (BR19). T19 checks the parent BR11 row and ADR 0023 (Accepted, decisions 3 and 6) with `rg` (BR11, BR19). The self-review row and the README QA scope line name them.

Coverage: Read AGENTS.md, flow §§5–7, team ownership/boundaries, feature-plan rules, plan and module docs, ADR 0023, approved DESIGN review, package scripts, and Vitest configs; reviewed ownership, contract order, migration phases, API/FE mapping, task fields, and test commands.
Limitations: Did not run tests or gates, as instructed; did not validate runtime behavior.

Candidate lessons: L007 already holds the rule (every AC and BR maps to a task Verification). No new lesson; the self-review row must not count a review as a Verification.
