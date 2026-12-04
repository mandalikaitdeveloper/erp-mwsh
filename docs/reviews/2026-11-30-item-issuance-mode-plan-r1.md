# PLAN review r1 — item issuance mode

Reviewed SHA: 38f2ff63a · Reviewer: codex:gpt-6-luna, effort high (Orca worker ctx_8bf88ed3b2e8, detached review worktree) · Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: The plan covers the BR and AC matrix and separates contract, backend, frontend, docs, and QA work. [Certain] It lacks race verification for the RM lock and unlock paths, although both use the settings mode lock.

Findings:
- id: F1
  severity: medium
  rule: D12, D14
  path: docs/plans/2026-11-30-item-issuance-mode.md (T8 Verification)
  evidence: T8 requires a held-lock race only for "an open save"; T9 adds a race for an RM import job. N2 says lock and unlock also gate inside a transaction after the plain pre-check, but no verification covers a settings switch concurrent with either operation.
  fix: Add a held-lock race test for lock and unlock, or explicitly document why the save race proves their shared lock behavior and name the test that verifies it.
  disposition: accepted. T8 Verification now names one AB2 held-lock race per write path: save, lock, and unlock.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, full plan, item issuance-mode README/ui/api/flow, backend and frontend rule catalogs, DESIGN.md, testing-policy.md, feature-plan skill, RBAC role service, package scripts, shared import status schema, test references, lessons L356, L357, L361, L362.
Limitations: Did not run tests or gates.
