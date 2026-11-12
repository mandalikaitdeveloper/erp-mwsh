# Workflow-docs review r1 — lessons fold 2026-11-12

- Reviewed SHA: cc2e28b8 (diff origin/main..cc2e28b8)
- Reviewer: codex:gpt-6-luna, effort medium (user choice), `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: **[Certain]** One medium finding remains: the worker spec still directs workers to use `git apply -R`, while the retained L124 says to name Edit for a revert. The other folded rules and their index paths checked here match the deleted rules.

Findings:
- id: F1
  severity: medium
  rule: L124
  path: .agents/skills/orchestrator/references/worker-spec.md:34
  evidence: The spec says “Use `git apply -R`, not `git checkout`.” L124 says “In a worker spec, name Edit for a revert; git apply -R is not on CLAUDE_WORKER_TOOLS.” Its updated evidence records conflicting reports, but the spec instruction remains unchanged.
  fix: Resolve the conflicting evidence, then align the worker spec and L124. Until resolved, avoid giving workers contradictory revert instructions.

Coverage: Read the required guidance, the provided diff in chunks of no more than 150 lines, changed and deleted file lists, folded lesson rules, owner lines, surrounding sections, and index paths. Checked for omitted rule conditions, line length, standalone formatting, and the L124 contradiction.

Limitations: Did not run tests or gates, as requested. The diff and workspace inspection produced no other findings.```

## Dispositions

- F1 (medium): accepted. A worker probe settled the conflicting evidence: with Claude 2.1.311 and `CLAUDE_WORKER_TOOLS`, `git apply -R` ran with exit 0 and reverted a 407-byte patch (`/tmp/lessons-fold/probe2.out`). L124 is retired (`60ad5671`); `worker-spec.md` keeps "Use `git apply -R`". No active lesson contradicts it now.
