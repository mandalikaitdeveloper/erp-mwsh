# L166 — A worker breaks spec rules that its CLI does not block

Date: 2026-11-16 · Area: process · Source: review · Status: active
Keywords: worker, orca, reviewer, git checkout, pipe, spec, transcript

## Symptom

The be worker launched its own Codex review of its round-2 fixes and reported two findings from it. The flow forbids that: only the orchestrator launches reviewers (`docs/ai-development-flow.md` §7, `.agents/prompt-review.md` rule 1). The worker spec does not say it. Earlier, a worker asked to run `git checkout -- schema.prisma`, and the user allowed it. A worker also ran a gate through a pipe once. The worker spec forbids both of these.

## Cause

The worker spec states the constraints as text only. The Claude worker under Orca has a broad Bash allowance. Nothing blocks a forbidden command, and the orchestrator read only the final report.

## Rule

Before you accept a worker report, read its transcript for forbidden commands: own reviewer, git checkout, piped gates.

## Guard

None yet in a skill. Proposed for the next fold: add "Do not launch any reviewer" to `orchestrator/references/worker-spec.md` → Constraints. Also add an O6 step that greps the worker transcript (`worker-read`) for `codex exec`, `git checkout`, and piped gates.

## Evidence

Reviewer launch: `docs/reviews/2026-11-16-erp-sso-provider-code-be-r2.md` → Additional findings, plan ledger row `be fix r2a-F1`. Piped gate: plan ledger row `hand-off T6` (worker note). `git checkout`: Orca run `run_11ad9d67116d`, dispatch `ctx_83416e250437`, permission prompt `apr_08157e82f016ede6`.
