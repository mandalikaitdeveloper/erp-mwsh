# Remove the QC handover (Penyerahan RM) feature

Branch: `refactor/remove-qc-handover` · Tier: Full (shared contract, permission keys, several modules, 20 module files) · Date: 2026-12-14

## Discovery

### Problem and impact

- Problem: the QC handover (Penyerahan RM, `/qc/handover`) moves GOOD lots from the QC warehouse to the destination warehouse. Since [arrival-document](../modules/qc/arrival-document/README.md) BR15 and BR20, `Terima Fisik` posts GOOD on the destination at once. The user says Penyerahan RM is no longer used (2026-12-14) and QC will only calculate the result.
- Who: every developer who keeps the unused module, its tests, its permission keys, and its screens; users who still see a menu entry that has no job.
- Outcome: no handover code remains in `apps/` and `packages/` except the dormant Prisma schema (BR7). The Kertas Tester (KT) pairing stays, because `Terima Fisik` uses it.
- Success signal: AC1 to AC7 pass; `grep -ri handover` over `apps` and `packages` lists only the allowed paths of AC7.
- Non-goals: no DB migration, no table or column drop (user decision); no change to `Terima Fisik`, count, decision, issue, or the REJECT follow-up; no change to a posted stock row.
- Affected modules: qc (handover, incoming, issue, attachment), forecast (stock helpers), warehouse (archive guards), purchase (coverage comment), shared (contract, enums, permissions), web (routes, sidebar, labels), docs, skills, Postman.

### Codebase findings (Practice: in-repo, checked 2026-12-14 on `origin/main`)

