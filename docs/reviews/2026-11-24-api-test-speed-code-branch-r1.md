# Review: api-test-speed CODE branch round 1

Reviewed commit: `2df0cb54e` · Reviewer: Codex via Orca worker (`ctx_75a07c2f7fea`), `gpt-6-luna`, effort high, detached review worktree · Builder: OpenCode (deepseek-v4.1-flash) · Run worktrees clean before and after

## Reply

Verdict: REVISE  
Summary: [Certain] The serial Redis isolation test flushes the configured Redis database on port 6379. That can delete unrelated keys when the configured test index is shared.

Findings:
- id: F1
  severity: high
  rule: -
  path: apps/api/src/test/isolation/parallel-redis-isolation.test.ts:33
  evidence: When `workerId` is undefined, the test calls `redisClient.flushdb()` on the configured serial Redis instance. The comment identifies that instance as Redis on port 6379.
  fix: Run this destructive check against a dedicated disposable Redis instance, or remove the flush and verify serial configuration without deleting keys.

Coverage: Reviewed the supplied diff, parallel wrapper and locks, test environment guards, preload, Redis isolation test, environment defaults and overrides, changed test assertions, package scripts, and CI test command.  
Limitations: Did not run tests or gates, as instructed.

## Dispositions

- F1 (high): fix accepted, severity disputed. The flushed index is the `.env.test` `REDIS_DB` that the preload already flushes before and after every file (`src/test/setup.ts:222-225`), and the guard refuses the development index. So the test adds no new destructive target. The serial flush still proves nothing, so the fix removes it (fix dispatch `/tmp/api-test-speed/spec-e.md`).
- L1 (orchestrator, low): `testRedisLockKey` gives two keys for `localhost` and `127.0.0.1`; fixed in the same dispatch.
- L2 (orchestrator, low): the resync fixtures assert `rowOf(...)![0]` equals the slug it was found by; replaced by `toContain` in the same dispatch.
