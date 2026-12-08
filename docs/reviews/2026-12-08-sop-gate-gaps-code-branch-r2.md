# CODE review r2 — SOP gate gaps (delta)

Stage: CODE · Round: 2 · Reviewed commit: `83d09f26a` · Delta: `09a700f37..83d09f26a` (apps/, scripts/)
Reviewer: codex:gpt-6-luna, effort medium · Transport: `cli` row (`codex exec -s read-only`, saved delta), spec `/tmp/sop-audit/specs/r2.txt`
Verdict: REVISE. A-F1 and D-F1 confirmed fixed; the B-F1 and F-F1 rejections confirmed to carry evidence.

## Findings and dispositions

### R2-F1 (medium, S02/R002) `apps/api/scripts/conventions/r002-log-activity.ts:127`
`callsLogActivity` scans every descendant of a handler, so an uncalled nested function with `logActivity` passes.
Disposition: **rejected**. The helper is unchanged since `de30ccbe7` (`git show de30ccbe7:apps/api/scripts/conventions/r002-log-activity.ts`, line 55): outside the delta and not high (round-2 rule). Excluding nested bodies would fail handlers that log inside a callback, and the type checker cannot tell whether a nested function runs.

### R2-F2 (low, S02/R002) `apps/api/scripts/conventions/r002-log-activity.ts:102`
A factory with several returns was unresolved.
Disposition: **accepted, fixed** in the next commit. The author found a worse sibling: only top-level returns were read, so `if (x) return unloggedHandler;` passed. R002 now reads every `return` that belongs to the factory (nested functions excluded); every one must resolve and log. RED: the early-return fixture failed; GREEN: `r002.test.ts` 13 pass, `check:conventions` 0 error, API `tsc` 0 error.

### R2-F3 (low, FD10/F002) `apps/web/scripts/conventions/f002-mutation-hook-naming.ts:44`
A declared but never called local helper hook with a wrapper call flags its exported hook.
Disposition: **rejected**. The case is dead code inside a hook; the gate fails closed on it, which the plan accepts for a gate (L513). The real codebase has no such case (no new violation after D-F1, baseline unchanged at 22).

## Candidate lessons

None new: R2-F2 is a slip inside the L513 fix (read every shape, early returns included).
