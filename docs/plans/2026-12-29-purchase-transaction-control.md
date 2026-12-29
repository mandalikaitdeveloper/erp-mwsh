# Plan: Purchase transaction control (slice PU3)

Date: 2026-12-29 · Branch: `feature/purchase-transaction-control` (flow §2.0, from `staging`) · Tier: Full
Modules: [purchase/transaction-control](../modules/purchase/transaction-control/README.md); neighbor deltas at the records
task (T81) in [forecast/recommendation-approval](../modules/forecast/recommendation-approval/README.md),
[notification](../modules/notification/README.md), [purchase/wo-single-approval](../modules/purchase/wo-single-approval/README.md),
[purchase/po-cancel-allocation-unit](../modules/purchase/po-cancel-allocation-unit/README.md), and
[purchase/tracking-simplify](../modules/purchase/tracking-simplify/README.md) (README → Rule changes of other modules).

## Change brief

- What changes: three rule groups on the Purchase Order. (1) Approval with the signed PO document: the approve dialog carries the
  "Dokumen PO TTD CSCO" upload, the server refuses an approve without it, and the setting-off submit does the same (BR1–BR8).
  The detail shows the active document, its history, and the approval progress. (2) PO Revision after Ordered: the server
  classifies an amend as applied at once or pending (BR19–BR22). A pending revision, a split into PO A and PO B (BR24–BR28),
  and a cancel of the open quantity (BR23) wait for the Approver PO. The requester can withdraw it (BR29). Each applied revision
  gets "Rev n", snapshots, and a compare view. (3) Return and revise: Staff Purchase returns single WOs of a Draft PO to PPIC
  (BR9–BR11). PPIC revises a unit while its WOs sit on Draft POs (BR12–BR15). The Recommendation approve adjusts those drafts
  (BR16–BR18). Every action writes history and the activity log (BR27).
- Why: [README → Problem and impact](../modules/purchase/transaction-control/README.md#problem-and-impact) (request items 13–17
  and 30 of 2026-12-27; the bottleneck that the user named on 2026-12-29).
