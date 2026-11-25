# L274 — Run reviewers as Orca workers in a review worktree

Date: 2026-11-24 · Area: tooling · Source: user · Status: active
Keywords: orca, reviewer, codex, worker-start, harness, review-worktree, sandbox

## Symptom

In an Orca run, the orchestrator started each Codex CODE reviewer with `codex exec` in the background. A `tail -f` tab showed its log. The user asked why the orchestrator used the CLI and not an Orca worker with its own harness (2026-11-24): "kenapa ... anda menggunakan cli kan bisa open with harness yang sesuai?" The user could not open the reviewer in its own agent harness.

## Cause

`orchestrator/references/transports.md` said "Reviewers never run through Orca". The CLI row was the only reviewer form with a probed read-only sandbox. Orca has no sandbox flag for `worker-start`: the probe showed `danger-full-access` with approval `never`.

## Rule

In an Orca run, start each reviewer as an Orca worker in a separate detached review worktree.

## Guard

`orchestrator/references/transports.md` → Orca transport, reviewer line (L274): the `worker-start` form, the detached checkout of the reviewed commit, and a `git status --short` check of every run worktree before and after each review. A dirty worktree after a review voids that review. The CLI reviewer rows stay for the `cli` transport.

Update 2026-11-25: `worker-start --worktree new-child` created the review worktree from `main`.
It started the reviewer at once, so a detach always came late.
The reviewer line now passes `--base-branch` and puts a SHA check first in every reviewer spec.
The author also checks the SHA right after each start.

## Evidence

User message and decision in this session (2026-11-24, option "Orca + worktree review"). Probe dispatch `ctx_7b60717c1613` used `--agent codex --model gpt-6-luna --effort medium --worktree new-child --name wosig-review`. `touch` and `git log --output` each created a file. The harness reported `danger-full-access` and approval `never`. The probe removed both files. Plan ledger row "probe reviewer via Orca".

2026-11-25, `chore/calc-purity-arch-test`: dispatch `ctx_eef8c98f81a0` started in worktree `calc-purity-review` at `26a1bc13f` (`main`), not at the reviewed `48acdb977`.
The coordinator detached it and sent the SHA before the reviewer reported (`docs/reviews/2026-11-25-calc-purity-code-branch-r1.md` → Process note).
