# DESIGN review: CI path filter and ci-ok

Branch: `chore/ci-path-filter`. Stage: DESIGN (workflow-docs review of a chore job).
Author: Claude Code (claude-opus-5-5). Reviewer: Codex CLI `gpt-6.1-sol`, effort `high`, `codex exec -s read-only`.
Reviewer choice: the user, 2026-11-15.

| Round | Reviewed commit | Scope | Verdict | Findings (high/medium/low) |
|---|---|---|---|---|
| 1 | `70c6fdf0f` | Full diff `origin/main..70c6fdf0f`, 7 files | REVISE | 0 / 3 / 2 |
| 2 | `61b12fa15` | Delta | REVISE | 0 / 1 / 1 |
| 3 | `ab387ae79` | Delta | **APPROVED** | 0 / 0 / 1 |

Every finding of rounds 1–2 was accepted and fixed. Round 1 F3 (`edited` trigger) took two steps:
a conditional skip on `edited` was removed after a security review (a skipped `ci-ok` can read
as passed while `cancel-in-progress` cancels the real run); `edited` now triggers a full run.

Automated security reviews (outside the codex loop), both fixed before round 2:
- Rename detection could hide a code path behind a Markdown name: `git diff --no-renames -z`.
- `docs/**` exempted files that code reads (`docs/integration/openapi.v1.json`): only
  `docs/**/*.md` is exempt.

Open low finding (not fixed, so the approval stays bound to `ab387ae79`):
- CI3-F1 (low): `docs/testing/ci.md:55` — one procedural sentence has 25 words (limit 20).

Candidate lessons: none new.
