# CODE review r2 (fix diff) — open issues batch (branch bugfix/open-issues-batch)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `123772c1` (round 1: `a97bb715`). Scope: `/tmp/open-issues-batch/review-123772c1-fix.diff`.

Verdict: APPROVED  
Summary: [Certain] R010 flags `Prisma.raw("NOW()")`: ts-morph finds its argument as `StringLiteral`, and the rule checks that node. Skill note matches preload behavior: ordinary `bun test` resets DB and Redis; `ARCH_ONLY=1` and migration-only runs skip reset.

Findings:
- None.

Coverage: Read both round 1 records, full saved fix diff, full R010 rule and test, `apps/api/bunfig.toml`, `apps/api/src/test/preload.ts`, and relevant skill lines. Traced `StringLiteral` under interpolation; checked skill statement against preload branches.
Limitations: Did not run tests or gates, per instruction. Review limited to fix diff; accepted slices not reopened.

## Author note

The Summary notes two preload exceptions (`ARCH_ONLY=1`, `src/test/migration/` runs). `a7ab1d10` adds them to the L031 note in `feature-execute`, matching `apps/api/src/test/preload.ts:8-27`. Text only; no code change.