- Handover files: API `modules/application/qc/handover/` (20 files incl. `internal/fg-pair.shared.ts`), shared `packages/shared/src/qc/handover/`, web `features/qc/handover/` and `app/(application)/qc/handover/`, tests under `apps/api/src/test/qc/handover` (9) and `apps/web/src/test/qc/handover` (10). 195 files in all mention the word (`/tmp/remove-handover/files.txt`), most of them docs, history, and tests.
- **`resolvePairedFgs` is still live.** `qc/internal/direct-stock.shared.ts:4` and `qc/incoming/incoming.service.ts:69` import it from `handover/internal/fg-pair.shared.ts`. It maps a Kertas Tester lot to its paired FG at `Terima Fisik`. It must move to `qc/internal/` before the folder goes. This answers the user's question about KT: the plain receive path already carries it.
- Other live couplings: `qc.route.ts:5,13` mounts `/handover`; `qc.shared.ts` (number sequence `QCH`, `handover_id` on the audit owner and event); `attachment.service.ts:49,55,72` (owner `HANDOVER`, permission pair, table); `warehouse.service.ts:93,135` (archive and delete guards read `qCHandover`); `issue.service.ts:272` (free quantity: GOOD reserved by an active handover); `incoming.service.ts:214,341,373` (`handed_over_qty` in lot and total responses), `:1307` (count guard comment); `forecast.stock.shared.ts:96-122` (comments and "Di QC" rules that name the handover); `packages/shared`: `enums.ts:137-151,237`, `qc/incoming/incoming.schema.ts:63-82,413`, `qc/attachment/attachment.schema.ts`, `rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `po.schema.ts` and the frozen compat copies; web: `sidebar.config.ts`, `permission-scopes.ts`, `qc-labels.ts`, `incoming-*` components, `attachment-*`, `planning-report.ts`, `po-line-editor.tsx`, `issue-forms.ts`.
- Prisma: `QCHandover`, `QCHandoverItem`, enums `QCHandoverStatus` and the audit event kinds, `QCLot.handed_over_qty`, `qc_audit_events.handover_id` stay (BR7). The dev database holds 0 handovers and 0 handover items. The production count is unknown: see BR8.
- `bun scripts/check-parity.ts --strict` compares Prisma enums with `@erp/shared`. Removing a shared enum whose Prisma twin stays can fail it. Design item D1 decides it.
- The RBAC is table-driven: a removed registry key can still sit in role rows. Design item D2 checks how the registry and the role rows meet.
- Recommendation: remove the code and the contract in one PR with no migration; move `fg-pair.shared.ts` first (own task); keep Prisma-mirrored shared enums until the later DB cleanup, and list them in AC7.

### Weak points of the request (challenge)

1. **[Likely]** Old incomings may still hold GOOD in the QC warehouse that only a handover could move. Without the screen, that stock has no exit path. The dev database cannot tell; production can. This becomes the rollout note BR8, not a code task (the user owns deploy).
2. **[Certain]** The handover screens create audit events (`HANDOVER_*`). After removal, old audit rows stay readable only in the database. No screen shows them today (the audit list is per incoming and per issue).
3. No other weak point found: KT is covered (finding 1), and the schema stays.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | The routes `/api/app/qc/handover/*`, the handover service, controller, schema files, the shared handover contract, the web feature, the web routes, and their tests do not exist after this change. | User 2026-12-14 |
| BR2 | The paired-FG lookup `resolvePairedFgs` lives in `qc/internal/` and behaves as before. `Terima Fisik` of a Kertas Tester lot still posts GOOD FG on the FG destination. | Finding 1; handover-to-fg BR2 |
| BR3 | The permission registry, the level map, the dependency map, the web permission scopes, and the sidebar have no handover key or entry. | User 2026-12-14 |
| BR4 | An attachment owner of kind `HANDOVER` is refused by the API (the request schema allows only `INCOMING` and `ISSUE`). | Finding on `attachment.service.ts` |
| BR5 | Lot and total responses of QC incoming have no `handed_over_qty`; the web shows no such column. The database column stays. | User 2026-12-14 (schema stays) |
| BR6 | Guards that read handover tables (warehouse archive and delete, issue free quantity, count guard) read no handover table. Their other conditions stay. | Finding on `warehouse.service.ts`, `issue.service.ts` |
| BR7 | No Prisma migration. `schema.prisma` keeps `QCHandover`, `QCHandoverItem`, `handed_over_qty`, and the handover enums as dormant objects. A later PR drops them after the production check. | User answer 2026-12-14: "Hapus kode saja, tabel dibiarkan" |
| BR8 | Deploy prerequisite, outside the acceptance criteria and outside this change's code (the user owns the deploy). Rollout note: before the deploy, the owner checks that production has no handover in a state other than `RECEIVED`, `REJECTED`, `CANCELLED`, `REVERSED`, and no GOOD lot waiting in a QC warehouse. | Weak point 1 |
| BR9 | Module docs, legacy API docs of the handover, skill references, and the Postman collection hold no handover feature text after the change. History (`docs/plans`, `docs/reviews`, `docs/qa`, `docs/superpowers`, migrations) stays. | User 2026-12-14 ("tidak ada lagi codebase") |

### Acceptance criteria

| ID | BR | Example | Check |
|---|---|---|---|
| AC1 | BR1 | Given an authenticated user with every permission, when `GET /api/app/qc/handover` is called, then 404. | api route test |
| AC2 | BR1, BR3 | Given the web build, when the route list and the sidebar are read, then no `/qc/handover` route and no `Penyerahan RM` entry exist. | web test, route tree |
| AC3 | BR2 | Given a PO whose item is a Kertas Tester RM with a paired FG, when QC does `Terima Fisik`, then FG GOOD is posted on the FG destination as before. | existing incoming and direct-stock tests |
| AC4 | BR2 (negative) | Given a Kertas Tester RM with no paired FG, when `Terima Fisik` runs, then the same refusal as today. | existing test |
| AC5 | BR3 | Given the registry, when the keys are listed, then none starts with `qc.handover`; the permission tests and the level and dependency maps agree. | shared tests |
| AC6 | BR4 | Given `POST` of an attachment with owner `HANDOVER`, then 422 from the request schema. | api route test |
| AC7 | BR5, BR9 | Given the final tree, when `grep -rli handover apps packages` runs (migrations and `prisma/schema.prisma` excluded), then every hit is in the allowed list recorded in the plan (the dormant Prisma objects, the mixed shared enums of D1, and the frozen compat copies of N2). | grep in the plan Verification |
| AC8 | BR6 | Given a warehouse with no other use, when it is archived, then the call succeeds and reads no handover table. | existing warehouse tests |
| AC9 | all | Given the final commit, the API gate, the shared gate, the web gate, `test:ui`, the parity check, and the affected API tests pass. | `branch-finish` |

### Abuse cases

An old client that still calls `/api/app/qc/handover` gets 404 and no data. A role that still carries a removed key grants nothing (D2). No new input, so no new injection or access path.

### Coverage

| # | Status | Source |
|---|---|---|
| C1 | Clear | User 2026-12-14 |
| C2 | Clear | BR3: keys removed; no new actor |
| C3 | Clear | Non-goals above; DB stays (user) |
| C4 | Clear | BR1 to BR9, AC1 to AC9 |
| C5 | Clear | BR7: dormant tables, no drop |
| C6 | N/A | The handover state machine disappears; no new state |
| C7 | Clear | AC2: the screens and the menu entry go |
| C8 | Clear | Weak point 1 and BR8; abuse cases |
| C9 | N/A | No job, queue, or integration touched |
| C10 | Clear | Audit rows stay in the database (weak point 2) |
| C11 | Clear | Findings list every coupling; D1 and D2 are design items |
| C12 | Clear | Terms: `Penyerahan RM`, `Kertas Tester`, `Terima Fisik` exist in the product docs |
| C13 | Clear | AC1 to AC9 |

### Clarifications

#### Session 2026-12-14

- Q: Kertas Tester also moves through the handover to an FG warehouse. How does KT get received after removal? → A: Remove it too; KT follows the normal rule (the receive path already carries the pairing, finding 1).
- Q: What happens to the handover tables? → A: Remove the code only; leave the tables (a later PR drops them).
- Q: Run shape? → A: Inline, this session builds (claude sonnet-5.5), reviewer `codex:gpt-6-luna medium`, cap 5, finish `stop before push`, no GitHub tracking.
- User statement: "Penyerahan RM kan sudah tidak digunakan"; "QC akan calculate saja toh hasil QC jadi hapus saja pagenya dan code nya sehingga sudah tidak ada lagi codebase tersebut".

### Ready

Ready: 2026-12-14, Mikael Aditya N (user answer: "ya lanjut design dan plan"). 9 rules, 9 examples, 0 ASSUMPTION rows.

## Design decisions (feature-design)

Docs delta: [handover-to-fg](../modules/qc/handover-to-fg/README.md) and [receipt-flow flow](../modules/purchase/receipt-flow/flow.md), both `Change 2026-12-14 (planned)`.

- **D1 (enum parity).** `scripts/parity/enum-parity.ts` errors only when a shared enum and its Prisma twin both exist and their members differ. A shared enum with no twin is skipped. So: delete the handover-only shared enum `QCHandoverStatus` and `QCHandoverStatusEnumSchema` (Prisma keeps its twin, parity prints a skip). Keep the mixed enums whole: `QCAttachmentOwnerType` (keeps `HANDOVER`) and the audit event enum (keeps the `HANDOVER_*` members). The attachment request schema narrows the owner to `INCOMING` and `ISSUE` (BR4).
- **D2 (stale role keys).** `role.service.ts:56-64` refuses a key that is not in the registry. A role that still holds `qc:handover:*` fails its next save. The dev database has 1 such role. One data-only migration removes the keys (T7). It changes no table or column. This is the only migration and it differs from "no migration" in BR7 by data only: the user decided on schema, so this is reported in the plan record.
- **D3 (guards).** The warehouse archive and delete guards keep their other reads and drop the `qCHandover` reads. The issue free quantity keeps `allocated_good_qty` (it stays 0 without handovers); only the comment and the handover-specific read go.
- **D4 (audit owner).** `QCAuditOwner` loses the `handover_id` variant; the column stays in the schema and is written as null.
- **D5 (number sequence).** The `QCH` entry in `qc.shared.ts` goes. Old `handover_number` values stay in the dormant table.
- **D6 (review).** The tier is Full by trigger, but the design is a deletion delta. One combined DESIGN+PLAN review runs before the start bundle (recorded as a deviation from flow §7 Full).

## Change brief

Remove the QC handover (Penyerahan RM) from the code, the contract, the permission registry, the menu, the tests, and the docs. Move `resolvePairedFgs` first because `Terima Fisik` needs it. Keep the Prisma schema dormant (user decision). Add one data-only migration for stale role keys (D2). Non-goals: no schema drop; no change to `Terima Fisik`, count, decision, issue, or the REJECT follow-up. Findings: Discovery above. Rollout note BR8 belongs to the deploy owner.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder (Mikael Aditya N) holds every position; each hand-off is a ledger row, and the session continues (docs/team.md → Position boundary: the same holder holds the next position).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1 | Ready stop passed (done) | ARC |
| ARC | Mikael Aditya N | T2, T3, T4, T8 | Design delta, `self-review ARC`, contract commit with `packages/shared gate` green, records commit | BE, FE, QA |
| BE | Mikael Aditya N | T5, T6, T7 | `be` tasks in the ledger; API gate and affected tests green; `self-review BE` with the security evidence | ARC |
| FE | Mikael Aditya N | T9, T10 | `fe` tasks in the ledger; web gate and affected tests green; `self-review FE` with the security evidence | ARC |
| QA | Mikael Aditya N | T11, T12 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan `## Discovery` | `feature-discovery` | – | Ready line above | – |
| T2 | docs | ARC | design | `docs/modules/qc/handover-to-fg/README.md`, `docs/modules/purchase/receipt-flow/flow.md`, this plan | `feature-design`, `module-documentation` | – | Deltas committed; one combined DESIGN+PLAN review `APPROVED` (D6) | T1 |
| T3 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: every BR and AC maps to a task; plan checklist | T2 |
| T4 | contract | ARC | shared contract | delete `packages/shared/src/qc/handover/`; edit `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts` and their tests, `packages/shared/src/qc/incoming/incoming.schema.ts` and its test, `packages/shared/src/qc/attachment/attachment.schema.ts` and its test, `packages/shared/src/lib/list-take.contract.test.ts` | `backend-dev-flow`, `backend-testing` | H06, D1 | `bun run --cwd packages/shared gate` green; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` fails only in the callers listed for T6 and T9 (expected baseline, flow §6.2) | T3 |
| T5 | be | BE | service | move `apps/api/src/modules/application/qc/handover/internal/fg-pair.shared.ts` to `apps/api/src/modules/application/qc/internal/fg-pair.shared.ts`; edit `qc/internal/direct-stock.shared.ts`, `qc/incoming/incoming.service.ts` (imports only); move or keep its test beside it | `backend-module`, `backend-testing` | A02 | Runs first, before T4 changes callers: `NODE_ENV=test bun test --serial src/test/qc/incoming/incoming.direct-receive.test.ts`, then `incoming.fg.test.ts` and `src/test/purchase/tracking/tracking.paired-fg.test.ts`, each file alone; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T3 |
| T6 | be | BE | module removal | delete `apps/api/src/modules/application/qc/handover/` and `apps/api/src/test/qc/handover/`; edit `qc/qc.route.ts`, `qc/internal/qc.shared.ts`, `qc/attachment/attachment.{service,route}.ts`, `qc/issue/issue.service.ts`, `qc/incoming/incoming.service.ts` (`handed_over_qty`, comments), `warehouse/warehouse.service.ts`, `forecast/internal/forecast.stock.shared.ts` and `forecast/rm/**` (comments), `purchase/internal/purchase.coverage.utils.ts`, `purchase/po/approval/completeness.utils.ts` (comments); tests and fixtures that name the handover: `apps/api/src/test/setup.ts`, `qc/qc.fixture.ts`, `qc/qc-flow.fixture.ts`, `qc/incoming/*.ts`, `qc/attachment/*.ts`, `qc/issue/issue.service.test.ts`, `warehouse/warehouse.service.test.ts`, `forecast/**` tests, `middleware/*.ts`, `me/act-as/*`, `oidc/token.test.ts`, `purchase/po/*.test.ts`, `migration/*.test.ts` | `backend-endpoint`, `backend-testing`, `backend-auth` | A02, A04, S01, T02 | New tests first: route 404 for `/api/app/qc/handover` (AC1), attachment owner `HANDOVER` 422 (AC6), warehouse archive without handover reads (AC8). Then `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; each touched test file alone with `NODE_ENV=test bun test --serial --timeout 60000 <file>` | T4, T5 |
| T7 | be | BE | migration | `apps/api/prisma/migrations/<ts>_remove_handover_role_permissions/migration.sql`, `apps/api/src/test/migration/remove-handover-role-permissions.migration.test.ts` | `backend-database`, `backend-testing` | D2 | Test first: a role with `qc:handover:read` and `qc:incoming:read` keeps only the second after the SQL; a second run changes nothing. `NODE_ENV=test bun test --serial src/test/migration/remove-handover-role-permissions.migration.test.ts` | T6 |
| T8 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`; `docs/reviews/2026-12-14-remove-qc-handover-be-security.md` with `Status: PASS`; `bun run check:security` on the final commit | T7 |
| T9 | fe | FE | module removal | delete `apps/web/src/features/qc/handover/`, `apps/web/src/app/(application)/qc/handover/`, `apps/web/src/test/qc/handover/`; edit `apps/web/src/components/layout/sidebar.config.ts`, `features/rbac/permission/permission-scopes.ts`, `features/qc/components/qc-labels.ts`, `features/qc/incoming/components/{incoming-detail,incoming-list-table,incoming-lots}.tsx`, `features/qc/attachment/**`, `features/qc/issue/issue-forms.ts`, `features/forecast/rm/planning-report.ts`, `features/purchase/po/components/form/po-line-editor.tsx`, `apps/web/src/routeTree.gen.ts` (generated); tests: `apps/web/src/test/{layout/sidebar.permissions.test.ts,rbac/permission-scopes.test.ts,lib/print-report.test.ts,ui/table-search-loading.test.tsx,forecast/rm/planning-report.test.ts,qc/**}` that name the handover | `frontend-dev-flow`, `frontend-testing`, `frontend-auth` | FA02, FS01, F-rules | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/qc src/test/layout`; the sidebar test proves AC2 (no `/qc/handover` entry) | T4 |
| T10 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; `docs/reviews/2026-12-14-remove-qc-handover-fe-security.md` with `Status: PASS` | T9 |
| T11 | docs | ARC | records | `docs/modules/qc/handover-to-fg/README.md` (status removed), `docs/modules/purchase/receipt-flow/`, `docs/modules/qc/{arrival-document,count-decision-ux,arrival-sj-document}/`, `docs/modules/warehouse/{transfer,stock-opname}/`, `docs/modules/act-as/`, `docs/modules/forecast/paired-fg-stock/` (handover text), `docs/prd/README.md`, delete `apps/api/docs/application/qc/handover/`, edit `apps/api/docs/application/**` and `apps/api/docs/DATABASE.md` where they describe the handover, `.agents/skills/**` references that use the handover as an example, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (remove the handover requests) | `module-documentation` | – | AC7: `grep -rli handover apps packages` (migrations and `apps/api/prisma/schema.prisma` excluded) lists only the allowed paths recorded in N2; `bun run --cwd apps/api postman:validate`; `bun scripts/check-workflow.ts` if the skills changed | T8, T10 |
| T12 | qa | QA | black box, white box, sign-off | `docs/qa/2026-12-14-remove-qc-handover.md` | `frontend-testing`, `backend-testing`, `backend-code-review`, `frontend-code-review` | – | One BB case per AC (AC1 to AC9) and one WB row per BR; live check of the menu, `/qc/handover`, and a Kertas Tester `Terima Fisik`; CODE branch review `APPROVED`; `self-review QA`; sign-off | T11 |

Notes:
- N1: Order. T5 first (green move), then T4 (the contract lock breaks the callers on purpose), then T6 and T9 repair them, then T7. T6 and T9 can run in either order after T4.
- N2: AC7 allowed paths after the change (checked 2026-12-14, `grep -rliE "handover|penyerahan" apps packages scripts`, migrations excluded): the dormant Prisma schema `apps/api/prisma/schema.prisma`; the mixed shared enums in `packages/shared/src/enums.ts` (`QCAttachmentOwnerType`, the audit event enum) and their tests; the audit event labels in `apps/web/src/features/qc/components/qc-labels.ts` (the label record must cover every enum member); the Prisma-typed owner of `AttachmentRow` and the `handed_over_qty` guard comment in `qc/internal/qc.shared.ts`; the three frozen compat copies of `packages/shared/src/purchase/po/` (one comment line each, round 1 F1/F3); comments that cite the doc name `handover-to-fg`; fixtures that clean the dormant tables (`test/setup.ts`, `test/qc/qc.fixture.ts`) and the migration tests that prove the dormant schema (`test/migration/qc-incoming`, `qc-destination-kind`, `purchase-receipt-flow`, `remove-handover-role-permissions`); the removal tests themselves (`qc.handover-removed.test.ts`, the AC5, AC6, BR5 tests). Every other hit is a defect.
- N3: Where a hit is a comment that now lies, change the comment; do not keep dead code (AGENTS.md Coding guidelines 6).
- N4: `apps/api/prisma/seed*` and `apps/api/scripts/` have no handover reference today; T6 greps them again.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `ARC` holder, this session | `refactor/remove-qc-handover` | `packages/shared/src/`; the two deltas in `docs/modules/` | `apps/` |
| be | `BE` holder, this session | same | `apps/api/src/`, `apps/api/prisma/migrations/` (T7 only), `apps/api/src/test/` | `apps/web/`, `packages/shared/`, `apps/api/prisma/schema.prisma` |
| fe | `FE` holder, this session | same | `apps/web/src/` | `apps/api/`, `packages/shared/` |
| docs | `ARC` holder | same | `docs/modules/`, `docs/prd/README.md`, Postman, `apps/api/docs/`, `.agents/skills/` references, the plan ledger | `apps/*/src/`, `packages/` |
| qa | `QA` holder | same | `docs/qa/2026-12-14-remove-qc-handover.md`, `docs/reviews/`, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (full execution, approved by the user 2026-12-14 in the start bundle)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:sonnet-5.5`
- Doc reviewer: `codex:gpt-6-luna medium` (one combined DESIGN+PLAN review, D6)
- Main executor (contract, or the only track; solo: may also run `be`): `claude:sonnet-5.5` (this session)
- Parallel executors: `be = claude:sonnet-5.5 (this session); fe = claude:sonnet-5.5 (this session)`
- Code reviewer: `codex:gpt-6-luna medium`
- Review cap: `5`
- Finish: `push + draft PR` (changed by the user on 2026-12-14: "Kalau udah lanjut QA dan kalau semuanya pass langsung PUSH PR")
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-14-remove-qc-handover.md` (PASS)
- Contract SHA: `468101512` (T4, shared contract lock)
- Fork SHA (track worktrees start here): `n/a` (inline, one worktree)
- Base commit: `0f476e92f` (origin/main at branch creation)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): one worktree: dev `flamboyan_remove_handover` (Redis 127.0.0.1:6393 index 1), test `flamboyan_remove_handover_test` (Redis 6393 index 2), own Redis started by this session, no API or Vite port until the live QA

## Ledger

Format: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T1 | claude:sonnet-5.5 | – | checklist | 0 | every BR has an AC; AC1 to AC9 include negative cases (AC4, AC6); no screen is added |
| T5 | T5 | claude:sonnet-5.5 | fd03a5309 → (this commit) | `incoming.direct-receive.test.ts` 13 pass (new AC4 test written first, red on the code name), `incoming.fg.test.ts` 5, `tracking.paired-fg.test.ts` 3, API typecheck | 0 | `resolvePairedFgs` now in `qc/internal/fg-pair.shared.ts`; `assertFgDestinationLots` stays in the old file until T6 deletes it. The code `HANDOVER_FG_PAIR_INVALID` became `FG_PAIR_INVALID` (no web consumer; only the deleted handover test used it). Design correction: at `Terima Fisik` an earlier guard refuses a missing pair with a ValidationError (`Gudang FG hanya untuk RM Kertas Tester dengan FG pasangan aktif`); the 409 code is a race-only defense, so the AC4 test asserts the real refusal. no lesson |
| T4 | T4 | claude:sonnet-5.5 | ca8af815f → 468101512 | shared tests red first (6 files), then `bun run --cwd packages/shared gate` 2450 pass, `bun scripts/check-parity.ts --strict` 0 error; `tsc` of api and web fail only in the files listed in /tmp/remove-handover/tsc-api.txt and tsc-web.txt (handover folders, attachment, incoming, sidebar, qc-labels, tests) | 0 | deleted `packages/shared/src/qc/handover/`; removed 9 keys from the registry, levels, and dependencies (qc keys 25 → 16); deleted `QCHandoverStatus` and its schema and DTO; `QCAttachmentOwnerTypeEnumSchema` narrowed to INCOMING and ISSUE while the array `QCAttachmentOwnerType` keeps HANDOVER for parity (D1); removed `handed_over_qty` from the lot and summary schemas; new AC5, AC6, BR5 tests. Order note: the plan said `QCHandoverStatus`'s Prisma twin only prints a skip: confirmed by parity run. no lesson |
| T6 | T6 | claude:sonnet-5.5 | 25c47108c → cd81bc46d | new route tests red first (module import failed), then `bun run --cwd apps/api gate` (conventions, arch, typecheck) 0 fail, 59 API test files one by one all pass (`/tmp/remove-handover/t6.log`), API typecheck 0 error | 0 | deleted `qc/handover/` (API) and its 9 test files; `qc.route.ts` unmounted; attachment owner reduced to INCOMING and ISSUE; warehouse archive and stock-role guards lost the handover reads; `QCAuditOwner`, `QCReplay`, `QCH` number target, and `handed_over_qty` in responses removed. Decision: `hasDownstream` still reads the dormant `handed_over_qty` column so an old handed-over lot keeps its correction block. Tests: removed the handover cases from attachment, warehouse, session-time-zone, direct-qc; act-as and OIDC tests use `qc:incoming:*` as sample keys. no lesson |
| T7 | T7 | claude:sonnet-5.5 | cd81bc46d → 2fc061653 | `remove-handover-role-permissions.migration.test.ts` red first (file missing), then 2 pass; `migrate deploy` on dev and test DB; `qc-incoming`, `qc-destination-kind`, `purchase-receipt-flow` migration tests pass | 0 | data-only `UPDATE roles` with `WITH ORDINALITY` to keep order; idempotent. Deviation from the user's "no migration": data only, no schema change (D2) |
| T9 | T9 | claude:sonnet-5.5 | 2fc061653 → 58bb5ff17 | `bun run --cwd apps/web gate` (4812 logic tests, arch, typecheck), `test:ui` 4191 pass, `bun run --cwd apps/web build` regenerated `routeTree.gen.ts` (0 handover) | 0 | deleted `features/qc/handover/`, the two route files, 10 test files; removed the sidebar entry, the permission scope, the incoming-detail card, the list column and lot rows for `handed_over_qty`. The first gate run failed on a stale `routeTree.gen.ts`: regenerated by the build. no lesson |
| security | T8, T10 | claude:sonnet-5.5 | – | `bun run check:security -- --base 0f476e92f --head HEAD` | 0 | `docs/reviews/2026-12-14-remove-qc-handover-be-security.md` and `-fe-security.md`, Status PASS (BE: 2 low accepted; FE: none) |
| T11 | T11 | claude:sonnet-5.5 | 58bb5ff17 → fb43f5b9d | `bun run --cwd apps/api postman:validate`, `bun scripts/check-workflow.ts` 0 error, AC7 grep | 0 | module docs banners and statuses, legacy API docs (handover folder deleted, notes on 8 others), 14 skill reference examples rewritten, Postman (13 requests and 3 variables removed), PRD, dead helpers `approvalActorInvalid` and `resolveActorName` removed |
| design | T2 | claude:sonnet-5.5 | a7d9305fa → f01780e34 | one combined DESIGN+PLAN review by codex:gpt-6-luna medium: round 1 REVISE (3 findings, no high), round 2 APPROVED | 0 | `docs/reviews/2026-12-14-remove-qc-handover-doc-r1.md`; deviation D6: one combined review on Full |
| self-review ARC | T3 | claude:sonnet-5.5 | – | plan checklist | 0 | every BR and AC maps to a task; contract task first by N1; no endpoint without a consumer (routes removed) |
| self-review BE | T8 | claude:sonnet-5.5 | – | `backend-security-review` checklist | 0 | `docs/reviews/2026-12-14-remove-qc-handover-be-security.md` |
| self-review FE | T10 | claude:sonnet-5.5 | – | `frontend-security-review` checklist | 0 | `docs/reviews/2026-12-14-remove-qc-handover-fe-security.md` |
| review | – | codex:gpt-6-luna medium | 5edaa3deb → 66aca1cb5 | CODE review, two slices (BE; FE and shared) | 0 | both APPROVED in round 1; 2 low findings fixed (`docs/reviews/2026-12-14-remove-qc-handover-code-branch-r1.md`) |
| QA | T12 | claude:sonnet-5.5 + sonnet subagent | 66aca1cb5 → bc788b506 | live QA on `flamboyan_rh_qa` (6 steps, 0 mismatch), DB cross-check | 0 | `docs/qa/2026-12-14-remove-qc-handover.md`, screenshots `.design-board/qa/rh/shots/`; Q1 informational (role editor lowers master warehouse keys) |
| self-review QA | T12 | claude:sonnet-5.5 | – | QA checklist | 0 | every AC has a BB case or a test-only row; every BR has a WB row; every finding has a status |
| verify | – | claude:sonnet-5.5 | 66aca1cb5 | check:bun, shared gate 2450, parity strict 0 error, api gate 0 fail, 59 API test files pass, `test:migration` 617 pass, web gate 4812 + arch, `test:ui` 4191, `check:security` PASS | 0 | final run on the last code commit; later commits are docs only |
