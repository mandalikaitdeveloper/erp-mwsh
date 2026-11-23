# L252 — Check which worktree serves the dev port before a visual check

Date: 2026-11-23 · Area: tooling · Source: browser · Status: active
Keywords: browser, visual, dev, port, worktree, lsof, orca

## Symptom

The browser on :3001 showed the old shipment page and links after the worker had moved the form into a sheet.

## Cause

The dev servers on :3000 and :3001 ran from another worktree. Each Orca worktree has its own checkout.

## Rule

Before a browser check, read the cwd of the dev port process. Use this worktree's own port when it differs.

## Guard

None yet. This lesson; check with `lsof -p <pid> | grep cwd`, then run `bunx vite dev --port 3011 --strictPort` in this worktree.

## Evidence

Plan docs/plans/2026-11-23-purchase-tracking-sheet-forms.md, CODE review round 1.
