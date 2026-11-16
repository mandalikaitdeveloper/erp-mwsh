# CODE review be r3 — erp-sso-provider

- Reviewed commit: 91f12924 (delta 96244f04..91f12924), 1 slice
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, new session

## Reviewer reply

Verdict: REVISE
Summary: [Certain] r2a-F1 and W-F1–W-F4 are addressed in the delta. One medium finding remains: the Lua script can consume a code before its marker write fails, despite the caller treating script errors as if the code remains usable.

Findings:
- id: F1
  severity: medium
  rule: BR4, AB2
  path: apps/api/src/modules/oidc/token/token.service.ts:110-115
  evidence: The script runs `GETDEL` before `SET`. Redis Lua scripts prevent interleaving but do not roll back earlier writes when a later command errors. For example, if Redis rejects `SET` under a write failure such as OOM, the code is already consumed and no use marker exists. `consumeCode` then returns 503, and the client cannot retry the code; a replay cannot find the session to revoke.
  fix: Check that the code exists, write the marker, then delete the code within the script. Ensure the script returns the code only after both writes succeed.

Coverage: [Certain] Read the saved delta, r1/r2 review records, SSO module decisions, and changed BE source and test files. Checked login locking, replay ordering, the consume-and-record script, address decoding, scanner spread handling, evidence updates, lock order, and whether the added tests assert outcomes and database or queue effects.
Limitations: [Certain] Did not run tests or Git, as instructed.

## Dispositions

- F1 (medium, BR4, AB2): accepted. Redis does not roll back earlier writes of a Lua script, so `GETDEL` before `SET` can consume a code without its use marker. Fix: `GET` the code, `SET` the marker, then `DEL` the code; return the code only after both writes; test the failure order with a stubbed script error.

Verdict r3: REVISE (1 medium open).
