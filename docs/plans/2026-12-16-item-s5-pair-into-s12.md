# Plan: item slice S5 folds into S12 (pair removal)

Date: 2026-12-16 · Branch: `docs/item-s5-pair-into-s12` (flow §2.0) · Tier: Fast · Job: docs
Modules: [item](../modules/item/README.md), [item slices](../modules/item/slices-todo.md)

## Brief

- Goal: the S5 checklist (2026-11-27) predates ADR 0029 and conflicts with it. Record D4 and the new S5 scope.
- Expected result: `slices-todo.md` shows S5 as folded into S12, D4 as answered, and the pair removal steps in the S12 checklist.
- Non-goals: no code, schema, trigger, or test change. Old pair code stays on `staging` until S12. The S12 script itself.

## Design

Discovery 2026-12-16 (this session, user answers by AskUserQuestion):

1. ADR 0029 decisions 2 and 7: a slice moves no old row, and S12 fills `item_id` by SKU. The old S5 steps (move paired RM rows, remove paired RM rows) break that rule.
2. Code: moved modules (S3b, S4, S9) no longer read the pair. The pair lives only in the old FG and RM master (`inventory/fg`, `inventory/rm`, still in the sidebar), the trigger `fg_rm_pair_invariant_*`, and `rm-planning.legacy.shared.ts:40-110` (old Work Order units through `recommendation-stage.shared.ts:114`). S12 removes the old master.
3. Data (development `flamboyan`, `main` state, not production): 77 paired RM; 77 of 77 have RM barcode = FG code. `items.sku` is unique for all types, so the S12 map sends a paired RM and its FG to one SKU. History rows of paired RM: `rm_stocks` 568, `stock_opname_items` 154, `stock_movements` 82, `purchase_order_items` 58, `rm_work_orders` 38, `fg_recipe_items` 82, `supplier_materials` 199, `rm_anchor_group_items` 63; `rm_issuances`, `qc_lots`, `stock_transfer_items` 0. Production counts: [Guessing] until checked on the release clone.
4. User decisions: D4 = the S12 script maps the history rows of a paired RM to the FG item with the same SKU. Scope = S5 folds into S12; `paired_fg_id` stays, because the S12 script needs it. GitHub tracking: no.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | SA | docs | `docs/modules/item/slices-todo.md` (§S5 rewrite, §6 table B, §7 diagram, §8 D4 status, S12 checklist), `docs/modules/item/README.md` (T4 row note) | `module-documentation` | `rg -n -e 'D4' -e 'folded into S12' docs/modules/item/slices-todo.md` shows the D4 answer and the S5 status; `rg -n 'Move the history rows of every paired RM' docs/modules/item/slices-todo.md` finds the old step only under "History" (positive control: the first grep hits) | – |
| T2 | docs | SA | self-review | – | `module-documentation` | ASD-STE100 check of the changed lines; links resolve (`rg -n 'architecture/0029' docs/modules/item/slices-todo.md`) | T1 |
| T3 | docs | ARC | hand-off | – | none (hand-off) | `branch-finish` (docs job: no build, no tests); end stop to the user, PR to `staging` only on go-ahead | T2 |

## Execution Context

- Plan approved: user, 2026-12-16 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session, user choice at the Plan stop)
- Code reviewer: none (docs job outside agent docs, flow §2.0)
- Review cap: 2
- Finish: stop before push
- Team mode: team (`docs/team.md`, origin/staging)
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| execute | T1 | claude:sonnet | 376af4ede → 95b987e0b | `rg -n -e 'D4' -e 'folded into S12' docs/modules/item/slices-todo.md`; `rg -n 'Move the history rows of every paired RM'` | 0 | hits at 399, 508, 523, 570; old step only at 407 under "The checklist below is history." One brief path corrected by the executor (`components/table/row-actions.tsx`); no lesson (caught by its `ls` check) |
| self-review SA | T2 | claude:opus | 95b987e0b | diff read; `ls` of every named path; `rg -n 'architecture/0029' docs/modules/item/slices-todo.md` | 0 | ASD-STE100 lines OK; all named paths exist; ADR link at 150 and 399 |

## Record

QA report: n/a — docs-only job; no endpoint, screen, or form change.

Lessons: none — no failed command, no review finding, no user correction
