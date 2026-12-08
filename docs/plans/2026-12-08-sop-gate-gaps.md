# Plan: SOP gate gaps and real defects (staging audit, slice 1)

Date: 2026-12-08 · Branch: `bugfix/sop-gate-gaps` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: `-` (machine gates in `apps/api`, `apps/web`, `scripts/`; local fixes in inventory, purchase, warehouse, master, outlet, rbac, user, integration-client)

## Brief

- Goal: the machine gates pass on staging while review-only checks find SOP violations; four
  gates have blind spots.
- Expected result: the four gates detect the shapes they missed; existing violations of A02
  and FD10 sit in baselines where a stale entry fails; the API and web gates are green; the
  listed real defects are fixed with tests.
- Non-goals (later slices, see `## Deferred`): moving the 30 cross-feature imports, the
  integrity 500s (E04), random job ids (J03), disposal approve idempotency (S11), migrations
  (D02, D13, G12), test-coverage gaps (T02, T07, T08, T04), and the rule-versus-code decisions.

## Design

Bug: the audit of `origin/staging` `de30ccbe7` (`/tmp/sop-audit/HANDOFF.md`). Expected results come from the rule catalogs (`backend-dev-flow/references/rules.md`, `frontend-dev-flow/references/rules.md`); the user chose this slice on 2026-12-08.
- Correction 2026-12-08: the audit's "web gate red" (TS6133 in `outlet-sales-cancel.shared.ts:36`) was a false error of a checkout without `apps/api/dist/rpc.d.ts` (L024); after the API build the web `tsc` exits 0. The user removed the `noUnusedLocals`/`noUnusedParameters` part from T1.
- S1 (A02) `apps/api/src/test/arch/slices.arch.test.ts:22`: matches only the literal `modules/application/` and only `*.service.ts`, so relative `../../<feature>/` imports pass (30 in 11 files).
- R002 (S02) collects only `Identifier` handlers; `fgHandlers.save` and `previewHandler("FG")` go unchecked.
- BSEC005 (J06) `scripts/check-security-quality.ts:132` reads only `*.worker.ts`; `src/queues/example.processor.ts` reads `job.data` raw and is registered in `src/worker.ts:71`.
- F002 (FD10) reads only direct `useMutation`; 22 QC hooks wrap `useQCMutation` with other names.
- FD05 dead keys: `["master.fg"]` (`inventory/fg/use.fg.ts:78,128,156`), `["inventory-fg-stock"]`, `["inventory-rm-stock"]` (`reject/use.reject.ts:32`, `rm/stock/use.stock.ts:35`, `transfer/use.transfer.ts:154`) match no query key, so stock lists stay stale after a save.
- Other defects: FT08 `amend-charges.tsx:53`; FD04/FU04 FG issuance route without `validateSearch`, loader, and error state; D09 per-row slug in `fg/import/bulk/bulk.upsert.ts:188` (batch `generateUniqueFGSlugs` exists); D10 12 lists without a unique, non-random tie-break (L140); D07 `Number` sums of `Decimal` qty in `issuance/rm/issuance.service.ts:63,84,88,545`; T05 3 `test.skip` of a retired query in `migration/purchase-index-plans.test.ts:300,323,357`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | gates | `src/test/arch/slices.arch.test.ts` + `s1-baseline.ts`, `scripts/check-conventions.ts` (R002), `scripts/check-security-quality.ts` (BSEC005 `*.processor.ts`), delete `src/queues/example.processor.ts` + `QUEUES.EXAMPLE` | `backend-verify`, `backend-testing` | Each checker gets a fixture test that fails before the fix (relative cross-feature import, member-expression handler without `logActivity`, processor with raw `job.data`), then passes; a stale `s1-baseline.ts` entry fails; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` green; `bun test scripts/` for the security checker | – |
| T2 | be | BE | service | `inventory/fg/import/bulk/bulk.upsert.ts`, the 12 list services of D10, `inventory/issuance/rm/issuance.service.ts`, `src/test/migration/purchase-index-plans.test.ts` | `backend-database`, `backend-testing` | Failing tests first: a paged list with tied sort values returns no row twice across pages; RM issuance totals with fractional qty equal the `Decimal` sum; bulk FG import keeps its slug results. Skipped tests: delete only if `openLinesCte` serves no live endpoint (record the proof), else re-enable. `bun run --cwd apps/api test <touched dirs>` | T1 |
| T3 | fe | FE | gates + hooks + route | `apps/web/scripts/check-conventions.ts` (F002 wrappers) + baseline of the 22 QC hooks, `features/inventory/fg/use.fg.ts`, `features/inventory/fg/stock/reject/use.reject.ts`, `features/inventory/rm/stock/use.stock.ts`, `features/warehouse/transfer/use.transfer.ts`, `features/purchase/po/components/actions/amend-charges.tsx`, `app/(application)/inventory/issuance/fg/index.tsx`, `features/inventory/issuance/fg/components/index.tsx` | `frontend-testing`, `frontend-route`, `frontend-verify` | Logic tests fail first: each write hook invalidates the root key constant of the query factory it means to refresh; F002 fixture with a wrapped mutation fails; FG issuance route parses search with the shared Query schema. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` green; `bun run --cwd apps/web test:ui` for the issuance table states | – |

## Deferred

Recorded for the next slices (user decision 2026-12-08: decide rule versus code per rule later):
A02 move of the 30 imports (needs design: A08 forbids business code in `src/lib/`); E04 `STOCK_DOCUMENT_INTEGRITY` and `STOCK_TRANSFER_INTEGRITY` 500s are documented in `docs/modules/warehouse/item-stock/api.md`; J03 random job ids behind Redis locks; S11 disposal approve; D02 `item_stock_balances.outlet_id`, `production_recipe_import_groups.fg_item_id`; D13, G12; D09 remaining N+1 (PO candidates, sign-off stages, import workers); T02/T07/T08/T04 gaps; FE volume rules (FA05, FD08, FD10 `enabled`, FF01, FD01, FA10, FU07); BE volume rules (G14, G06, G07, G09); F005 `*ListResult` wrappers; C04 Google Sheets timeout; C01 `existsSync`; the unused `slug` parameter of `findSalesImportCancelReplay` (no gate requires `noUnusedParameters` in `apps/api`).

## Execution Context

- Plan approved: user, 2026-12-08 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- be executor: claude:opus-5.5 (this session)
- fe executor: claude:sonnet-5.5 (separate session, after T1)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:opus-5.5 | 432457f14 → 6ec537157 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun test scripts/__tests__/check-security-quality.test.ts`; `bun test src/test/conventions/r002.test.ts` | 0; 0; 0 | RED: S1 fixtures 2 fail, R002 factory cases 2 fail, BSEC005 processor case 1 fail; GREEN: arch 86 pass, conventions 0 error, scripts 33 pass, r002 9 pass. Lesson L513 |
| build | T2 | claude:opus-5.5 | 6ec537157 → (this commit) | `bun run --cwd apps/api test <T2 dirs>` (scoped serial, own slot flamboyan_sopgate_test + Redis 6393/3); `bun run --cwd apps/api test:migration`; `bunx tsc --noEmit` | 0; 0; 0 | RED: slug reads 3≠1; 10 list tie cases fail on order (account list not reproducible, fix kept as sibling); RM total 0.30000000000000004≠0.3. GREEN: 957 pass, migration 757 pass 0 skip; 3 retired `test.skip` deleted (endpoints removed in 16d6fad77). No lesson |

## Record

QA report: PENDING

Lessons: PENDING
