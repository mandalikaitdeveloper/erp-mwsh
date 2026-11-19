# Lessons fold review, rounds 1–2

- Stage: DESIGN (workflow docs: skills and docs)
- Reviewer: Codex CLI, `gpt-6-luna`, effort `high`, read-only sandbox (`codex exec -s read-only`); user choice 2026-11-19
- Author: Claude Code (executor Claude Sonnet, coordinator Claude Opus)
- Plan: `docs/plans/2026-11-19-lessons-fold.md`
- Prompts and outputs: `/tmp/lessons-fold/review-r{1,2}.{prompt.md,out.md}`

## Round 1 — `dcc468b8b`

Verdict: `REVISE`. The reviewer checked all 16 folded lessons, their index rows, the QA template line, and the `﻿` sample.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | medium | `.agents/skills/frontend-auth/SKILL.md:154-161`: the login order calls `setSessionAtom` before it removes personal caches; the new identity switch rule asks to remove queries before the token changes. | Accepted. L186 came from act-as. The line now names its scope: act-as start or end, mid-session, not login (`8d247ec71`). |

## Round 2 — `8d247ec71`

Verdict: **`APPROVED`**. F1 is fixed; the sentence keeps both L186 conditions and stays within 20 words. No new finding.

## Candidate lessons

- None. F1 was a one-edit scope fix.
