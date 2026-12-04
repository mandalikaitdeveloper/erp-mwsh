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
| build | T1 | claude:haiku | e5c0e8248 → d54be8f4c | `bun run --cwd apps/web vitest run src/test/warehouse/warehouse-detail-route.test.ts src/test/warehouse/stock/stock-section.test.tsx` | 1 → 0 | RED 3 failed (too_big take, invalid sortBy, sizes 250/500); GREEN 24 passed |
| verify | T1 | claude:opus | d54be8f4c | same vitest command; `bun run --cwd apps/web typecheck` | 0; 0 | 24 passed; tsc clean (rerun by the coordinator) |
| security | T1 | claude:opus | d54be8f4c → HEAD | `bun run check:security -- --base <merge-base> --head HEAD` | 0 | `docs/reviews/2026-12-04-warehouse-stock-page-size-fe-security.md`, PASS |
| review | T1 | codex:gpt-6-luna medium | e43d56fcd | `codex exec -s read-only` (CODE r1) | 0 | APPROVED, `docs/reviews/2026-12-04-warehouse-stock-page-size-code-branch-r1.md` |
| verify | T1 | claude:opus | d6c52e276 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `verify-greps.ts --include-ui`; `check-parity --strict`; `check:bun`; `check:security` | 0 | gate: conventions 0 error 1 warn (pre-existing F005), 4269 logic tests; UI 3289 tests; greps no hit; parity 0/0; Bun 1.4.5; security PASS (7 files) |

## Record

Bug: Warehouse detail shows "Gagal memuat data gudang" when the stock URL has `take` above 100 (issue #694).
Root cause: the stock `DataTable` offered the default page sizes up to 500, but `QueryWarehouseStockSchema` caps `take` at 100, so the route `validateSearch` threw — evidence: `stock-section.tsx:162`, `data-table-pagination.tsx:30`, `stock.schema.ts:16`, `$slug/index.tsx:24`, probe (100 ok, 250/500 `too_big`).
Fix: `pageLength` 10/25/50/100 on the stock table (L129); the route drops an invalid stock key and uses its default (d54be8f4c).
Test: `warehouse detail stock search (#694)` (3 tests) and `offers only page sizes up to the stock query cap of 100 (#694)` — failed before, pass after.
Verification: affected vitest 24 passed; web typecheck exit 0; security scan PASS. The full gate follows in `branch-finish` §2.
Security: none — checked: guard unchanged, backend `take` cap stays authority, fallback never widens a value, no new rendering, storage, or dependency (`docs/reviews/2026-12-04-warehouse-stock-page-size-fe-security.md`).
Review: `docs/reviews/2026-12-04-warehouse-stock-page-size-code-branch-r1.md` — APPROVED at e43d56fcd (round 1, no findings)
Related risks: other screens that use the `DataTable` default `pageLength` with a query cap below 500. Superseded on this branch by ADR 0026 (`docs/plans/2026-12-04-datatable-page-size-cap.md`): the user chose take 1–500 for every paged list, so T10 there reverts the 10–100 page sizes of d54be8f4c; the URL fallback moved to `parseListSearch`.

QA report: n/a — solo mode

Lessons: none — the cause repeats L129 (`frontend-ui/references/data-table.md:55`); no new rule. Fold due: 41 active lessons
