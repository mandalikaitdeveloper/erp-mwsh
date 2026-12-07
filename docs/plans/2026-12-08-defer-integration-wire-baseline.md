# Plan: Defer Foundation F4 (integration wire baseline)

Date: 2026-12-08 · Branch: `docs/defer-integration-wire-baseline` (flow §2.0) · Tier: Fast · Job: docs
Modules: [item](../modules/item/README.md)

## Brief

- Goal: the user stopped F4 at discovery. The item slice order still makes S8, S10, and S11 wait for F4.
- Expected result: `docs/modules/item/slices-todo.md` shows F4 as deferred. S8 and S10 no longer need F4. Each slice that changes an integration endpoint saves its wire baseline first.
- Non-goals: no tests, no code, no change to the integration API or its docs.

## Design

User decision (2026-12-08, F4 discovery): "skip dulu integrations; cukup foundation supaya bisa dikembangkan ke module yang sudah ada; integration nanti masuk ke phase items".
Edit only `docs/modules/item/slices-todo.md`:
1. F4 row: status `Deferred (user, 2026-12-08)`. The baseline moves into the slice that first changes an integration endpoint.
2. Order table: remove F4 from the `Needs` of S8, S10, and S11. S8 (forecast group), S4 (purchase order), and S11 (the rest) save the baseline of their integration endpoints first.
3. Stale references: "BR18" and "S1 AC22" do not mean "same wire shape" in the item README (BR18 is slice 1 isolation, AC22 is the read-only SKU). Replace them with "same wire shape (S11)".
4. Section S0.1 and S11: add the discovery findings as inputs: 14 endpoints, not 6 groups; ADR 0019 fits calculations, not wire shapes; proposed style is one frozen shape JSON per endpoint.
5. Current order diagram: F4 leaves the foundation arrow.
Coverage: every F4, S0.1, BR18, and AC22 reference in `slices-todo.md` (lines 119, 156, 180, 185, 186, 195–196, 361, 454, 476, 479). The 2026-11-27 history diagram stays.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | SA | docs | `docs/modules/item/slices-todo.md`, this plan | `module-documentation` | `grep -n "F4\|S0.1\|BR18\|AC22" docs/modules/item/slices-todo.md` shows only deferred or history text; `bun run check:workflow` | – |

## Execution Context

- Plan approved: user, 2026-12-08 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-5 (this session)
- Code reviewer: none (docs job outside agent docs, flow §2.0)
- Review cap: 0
- Finish: push + PR into `staging` (user, Plan stop)
- Team mode: team, from `docs/team.md`
- Positions: SA=Mikael Aditya N; ARC=n/a; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T1 | T1 | claude:claude-opus-5-5 | dbee2d9ec → this commit | `bun run check:workflow` | 0 | `workflow-check: 0 error`; grep shows only deferred or history text |
| self-review SA | T1 | claude:claude-opus-5-5 | this commit | read the diff of `slices-todo.md` | 0 | every F4, S0.1, BR18, AC22 reference covered; history diagram kept |

## Record

QA report: n/a — docs-only change, no behavior.

Lessons: none — the user stopped the job; no mistake or incident.