- Design inputs: [ui.md](../modules/purchase/transaction-control/ui.md), [api.md](../modules/purchase/transaction-control/api.md),
  [data.md](../modules/purchase/transaction-control/data.md), [flow.md](../modules/purchase/transaction-control/flow.md). DESIGN
  review r1–r4 (`docs/reviews/2026-12-29-purchase-transaction-control-design-r1.md` … `-r4.md`), APPROVED r4 at `90c495cff3`.
  PU2 alignment and gap closure: `52e3d1b9af` (docs only; README D17–D19, Rule changes of other modules). Plan base: `24afe84534`, the merge of `origin/staging` `0534effa2a` (PU2, PR #1195) into this branch after the SA commit
  `dfb2c26a34`. The plan reads the PU2 facts of `/tmp/purchase-revision/PU3/PU2-RESULT.md` → "PU2 facts PU3 must design
  against" on this base (N7).
- Execution shape (PU2 practice, L215, L677): one contract lock (T6). Then two basis steps inside the approval-doc tracks build
  what every other track needs (N4): be-approval-doc basis (lock callers, history parsers, the migration test, the signed
  document core, the shared revision core, and the three behavior changes that old fixtures in every folder use: approve with
  document, setting-off submit with document, cancel as a request) and fe-approval-doc basis (lock callers and texts,
  `FileDropzone`, the multipart transport, the print host). ARC merges both into the Fork SHA (T23). Then six tracks run in
  parallel: be-approval-doc, be-revision, be-return-revise, fe-approval-doc, fe-revision, fe-return-revise. ARC merges them in
  the order of N4 (T66–T72). One backend and one frontend integration task close the cross-track cases (T73, T76). One joint QA
  group ends the branch (T83–T86).
- Contract: the lock is additive for `apps/api` (L212, N2). The Prisma schema changes, so the lock holds two migrations, and one
  ARC amendment after the fork holds the nullable `notifications.po_id` change with its readers (N1). No new permission key
  (README → Actors and permissions); the lock changes three key descriptions in `permissions.ts` only (api.md → Permission key
  descriptions).
- Dependency gate: met. PU2 is merged into `origin/staging` (`0534effa2a`) and into this branch (`24afe84534`). T5 still runs
  `bun scripts/base-branch.ts --fetch --require` and merges a moved base (N7).
- Design gaps: the seven gaps of the plan draft are closed in the module docs at `52e3d1b9af` (README D17–D19, data.md,
  flow.md, api.md, the PRD row; N15).
- Deploy: the API and the web deploy together (api.md → Contract compatibility, H06).
- Non-goals: README → Scope → Out of scope (approval tiers, supplier or line changes in a revision, payment terms fix after a
  cancel, PU6, a document for POs Ordered before the release).

## Per position

Hand-off order: SA → ARC → BE / FE (basis) → ARC (fork, amendment) → BE / FE (six tracks) → ARC (merges) → BE / FE
(integration) → ARC (removal, rehearsal, records) → QA (`docs/team.md` → Hand-offs). One person holds every position (team mode,
one holder). Each position still stops at its hand-off and asks the boundary question.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2026-12-29); the README SA hand-off note holds the SA self-review (copied to the ledger) | ARC (same holder) |
| ARC | Mikael | T4–T7, T23, T24, T66–T72, T79–T82 | `self-review ARC` row, start bundle approved, approval commit, contract lock commit with the `packages/shared` gate green and the app typechecks red only in the N3 callers (T6, T7). Later: the Fork SHA (T23), the notification amendment (T24), the six track merges and the base merge (T66–T72), the removal of the transitional contract (T79), the rehearsal on production clones (T80), records (T81) | BE and FE (same holder); after T23: the six tracks; after T72: BE and FE integration; after T82: QA |
| BE | Mikael | T8–T16 (be-approval-doc basis), T25–T30 (be-approval-doc), T31–T38 (be-revision), T39–T47 (be-return-revise), T73–T75 (be-integration) | For each track: its tasks in its ledger table, affected tests and the API typecheck green, security checklist self-review with its evidence file, the CODE review of the track `APPROVED`, the track branch ready | ARC (T23 for the basis; T66–T68 for the tracks; T79 after T75) |
| FE | Mikael | T17–T22 (fe-approval-doc basis), T48–T53 (fe-approval-doc), T54–T60 (fe-revision), T61–T65 (fe-return-revise), T76–T78 (fe-integration) | For each track: its tasks in its ledger table, affected tests and the web typecheck green, security checklist self-review with its evidence file, the CODE review of the track `APPROVED`, the track branch ready | ARC (T23 for the basis; T69–T71 for the tracks; T79 after T78) |
| QA | Mikael | T83–T86 | Full gate green on the merged branch, CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once in T83 on the merged branch, in the QA holder's session (flow §1
principle 8). `branch-finish` reuses that evidence when no code commit follows it.

## Tracks

Each row is one track. The worktree name is `<branch>-<track>` with `<branch>` = `feature/purchase-transaction-control`. A launch
group is one worker launch (L215: one large backend task per launch). After the fork, no task depends on a task of another
parallel track. Test slots: `## Execution Context` → Environment per track (`PENDING`, O3).

