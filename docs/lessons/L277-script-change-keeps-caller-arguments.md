# L277 — A changed package script keeps the arguments its callers pass

Date: 2026-11-24 · Area: process · Source: execution · Status: active
Keywords: package.json, script, arguments, callers, wrapper, test, worker-spec, plan-template

## Symptom

On `chore/api-test-speed`, the API `test` script became a wrapper for the parallel run
(`apps/api/scripts/test-parallel.ts`). The wrapper read only `--workers`. The fix worker reported
that it ignored file paths. Eight workflow commands call `bun run --cwd apps/api test src/test/<module>/`,
for example `.agents/skills/orchestrator/references/worker-spec.md:101`. Each of them would run the
full suite, need the test Redis on 6380, and take the shared lock. Parallel tracks would then block each other.

## Cause

The design (ADR 0010) and the plan listed the script change but did not grep its callers. The
plan checked CI (`sop-gate.yml:254`) only, because CI calls the script without arguments.

## Rule

Before you replace a package script, grep every caller that passes it arguments, and keep their meaning.

## Guard

`feature-plan` → Ownership rules: a script line next to L167 (L277).
The wrapper test `apps/api/scripts/test-parallel.test.ts` now proves that a path argument runs serial.

## Evidence

- Fix worker report (dispatch `ctx_85804f38549b`): "scripts/test-parallel.ts ignores argv beyond --workers".
- `git grep -n "apps/api test src/"` in `.agents/`, `AGENTS.md`, and `docs/ai-development-flow.md`: 8 hits on 2026-11-24.
- Fix dispatch `ctx_db45bd4cd072` (`/tmp/api-test-speed/spec-f.md`): a path argument runs today's serial command.
