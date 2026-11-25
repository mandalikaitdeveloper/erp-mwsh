# L301 — A settled new-child worktree is removed

Date: 2026-11-25 · Area: tooling · Source: execution · Status: active
Keywords: orca, new-child, worker, send, workspace-removed, follow-up, worktree

## Symptom

`orca orchestration send --to dispatch:ctx_3c78a2016608` failed with "The workspace Dispatch ctx_3c78a2016608's worker ran in was removed; start a new worker with worker-start". The `new-child` worktree `mutation-outcome-fe` was gone; its branch stayed at `f4cd6dc07`.

## Cause

Orca 1.4.274 removed the kept-open `new-child` worker workspace after the worker settled and its terminal closed. The orchestrator assumed a follow-up `send` could reuse it, as it had four times before.

## Rule

Start a new worker after an Orca new-child worker settles; its worktree is removed and send fails.

## Guard

`.agents/skills/orchestrator/references/transports.md` §3 (L301 line). The work was safe because every dispatch ended with commits that the orchestrator had already merged.

## Evidence

Plan ledger row `launch fix r5` (new worktree `mutation-outcome-fe2`, base `5c49e78dd`); request `cda6c3f3-69b7-41cf-ac10-d2226295d74d`.
