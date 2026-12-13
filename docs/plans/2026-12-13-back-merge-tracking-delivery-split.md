# Plan: back-merge main tracking-delivery-split into staging

Date: 2026-12-13 · Branch: `chore/back-merge-tracking-delivery-split` (flow §2.0) · Tier: Fast (back-merge, plan mini) · Job: chore
Modules: [purchase/tracking](../modules/purchase/tracking/README.md)

## Brief

- Goal: bring `origin/main` 0f476e92f (PR #922) into `staging`.
- Expected result: `staging` has the split PO Tracking and PO Delivery detail pages, the category radio, and the new route `/purchase/delivery/$poSlug`.
- Non-goals: no new behavior. Change only the conflict resolution.
- Input: user, 2026-12-13: "sudah saya merge, lanjut back-merge to staging".

## Design

1. Merge `origin/main` with a merge commit (T1). The trial merge has three conflicting files: the tracking list, delivery list, and detail tests.
2. Each conflict is one line pair. Staging asserts the browser title with `appEnv.titlePrefix`; main adds the `view` prop and the all-categories permission set. Keep both.
3. No API, contract, migration, or lesson change in #922, so no port and no lesson renumber.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | merge | merge commit; three tracking test files | `frontend-dev-flow` | no conflict marker; web gate; `test:ui -- src/test/purchase`; web build | – |

Finish: push + PR to `staging`.

## Execution Context

- Plan approved: user, 2026-12-13 ("lanjut back-merge to staging")
- Execution mode: 1
- Transport: inline (this session)
- GitHub tracking: no
- Executor: claude:sonnet-5-5 (this session)
- Code reviewer: none (user decision not asked; the merge has three one-line conflicts, #922 had a CODE review APPROVED)
- Finish: push + PR to `staging`
- Team mode: team
- Positions: SA=n/a; ARC=mikaeladityan; BE=n/a; FE=mikaeladityan; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5-5 | 25e23b06d → merge | git merge --no-ff origin/main; web gate; test:ui purchase; web build | 0 | 3 test conflicts resolved (title prefix kept, `view` and permission set taken); web logic 6602 pass; test:ui purchase 1357 pass; build 0, route tree unchanged |
