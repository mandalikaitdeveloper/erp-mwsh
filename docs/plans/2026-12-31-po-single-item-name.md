# Plan: Item name on a PO row with one item

Date: 2026-12-31 · Branch: `feature/po-single-item-name` (flow §2.0) · Tier: Fast (user override, 2026-12-31) · Job: feature
Modules: [purchase/draft-po-management](../modules/purchase/draft-po-management/README.md)

## Brief

- Goal: a buyer must open each PO to see which item it holds, also when the PO holds one item.
- Expected result: a PO with one item shows the item name on the button of the column "Item".
  A PO with 0, 2, or more items keeps "<item_count> item".
- Scope: every PO list tab, and the cards below 1024 px (user, 2026-12-31).
- Non-goals: names for a PO with several items, a new column, the "Per item" view, a migration, a permission change.

## Design

- Tier: the additive contract field is a Full trigger. The user chose the plan mini on 2026-12-31.
- Contract: add `single_item_name: z.string().optional()` to `ResponsePurchaseOrderSchema`
  (`packages/shared/src/purchase/po/po.schema.ts:771`). The object is not strict, so a deployed web build ignores the key (H06, L034).
- API: the list query already selects `items` (`po.service.ts:953`). Add `rm_name_snapshot` to that select. No extra query (D09).
  Set the field only when the row has exactly one item. The snapshot is the name that the PO detail shows.
- Web: one helper in `po-items-dialog.tsx` returns the name, or "<n> item". The toggle and the dialog trigger both use it.
  An older API without the field also gives "1 item". A long name wraps inside a maximum width.
- The accessible name keeps "Lihat 1 item PO <number>" and adds the item name, so it holds the visible text.
- A user without the read key of the category still sees only the count.
- Coverage: the name follows the existing row scope and read permission. No new data class, state, or action.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | shared contract | `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-endpoint` | `bun run --cwd packages/shared gate` (new case fails first), then `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | – |
| T2 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/test/purchase/po/po.list-tab.test.ts` | `backend-endpoint`, `backend-testing` | `bun run --cwd apps/api test src/test/purchase/po/po.list-tab.test.ts` (cases with 0, 1, and 2 items fail first), then the API typecheck | T1 |
| T3 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-items-dialog.tsx`, `apps/web/src/features/purchase/po/components/po-list-card.tsx`, `apps/web/src/test/purchase/po/components/po-list.test.tsx`, `docs/modules/purchase/draft-po-management/ui.md` | `frontend-design`, `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/components` (toggle, dialog, and card cases fail first), then the web typecheck. Then `backend-verify`, `frontend-verify`, and the security evidence. Hand-off: the user | T2 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- be executor: claude:opus-5.6 (this session)
- fe executor: claude:opus-5.6 (this session)
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=kujanggumelar; BE=kujanggumelar; FE=kujanggumelar; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Fast tier

Lessons: PENDING
