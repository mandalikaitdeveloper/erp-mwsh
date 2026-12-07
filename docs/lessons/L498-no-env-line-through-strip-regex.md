# L498 — An env line printed through a strip regex leaked a credential

Date: 2026-12-05 · Area: tooling · Source: execution · Status: active
Keywords: env, secret, credential, DATABASE_URL, print, sed, regex, worker

## Symptom

The screenshot worker of PR #753 printed the `DATABASE_URL` line of `apps/api/.env` in its tool output. It piped the line through `sed` to mask the password. The pattern did not match the quoted value, so the local credential showed.

## Cause

A mask regex assumes the shape of the value. An env value can be quoted, encoded, or hold other characters, so the mask can fail open. The spec said "never print a database URL", but it named no safe way to check a value.

## Rule

Never print a line of an env file; print a fixed text or a hash of the value instead.

## Guard

None yet. Follow-up: add the rule and the safe check to `.agents/skills/orchestrator/references/worker-spec.md`. Do it on a skill branch with another-family review.

## Evidence

Worker report of the screenshot run (Orca dispatch `ctx_05a583be3034`, 2026-12-05), section 4 "Deviation". The value was a local Docker development credential; it is in no file, screenshot, or report.
