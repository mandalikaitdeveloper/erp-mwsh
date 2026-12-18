# Plan: Item S12c-1 — release gate GAP analysis and runbook

Date: 2026-12-18 · Branch: `feature/item-s12c-gap` (flow §2.0) · Tier: Full
Modules: [item release](../modules/item/release/README.md) ([data](../modules/item/release/data.md), [flow](../modules/item/release/flow.md)), [ADR 0031](../architecture/0031-item-release-migration.md)

## Change brief

S12a (PR #1004, `ada7210c5`) shipped the migration script and the release gate tool. Its QA ran the gate end to end on
development clones and found 171 result GAPs in production mode (`bom_need` `effective_need` 96, `rm_recommendation`
`recommendation_quantity` 31, `bom_need` `total_need` 29, `fg_forecast` `final_forecast` 15) and no data GAP
(`docs/qa/2026-12-17-item-s12a.md` → Gate run on development data). BR21 blocks release 1 until each GAP is fixed or is an
intended difference. BR20 says the gate tool reads the intended differences of every earlier slice; today it reads only
the S12 list (`apps/api/scripts/item-gate/intended-s12.json`).

S12c-1 does three things, on development clones only:
1. Classify every GAP by its root cause, with `path:line` on both builds, and map it to an existing intended difference
   (every ID row of `docs/modules/forecast/rm-items/README.md` (ID1–ID8), `forecast/fg-items`, `forecast/discontinue-items`,
   `prodev/items`, `purchase/po-qc-items`, `outlet/items`, `integration/items`, `item/release/data.md` §8) or mark it a
   defect or unexplained.
2. Teach the gate tool the intended differences of the earlier slices as exact rules (value-based where a rule changes a
   number, like ID6-BOM in S12a), so a mapped GAP is removed and nothing else.
3. Write the release 1 runbook (`docs/modules/item/release/runbook.md`) with the Rollout notes of every slice.

Non-goals: the production clone rehearsal and the final gate run (S12c-2, after S12b and this branch merge); code
removal (S12b, parallel branch `feature/item-s12b-removal`); the contract migration (S12d). A defect found in T6 is not
fixed silently here: it goes to the user at the planned decision stop (T7) and gets its own task or branch.

No Prisma schema change, no `@erp/shared` change, no endpoint, no screen. No contract lock.

## Per position

Hand-off order: SA → ARC → BE → ARC (records) → QA. `FE` is `n/a`.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-17 (`3e89b3eeb`, S12 README BR20, BR21) | ARC (Mikael) |
| ARC | Mikael | T4–T5, T7, T12–T13 | Start bundle approved (one bundle with the S12b plan), `self-review ARC` row; records: runbook, intended difference list, statuses | BE (Mikael); after T12: QA (Mikael) |
| BE | Mikael | T6, T6b, T8, T8b–T8h, T9–T11 | Classification, gate rules, rerun, security self-review, track merged | ARC (Mikael) |
| FE | n/a | – | – | – |
| QA | Mikael | T14–T17 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/item/release/README.md` | `feature-discovery` | – | Ready 2026-12-17 (`3e89b3eeb`); BR20, BR21 cover S12c | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA` (copied from the S12 SA hand-off note) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off `3e89b3eeb`, next ARC | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; every GAP group of the S12a QA run maps to T6 | T3 |
| T5 | docs | ARC | hand-off | `docs/plans/2026-12-18-item-s12c1-gap-analysis.md` (the PRD row is written on the S12b branch only, to avoid a conflict) | none (hand-off) | – | Approval commit `docs(plan): item S12c-1 approved` is the hand-off SHA; next BE | T4 |
| T6 | be | BE | investigation | `/tmp/item-s12c/gap-analysis.md` (not committed; the orchestrator commits its content in T12), harness under `.design-board/qa/item-s12c/` | `bug-fix`, `backend-database` | D09 | Gate end to end on fresh development clones (N1) in production mode and RM Issuance mode; every GAP row is in exactly one class with its root cause (`path:line` on `origin/main` and on this branch) and one label: `intended <slice> ID<n>`, `defect`, or `unexplained`; the class counts add up to the GAP total of each mode | T5 |
| T6b | be | BE | migration compatibility | `/tmp/item-s12c/migration-compat.md` (not committed; T12 commits its content) | `backend-database` | – | Every `staging` migration that `main` lacks is listed with one label: `main-compatible` (the `main` build runs on the migrated schema) or `main-incompatible` (with the object it drops or changes); verified by starting the `main` build on clone B after `migrate deploy` and before the script, and by reading each migration SQL | T5 |
| T7 | docs | ARC | decision stop | `docs/modules/item/release/README.md` (Clarifications), the slice docs of N4 that gain an intended difference row | none (decision stop) | – | User decision per class labeled `defect` or `unexplained`: fix (new task or branch, Plan stop), or add to the intended differences of its slice (the user names the rule). The ARC session writes each new row into its source slice doc in the T7 commit, before T8. Skipped when T6 finds none | T6, T6b |
| T8 | be | BE | gate rules | `apps/api/scripts/item-gate/intended-slices.json` (new), `apps/api/scripts/item-gate/intended.ts`, `apps/api/scripts/item-gate/index.ts`, `apps/api/src/test/scripts/item-gate/intended-slices.test.ts` | `backend-testing` | – | Tests fail first, then pass: `intended-slices.json` holds one entry for every ID row of every slice doc of N4 (a test reads the ID tables of those docs and fails on a missing or extra ID; rows that cannot cause a GAP carry `no_gap: true` with a reason); one rule per mapped class; each rule removes exactly the differences of its class (value-based where the rule changes a number: N2) and an unrelated difference on the same SKU stays a GAP; the tool loads the slice file by default with the S12 file; `bun run --cwd apps/api test src/test/scripts/item-gate/`; `bun run --cwd apps/api typecheck:heap` | T7 |
| T8b | be | BE | script: KA conversion | `apps/api/scripts/item-migration/` (new stage or stage-items extension), `apps/api/src/test/scripts/item-migration/` | `backend-database`, `backend-testing` | D09, D13 | Q27: test fails first: for each frozen anchor group (`rm_anchor_groups`, `rm_anchor_group_items`), the script creates the unit conversion of the KA item (base unit = KA item unit; one branch per member piece size from `stock_per_anchor_unit`, `yield_per_anchor_unit`) and sets the unit of each migrated KT recipe line that uses that KA; the KA need of a KT item equals `main`'s anchor need (KA-0.4MM 2027-01 = 161.23 on the dev clone); a KA without an anchor group gets no conversion; dry run lists the planned conversions; `bun run --cwd apps/api test src/test/scripts/item-migration/`; `typecheck:heap` | T7 |
| T8c | be | BE | RM run: Others with plan purchase | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts` and the planning scope reader it shares, `apps/api/src/test/forecast/rm/` | `bug-fix`, `backend-testing` | D09 | Q28 (rm-items BR26 changed): test fails first: an FG item with "Rencanakan Pembelian" and Others is planned by the RM run (need from its source), an Others RM item is still skipped, the FG Forecast of that item stays by hand; `bun run --cwd apps/api test src/test/forecast/rm/`; `typecheck:heap` | T7 |
| T8d | be | BE | script: KT line unit | `apps/api/scripts/item-migration/` (anchor-conversion stage), its tests | `backend-database`, `backend-testing` | D13 | Q30: test fails first: every migrated KT recipe line of an anchor member gets the piece unit of its KA conversion and quantity 1 (KTP-PEL: 1 piece = 1/240 sheet); KA-0.4MM rounding difference disappears on the rebuilt clone (T9 rerun); item-migration tests; `typecheck:heap` | T8 |
| T8e | be | BE | BOM need nets KT open PO | `apps/api/src/modules/application/forecast/` (item BOM need reader of KA from KT), `apps/api/src/test/forecast/` | `bug-fix`, `backend-testing` | D09 | Q31: test fails first: the KA need derived from a KT item uses the KT need after its open PO (KTP-PEL with 4,080,000 pieces on order adds no KA need); forecast tests; `typecheck:heap` | T8 |
| T8f | be | BE | gate: KT rule, anchor stock | `apps/api/scripts/item-gate/`, its tests | `backend-testing` | – | Q32: a value rule for KT anchor members in RM Issuance mode (side B need 0, side A above 0, own issuance 0) removes exactly those rows; the export reports the anchor stock apart from `paired_fg_stock`; item-gate tests; `typecheck:heap` | T8 |
| T8g | be | BE | gate: KT line unit, KA need under X2 and X6 | `apps/api/scripts/item-gate/`, its tests | `backend-testing` | – | Rules for decided classes: Z1 (Q30) recipe line of an anchor member: side A quantity × anchor yield = 1 and side B quantity 1 in the piece unit, no SKU list (the KTP-PEL data error must stay visible as a GAP if the relation fails); KA need and recommendation rows derived from member stock under data.md ID7 (Q26) and rm-items ID3 (X6), as exact value relations; a removed and a kept case each; item-gate tests; `typecheck:heap` | T8 |
| T8h | be | BE | gate: member open PO, corrected lines | `apps/api/scripts/item-gate/`, its tests | `backend-testing` | – | KA rule accounts for the open PO of each anchor member (export per member open PO outstanding on both sides from the same READ ONLY transaction) so a group with open PO members is matched by value (X2, X6, Q31, ID3, ID6), not refused; an anchor member line with side B quantity 1 in the piece unit is intended under Q30 whatever side A holds, and the report lists these corrected lines with both values; a removed and a kept case each; item-gate tests; `typecheck:heap` | T8g |
| T9 | be | BE | rerun | `/tmp/item-s12c/` (reports) | `backend-testing` | – | Gate end to end again on the same clones, both modes: zero GAPs except the classes that T7 sent to a fix; each remaining GAP is listed with its class | T8, T8b–T8h |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `typecheck:heap` green; security evidence `docs/reviews/2026-12-18-item-s12c1-be-security.md` (`Status: PASS`); ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track merged into `feature/item-s12c-gap`; CODE track review `APPROVED`; next ARC | T10 |
| T12 | docs | ARC | docs | `docs/modules/item/release/gap-analysis.md` (from T6, T6b, T9), `docs/modules/item/release/runbook.md` (N3), `docs/modules/item/release/data.md` §8, `docs/modules/item/release/README.md` (status), `docs/modules/item/slices-todo.md` (S12 status), `docs/prd/README.md` (row `qa`) | `module-documentation` | – | Links resolve; the runbook holds every Rollout note of N3, the cutover steps of flow.md §3, and the rollback section of N3; the T8 completeness test passes after the doc edits; committed before the CODE branch review | T11 |
| T13 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T12 |
| T14 | qa | QA | black box | `docs/qa/2026-12-18-item-s12c1.md` → Black box | `backend-testing` | – | AC30, AC31 rerun on the clones with the slice rules; one case per intended rule (removed) and per unrelated difference (kept); the runbook read step by step against flow.md §3, the Rollout notes, and the rollback rule (no production reset; a backup restore only as the user's disaster recovery) | T13 |
| T15 | qa | QA | white box | `docs/qa/2026-12-18-item-s12c1.md` → White box, Security review | `backend-security-review`, `backend-code-review` | – | One WB row per BR20, BR21 and per rule of `intended-slices.json` with its test; security evidence PASS; CODE branch review `APPROVED` | T13 |
| T16 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review `APPROVED` | T14, T15 |
| T17 | qa | QA | hand-off | `docs/qa/2026-12-18-item-s12c1.md` → Sign-off | none (hand-off) | – | QA sign-off, `branch-finish` (push + draft PR to `staging`), end stop | T16 |

Notes:
- N1: Clones (the orchestrator creates them; workers cannot run `createdb`): `flamboyan_s12c_gate_a` = copy of the
  `main`-schema development database `flamboyan`; `flamboyan_s12c_gate_b` = the same copy plus every `staging` migration of
  this branch, then `item:migrate --apply` with the rehearsal mapping (`/tmp/item-s12-release/rehearsal/mapping.csv`).
  Side A build: a detached worktree of `origin/main` under the session scratchpad, port 3101, worker Redis index 13; side
  B: this branch, port 3102, Redis index 14; Redis on port 6382. Production mode = `forecast_settings.fg_forecast_active`
  true on both clones; RM Issuance mode = false on both. The S12a QA harness (`.design-board/qa/item-s12a/run-e2e.ts` in
  the S12a worktree) is the starting point; copy it, do not import it.
- N2: A value-based rule names the field and the exact relation between side A and side B values (for example
  `ceil(B) = A` for a whole-unit rounding, or `A − B = contribution` as in S12a ID6-BOM). A rule that only names a SKU or
  a group is refused by T8 tests unless the class covers every difference of that group by definition.
- N3: Runbook content: the Rollout notes of S8, S7e/f/g, S3b-2, S4, S9, S10, S11 (brief → Rollout notes; module READMEs),
  the S12 cutover steps (flow.md §3), the mapping file how-to (data.md §3) with the blocker list of data.md §4, the gate
  steps (flow.md §4), the queue drain list, and a rollback section: production is never reset and runs `migrate deploy`
  only; the script either commits fully or writes nothing; going back to the `main` build is possible only when T6b
  labels every new migration `main-compatible`, else the runbook says forward-fix only; a backup restore is the user's
  disaster-recovery step, never a routine step (flow.md §3 updated in T12). Deploy mechanics stay the user's (ASSUMPTION A4).
- N4: Slice docs with intended differences: `docs/modules/forecast/fg-items/README.md`, `forecast/rm-items/README.md`,
  `forecast/discontinue-items/README.md`, `prodev/items/README.md`, `purchase/po-qc-items/README.md`,
  `outlet/items/README.md`, `integration/items/README.md`, `item/release/data.md` §8.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:sonnet (Orca) | `feature/item-s12c-gap-be` (worktree from the Fork SHA) | `apps/api/scripts/item-gate/`, `apps/api/scripts/item-migration/` (T8b), `apps/api/src/modules/application/forecast/` and `apps/api/src/test/forecast/` (T8c, T8e), `apps/api/src/test/scripts/item-migration/`, `/tmp/item-s12c/`, `apps/api/src/test/scripts/item-gate/`, `.design-board/qa/item-s12c/`, `/tmp/item-s12c/`, `docs/reviews/2026-12-18-item-s12c1-be-security.md` | other `apps/api/src/modules/` folders, `apps/api/prisma/`, `packages/`, `apps/web/`, `docs/modules/` |
| docs | ARC (orchestrator session) | `feature/item-s12c-gap` | `docs/modules/item/`, `docs/prd/README.md`, this plan's ledger | `apps/`, `packages/` |
| qa | QA (Mikael) | `feature/item-s12c-gap`, after the records commit | `docs/qa/2026-12-18-item-s12c1.md`, its review records, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

The S12b branch removes legacy code in parallel. This branch touches only `apps/api/scripts/item-gate/` and docs; S12b
must not change `apps/api/scripts/item-gate/` or `apps/api/scripts/item-migration/` (they are exempt readers, BR14).
T8c edits `forecast/rm/internal/rm-forecast.run.shared.ts`; S12b T10 deletes other legacy files in the same folder. The
second branch to merge resolves the folder by keeping both changes.

## Execution Context

- Execution mode: `1` (user start bundle 2026-12-18, one bundle with S12b)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, `codex exec -s read-only`, parallel slices
- Main executor: `n/a` (no contract track)
- Parallel executors: `be = claude:sonnet (Orca worker)`
- Per-position fields: `SA executor = claude:claude-opus-5-5; Contract executor = n/a; be run shape = one task per launch (L215); fe run shape = n/a; Code reviewer (branch) = codex:gpt-6-luna high; QA final reviewer = codex:gpt-6-luna high`
- Code reviewer: `codex:gpt-6-luna`, effort high, slices of at most 140 diff lines
- Review cap: 5 (Full)
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=n/a; QA=Mikael`
- QA report: `docs/qa/2026-12-18-item-s12c1.md` (black box AC30, AC31 and the slice rules; white box BR20, BR21)
- Contract SHA: `n/a`
- Fork SHA: `PENDING`
- Base commit: `PENDING`
- Environment per track: `PENDING` (planned: clones of N1; test DBs `flamboyan_s12c_test`; Redis 6382 index 3 for tests)

## GitHub

- Milestone: #87
- Issues: be #1009, QA #1010
- Branch cleanup: ask after merge (`POLICY.md`: auto-delete off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `3e89b3eeb` | S12 SA hand-off note | pass | README → SA hand-off note |
| self-review ARC | T4 | claude:claude-opus-5-5 | plan commit | plan checklist; GAP groups of `docs/qa/2026-12-17-item-s12a.md` map to T6 | pass | every BR20, BR21 clause maps to T6, T8, T9, T14, T15 |
| review-PLAN | r1 | codex:gpt-6-luna high | `e7adc1bd4` | 1 slice | REVISE, 3 medium (all accepted) | `docs/reviews/2026-12-18-item-s12c1-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6-luna high | `2751d50dc` | delta | REVISE, 1 medium (order of slice doc rows) → fixed | `docs/reviews/2026-12-18-item-s12c1-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6-luna high | `88f2117c6` | delta | APPROVED, 0 open | `docs/reviews/2026-12-18-item-s12c1-plan-r3.md` |
| decision stop | T7 | user | – | Q26–Q29 | – | X2 accepted (data.md ID7); X5 → T8b script KA conversion; Y2 → T8c RM run fix (rm-items BR26 changed); X1, Y3 intended (rm-items ID6, ID1). The user's choices are the Plan stop of the new tasks T8b and T8c |
| task | T6, T6b | claude:sonnet (Orca) | `e3aa05c77` | gate e2e both modes on s12c clones; migration compatibility | 0 | 370 GAP classified (`/tmp/item-s12c/gap-analysis.md`); rollback forward-fix only (3 data migrations main-incompatible, `/tmp/item-s12c/migration-compat.md`) |
| task | T8b | claude:sonnet (Orca) | `ca97df647` → `d3b30fd71` | item-migration tests; `typecheck:heap`; conventions | 0 | new stage `anchor-conversion` (KA unit conversion per frozen anchor group, KT line unit); orchestrator rerun item-migration 0 fail; the 161.23 check runs in T9 on the rebuilt clone |
| task | T8c | claude:sonnet (Orca) | `b28390268` → `cce8e94bf` | forecast RM tests; `typecheck:heap` | 0 | RED 3 fail → GREEN; the RM run plans an Others FG item with plan purchase (Prisma filter, raw SQL fallback, recheck under lock); FG Forecast unchanged (test); orchestrator rerun 641 pass, 0 fail |
| task | T8 | claude:sonnet (Orca) | `cce8e94bf` → `8bbec6947` | item-gate tests; `typecheck:heap` | 0 | `intended-slices.json` 58 ID rows (11 rules, 3 via S12 rows, rest `no_gap` with a reason); six value relations (X1, X2, X3, X4, X6, Y3) each with a removed and a kept case; new export fields from the same API responses; orchestrator rerun 160 pass; worker guesses to check in T9 (X6 stock field, Others rows, X2 stock incl. outlets, X1 safety months, weak `no_gap` reasons) |
| task | T9 | claude:sonnet (Orca) | `8bbec6947` | script apply on fresh `flamboyan_s12_gate_b`; gate CLI e2e both modes | – | script control totals equal; anchor-conversion: 2 conversions, 63 KT lines; KA-0.4MM 2027-01 A 161.23 / B 161.22 (was 659.68); production mode 171 → 11 GAP (KA anchors), RM Issuance 199 → 140 (KT anchor members, own issuance 0); T8 guesses held; investigation T9b on KA dispatched |
| decision stop | T7 (round 2) | user | – | Q30–Q32 after T9, T9b (`/tmp/item-s12c/ka-analysis.md`) | – | T8d script KT line unit, T8e BOM need nets KT open PO, T8f gate KT rule and anchor stock export; T9 runs again after them |
| task | T8d, T8f | claude:sonnet (Orca) | `67718a07f` → `845dd3b88`, `d1563b1de` | item-migration and item-gate tests; `typecheck:heap` | 0 | KT anchor lines: piece unit, quantity 1 (control total `anchor_line_pieces`; `recipe_quantity_sum` counts them as 1); gate rule `anchor_member_own_issuance` (ID1-Q32) and anchor stock apart from `paired_fg_stock`; orchestrator rerun 366 pass |
| task | T8e | claude:sonnet (Orca) | `e42111361` → `fa04a2109` | forecast tests; `typecheck:heap`; arch | 0 | flagged FG item nets stock then open PO before the component need (batched query); RED 3 → GREEN; orchestrator rerun forecast tests 0 fail; rm-items BR26a added |
| task | T9 (rerun 2) | claude:sonnet (Orca) | `fa04a2109` | script apply on rebuilt gate_b; gate CLI both modes | – | KA-0.4MM rounding gone (161.23 / 161.229); KA-0.6MM +570 gone; RM Issuance KA rows gone; remaining 71 / 63 GAP are decided classes without a rule (Z1 KT line unit Q30; KA need under X2 Q26 and X6) → T8g. Incident: the worker printed an S3 key from a copied env file to its local terminal; the copies `/tmp/item-s12c/env-A`, `env-B` deleted; rotation is the user's step |
| task | T8g | claude:sonnet (Orca) | `51004d239` → `0372e1c3a` | item-gate tests; `typecheck:heap` | 0 | Z1 rule (quantity × yield = 1, no SKU list), KA need rules under X2 + X6, export field `anchor_members`; RED 6 → GREEN 174; orchestrator rerun gate tests pass; remaining after a new side A export (estimate): KTP-PEL line (known data correction, Q30) and 6 KA-0.6MM rows (side A nets member open PO, QC lot stock, Prodev supply) → T9 rerun 3 with a per-month analysis |
| task | T9 (rerun 3) | claude:sonnet (Orca) | `0372e1c3a` | gate CLI both modes on the rerun 2 clones | – | 7 GAP production (KTP-PEL line; KA-0.6MM 6 rows), 1 GAP RM Issuance (KTP-PEL line); KA-0.6MM reproduced exactly from both builds: 32.01 stock (X2) + 10.96 member safety (X6) + 0.02 rounding (ID6) + 230.02 recommendation safety (ID3) = 273.01; no side B defect → T8h (general rule with member open PO; corrected lines under Q30 listed); the worker read skills only in part and wrote one probe with a heredoc (noted) |
| task | T8h | claude:sonnet (Orca) | `0e8493d51` → `272f4a525` | item-gate tests; `typecheck:heap`; arch | 0 | export `open_po_outstanding` on both sides (each build's own open PO function, READ ONLY); KA rule rebuilds both sides with stock and open PO (ID6 tolerance 0.011 per month); Z1 accepts any side A value when side B is 1 piece (Q30) and lists the line in "Corrected lines (Q30)"; RED 3 → GREEN 178; orchestrator rerun gate tests pass; README Q30 note added |
| task | T9 (rerun 4) | claude:sonnet (Orca) | `272f4a525` | gate CLI both modes, fresh exports | 0 | **0 GAP in production and RM Issuance mode**; "Corrected lines (Q30)" lists 63 KT member lines (KTP-PEL 0.001724 → 1 piece); settings restored; reports `/tmp/item-s12c/t9r4/` |
| self-review BE | T10 | claude:sonnet (Orca) | `272f4a525` → `11cbbb257`, fix `25cd431d8`, `19ff2daa7` | `backend-security-review`; scripts and forecast tests; `typecheck:heap`; conventions | pass | 5 yellow fixed (piece slug, yield bound, member without unit = dry-run blocker, gate export `deleted_at` on items and raw materials, page cap); the product open PO function needs no filter (PO tables have no `deleted_at`); orchestrator rerun 2425 pass; evidence Status PASS |
| review-CODE be | r1 | codex:gpt-6-luna high | `19ff2daa7` | 5 slices | REVISE, 4 high + 2 medium accepted | `docs/reviews/2026-12-18-item-s12c1-code-be-r1.md` |
| review-CODE be | r2 | codex:gpt-6-luna high | `f04dfcfe2` | delta, 2 slices | REVISE, 1 high (scan record) + 2 medium accepted | `docs/reviews/2026-12-18-item-s12c1-code-be-r2.md` |
| review-CODE be | r3 | codex:gpt-6-luna high | `1a3601d8b` | delta | REVISE, 1 medium (ratio key) + scan record | `docs/reviews/2026-12-18-item-s12c1-code-be-r3.md`; gate rerun 8: 0/0 |
| review-CODE be | r4 | codex:gpt-6-luna high | `16d13221e` | delta | APPROVED | `docs/reviews/2026-12-18-item-s12c1-code-be-r4.md`; r3 fix `a1b95571e`, gate rerun 9: 0/0 |
| hand-off | T11 | orchestrator | `a46f7d413` | merge be into the feature branch | 0 | CODE track review APPROVED (r4); next ARC records |
| task | T12 | claude:sonnet (Orca) | `9506ede15` | links; check:workflow; lessons check | 0 | gap-analysis.md and runbook.md new; README, data.md, flow.md, slices-todo updated; PRD row left to the branch that merges last (the S12b branch edits the same row); orchestrator checked the runbook 409 `RM_RUN_FG_FORECAST_ACTIVE` against `rm-forecast.run.shared.ts:61` |
| hand-off | T13 | orchestrator | `9506ede15` | – | – | records committed; next QA |
| task | T14, T15 | claude:sonnet (Orca) | `714c65dbd`, rerun `7b1b01e8e` | gate end to end both modes; rule cases; injected difference; runbook read | 0 | first run PENDING (Q1 medium, Q2–Q7 low); runbook fixes `3138e33db`; BB26, BB28, BB29 rerun PASS |
| review-QA | final r1–r3 | codex:gpt-6-luna high | `cd1128ad6` | – | APPROVED (r3) | r1: F1 rejected (gate allowlist DB names), F2 fixed; r2: sign-off severity fixed; records `docs/reviews/2026-12-18-item-s12c1-qa-final-r{1,2,3}.md` |
| self-review QA | T16 | orchestrator | `cd1128ad6` | docs/qa/README.md checklist | – | every AC30, AC31, BR20, BR21 row with evidence; no open high or medium; Result PASS; sign-off at the end stop |
| verify | branch-finish | orchestrator | `96cd35272` | check:bun; API gate (126 arch); full API suite 13799 pass 0 fail (run in item-s12c-gap-be at the same head; the docs worktree lacks the S3 env, 4 sign-off tests failed there with S3_PRESIGN_ERROR and pass 7/7 in the be worktree); parity strict; check:security PASS (45 files); commit-msg; plan-gate; golden; workflow; lessons; positions | 0 | no packages, web, or prisma change; staging not moved |
| hand-off | T17 | orchestrator | – | end stop | – | user black box sign-off "Ya, sign-off" 2026-12-18; PR #1012 ready for review |
