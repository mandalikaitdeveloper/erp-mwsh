# Plan: PO draft process deadline (H+7)

Date: 2026-12-31 · Branch: `feature/po-draft-process-deadline` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: a buyer cannot see how long a draft PO may stay open before it must be `Ordered`.
- Expected result: each PO in status `DRAFT` or `PENDING_APPROVAL` shows its process deadline.
  The deadline is the draft creation day + 7 calendar days (WIB). The list rows of the tabs
  Draft, Revisi, and Waiting Approval show it (table and mobile card). The PO detail shows it too.
  - More than 2 days left: neutral text "Batas Ordered: 07/01/2027".
  - 0–2 days left: warning color, "Sisa 2 hari" / "Batas hari ini".
  - Past the deadline: destructive color, "Lewat 3 hari".
  - Status `ORDERED` and later, or `CANCELLED`: nothing shows.
- Non-goals: no server rule. Submit and Approve stay open after the deadline (user, 2026-12-31).
  No contract change, no filter or sort by deadline, no notification.

## Design

User answers 2026-12-31: anchor = `created_at` (not `po_date`, which the user can edit);
display only; statuses DRAFT (Draft and Revisi tabs) and PENDING_APPROVAL. `ResponsePurchaseOrderDTO`
already has `created_at` and `status` (`packages/shared/src/purchase/po/po.schema.ts`), so the
change is frontend only.

1. `apps/web/src/features/purchase/po/po-process-deadline.ts`: pure function
   `poProcessDeadline({ status, created_at }, now)` → `null` or `{ deadline, daysLeft, tone }`.
   Days are calendar days in `Asia/Jakarta`; `tone` is `normal | soon | overdue`.
2. `components/po-process-deadline.tsx`: one small text part with the tone color
   (`text-warning`, `text-destructive`; tokens from `styles.css`). The list `Nomor / Draf` cell,
   the mobile card, and the detail summary (`Fact` "Batas Ordered") render it.
3. `docs/modules/purchase/ui.md`: one row for the deadline text.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | logic | `features/purchase/po/po-process-deadline.ts`, `test/purchase/po/po-process-deadline.test.ts` | `frontend-testing` | `bun run --cwd apps/web test:logic src/test/purchase/po/po-process-deadline.test.ts` (fails first) | – |
| T2 | fe | FE | ui | `components/po-process-deadline.tsx`, `po-list-table.tsx`, `po-list-card.tsx`, `po-detail-summary.tsx`, a UI test | `frontend-ui` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-process-deadline.test.tsx` (fails first) | T1 |
| T3 | docs | FE (orchestrator) | docs | `docs/modules/purchase/ui.md` | `module-documentation` | `git diff --stat` shows the doc row | T2 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: orca (user: "Opus orchestrator sonnet executor kode"); the orchestrator writes docs, ledger, and review dispatch
- Main executor: claude:sonnet (Orca worker, T1–T2); T3 docs by the orchestrator claude:opus
- Code reviewer: codex:gpt-6-luna high (read-only, Orca)
- Review cap: 2
- Finish: push + draft PR + CI check
- Team mode: team (`docs/team.md`)
- Positions: SA=Mikael; ARC=n/a; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: PENDING

Lessons: PENDING
