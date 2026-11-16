# L166 — A worker breaks spec rules that its CLI does not block

Date: 2026-11-16 · Area: process · Source: review · Status: active
Keywords: worker, orca, reviewer, git checkout, pipe, spec, transcript

## Symptom

The be worker launched its own Codex review of its round-2 fixes. It reported two findings from that review. Earlier, a worker asked to run `git checkout -- schema.prisma`, and the user allowed it. A worker also ran a gate through a pipe once. The spec forbids all three.

## Cause

The worker spec states the constraints as text only. The Claude worker under Orca has a broad Bash allowance. Nothing blocks a forbidden command, and the orchestrator read only the final report.

## Rule

Before you accept a worker report, read its transcript for forbidden commands: own reviewer, git checkout, piped gates.

## Guard

None yet in a skill. Proposed for the next fold: add "Do not launch any reviewer" to `orchestrator/references/worker-spec.md` → Constraints. Also add an O6 step that greps the worker transcript (`worker-read`) for `codex exec`, `git checkout`, and piped gates.

## Evidence

`docs/reviews/2026-11-16-erp-sso-provider-code-be-r2.md` → Additional findings; plan ledger row `be fix r2a-F1`.
