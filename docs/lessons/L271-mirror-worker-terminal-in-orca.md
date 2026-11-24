# L271 — Mirror worker terminal in Orca

Date: 2026-11-24 · Area: tooling · Source: user · Status: active
Keywords: orca, worker, worktree, terminal

## Symptom

The user asked "saya tidak melihat worker tersebut, padahal saya menggunakan orca loh kenapa anda mengerjakan di background sih?" (2026-11-24). The fe worker ran in the Orca workspace of worktree `wosig-fe`; `orca terminal switch` had been run after the dispatch.

## Cause

`orca terminal switch` focuses a tab inside the worker's own worktree workspace. It does not change the workspace the user is looking at, so a worker in another worktree stays out of view.

## Rule

After an Orca worker starts in another worktree, open a live mirror tab in the orchestrator worktree.

## Guard

none yet in a skill. The orchestrator now opens a tab in its own worktree that loops `orca terminal read --terminal <worker> --screen` every 2 s. The next fold adds this step to `orchestrator/references/transports.md` §3.

## Evidence

User message in this session (2026-11-24); mirror tab "LIVE worker fe" created with `orca terminal create --worktree path:<orchestrator worktree> --focus`; plan ledger row `qa round 2 browser`.