| Track | Position | Worktree | Tasks | Launch groups | Depends root | Gate (security, CODE review, hand-off) |
|---|---|---|---|---|---|---|
| contract | ARC | `<branch>-contract` | T4–T7 | T6 (two phases, O4) | T6 ← T5 | T4 self-review; contract SHA = the `git merge --no-ff` commit of the contract branch into `<branch>` (T7) |
| be-approval-doc (basis) | BE | `<branch>-be-approval-doc` (from the contract SHA) | T8–T16 | L1 T8; L2 T9; L3 T10; L4 T11; L5 T12; L6 T13; L7 T14 | T8 ← T7 | T15 (full API suite), CODE review of the basis, T16 |
| fe-approval-doc (basis) | FE | `<branch>-fe-approval-doc` (from the contract SHA) | T17–T22 | L1 T17; L2 T18; L3 T19; L4 T20 | T17 ← T7 | T21, CODE review of the basis, T22 |
| fork | ARC | `<branch>` | T23, T24 | – | T23 ← T16, T22 | Fork SHA = `<branch>` HEAD after the two basis merges; T24 runs in the be-return-revise worktree |
| be-approval-doc | BE | same worktree, fast-forward to the Fork SHA | T25–T30 | L1 T25; L2 T26; L3 T27; L4 T28 | T25 ← T23 | T29, T30 |
| be-revision | BE | `<branch>-be-revision` | T31–T38 | L1 T31; L2 T32; L3 T33; L4 T34; L5 T35; L6 T36 | T31 ← T23 | T37, T38 |
| be-return-revise | BE | `<branch>-be-return-revise` | T39–T47 | L1 T39; L2 T40; L3 T41; L4 T42; L5 T43; L6 T44; L7 T45 | T39 ← T24 | T46, T47 |
| fe-approval-doc | FE | same worktree, fast-forward to the Fork SHA | T48–T53 | L1 T48; L2 T49; L3 T50; L4 T51 | T48 ← T23 | T52, T53 |
| fe-revision | FE | `<branch>-fe-revision` | T54–T60 | L1 T54; L2 T55; L3 T56; L4 T57; L5 T58 | T54 ← T23 | T59, T60 |
| fe-return-revise | FE | `<branch>-fe-return-revise` | T61–T65 | L1 T61; L2 T62; L3 T63 | T61 ← T23 | T64, T65 |
| merge | ARC | `<branch>` | T66–T72 | – | T66 ← T30 | merge order of N4, then the base merge T72 |
| be-integration | BE | `<branch>` (after T72) | T73–T75 | L1 T73 | T73 ← T72 | T74, CODE review, T75 |
| fe-integration | FE | `<branch>` (after T75) | T76–T78 | L1 T76 | T76 ← T75 | T77, CODE review, T78 |
| records | ARC | `<branch>` | T79–T82 | – | T79 ← T78 | T82 hand-off to QA |
| qa | QA | `<branch>` | T83–T86 | – | T83 ← T82 | T86 sign-off |

Parallel shape: after T7, the two basis steps run in parallel. After T23, the six tracks run in parallel; be-return-revise starts
after T24 (minutes). The merges run in the order of N4. T73 waits for every merge; T76 waits for T75 (golden fixture, N11).

## Tasks

One table. Rows are grouped by position and track in hand-off order. An `AC` or `AB` id names the exact README row
(`README.md` → Acceptance criteria, → Abuse cases); that row is the test case, and the Verification names a test that proves
each clause and can fail (L268, L471). A proof that needs two parallel tracks sits in T73 or T76. Verification commands run from
the repo root unless they say "from `apps/api`". Test databases and Redis ports come from the track environment. `self-review`
and `hand-off` rows are run by the holder session, never by a worker. `typecheck:heap` is the package script with the 8192 MiB
heap (L067). An FE worktree runs `bun run --cwd apps/api build` once before its first web typecheck (rpc types, L024). A scoped
API run is `bun run --cwd apps/api test ./src/test/<path>`; one migration test file runs from `apps/api` with
`env NODE_ENV=test bun test --serial ./src/test/migration/<file>` (L537). Each BE track adds its S1 import edges only to its own
segment file `apps/api/src/test/arch/s1-edges.pu3-<track>.ts` (N4). Each worker loads the REQUIRED SKILL of its task before code.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/transaction-control/README.md` (BR1–BR29, AC1–AC43 with AC20b, AB1–AB8, D1–D16), `ui.md` (Screen flow, Elements, Permission matrix), `api.md`, `data.md`, `flow.md` | `feature-discovery`, `feature-design`, `module-documentation` | – | Ready stop recorded 2026-12-29; design rounds 1 and 2 answered 2026-12-29; DESIGN review APPROVED r4 at `90c495cff3` (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the README SA hand-off note (done): every user answer in the docs, no invented rule, each AC testable, every screen has its flow entry and `Elements` table, Screen design decisions before the Elements, no empty permission cell | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready (done): SA commit `dfb2c26a34`, DESIGN review APPROVED r4 at `90c495cff3`, open questions for ARC none; next ARC (same holder). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps, every endpoint has a consumer (api.md → Consumers), every AC, AB, and BR maps to a task (Coverage matrix), every task cell checked against the module docs at `52e3d1b9af` (N7, N15, N17); a cell that differs from the docs is fixed before the start bundle. Runs before T6; T6 checks the contract | T3 |
| T5 | docs | ARC | approval | `docs/plans/2026-12-29-purchase-transaction-control.md` (Execution Context, `## GitHub

