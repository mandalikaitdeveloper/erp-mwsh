# L321 — Run check:bun before the baseline in a worktree

Date: 2026-11-26 · Area: tooling · Source: execution · Status: active
Keywords: bun, pin, check:bun, bun.lock, lockfile, baseline, worktree, install, jose

## Symptom

The `feature-execute` baseline in a new worktree stopped at `bun run --cwd apps/api build` with `TS2307: Cannot find module 'jose'`. `bun install --frozen-lockfile` then failed with `UnknownLockfileVersion: failed to parse lockfile: 'bun.lock'`.

## Cause

The host Bun was 1.3.14 and the repo pins 1.4.5 (`package.json` → `packageManager`). Bun 1.3.14 cannot read the newer `bun.lock`, so the worktree install was incomplete. The preflight ran the baseline without `bun run check:bun` first.

## Rule

Run bun run check:bun before bun install and the baseline; an older Bun cannot read bun.lock.

## Guard

`bun run check:bun` is the first line of the AGENTS.md Definition of done. None yet in the preflight: fold this rule into `start-feature` → Worktree setup step 1 and `feature-execute` §2 step 3.

## Evidence

Branch `feature/fg-ungrouped-pill-visibility`, 2026-11-26: the first baseline failed; after `curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.5"` (user approved) and `bun install --frozen-lockfile`, the baseline passed (web gate 449 files, 4010 tests).
