# Plan: warehouse stock page size

Date: 2026-12-04 · Branch: `bugfix/warehouse-stock-page-size` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [warehouse](../modules/warehouse/README.md)
Issue: mandalikaitdeveloper/erp-mwsh#694

## Brief

- Goal: the Warehouse detail page fails when the stock table page size is above 100.
- Expected result: the stock table offers only page sizes the API accepts. A URL with an invalid
  stock search value opens the page with the default for that value.
- Non-goals: the shared `DataTable` default `pageLength`, other screens, the API `take` cap.

## Design

- Symptom: `/warehouse/gfg-bali?...&take=500` shows "Gagal memuat data gudang" (issue #694 screenshot).
- Trigger: choose 250 or 500 in "per halaman" of the Stok table, or open a URL with `take` > 100.
- Root cause: `stock-section.tsx:162` passes no `pageLength`, so `DataTable` offers the default
  `[10, 25, 50, 100, 250, 500]` (`data-table-pagination.tsx:30`). `QueryWarehouseStockSchema` caps
  `take` at 100 (`stock.schema.ts:16`). The route `validateSearch` (`$slug/index.tsx:24`) throws
  `too_big`, so the route `errorComponent` renders. Probe: take 100 ok, 250 and 500 `too_big`.
  Known rule L129 (`frontend-ui/references/data-table.md:55`); this screen missed it.
- Fix 1: pass `pageLength={[10, 25, 50, 100]}` to the stock `DataTable` (L129).
- Fix 2: the route parses the stock search with a fallback. A key with an issue is dropped and gets
  its schema default, like `opname_page` already does with `.catch(1)` in the same route.
  Expected result source: the same-route precedent `OpnamePageSchema ... .catch(1)` (user confirmed at the Plan stop, 2026-12-04).
- Coverage: Clear.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | route + component | `apps/web/src/app/(application)/warehouse/$slug/index.tsx`, `apps/web/src/features/warehouse/stock/components/stock-section.tsx`, `apps/web/src/test/warehouse/warehouse-detail-route.test.ts`, `apps/web/src/test/warehouse/stock/stock-section.test.tsx` | `frontend-route`, `frontend-testing` | `bun run --cwd apps/web vitest run src/test/warehouse/warehouse-detail-route.test.ts src/test/warehouse/stock/stock-section.test.tsx` (fails first) | – |

## Execution Context

- Plan approved: user, 2026-12-04 (Plan stop, flow §5; fix 1 and fix 2)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:haiku (subagent of this session, user choice)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: push + PR to `main` + CI check (user, 2026-12-04)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — solo mode

Lessons: PENDING
