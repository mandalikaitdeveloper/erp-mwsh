# Plan: QC Incoming item names

Date: 2026-12-21 · Branch: `feature/qc-incoming-item` · Tier: Full

## Change brief

QC readers currently open Incoming details to identify the items. See [BR1–BR6 and AC1–AC13](../modules/qc/incoming-item/README.md).
Disclose at approval that Item follows Supplier by default. Existing custom orders append Item and keep saved positions.
Show up to three names and a local popover for the full list. Follow the [screen requirements](../modules/qc/incoming-item/ui.md).
Add optional ordered item previews to the [list response](../modules/qc/incoming-item/api.md). Keep full details out of list rows.
Use [existing relations](../modules/qc/incoming-item/data.md) in the [paged read](../modules/qc/incoming-item/flow.md).
Inspected `QCIncoming`, `QCIncomingItem`, `PurchaseOrderItem`, `RawMaterial` and `QCLot` in `apps/api/prisma/schema.prisma`. No migration applies.
Preserve number search, category scope, statuses and balances. Exclude item search, new permissions, routes, jobs and per-row requests.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Kujangga | T1–T3 | Ready and UI requirements checked | ARC (Kujangga) |
| ARC | Kujangga | T4–T6 | Plan approved and shared contract locked | BE and FE (Kujangga) |
| BE | Kujangga | T7–T9 | Scoped read and tests pass | ARC (Kujangga) |
| FE | Kujangga | T10–T13 | Typed list and popover checks pass | ARC (Kujangga) |
| ARC | Kujangga | T14–T15 | Records committed after integration | QA (Kujangga) |
| QA | Kujangga | T16–T19 | QA report signed and final checks green | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | docs | `docs/modules/qc/incoming-item/{README,ui}.md`, `docs/prd/README.md` | `feature-discovery`, `feature-design`, `frontend-design` | BR1–BR6 | Ready and UI requirements recorded at `edb3c889c` and `5b28609de` | – |
| T2 | docs | SA | self-review | – | `feature-design` | BR1–BR6 | Part A, AC1–AC13, abuse cases, elements and permissions in Ready note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | `5b28609de` to ARC (Kujangga). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan`, `feature-design` | H06, S05 | Part B, checklist, task coverage, consumers, ownership and ledger before approval | T3 |
| T5 | contract | ARC | shared contract | `packages/shared/src/qc/incoming/incoming.schema{,.test}.ts` | `backend-endpoint`, `backend-testing` | H01, H06, BR5 | AC11 retention of `item_previews` entries with `slug` and `name` strings fails first in `cd packages/shared && bun test src/qc/incoming/incoming.schema.test.ts`. See N5. Test omission, empty arrays, empty names and invalid types. From root run `bun run --cwd packages/shared gate`, `bun run check:parity` and `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T4 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Record contract SHA and fork. Give both to BE and FE (Kujangga). ARC stops until records | T5 |
| T7 | be | BE | endpoint | `apps/api/src/modules/application/qc/incoming/{incoming.service,internal/incoming-read.shared}.ts`, `apps/api/src/test/qc/incoming/incoming.{service,routes}.test.ts` | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | D04, D09, D10, H04, S01, S05, T01, T02, T11, BR1, BR5, BR6 | AC1 ordered names fail first. Run `bun run --cwd apps/api test:serial src/test/qc/incoming/incoming.service.test.ts src/test/qc/incoming/incoming.routes.test.ts` and `bun run --cwd apps/api typecheck`. Cover AC1–AC2, AC10–AC12, AC13 filter only, AB1, AB2, AB4, N1 and N4 | T6 |
| T8 | be | BE | self-review | – | `backend-security-review` | S01, S05 | Verify scoped tests, typecheck, no per-row queries and BE security evidence | T7 |
| T9 | be | BE | hand-off | – | none (hand-off) | – | Record local BE commit and independent FE peer approval by `codex:gpt-6.1-sol` under the same-holder rule for ARC (Kujangga). BE stops | T8 |
| T10 | fe | FE | api-client | `apps/web/src/features/qc/incoming/incoming.service.ts`, `apps/web/src/test/qc/incoming/incoming.service.test.ts` | `frontend-api-client`, `frontend-testing` | FD01, FD02, FQ01, BR5 | AC11 typed names access fails typecheck first, see N2. Run `bun run --cwd apps/web test:logic src/test/qc/incoming/incoming.service.test.ts` and `bun run --cwd apps/web typecheck` | T6 |
| T11 | fe | FE | ui | `apps/web/src/features/qc/incoming/components/incoming-list-table.tsx`, `apps/web/src/test/qc/incoming/incoming-list-table.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | FT08, FU01–FU05, FQ02, BR1–BR4, BR6 | AC3 missing names fail first. Run `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-list-table.test.tsx` and `bun run --cwd apps/web typecheck`. Check AC1–AC9 and AC13 per N3 and N5 | T10 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | FS01, FU05 | Check focused tests, typecheck and FE security evidence | T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | Run `bun run check:parity`. Match every UI Elements row and permission matrix cell. Give local FE commit and independent BE peer approval by `codex:gpt-6.1-sol` under the same-holder rule to ARC (Kujangga). FE stops | T12 |
| T14 | docs | ARC | docs | `docs/modules/qc/incoming-item/`, `docs/modules/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | H06 | Merge both approved tracks locally first. Align flow with N4. Link API to Page cost and document N5. Correct the ADR 0026 summary, cite L132 in findings and remove the Clarifications gap. Mark module implemented and PRD qa with Next QA. Update existing GET documentation and run `bun run --cwd apps/api postman:validate`. Check links | T9, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit to QA (Kujangga) before whole-branch review. ARC stops | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-12-21-qc-incoming-item.md` | `frontend-testing`, `backend-testing` | FQ06, T11 | Record AC1–AC13 and AB1, AB2, AB4 results. Check N3 through DOM tests. Report unverified layout and actual scrolling separately. No browser or E2E | T15 |
| T17 | qa | QA | white box | `docs/qa/2026-12-21-qc-incoming-item.md` | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | BR1–BR6 | Map each rule to source lines and tests. Confirm security evidence, both verification suites, strict parity and independent branch approval | T16 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Verify coverage, findings and dispositions. Require independent QA final review approval | T17 |
| T19 | qa | QA | hand-off | `docs/qa/2026-12-21-qc-incoming-item.md` | none (hand-off) | – | QA sign-off, `branch-finish`, final report to user. Stop before push | T18 |

### Notes

- N1. `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:42` selects quantities. T7 orders those items like detail and selects their slugs. Return the new shared row type from the list service.
  Test a PO subset, multiple lots, equal names, fallback for empty snapshots even with a soft-deleted RM, order, empty results and unchanged totals separately.
  Treat a missing name mapping as an internal error. Exercise this guard with an incomplete mapping in a mapper test. Parse a real 200 response through the list schema. Assert full items remain absent. Retain 401, 403, invalid query 422 and number prefix checks.
- N2. `apps/web/src/features/qc/incoming/incoming.service.ts:29` erases the list extension through the explicit return type. T10 returns the shared list DTO.
  Assert parsed names and legacy pages. Keep the same request. The parser already uses the shared list schema after T5. Verify existing PO coverage and Goods Issue consumers during the web gate and UI suite.
- N3. `apps/web/src/test/qc/incoming/incoming-list-table.test.tsx:22` parses detail-shaped rows. T11 uses the shared list schema for new fixtures.
  Use `ResponseQCIncomingListRowDTO` for table rows. Use the item slug for keys and test duplicate names. Assert each displayed name, order, the three-item boundary, four and eight item counts, all names after activation and the number link separately.
  Test no trigger for missing, zero, one and three items. Test closure, keyboard focus, row switching and absence of extra requests.
  Check that custom orders append Item and keep previous positions. Check scroll reachability, long names, stable row geometry, default and saved column order, narrow widths and filtered page retention visually in T16.
- N4. `apps/api/src/modules/application/qc/incoming/internal/incoming-read.shared.ts:305` extracts unique page PO item IDs for coverage.
  T7 follows N5 and reuses this extraction after the page selects item slugs and PO item IDs. Keep detail and coverage behavior unchanged. Follow [ADR 0026](../architecture/0026-paged-list-take-500.md) and the [page cost decision](../modules/qc/incoming-item/data.md).
  Add a single tagged query with one text array parameter for all names. Skip it for no IDs. Treat the empty snapshot as missing and join the RM without a deletion filter.
  On the isolated BE test database compare the baseline and changed page at take 25 and 500 with multiple items per row.
  Capture `EXPLAIN (ANALYZE, BUFFERS)` for page, count and name lookup. Record request time, payload bytes and statement count in the ledger.
  Require at most one additional statement independent of item count. Check no per-row requests and no query on popover open.
  Keep probes under `/tmp/qc-incoming-item/`. Report the fixture size and any performance regression before integration.


  Fail T7 on extra statements beyond that bound, per-item binds, incomplete pages, query errors or timeouts.
  Latency measurements are diagnostic. Use isolated reads only. No load test or new response-time target applies.
- N5. `packages/shared/src/qc/incoming/incoming.schema.ts:71–76` accepts any string as the detail name.
  T5 defines optional `item_previews` on the list row. Each element requires two strings, `slug` and `name`. Missing properties, nulls and non-strings fail.
  Allow an empty name. T7 uses the RM name when the PO snapshot is empty. If both are empty, return the empty string.
  T11 shows `—` in that item's position in both views and preserves its key and count. Test that other rows still render.
  T14 records these exact keys and empty-name semantics in the API and UI docs.

## Ownership

Each track owns only its listed files. No wiring, permission, database, generated file, dependency or gate change is planned.
ARC retains the shared contract after lock. A contract correction pauses both tracks and requires a new lock.
Kujangga owns the administrative rows. Workers report their checks to the orchestrator for the ledger.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (Kujangga) | `feature/qc-incoming-item` | T5 under `packages/shared/src/qc/incoming/` | Applications, route wiring, docs |
| be | BE (Kujangga) | `feature/qc-incoming-item-be` | T7 API sources and tests, `docs/reviews/2026-12-21-qc-incoming-item-be-security.md` | Web, shared contract, plan |
| fe | FE (Kujangga) | `feature/qc-incoming-item-fe` | T10–T11 web sources and tests, `docs/reviews/2026-12-21-qc-incoming-item-fe-security.md` | API, shared contract, plan |
| docs | SA then ARC (Kujangga) | `feature/qc-incoming-item` | T1, T14, plan and review records through ARC hand-off | Production code, tests, QA report |
| qa | QA (Kujangga) | `feature/qc-incoming-item` after T15 | T16–T19 report, QA review records and subsequent ledger entries | Production code, tests, module docs |

## Execution Context

- Execution mode: 1 (user approved design, plan and full execution on 2026-12-21)
- Transport: orca
- Orchestrator: codex:gpt-6 (this session)
- Records executor (T14–T15): codex:gpt-6 as ARC. QA executor (T16–T19): fresh codex:gpt-6 QA session for Kujangga. No builder reviews its own work.
- Doc author: codex:gpt-6 (Kujangga, SA and ARC)
- Doc reviewer: claude:opus (high)
- Main executor: claude:claude-opus-5-5 (contract)
- Parallel executors: be = claude:claude-opus-5-5, fe = claude:claude-opus-5-5
- Code reviewer: codex:gpt-6.1-sol (high) for Claude tracks and branch. Use claude:opus (high) for Codex-authored QA.
- Fallback code reviewer: antigravity:gemini-4-neon-high if available and verified
- Review cap: 5 rounds per stage
- Finish: stop before push
- GitHub tracking: no
- Team mode: team
- Positions: SA=Kujangga; ARC=Kujangga; BE=Kujangga; FE=Kujangga; QA=Kujangga
- QA report: `docs/qa/2026-12-21-qc-incoming-item.md`. Scope: black box AC1–AC13, white box BR1–BR6.
- Contract SHA: 865e139a7
- Fork SHA: 865e139a7
- Base commit: e053cec5a
- Environment per track: local PostgreSQL, Redis 6379 for serial checks, dedicated Redis 6380 for the parallel runner.
  - Contract: `flamboyan_qciitem_contract` and `flamboyan_qciitem_contract_test`, Redis 3 and 4, API 3124.
  - BE: `flamboyan_qciitem_be` and `flamboyan_qciitem_be_test`, Redis 5 and 6, API 3126.
  - FE: Vite 3127 reserved. Vitest needs no database. QA reuses the released contract slot after integration.
  - Run one parallel API suite at a time. No web server or browser run.
- Browser approval: no (user, 2026-12-21). Use component tests and API checks. Document unverified browser-only cases.

Start both implementation tracks only from the recorded contract SHA. Use separate worktrees and test slots.
Run serial API tests only with an isolated `_test` database and Redis index. Use test Redis on port 6380 for the parallel suite.
After integration, QA runs `backend-verify`, `frontend-verify` and `bun scripts/check-parity.ts --strict`.
Reuse valid evidence under `branch-finish`. The final QA review covers the report commit. Keep all merges local.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | codex:gpt-6 | edb3c889c → 5b28609de | feature-design part A | 0 | Ready note, BR1–BR6, AC1–AC13, abuse cases, screen flow, elements and permissions |
| DESIGN r1 | – | claude:opus high | 535960eac → fb4b30522 | orca orchestration worker-start, ctx_209e4c4238b8 | 0 | [REVISE, F1–F8 addressed](../reviews/2026-12-21-qc-incoming-item-design-r1.md) |
| DESIGN r2 | – | claude:opus high | fb4b30522 → same | orca orchestration worker-start, ctx_628f64348ca2 | 0 | [APPROVED, low findings assigned](../reviews/2026-12-21-qc-incoming-item-design-r2.md) |
| PLAN r1 | – | claude:opus high | a77ada0e7 → revision | orca orchestration worker-start, ctx_8e4d2c7f624f | 0 | [REVISE, F1–F6 addressed](../reviews/2026-12-21-qc-incoming-item-plan-r1.md) |
| self-review ARC | – | codex:gpt-6 | fb4b30522 → plan | feature-design part B and feature-plan checklist | 0 | Confirmed source and scope, typed callers, single-owner paths, contract first, rule and AC coverage, script globs and QA scope |
| PLAN r2 | – | claude:opus high | 1a8d64e52 → same | orca orchestration worker-start, ctx_11cdd4d60f99 | 0 | [APPROVED, include F1–F4 dispositions in dispatches](../reviews/2026-12-21-qc-incoming-item-plan-r2.md) |
| Approval | – | user | e053cec5a → 44d962fed | Full execution | 0 | Stop before push. No browser or E2E. |
| O3 worker | – | claude:claude-opus-5-5 | 44d962fed → 131346a74 | worker-start ctx_dc88707a036e | 0 | docs/testing/agent-transport-probes.md, clean after two commits |
| O3 reviewer | – | codex:gpt-6.1-sol | 44d962fed → same | worker-start ctx_61a1ac5f91b4 | 0 | Read-only SHA and status matched |
| O3 fallback | – | antigravity:gemini-4-neon-high | 44d962fed → same | worker-start ctx_63fb72a03884 | 0 | Read-only SHA and status matched |
| O3 environment | – | codex:gpt-6 | 44d962fed → same | check:bun, pg_isready, redis-cli ping, prisma migrate deploy, prisma generate, API build | 0 | Four fresh databases migrated. Empty Redis slots checked. Temporary Redis 7.4.7 on loopback. |
| contract | T5 | claude:claude-opus-5-5 | 43bae9de7 → 865e139a7 | worker-start ctx_7a194e2cd4c7 | 0 | Baseline passed. 6 RED, then 87 GREEN. Shared gate, parity, turbo typecheck passed. Coordinator reran 87 tests. |
| hand-off contract | T6 | codex:gpt-6 | 865e139a7 → same | git show and scoped retest | 0 | Locked shared list row. Parallel BE and FE assigned to Kujangga. |
| fe | T10 | claude:claude-opus-5-5 | 865e139a7 → ec3aae7e9 | worker-start ctx_3cca1bd99aeb, typecheck and service tests | 0 | TS2339 RED then GREEN. 21 passed. |
| fe | T11 | claude:claude-opus-5-5 | ec3aae7e9 → ae4b134f7 | test:ui, typecheck, web gate and greps | 0 | 17 RED then 28 passed, coordinator repeated. QC UI 1030 passed. |
| self-review FE | – | codex:gpt-6 | ae4b134f7 → ab464189d | frontend-security-review and FE checks | 0 | [Security](../reviews/2026-12-21-qc-incoming-item-fe-security.md) PASS. No findings. No browser. |
| FE continuation | – | claude:claude-opus-5-5 | ab464189d → same | worker-start ctx_13545ecac968 | 0 | Parity passed. 21 service and 28 component tests passed. Elements and permissions checked. |
| CODE fe r1 | – | codex:gpt-6.1-sol high | ab464189d → same | worker-start ctx_635df7c61c6b | 0 | [REVISE, FT06](../reviews/2026-12-21-qc-incoming-item-code-fe-r1.md) |
| be | T7 | claude:claude-opus-5-5 | 865e139a7 → 5110027e9 | worker-start ctx_6ee184a5d83a, serial tests, gate, QC, parity | 0 | 10 RED then 41 passed, repeated by coordinator. 1359 QC tests passed. |
| N4 | T7 | claude:claude-opus-5-5 | 865e139a7 → 5110027e9 | /tmp/qc-incoming-item/be/list-probe.test.ts | 0 | 500 arrivals, four items each. 13 to 14 statements. Median 7.0 to 8.3 ms at 25, 26.4 to 25.3 ms at 500. No migration indicated. |
| self-review BE | – | codex:gpt-6 | 5110027e9 → ca5152c88 | backend-security-review and scope checks | 0 | BE-SEC-01 accepted low. Preserve all names and document the payload at T14. Worker reported a masked test environment view and Python edits outside the requested editing method. |
| FE fix | T11 | claude:claude-opus-5-5 | ab464189d → 2fb5aafad | worker-start ctx_70cac5cb02d5 | 0 | Named props type. Gate 5155 and QC UI 1030 passed. Focused 28 passed. Coordinator repeated parity. |
| CODE fe r2 | – | codex:gpt-6.1-sol high | 2fb5aafad → same | worker-start ctx_1fde4da00d92 | 0 | [APPROVED](../reviews/2026-12-21-qc-incoming-item-code-fe-r2.md) |
| hand-off FE | T13 | codex:gpt-6 | 2fb5aafad → ARC | parity, UI and access mapping | 0 | Local FE branch ready for integration by Kujangga. |
| BE continuation | – | claude:claude-opus-5-5 | ca5152c88 → 0726f3309 | worker-start ctx_cd7ca61784b5 | 0 | QC rerun 1359 passed. Parity passed. BE-SEC-01 disposition recorded. |
| CODE be r1 | – | codex:gpt-6.1-sol high | 0726f3309 → same | worker-start ctx_d6b23f3612f6 | 0 | [APPROVED](../reviews/2026-12-21-qc-incoming-item-code-be-r1.md) |
| hand-off BE | T9 | codex:gpt-6 | 0726f3309 → ARC | parity, scoped tests, security evidence | 0 | Local BE branch ready for integration by Kujangga. |
| discovery | T1 | codex:gpt-6 | ed062d6ff → edb3c889c | feature-discovery | 0 | User approved Ready before design. |
| SA check and hand-off | T2, T3 | codex:gpt-6 | edb3c889c → 5b28609de | feature-design part A | 0 | UI and requirements complete. |
| ARC check | T4 | codex:gpt-6 | fb4b30522 → 1a8d64e52 | feature-plan | 0 | Checklist and both approvals recorded. |
| BE security | T8 | codex:gpt-6 | ca5152c88 → 0726f3309 | review disposition | 0 | BE-SEC-01 accepted. |
| FE security | T12 | codex:gpt-6 | ae4b134f7 → ab464189d | review disposition | 0 | No findings. |
| Integration | T14 | codex:gpt-6 | 89bb98b68 → a9377e2a4 | git merge --no-ff | 0 | Both local tracks merged. Postman valid. 17 local links verified. |
| records | T14 | codex:gpt-6 | a9377e2a4 → 0c7c4c11b | postman:validate and link check | 0 | 17 links verified. Module implemented, PRD qa. |
| N4 payload | T7 | claude:claude-opus-5-5 | 865e139a7 → 5110027e9 | EXPLAIN ANALYZE, BUFFERS and probe | 0 | 28,165 to 37,915 bytes at 25. 560,642 to 755,642 bytes at 500. Nine filter, search and sort variants. L132. |
| hand-off ARC | T15 | codex:gpt-6 | 0c7c4c11b → same | git status | 0 | Clean records commit handed to QA (Kujangga). |
| O7 environment | – | codex:gpt-6 | 0c7c4c11b → same | backend-verify | 1 | L534. Benchmark guards rejected development Redis index 3 inside worker range 1–4. Moved the ignored local development configuration to empty index 12. |
| close-out | T4, T7, T11 | codex:gpt-6 | 0c7c4c11b → same | review dispositions | 0 | DESIGN and PLAN clarifications and BE-SEC-01 are product decisions, no lesson. FT06 was a single props correction, no lesson. Existing worker rules cover editing and environment checks. |
| O7 retries | – | codex:gpt-6 | 0c7c4c11b → same | API parallel test, four workers twice | 1 | Benchmark import setup found three stock movements with max ID 244. L500 check found no stock movements in the template. The runner ignored an exported worker count. Use the CLI flag. No lesson on the cause pending isolation. |
| O7 API | – | codex:gpt-6 | 0c7c4c11b → same | backend-verify and `bun run --cwd apps/api test --workers=2` | 0 | Bun, Prisma, migrations, conventions, 74 arch, typecheck and 2659 shared passed. All 10645 API tests passed across 646 files, including imports. |
| O7 web | – | codex:gpt-6 | 0c7c4c11b → same | turbo typecheck both, web gate, test:ui, verify-greps --include-ui | 0 | 11 arch, 5155 logic and 4665 UI passed. Three existing warnings outside the diff. Route tree clean. No browser or E2E. |
| O7 baseline | – | codex:gpt-6 | 0c7c4c11b → same | strict parity and check:security from ed062d6ff | 0 | security-quality: PASS (29 changed files, 2 security scope(s)). Both Re-review lines defer this scan to O7. [BE](../reviews/2026-12-21-qc-incoming-item-be-security.md) and [FE](../reviews/2026-12-21-qc-incoming-item-fe-security.md) agree. |
| CODE branch r1 | – | codex:gpt-6.1-sol high | c9b9bb8e0 → same | worker-start ctx_6cbc38995024 | 0 | [APPROVED](../reviews/2026-12-21-qc-incoming-item-code-branch-r1.md). No new findings. |
| self-review ARC | T4, T14 | codex:gpt-6 | 1a8d64e52 → 0c7c4c11b | records checklist | 0 | Plan and records commits confirmed. |
| QA black box | T16 | codex:gpt-6-sol high | 3ded26b8c → b8d9e79e5 | worker-start ctx_ba760ad6f002 | 0 | [QA report](../qa/2026-12-21-qc-incoming-item.md). API 41, shared 87, table 28, service 21, page 2, queries 10, extra DOM 4. AC1–AC13 and AB1, AB2, AB4 passed within scope. |
| QA white box | T17 | codex:gpt-6-sol high | 3ded26b8c → b8d9e79e5 | source, tests and review evidence | 0 | BR1–BR6, both security checks, integrated CODE approval and O7 confirmed. |
| self-review QA | T18 | codex:gpt-6-sol high | 3ded26b8c → b8d9e79e5 | checklist, workflow and link verification | 0 | Signed on 2026-12-21 for Kujangga. Coordinator repeated 28 table tests and check:workflow. External QA review follows. |
| QA final review r1 | T18 | claude:opus high | 96fe08158 → same | worker-start ctx_194ca5044cfd | 0 | [APPROVED](../reviews/2026-12-21-qc-incoming-item-qa-final-r1.md). F1–F4 low. Q1 remains open pending user acceptance. L208 evidence saved. DOM limits explicit. |
| Tooling incident | T18 | codex:gpt-6 | 0c7c4c11b → same | O7 retries and runner inspection | 0 | Open, BE (Kujangga). Isolate four-worker stock movement residue in benchmark-imports.test.ts. The template had zero such rows. Both runner and benchmark are outside this diff. Use `--workers=2` explicitly. The runner reads its worker variable from `.env.test`. No new lesson pending root cause. |
| QA hand-off | T19 | codex:gpt-6 | b8d9e79e5 → 96fe08158 | QA sign-off and branch-finish | 0 | Kujangga, 2026-12-21. [PASS within API and DOM scope](../qa/2026-12-21-qc-incoming-item.md). O7 baseline reused from 0c7c4c11b. Stop before push. |
| User decision | T19 | user | b69573add → same | QA final review F1 | 0 | The user accepted Q1 (BE-SEC-01) on 2026-12-21. Keep all names in the list response so opening the popover needs no additional request. |
