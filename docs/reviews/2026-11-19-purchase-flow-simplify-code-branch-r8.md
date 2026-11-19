# Purchase flow code review, round 8

- Stage: CODE, scope-limited follow-up (T29)
- Reviewer: Codex CLI, `gpt-6-luna`, read-only sandbox
- Author: Claude Code (executor Claude Sonnet, coordinator Claude Opus)
- Reviewed commit: `60a79f409`
- Delta: `4b09f82d8..60a79f409` (net: `apps/api/src/test/oidc/queue/sso-session.queue.test.ts` only)
- Prompt: `/tmp/purchase-flow-execute/finish/review-r8.prompt.md`
- Output: `/tmp/purchase-flow-execute/finish/review-r8.out.md` (exit 0)

## Verdict

`APPROVED`. The reviewer found no issue.

## Checks the reviewer confirmed

- `setSystemTime(new Date())` covers only the call under test. A `finally` block restores the clock, also after a failed assertion.
- The exact `timeoutMs: 5000` assertion stays. Other tests in the file still check the remaining time per attempt and the timeout after the shared deadline.
- `sso.route.test.ts` is unchanged between the base and the reviewed commit.

## Root causes

- `timeoutMs` 4999: the service reads `Date.now()` for the deadline and again per attempt. A millisecond tick between the reads changes the value (L183).
- SSO 429 returned 200: the test took 15.8 ms, so the 60 s window could not expire. The DRP repo tests in `~/orca/workspaces/drp-mwsh/spirula-be` also use Redis DB 11 and run FLUSHDB in their preload. A DRP run overlapped this suite. The coordinator moved the gitignored `apps/api/.env.test` to `REDIS_DB=14` and kept the original test (L031).

## Candidate lessons

- None. L183 and L031 cover both causes.
