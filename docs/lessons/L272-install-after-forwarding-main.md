# L272 — Install after forwarding main

Date: 2026-11-24 · Area: process · Source: execution · Status: active
Keywords: bun

## Symptom

The fe worker reported `outcome=failed`: the web gate exited 2 because `@radix-ui/react-toggle` and `@radix-ui/react-toggle-group` were missing from `node_modules` in `wosig-fe`. The orchestrator had told the worker not to run `bun install`.

## Cause

The orchestrator fast-forwarded the track worktree to the feature head, which held a merge of `main` with new dependencies. It assumed the dependencies were unchanged and did not run `bun install` in that worktree.

## Rule

After you forward a branch with a main merge into a track worktree, run bun install there first.

## Guard

none yet. The next fold adds the step to `orchestrator` O5 (worktree environment) and to the fix-dispatch preparation: after a forward merge, run `bun install --frozen-lockfile` in the track worktree before the dispatch.

## Evidence

Worker report of dispatch ctx_987217e03cd1 in this session; after `bun install` in `wosig-fe` the web gate passed (3828 logic tests). Plan ledger row `fix | BR20`.
