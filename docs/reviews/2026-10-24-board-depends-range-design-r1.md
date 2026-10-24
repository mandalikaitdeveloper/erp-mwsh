# DESIGN review r1 — board Depends range (branch docs/board-depends-range)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `451d606e`. Scope: `git diff main..451d606e` (workflow-docs review, flow §2.0).

Verdict: REVISE  
Summary: [Certain] Common ranges and sample symptom are handled. Oversized valid ranges can exhaust memory or abort board rendering.

Findings:
- id: F1
  severity: low
  rule: -
  path: .agents/skills/design-board/scripts/plan-graph.ts:43-46
  evidence: `T1–T999999999` passes `RANGE`, then `Array.from` allocates one entry per number before checking which task IDs exist. This can exhaust memory; smaller accidental ranges can also create huge warning lists.
  fix: Expand ranges only across known task IDs within the endpoints, or cap expansion and emit one warning when the range exceeds the cap.

Coverage: Read `AGENTS.md`, `CLAUDE.md`, full saved diff, requested parser, test, renderer, board HTML, skills, lesson, index row, and sample plan. Checked range parsing, reversed ranges, unknown IDs, placeholder, missing `Depends`, extra columns, label and warning DOM paths, lesson format and guard. Lesson has five required sections; rule is under 20 words; guard names parser, test, and skill rule. Regression test asserts range expansion, but does not render Mermaid; supplied headless evidence covers sample plan.
Limitations: Did not run tests or gates, per instruction. No independent browser verification.

## Dispositions

- F1: accepted. RED: a `T1–T999999999` test hung the runner (allocation per number). Fix in `b9924bed`: a range selects the table task ids between its ends and skips the task itself. `bun run test:scripts` 112 pass; headless board check on the sample plan: one SVG, no syntax error, 0 console errors.
