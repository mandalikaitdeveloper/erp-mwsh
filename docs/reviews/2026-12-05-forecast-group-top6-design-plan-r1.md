# Review: forecast group top 6 — DESIGN+PLAN round 1

Reviewed commit: `b4a6483f6`
Reviewer: Codex CLI via Orca worker, model `gpt-6-luna`, effort `medium`
Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] The design recommendation and the top 6 scope are consistent. The plan has Vitest verification commands that do not match the package scripts, and AC9 is not mapped to a verification task.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-05-forecast-group-top6.md:59
  evidence: T11 runs `bun run --cwd apps/web test src/test/arch/palette.arch.test.ts`; apps/web Vitest uses scripts named `test:logic` or `test:ui`, not `test`.
  fix: Use a script that runs the related UI/arch config, or the matching gate.
- id: F2
  severity: medium
  rule: -
  path: docs/plans/2026-12-05-forecast-group-top6.md:59
  evidence: AC9 is named in T11, but the command does not run palette.arch.test.ts because the `test` script does not exist.
  fix: Add a verification that selects the palette suite and link AC9 to it.

Coverage: AGENTS.md, CLAUDE.md, product context, module README/ui/api, the whole plan, rule catalogs, DESIGN.md, testing policy, and the named forecast sources (text review).
Limitations: No tests or gates run; the external mockup was not opened; package scripts were not executed.

## Dispositions

- F1: rejected. `apps/web/package.json:13` defines `"test": "vitest run"`, which uses the base `vitest.config.ts` and accepts a file filter. `docs/DESIGN.md:873` names the same command for the palette test (`bun run test src/test/arch/palette.arch.test.ts` from `apps/web`).
- F2: rejected, same evidence as F1. T11 maps AC9 to `palette.arch.test.ts` with that command.

Candidate lessons: none (the findings did not hold).
