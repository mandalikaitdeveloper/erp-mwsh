# Plan: item S12e parity fixes (Mandalika audit)

Date: 2026-12-19 · Branch: `bugfix/item-legacy-parity` (flow §2.0; `bugfix` escalated to Full, rule 4) · Tier: Full
Modules: [item/release](../modules/item/release/README.md), [purchase/po-qc-items](../modules/purchase/po-qc-items/README.md),
[forecast/rm-items](../modules/forecast/rm-items/README.md), [item/issuance](../modules/item/issuance/README.md)

## Change brief

A field-level parity audit of the `staging` build (items) against the `main` build (legacy FG and RM) on a read-only
`mandalika` production dump found GAPs that the release gate hides or does not export
([parity-audit-mandalika.md](../modules/item/release/parity-audit-mandalika.md)). This plan fixes the GAPs of
release README BR22–BR29 and records the other differences as decisions (Q49–Q54, already written in the module docs):

- BR22: the PO detail answers 500 on 74 of 152 POs; the timeline must read the old AMENDED audit entries.
- BR23: the RM Recommendation Open PO dialog, `open_po_monthly`, and `work_order_po_gaps` must come from item PO lines.
- BR24: with FG Forecast active, the RM Sales History and recipe safety average must show the BOM usage (display only).
- BR25: `item:migrate` must copy the source timestamps of items, supplier rows, and recipes.
- BR26: the RM issuance list "Per Periode" must show every live RM item.
- BR27: the gate tool limits `need_from_issuance` to Kertas Absorb and reports every rule a GAP obeys.
- BR29: the QC incoming timeline orders events of the same time by the arrival flow.

