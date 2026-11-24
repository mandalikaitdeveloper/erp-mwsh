# Review: api-test-speed DESIGN (workflow docs) round 1

Reviewed commit: `2df0cb54e` · Reviewer: Codex via Orca worker (`ctx_41a3dd8b30be`), `gpt-6-luna`, effort high · Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE
Summary: The new Orca chat transport rule conflicts with unchanged prerequisites that still require an Orca terminal handle.

Findings:
- id: F1
  severity: medium
  rule: L276
  path: .agents/skills/orchestrator/references/transports.md:207; .agents/prompt-pipeline.md:19
  evidence: The changed note at transports.md:227 says an Orca chat has no terminal handle but worker-start works; line 207 still says Orca transport needs ORCA_TERMINAL_HANDLE set. The pipeline prompt's transport table only recognizes a handle-set Orca terminal, so an Orca chat is routed as plain/cli, contradicting roster.md:28-32 and start-feature's new instruction.
  fix: Update the §3 prerequisite and pipeline prompt transport table to include the tested Orca chat detection from roster.md §1.

Coverage: Read the supplied diff, plan, target wrapper, root and API package scripts, Bun pin checker, roster §1, transport §3, and searched transport/Bun/Redis phrases across the requested docs.
Limitations: Did not run tests or commands that mutate the repository, as instructed; did not independently validate the recorded Orca or Bun runtime evidence.

## Dispositions

- F1 (medium): accepted. `transports.md` §3 prerequisite, `.agents/prompt-pipeline.md` transport table, and the `roster.md` §1 detection block now name the Orca chat case (parent `orca-provider-exec`, `orca status`). The same incomplete fix of L276 left these lines; no new lesson (L276 covers the rule, this is its guard completion).
