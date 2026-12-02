# L401 — Mixed-author track gets a third-family reviewer

Date: 2026-12-02 · Area: review · Source: user · Status: active
Keywords: reviewer, family, mixed, author, track, gemini, agy, terra, sonnet

## Symptom

The roster of `feature/item-stock-opening-import` named codex:gpt-6-luna as reviewer of the sonnet code, and claude:sonnet as reviewer of the terra code. The fe track then held code of both families: terra wrote T16, T17, and T19–T22, and sonnet wrote T18. So neither named reviewer was independent for the whole track. The user chose agy:gemini-4-neon-high (user, 2026-12-02).

## Cause

The roster rule picks a reviewer per executor. The Execution Context rule for a failed executor moved one task from terra to sonnet. That left two author families in one track. A reviewer of either family then reviews its own family for part of the track.

## Rule

For a track with authors of two model families, pick one reviewer of a third family.

## Guard

Partial. `.agents/skills/orchestrator/references/roster.md` says the code reviewer family must differ from every executor family whose code it reviews (the "Reviewer independence" row). It does not say what to do when the executors of one track come from two families. Adding that line is a skill edit and needs its own `docs` branch with a reviewer of another model family (flow §2.0). Related: L262 (probe a second reviewer family before the run).

## Evidence

Plan ledger of `docs/plans/2026-12-02-item-stock-opening-import.md`: the row `decision | fe code reviewer` and the record `docs/reviews/2026-12-02-item-stock-opening-import-code-fe-r1.md`. The fe track had terra code (T16, T17, T19–T22) and sonnet code (T18). The roster named luna for sonnet code and sonnet for terra code. Each choice reviews code of its own family for part of the track.