Non-goals: no migration, no `@erp/shared` contract change, no new endpoint, no screen change, no permission key. The
other deployments are not audited. Production data is never changed. The inspected models need no change:
`PurchaseOrderChange` (`before`, `after` JSON), `PurchaseOrderItem` snapshots, `Item` timestamps (flow §6.2 step 1).

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA (`docs/team.md` → Hand-offs). FE is `n/a`: no web change.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed 2026-12-19; SA hand-off note (S12e) with the self-review | ARC (Mikael) |
| ARC | Mikael | T4–T5, T14–T15 | Start bundle approved, `self-review ARC` row, approved plan commit as the hand-off SHA (no contract lock). Records: module docs `implemented`, PRD row | BE (Mikael); after T15: QA (Mikael) |
| BE | Mikael | T6–T13 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review and evidence file | ARC (Mikael) for records |
| QA | Mikael | T16–T19 | CODE branch review `APPROVED`, QA report PASS with the parity rerun, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`) runs once on the final commit in `branch-finish` §2, in the QA holder's session (flow §1
principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` (S12e: BR22–BR29, AC36–AC46, AB7, Q43–Q54), `docs/modules/item/release/parity-audit-mandalika.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-19 (commit `95163783e`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (S12e) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note at `95163783e`; next ARC (Mikael); issue #1018 closed, comment on #1019 | T2 |
| T4 | be | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps, DESIGN review `APPROVED` | T3 |
| T5 | be | ARC | hand-off | `docs/plans/2026-12-19-item-s12e-parity-fixes.md`, `docs/prd/README.md`, `docs/modules/**` (plan path placeholders) | none (hand-off) | – | Approved plan commit `docs(plan): item S12e parity fixes approved` is the hand-off SHA (no contract tasks); `bun scripts/base-branch.ts --fetch --require` exit 0; next BE (Mikael) | T4 |
| T6 | be | BE | service | `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/purchase/po/po.timeline-old-audit.test.ts` (new) | `backend-endpoint`, `backend-testing` | H06, S05, D09, A04 | `bun run --cwd apps/api test src/test/purchase/po/po.timeline-old-audit.test.ts` fails first on AC36 (500 today), AC37, AC38, AB7 (a slug of another PO gives empty SKU), then passes; `bun run --cwd apps/api test src/test/purchase/po`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` (see N1) | T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/qc/incoming/incoming.service.ts`, `apps/api/src/test/qc/incoming/incoming.timeline-order.test.ts` (new) | `backend-endpoint`, `backend-testing` | D09 | `bun run --cwd apps/api test src/test/qc/incoming/incoming.timeline-order.test.ts` fails first on AC46, then passes; `bun run --cwd apps/api test src/test/qc/incoming`; API typecheck (see N2) | T5 |
| T8 | be-forecast | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, `apps/api/src/test/forecast/rm/rm-open-po.monthly.test.ts` (new), `apps/api/src/test/forecast/rm/rm-open-po.item.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.report.test.ts` (see N9) | `backend-database`, `backend-testing` | D07, D09, A04 | `bun run --cwd apps/api test src/test/forecast/rm/rm-open-po.monthly.test.ts` fails first on AC39 (dialog lines, monthly, gaps equal the `main` values of the same fixture) and AC40, then passes; N+1 check: one statement per page for monthly and gaps (statement count assertion); `bun run --cwd apps/api test src/test/forecast/rm`; API typecheck (see N3) | T5 |
| T9 | be-forecast | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, `apps/api/src/test/forecast/rm/rm-usage.fg-mode-history.test.ts` (new), `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts` | `backend-database`, `backend-testing` | D09, A04 | `bun run --cwd apps/api test src/test/forecast/rm/rm-usage.fg-mode-history.test.ts` fails first on AC41 (history 30, average 7.5) and AC47 (planned values equal before and after, Others item included), then passes; `bun run --cwd apps/api test src/test/forecast/rm src/test/forecast/discontinue src/test/prodev`; API typecheck (see N4) | T8 |
| T10 | be-item | BE | service | `apps/api/src/modules/application/item/issuance/issuance.service.ts`, `apps/api/src/modules/application/item/issuance/issuance-report.shared.ts` (added at T10, see N5), `apps/api/src/test/item/issuance/issuance.rm-all-items.test.ts` (new), `apps/api/src/test/item/issuance/issuance.service.test.ts`, `apps/api/src/test/item/issuance/issuance-mode.service.test.ts` | `backend-database`, `backend-testing` | D09, A04 | `bun run --cwd apps/api test src/test/item/issuance/issuance.rm-all-items.test.ts` fails first on AC43 (`FO-B` without rows shows, `FO-T` in Trash does not), then passes, with the search, channel filter, sort, and paging cases; `bun run --cwd apps/api test src/test/item/issuance src/test/lists`; API typecheck (see N5) | T5 |
| T11 | be-item | BE | script | `apps/api/scripts/item-migration/stage-items.ts`, `apps/api/scripts/item-migration/stage-suppliers-recipes.ts`, `apps/api/src/test/scripts/item-migration/apply-timestamps.test.ts` (new) | `backend-database`, `backend-testing` | D14, D09 | `bun run --cwd apps/api test src/test/scripts/item-migration/apply-timestamps.test.ts` fails first on AC42 (item, paired merge keeps FG values, supplier row, recipe), then passes; `bun run --cwd apps/api test src/test/scripts/item-migration`; API typecheck (see N6) | T5 |
| T12 | be-item | BE | script | `apps/api/scripts/item-gate/intended-relations.ts`, `apps/api/scripts/item-gate/intended.ts`, `apps/api/scripts/item-gate/gap-report.ts`, `apps/api/scripts/item-gate/intended-slices.json`, `apps/api/src/test/scripts/item-gate/intended-slices.test.ts`, `apps/api/src/test/scripts/item-gate/gap-report.test.ts` | `backend-testing` | – | `bun run --cwd apps/api test src/test/scripts/item-gate` fails first on AC44 (`PB10M-GP` not removed by ID1-Y3), AC45 (both rules counted and named), and the completeness test (new doc rows rm-items ID12, po-qc-items ID8 and ID9, outlet ID7, release ID8 and ID9 without entries), then passes; API typecheck (see N7) | T5 |
| T13 | be | BE | self-review | `docs/reviews/2026-12-19-item-s12e-be-security.md` | `backend-security-review` | – | Affected tests of T6–T12 and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence file committed; `git fetch origin main staging`, then `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` PASS; ledger row `self-review BE`. No full gate here | T6, T7, T9, T10, T11, T12 |
| T14 | docs | ARC | docs | `docs/modules/item/release/`, `docs/modules/purchase/po-qc-items/`, `docs/modules/forecast/rm-items/`, `docs/modules/item/issuance/`, `docs/modules/item/issuance-mode/api.md`, `docs/prd/README.md`, `docs/lessons/` | `module-documentation`, `lessons-learned` | – | Status of BR22–BR29 and every `planned` S12e item set to `implemented`; PRD row `qa`, `Next: QA`; lesson of the clone proxy incident written; links resolve; no Postman change (no endpoint change); committed before the CODE branch review | T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (Mikael); comment on #1021, close #1019 and #1020 | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-12-19-item-s12e.md` → Black box; `docs/modules/item/release/parity-audit-mandalika.md` §9 | `backend-testing` | – | One BB case per AC36–AC47 (negative and boundary included); parity rerun on fresh clones of the same dump (side B on this branch, script rerun with the mapping file): the 7 GAPs closed, no new class without a record, gate 0 GAP in both modes (see N8); AC47 black box: the planned fields of every RM row of the side B gate export before the fix (`b-fg.json` of 2026-12-19) equal those after the fix on the same data, while `sales_history` changes; every row PASS; harness and state in `.design-board/qa/item-s12e/` | T15 |
| T17 | qa | QA | white box | `docs/qa/2026-12-19-item-s12e.md` → White box, Security review; `docs/reviews/2026-12-19-item-s12e-code-branch-r<n>.md` | `backend-security-review`, `backend-code-review` | – | One WB row per BR22–BR29 with `path:line` and its test; security evidence PASS; CODE branch review by `codex:gpt-6-luna` (effort medium, read-only, parallel slices) `APPROVED` | T15 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T16, T17 |
| T19 | qa | QA | hand-off | `docs/qa/2026-12-19-item-s12e.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (full `backend-verify` on the final commit, push, draft PR to `staging`, CI check), end stop to the user; close #1021 and milestone #89 after the merge | T18 |

No contract lock: the change touches no Prisma schema, migration, `@erp/shared` schema, enum, or permission key.

Notes (decisions a skill template cannot show):
- N1 (T6): today `mapPurchaseOrderTimeline(po.changes)` (`purchase/po/po.service.ts:347`) parses every AMENDED side
  with `PurchaseOrderAmendAuditSchema.strip()` (`purchase-order.mapper.shared.ts:544,594`). T6 passes a map of the PO's
  own line slugs to `{ sku, unit_name }` snapshots, built from the detail rows already loaded (no extra query, D09).
  The mapper parses an item entry as the new shape, else as the `main` shape `{item_slug, rm_name, unit_price,
  ordered_qty?}` (strict), and maps it to the new shape. Any other entry still throws (AC38). The response schema stays.
- N2 (T7): today `audit_events.orderBy` is `[{ created_at: "asc" }, { id: "asc" }]` (`qc/incoming/incoming.service.ts:231`)
  and `id` is a random UUID. T7 sorts the loaded events in the mapper by `created_at`, then the arrival-flow rank of the
  event type (INCOMING_CREATED first; other types keep their relative order), then `id`.
- N3 (T8): port `fetchOpenPoMonthlyMap`, `fetchWorkOrderPoGapMap`, and the `getForecastRmOpenPo` query of `main`
  (`main` `forecast/rm/internal/rm-forecast.read.shared.ts:73-198,775-870`) to `poi.item_id` and `wo.item_id`, with the
  same window constants, status set, coverage CTEs (`OPEN_PO_COVERAGE`, `OPEN_PO_UNCOUNTED`), and order. Monthly and
  gaps sum in the item unit through `itemUnitQuantitySql` (as `fetchItemOpenPoQuantityMap`, `rm-open-po.shared.ts:61-90`);
  the dialog keeps the line unit and quantities as `main`. Replace the `[]` arguments of
  `rm-forecast.read.shared.ts:173,176` and the stub of `:346-355`, also in the detail read.
- N4 (T9): today the FG mode passes `engineUsage === null` as the mode flag and an all-zero history
  (`rm-forecast.read.shared.ts:146-171`). T9 adds a display usage map from the BOM source (FG item issuance × item
  recipe line, rm-items BR23 without the RM issuance) for `sales_history` and `recipe_safety_stock_avg`, and keeps the
  mode flag and `engineUsage` unchanged, so `applyRmPlanning` (`rm-planning.read.shared.ts:123-128`) still sets every
  planned value. Reuse the item BOM usage reader of the RM engine path; do not add a second formula.
- N5 (T10): today the list joins `item_issuances` with INNER JOIN (`item/issuance/issuance.service.ts:133-141`). For
  `type` RM without a channel filter, the id query keeps every live RM item and joins the issuance of the range with
  LEFT JOIN, as `main` (`main` `inventory/issuance/rm/issuance.service.ts:164-199`). With a channel filter `main` keeps
  only the RM with rows in that channel (`iss_ch.rm_id IS NOT NULL`), so the join stays INNER (corrected at T10: the
  first text said "also with a channel filter"). The same cause sits in the RM rekap (`main` `paginateRekapRmIds`, LEFT JOIN)
  and in the CSV and print of both tabs (`main` `readList` and `readRekap` with `paginate: false`), so T10 also changes
  `rekapItemIssuance` and `item/issuance/issuance-report.shared.ts` (decision in mode 1: an export that differs from its
  screen would be a new difference; Q47 chose parity with `main`). FG stays as it is.
- N6 (T11): the stages insert with set-based SQL; T11 adds the source `created_at` and `updated_at` columns to the item,
  supplier, and recipe inserts. A paired RM merges into its FG item, so the FG row gives the item timestamps.
- N7 (T12): `need_from_issuance` (`intended-relations.ts:565-582`) gains the check that the component is the anchor of
  an `anchor_members` row or has the `KA-` prefix. `applyIntended` (`intended.ts:238-255`) counts every matching rule
  and records the rule ids per removed GAP; `gap-report.ts` adds the table "GAPs with several rules". New `no_gap`
  entries in `intended-slices.json` cite Q49–Q52 for the new doc rows.
- N9 (T8–T10, plan-checks L174): tests outside the new files that assert a value these tasks change:
  `forecast/rm/rm-planning.report.test.ts:140` (`open_po_monthly.length === 0` on rows of a fixture; T8 checks it still
  holds or gives the fixture its PO rows), `forecast/rm/rm-forecast.read.shared.test.ts:339-390` (history and average in
  the RM engine mode; T9 keeps that mode unchanged), `forecast/rm/rm-forecast.mapper.test.ts:270-347` (pass-through, not
  changed), `item/issuance/issuance.service.test.ts:136-241` and `item/issuance/issuance-mode.service.test.ts` (RM list
  counts; T10 updates a count only when a fixture adds a live RM item without rows), `forecast/rm/rm-forecast.routes.test.ts:248-255`
  (404 of `/open-po` stays). The purchase and QC detail tests under `apps/api/src/test/purchase/po/` and
  `apps/api/src/test/qc/incoming/` run in the T6 and T7 Verification.
- N8 (T16): the rerun uses a new pair of clones from `/tmp/item-parity-mandalika/dump/mandalika-2026-12-19.dump`,
  the 17-row mapping file, external IO off on every process (L575), and the audit scripts. QA copies the scripts, the
  mapping file, the pre-fix exports, and its state to `.design-board/qa/item-s12e/` before the rerun (`docs/qa/README.md`:
  `/tmp` can be lost on a restart); the dump stays outside the repository folders. Production is not contacted again.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | BE (Mikael; this session) | `bugfix/item-legacy-parity` | `apps/api/src/modules/application/purchase/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/test/purchase/po/`, `apps/api/src/test/qc/incoming/`, `docs/reviews/2026-12-19-item-s12e-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| be-forecast | BE (Mikael; this session; T8 then T9 in order, one session: both edit `rm-forecast.read.shared.ts`) | `bugfix/item-legacy-parity` | `apps/api/src/modules/application/forecast/rm/internal/`, `apps/api/src/test/forecast/rm/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| be-item | BE (Mikael; this session) | `bugfix/item-legacy-parity` | `apps/api/src/modules/application/item/issuance/`, `apps/api/src/test/item/issuance/`, `apps/api/scripts/item-migration/`, `apps/api/scripts/item-gate/`, `apps/api/src/test/scripts/item-migration/`, `apps/api/src/test/scripts/item-gate/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| docs | ARC (Mikael; this session) | `bugfix/item-legacy-parity`, after T13 | `docs/modules/`, `docs/prd/README.md`, `docs/lessons/`, the plan's ledger | `apps/`, `packages/` |
| qa | QA (Mikael; this session, agent reviewer codex:gpt-6-luna) | `bugfix/item-legacy-parity`, after T15 | `docs/qa/2026-12-19-item-s12e.md`, `docs/modules/item/release/parity-audit-mandalika.md` §9, review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-19; boundary questions ARC→BE and BE→ARC→QA answered by the mode: continue)
- Transport: `inline` (Orca terminals for the Codex reviewers)
- Orchestrator: `none`
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` effort `medium` (user 2026-12-19)
- Main executor: `claude:claude-opus-5-5` (this session; user 2026-12-19)
- Parallel executors: `be-forecast = claude:claude-opus-5-5 (this session); be-item = claude:claude-opus-5-5 (this session); fe = none`
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = none (no contract lock); be run shape = inline; fe run shape = n/a; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna` effort `medium`, `codex exec -s read-only`, parallel slices
- Review cap: 5 per stage (Full)
- Finish: `push + draft PR + CI check` (user 2026-12-19)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=n/a; QA=Mikael` (user 2026-12-19; Kujangga also assigned on #1021)
- QA report: `docs/qa/2026-12-19-item-s12e.md` (README QA scope: black box AC36–AC47 and the parity rerun on the `mandalika` clone, white box BR22–BR29)
- Contract SHA: `n/a` (no contract lock)
- Fork SHA: `92eaf9537` (inline, one branch)
- Base commit: `dc69952c8` (`origin/staging`, unchanged at the approval)
- Environment per track (all tracks, this worktree): development DB `flamboyan_s12_gate_b` (local production clone; `.env`, Redis 6382 index 15); test DB `flamboyan_parity_test` (`.env.test`, Redis 6382 index 12 for serial runs; parallel workers on Redis 6380); API port 3102 (clone build); no Vite

## GitHub

- Milestone: #89 (`item-legacy-parity`)
- Phase issues: SA #1018 (closed), ARC #1019, BE #1020, QA #1021
- Issues: be #1022, be-forecast #1023, be-item #1024
- Branch cleanup: ask after merge (`POLICY.md`: auto-delete off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T2 | claude:claude-opus-5-5 | `95163783e` | SA hand-off note (S12e) in `docs/modules/item/release/README.md` | 0 | every BR22–BR29 has an AC; BR22 negative AC37, AC38 and AB7; AC numbers computed; no screen element. Result: pass |
| self-review ARC | T4 | claude:claude-opus-5-5 | `ec563509d` | plan checklist; `references/plan-checks.md` greps (L174 test hits in N9; no constraint, enum, route, or permission change; no file in two tracks) | 0 | DESIGN review r4 APPROVED at `06f39bfb9`; every BR22–BR29 and AC36–AC47 maps to T6–T12 or T16; no contract lock (models inspected, change brief). Result: pass |
| approval | T5 | claude:claude-opus-5-5 | `92eaf9537` | start bundle (design + plan) approved by the user, mode 1; `bun scripts/base-branch.ts --fetch --require` | 0 | base `origin/staging` unchanged (`dc69952c8`); track issues #1022–#1024 |
| baseline | – | claude:claude-opus-5-5 | `01e2846ab` | `bun run --cwd apps/api test src/test/purchase/po src/test/qc/incoming src/test/forecast/rm src/test/item/issuance src/test/scripts/item-migration src/test/scripts/item-gate` | 1 | 2999 pass, 4 fail: the intended-slices completeness test on the new doc ID rows of the design (expected RED of T12); no other failure |
| task | T6 | claude:claude-opus-5-5 | `01e2846ab` → `4d994685d` | `bun run --cwd apps/api test src/test/purchase/po/po.timeline-old-audit.test.ts`; same for `src/test/purchase/po`; API typecheck | 0 | RED 4 fail (ZodError, the clone 500) → GREEN 5 pass; folder 1285 pass; tsc clean; no lesson |
| task | T7 | claude:claude-opus-5-5 | `4d994685d` → `4a6557e1c` | `bun run --cwd apps/api test src/test/qc/incoming/incoming.timeline-order.test.ts`; same for `src/test/qc/incoming`; API typecheck | 0 | RED 1 fail (AC46 order) → GREEN 2 pass; folder 366 pass; tsc clean; no lesson |
| task | T8 | claude:claude-opus-5-5 | `4a6557e1c` → `d68011560` | `bun run --cwd apps/api test src/test/forecast/rm/rm-open-po.monthly.test.ts`; same for `src/test/forecast/rm`; API typecheck | 0 | RED (missing exports) → GREEN 11 pass (AC39 monthly, gap, dialog, detail, drill-down; AC40; D09 query count equal for 1 and 3 items); folder 640 pass; tsc clean; no lesson (the `$queryRaw` spy counts 0 on the extended client: used the pg Client spy of the repo) |
| task | T9 | claude:claude-opus-5-5 | `d68011560` → `8528f6b36` | `bun run --cwd apps/api test src/test/forecast/rm/rm-usage.fg-mode-history.test.ts`; same for `src/test/forecast/rm src/test/forecast/discontinue src/test/prodev`; API typecheck | 0 | RED 2 fail (history 0) → GREEN 2 pass (AC41 30 and 7.5; AC47 planned values equal after the issuance delete, Others item included); folders 1075 pass; tsc clean; no lesson |
| task | T10 | claude:claude-opus-5-5 | `8528f6b36` → `9a3433a98` | `bun run --cwd apps/api test src/test/item/issuance/issuance.rm-all-items.test.ts`; same for `src/test/item/issuance src/test/lists`; API typecheck | 0 | RED 5 fail on the old code (list, rekap, print; proven by restoring the HEAD files) → GREEN 7 pass; folders 291 pass; tsc clean. Plan deviation (mode 1, recorded): N5 corrected for the channel filter; scope widened to the RM rekap and the CSV and print (`issuance-report.shared.ts` added), same cause, parity with `main` (Q47); BR26 and item/issuance api.md updated. Lesson candidate: read the `main` query fully (filters, exports) before the plan note |
| task | T11 | claude:claude-opus-5-5 | `9a3433a98` → `8ba471f48` | `bun run --cwd apps/api test src/test/scripts/item-migration/apply-timestamps.test.ts`; same for `src/test/scripts/item-migration`; API typecheck | 0 | RED 3 fail (cutover time) → GREEN 3 pass (AC42 item, paired merge, supplier row, recipe); folder 263 pass; tsc clean after the RM `updated_at` NULL fallback (`created_at`; 0 of 467 on mandalika; data.md §1 updated); the anchor stage updates items with raw SQL, so `updated_at` stays; no lesson |
| task | T12 | claude:claude-opus-5-5 | `8ba471f48` → `09313f76b` | `bun run --cwd apps/api test src/test/scripts/item-gate`; API typecheck; `item:gate compare` on the pre-fix clone exports | 0 | RED 7 fail (AC44, AC45 x2, completeness x4) → GREEN 244 pass; tsc clean; compare on the clone exports still 0 GAP, ID1-Y3 removes 3 rows (KA-0.4MM) instead of 8, table "GAPs with several rules" present. Incident: a JSON re-format rewrote 721 lines; restored, entries appended in the file format. No lesson (one-step slip) |
| security | T13 | claude:claude-opus-5-5 | `196431069` | `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` | 0 | `security-quality: PASS (46 changed files, 1 security scope(s))`; evidence `docs/reviews/2026-12-19-item-s12e-be-security.md` (Findings: none, Status: PASS) |
| self-review BE | T13 | claude:claude-opus-5-5 | `196431069` | backend-security-review checklist; affected tests of T6–T12 green (task rows); API typecheck clean | 0 | no finding; no route, key, or write path changed |
| hand-off be | T13 | claude:claude-opus-5-5 | `c9989bc53` | BE → ARC (Mikael), inline on one branch (no track PR: one holder, mode 1) | 0 | issue #1020 closed |
| task | T14 | claude:claude-opus-5-5 | `c9989bc53` | module docs S12e `implemented`, PRD row `qa` (Next: QA), lessons `lessons.ts check` | 0 | `lessons: ok (576 lessons: 15 active, 554 folded, 7 retired)`; L575 updated (proxy blocks the Bun S3 client), L576 new (read the whole main query before a parity note); no Postman change (no endpoint change) |
| hand-off records | T15 | claude:claude-opus-5-5 | `c9989bc53` | ARC → QA (Mikael) | 0 | issue #1019 closed; comment on #1021 |
| task | T11 (QA fix C22) | claude:claude-opus-5-5 | `71c1096f4` → `bb4489353` | `bun run --cwd apps/api test src/test/scripts/item-migration`; API typecheck | 0 | RED 1 fail (line timestamps) → GREEN; folder 264 pass; tsc clean; the anchor stage updates lines with raw SQL (timestamps kept) |
| qa | T16 | claude:claude-opus-5-5 | `5f1f22e73` | parity rerun on rebuilt clones: `item:gate` both modes, `qa/gapcheck.py`, slice reruns (master, readers, PO), AC47 export compare | 0 | gate 0 GAP both modes; BB1–BB17 PASS (`docs/qa/2026-12-19-item-s12e.md`); C22 found and fixed (`c2bc9dd3d`) |
| qa | T17 | claude:claude-opus-5-5 | `5f1f22e73` | white box WB1–WB13; CODE branch review codex:gpt-6-luna medium r1–r5 | 0 | APPROVED at `be54cd81e`; security evidence PASS |
| self-review QA | T18 | claude:claude-opus-5-5 | `f704dd84f` | QA checklist (`docs/qa/README.md`): AC36–AC47 and AB7 have BB cases, BR22–BR29 have WB rows with quoted test titles, every finding has a status; QA final review codex:gpt-6-luna medium r1–r3 | 0 | APPROVED at `f704dd84f`; QA report Result PASS |
| verify | – | claude:claude-opus-5-5 | `46486ad3d` | `backend-verify` (all default steps); rerun `--only test` after stopping the clone servers; `--only parity,web,security`; `check:arch` without env files; `test:migration`; `check:bun` | 0 | bun, prisma, migrate, conventions, arch, typecheck, shared ✅; test first run 12204 pass 1 fail (`candidates.service.test.ts` "audit review F1: 500 fully allocated Work Orders …" at the 60 s limit under load; untouched code; passes alone, 27 pass) → rerun 12205 pass 0 fail; parity ✅ (0 enum, 0 module errors); web ✅; security PASS (55 changed files); arch without env 128 pass; test:migration 1109 pass. No lesson (load timeout of an untouched heavy test; L031 already covers shared load) |
| finish | T19 | claude:claude-opus-5-5 | `46486ad3d` | `check-protected-branch` exit 0; `check:positions` 0 error; `check-commit-msg` ok; `check:plan-gate` ok; `check:golden` ok; `lessons.ts check` ok; issues #1022–#1024 G1, G2 ticked | 0 | Ready for PR |
