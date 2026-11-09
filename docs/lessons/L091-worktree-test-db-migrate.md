# L091 — Migrate a worktree test database with an explicit DATABASE_URL

Date: 2026-11-06 · Area: database · Source: execution · Status: active
Keywords: test:setup, worktree, test database, migrate deploy, DATABASE_URL, flamboyan_test

## Symptom

The coordinator ran `bun run test:setup` in a new worktree. It reported "No pending migrations". The worker's baseline `bun run --cwd apps/api test src/test/forecast/rm/` then failed with `TableDoesNotExist` (332 fail) on `flamboyan_po_wo_gap_test`.

## Cause

`apps/api/package.json` → `test:setup` hardcodes `DATABASE_URL=.../flamboyan_test`. It ignores `apps/api/.env.test`, so it migrated the main checkout's test database, not the worktree slot.

## Rule

In a worktree, migrate the .env.test database with env DATABASE_URL; test:setup always targets flamboyan_test.

## Guard

`.agents/skills/start-feature/SKILL.md` step 2B now migrates both worktree databases with `env DATABASE_URL=...` and warns that `test:setup` targets `flamboyan_test`.

## Evidence

Plan `docs/plans/2026-11-06-po-wo-qty-gap.md` ledger (T2 baseline row), 2026-11-06.
