# L696 — Parallel type analysis fills the swap of an 8 GB machine

Date: 2026-12-30 · Area: tooling · Source: execution · Status: active
Keywords: tsc, check:conventions, memory, swap, parallel, slow, 8GB, typecheck

## Symptom

The API build and both `check:conventions` runs started together. 14 of 15 GB swap was in use, and no check ended in 4 minutes.

## Cause

Each `tsc` and each ts-morph run loads the whole program into memory. The machine has 8 GB, so the processes waited on swap.

## Rule

Before you run tsc or check:conventions in parallel, read hw.memsize; on 8 GB run them one after the other.

## Guard

None yet. Queue the heavy checks in one background command.

## Evidence

Plan `docs/plans/2026-12-30-po-draft-split.md`, task T3.