Filled by `github-tracking` after the approval (T5).

- Milestone: #99
- Phase issues: SA #1196 (closed at the SA hand-off), ARC #1197, BE #1198, FE #1199, QA #1200
- Issues: docs #1201, contract #1202, be-approval-doc #1203, be-revision #1204, be-return-revise #1205, be-integration #1206,
  fe-approval-doc #1207, fe-revision #1208, fe-return-revise #1209, fe-integration #1210, qa #1211
- Branch cleanup: ask after merge (auto-delete off, `POLICY.md`)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. Each track adds its own ledger table below this one when it starts
(L479). The orchestrator fills this table.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus (orchestrator session, SA and ARC holder) | `90c495cff3` → `dfb2c26a34` | `feature-design` self-review part A (README → Ready, SA hand-off note) | 0 | Every user answer in the docs; no invented rule; each AC testable; every screen has its flow entry and `Elements` table; Screen design decisions table before the Elements; no empty permission cell. DESIGN review APPROVED r4 at `90c495cff3` (`docs/reviews/2026-12-29-purchase-transaction-control-design-r1.md` … `-r4.md`). Open questions for ARC: none |
| plan draft | – | claude:opus (subagent of the orchestrator) | `dfb2c26a34` → `9c430a014a` | `feature-plan` full plan; orchestrator review: D19 rewrite (coverage + shipments without a QC incoming) | 0 | 86 tasks; awk column check 9 cells per row |
| PLAN review r1 | – | codex:gpt-6-luna high (read-only cli, 5 slices) | `9c430a014a` | `codex exec -s read-only` p1-s0…p1-s4 | 0 | REVISE: p1-s3-F1 medium (L406) fixed `d19b6f575c`; p1-s2 unread (truncated rows, L004); `docs/reviews/2026-12-29-purchase-transaction-control-plan-r1.md` |
| PLAN review r2 | – | codex:gpt-6-luna high (read-only cli, 4 slices, row-by-row reading) | `d19b6f575c` | `codex exec -s read-only` p2-s1, p2-s2a, p2-s2b, p2-s3 | 0 | REVISE: p2-s2a-F1 medium (po.route.ts two owners), p2-s2b-F1 medium (WO return replay per actor), fixed `525e97d3c9`; `…-plan-r2.md` |
| PLAN review r3 | – | codex:gpt-6-luna high (read-only cli, 2 delta slices) | `525e97d3c9` | `codex exec -s read-only` p3-s2a, p3-s2b | 0 | APPROVED; every slice APPROVED; `…-plan-r3.md` |
| self-review ARC | – | claude:opus (orchestrator session, ARC holder) | `525e97d3c9` | `feature-plan` checklist and `references/plan-checks.md`; `feature-design` part B | 0 | Owner, REQUIRED SKILL, Rules, Verification on every row; hand-off order with self-review and hand-off rows; QA group complete; one owner per file after the fork (N4, N8); contract lock without `apps/api/src/` paths and with the turbo typecheck; Execution Context copies the roster, mode PENDING; every BR, AC, AB, D17–D19, and rule-change bullet in the Coverage matrix |
| start bundle | T5 | user | `5ecd1d5b27` | AskUserQuestion: approve docs and plan, mode, executors | 0 | approved; mode 1; contract, be, and fe executors claude:sonnet; `base-branch.ts --fetch --require`: origin/staging `0534effa2a` already in HEAD |
| github | T5 | claude:opus (orchestrator) | `985e491c20` | `gh.ts` labels ensure, milestone create, 16 issue create, tick T1–T5, SA hand-off comment on #1197, close #1196 | 0 | milestone #99; issues #1196–#1211 |
