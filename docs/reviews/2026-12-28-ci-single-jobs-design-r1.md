# Review: CI single jobs — DESIGN round 1

- Stage: DESIGN (workflow-docs review, chore touching `.github/workflows/`)
- Reviewed commit: c265ca1005
- Reviewer: codex:gpt-6-luna, effort high (CLI `codex exec -s read-only`, `CODEX_HOME=~/.codex`), chosen by the user at the Plan stop 2026-12-28
- Author: claude:opus-5-5
- Diff: `git diff origin/staging..c265ca1005` (228 lines)

## Verdict

REVISE — one low finding.

## Findings and dispositions

| id | severity | path | finding | disposition |
|---|---|---|---|---|
| F1 | low | `.github/workflows/sop-gate.yml:198` | The heap comment cites L386, a shell-loop lesson; L425 supports the 6 GB heap and `--concurrency=1`. | Accepted. The citation came from the pre-#1080 comment. Replaced L386 with L385 (runner memory) in the workflow and in `docs/testing/ci.md:86`. |

## Coverage (reviewer)

`AGENTS.md`, the plan mini, the workflow, `docs/testing/ci.md`, root `package.json`, `turbo.json`, `apps/api/package.json`, `apps/web/package.json`, lesson index rows L386 and L425, the diff.

## Candidate lessons

None: a wrong lesson id in a comment, inherited from older text; the review caught it.
