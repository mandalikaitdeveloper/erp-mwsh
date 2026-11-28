# Plan: clear the R005 and inline-enum baselines

Date: 2026-11-29 · Branch: `refactor/schema-baselines` (flow §2.0) · Tier: Standard · Job: refactor
Modules: `-` (contract hygiene across `packages/shared`) · Issue: #550 (milestone #46) · Lesson: L348

## Change brief

#536 made the H01 gates see `@erp/shared`. The existing hits sit in two baseline allowlists:
`packages/shared/scripts/conventions/r005-baseline.ts` (3 mechanical derivatives) and
`scripts/parity/allowlist.ts` → `INLINE_ENUM_BASELINE` (18 inline Prisma enum copies in 13 entries).
This job removes every entry that has a fix. Each removal is in the same commit as its fix, and a
stale entry fails the gate, so the gate proves each removal.

The wire stays the same. Every changed schema accepts and returns the same values as before.
Exported names that `apps/api` and `apps/web` import stay, so neither app changes.

Non-goals: the `zPaginated` migration (#537). Any shape change of a request or response.

Module docs: no delta. No module behavior, endpoint, screen, or data changes (`feature-design`
Standard delta is empty). `docs/modules/forecast/anchor-group/{api,data}.md` name the Prisma enums
only, and they stay correct.

## Discovery

Codebase findings (`docs/conventions/discovery.md` §2), 2026-11-29, `origin/staging` `f77ac85ba`:

| # | Finding | Source |
|---|---|---|
| F1 | `ResponseSignOffSummarySchema` is `ResponseSignOffSchema.omit({...})` and has one consumer: `sign_off` in the approvers response of the same file. No app imports the schema or `ResponseSignOffSummaryDTO`. The API adapters re-export named symbols only, and the list has `ResponseSignOffSchema`, not the summary. | `packages/shared/src/forecast/sign-off/sign-off.schema.ts:158-193`; `apps/api/src/modules/application/forecast/{rm,discontinue}/sign-off/sign-off.schema.ts` (named re-export list); `grep -rn SignOffSummary apps packages` → only the shared file and the two R005 files of F7 |
| F7 | Two test and baseline files pin the R005 baseline content: `r005-schema-dto.test.ts:173-180` expects the three entries by name. `scripts/__tests__/enum-parity.test.ts:191` expects a non-empty `INLINE_ENUM_BASELINE`; the frozen entry keeps it true. | `packages/shared/scripts/conventions/r005-schema-dto.test.ts:173`; `scripts/__tests__/enum-parity.test.ts:191` |
| F2 | `UpdateOutletSchema` already has a shape difference (`.extend({ type: optional })`, no create default). Only its DTO is `Partial<Omit<RequestOutletDTO, …>>`. `RequestOutletDTO` is a manual type because `z.preprocess` leaks `unknown` into `z.input`. Consumers: API controller, service, service test. | `outlet.schema.ts:13-44`; `apps/api/.../outlet/outlet.{controller,service}.ts`, `apps/api/src/test/outlet/outlet.service.test.ts:194` |
| F3 | `UpdateWarehouseSchema` is `.partial().extend(...)` and passes. Only `UpdateWarehouseDTO = Partial<RequestWarehouseDTO> & {…}` is a hit. Consumers: API controller, service; web service and hook. | `warehouse.schema.ts:55,93`; `apps/web/src/features/warehouse/{warehouse.service,use.warehouse}.ts` |
| F4 | `enums.ts` has no array for `RMWorkOrderStatus`, `RmPlanningGroup`, `RMWorkOrderChangeType`. `normalizeName` pairs a PascalCase array with the Prisma enum of the same name. | `packages/shared/src/enums.ts`; `scripts/parity/enum-parity.ts:16` |
| F5 | Arrays already exist for `ITEM_TYPE`, `STATUS`, `SupplierCurrency`, `GENDER`, `SupplierSource`. | `enums.ts:5-13` |
| F6 | `po.schema.discount-enum.frozen.ts:21` copies `PurchaseChargeTreatment` on purpose: a frozen compat contract must keep its own values when the live enum changes. | the file header, `INLINE_ENUM_BASELINE[0]` reason |

Rules (BR) and examples (AC):

| BR | Rule | AC |
|---|---|---|
| BR1 | No exported mechanical derivative in `@erp/shared` (H01 Iron Law). A projection keeps one source: its consumer derives it inline. | AC1: `r005-baseline.ts` holds 0 entries and `bun run --cwd packages/shared gate` exits 0. AC2: a planted `export const XSchema = YSchema.omit({...})` still fails the gate (the gate is not weakened). |
| BR2 | A request DTO that is not a mechanical derivative lists its fields (manual type, same as `RequestOutletDTO`), or uses `z.input`/`z.infer` of its own schema. | AC3: `UpdateOutletDTO` and `UpdateWarehouseDTO` keep their names and accept the same fields; `apps/api` and `apps/web` typecheck without an edit. |
| BR3 | A Prisma enum that a wire schema uses has its array in `enums.ts`; wire schemas use that array, never a literal copy. | AC4: `INLINE_ENUM_BASELINE` holds only the frozen entry and `bun scripts/check-parity.ts --strict` exits 0. AC5: a planted `z.enum(["DRAFT","APPROVED"])` still fails parity. |
| BR4 | A frozen compat copy keeps its own literal values. | AC6: the frozen entry stays, with a reason that says it is permanent (not debt). |
| BR5 | The wire does not change. | AC7: every existing `packages/shared`, `apps/api`, and `apps/web` test passes unchanged; the shared schema tests of outlet, warehouse supply, and sign-off pass. |

Inline copy inventory for T2 (plan review r1 B1). The worker checks each row before and after.

| File:line | Prisma enum | Replace with | Options, order, or export to keep |
|---|---|---|---|
| `purchase/po/candidates/candidates.schema.ts:47,74` | RMWorkOrderStatus | `z.enum(RMWorkOrderStatus)` | none |
| `inventory/stock-condition/stock-condition.schema.ts:134` | ItemType | `z.enum(ITEM_TYPE)` | literal order is `RM, FG`, array is `FG, RM`: membership is the same; only the order inside a Zod error text changes (accepted) |
| `me/me.schema.ts:20` | STATUS | `z.enum(STATUS, { message: 'Status tidak valid' })` | keep the custom message |
| `prodev/recommendation.schema.ts:62` | RMWorkOrderStatus | `z.enum(RMWorkOrderStatus)` | none |
| `forecast/rm/rm-planning.schema.ts:7` | RmPlanningGroup | `z.enum(RmPlanningGroup)` | keep the export `RmPlanningGroupSchema` and its DTO |
| `forecast/rm/work-order.schema.ts:47` | RMWorkOrderChangeType | `z.enum(RMWorkOrderChangeType)` | keep the export `RMWorkOrderChangeTypeSchema` |
| `forecast/rm/work-order.schema.ts:58,62,77` | RMWorkOrderStatus | `z.enum(RMWorkOrderStatus)` | keep `.optional()` / `.nullable()` |
| `forecast/rm/rm-forecast.schema.ts:114,162,268` | RMWorkOrderStatus | `z.enum(RMWorkOrderStatus)` | keep the export `RMWorkOrderStatusSchema` (line 268) and `.nullable()` |
| `forecast/rm/rm-forecast.schema.ts:299` | SupplierCurrency | `z.enum(SupplierCurrency)` | none |
| `forecast/discontinue/discontinue.schema.ts:148` | RMWorkOrderStatus | `z.enum(RMWorkOrderStatus)` | none |
| `inventory/fg/import/import.schema.ts` (multi-line) | GENDER | `z.enum(GENDER)` | keep any message or default on the field |
| `suppliers/import/import.schema.ts` (multi-line) | SupplierSource | `z.enum(SupplierSource)` | keep any message or default on the field |

Not copies (allowed inline, H01): `sortOrder`, `mode`, `source`, `po_status` subsets, and other wire-only lists.

Decisions taken without a stop (user: "kerjakan semuanya sampai bersih", autonomous run approved 2026-11-29):

- N1 (F1): inline `ResponseSignOffSchema.omit({...})` at the `sign_off` field and delete the
  unused `ResponseSignOffSummarySchema` and `ResponseSignOffSummaryDTO` exports. Reason: one source
  for the fields; an explicit copy would drift. A plain `z.object` copy was rejected for that reason.
- N2 (F2, F3): write `UpdateOutletDTO` and `UpdateWarehouseDTO` as explicit field lists, like
  `RequestOutletDTO` and `RequestWarehouseDTO` in the same files. Reason: `z.input` gives `unknown`
  through `z.preprocess`; names stay, so no app changes.
- N3 (F6): keep the frozen entry. Reword its reason and the list header: frozen compat copies are
  permanent exceptions, every other entry is debt.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1 | Discovery above; Ready passed (autonomous approval) | ARC (Mikael), same session |
| ARC | Mikael | T2–T5 | Contract commits with the shared gate and parity green; records | QA (Mikael), same session |
| BE | n/a | – | No `apps/api` change (AC3) | – |
| FE | n/a | – | No `apps/web` change (AC3) | – |
| QA | Mikael | T6–T7 | CODE review `APPROVED`, QA report PASS | User (end stop) |

Boundary questions (`docs/team.md` → Position boundary): one holder holds every position; the
user chose an autonomous run, so this session continues at each boundary and records it here.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | this plan → Discovery | `feature-discovery` | – | BR/AC rows above; Ready recorded in the ledger | – |
| T2 | contract | ARC | shared contract | `packages/shared/src/enums.ts`, the 10 shared files of the inventory above, `scripts/parity/allowlist.ts` | `backend-dev-flow`, `backend-testing` | H01, L348 | Plant first: delete one baseline entry → `bun scripts/check-parity.ts --strict` exits 1 (stale-or-hit proof). Then fix: `bun scripts/check-parity.ts --strict` exit 0; `bun run --cwd packages/shared gate`; `bun test packages/shared/src`; `bun run test:scripts`; plant `z.enum(["DRAFT","APPROVED"])` in one wire schema → parity exits 1, revert (AC5). The report lists each inventory row with its kept option or export | T1 |
| T3 | contract | ARC | shared contract | `packages/shared/src/forecast/sign-off/sign-off.schema.ts`, `packages/shared/src/outlet/outlet.schema.ts`, `packages/shared/src/warehouse/warehouse.schema.ts`, `packages/shared/scripts/conventions/r005-baseline.ts`, `packages/shared/scripts/conventions/r005-schema-dto.test.ts` (F7: the baseline test expects 0 entries) | `backend-dev-flow`, `backend-testing` | H01, R005 | `bun run --cwd packages/shared gate` exit 0 with an empty baseline; `bun test packages/shared/src/outlet packages/shared/src/warehouse packages/shared/src/forecast/sign-off`; plant `export const PlantSchema = ResponseSignOffSchema.omit({ stage: true })` → gate exits 1, revert (AC2); `bun run --cwd apps/api build` then `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (AC3) | T2 |
| T4 | contract | ARC | self-review | – | `backend-security-review` | – | Ledger row `self-review ARC`: diff is wire-neutral (each replaced literal equals its array; each DTO lists the same fields as before) | T3 |
| T5 | docs | ARC | records | `.agents/skills/backend-dev-flow/references/rules/api.md` (H01 baseline sentence), its twins found by grep (L350): `rules.md` R005 row, `docs/conventions/check-conventions.md` R005 row, L348 Guard line; this plan | `module-documentation` | – | H01 text says the R005 baseline is empty and the parity baseline holds only frozen compat copies | T4 |
| T6 | qa | QA | review | `docs/reviews/2026-11-29-schema-baselines-code-r<n>.md`, `docs/qa/2026-11-29-schema-baselines.md` | `backend-code-review` | – | CODE review `APPROVED` (codex gpt-6-luna medium, slices ≤5 files); QA report: BB = gate and test runs per AC, WB = one row per BR with `path:line` | T5 |
| T7 | qa | QA | hand-off | – | none (hand-off) | – | `branch-finish`: verify on the final commit, push, PR → `staging` | T6 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet-5-5 (Orca worker, ARC) | `refactor/schema-baselines` (main checkout) | `packages/shared/src/`, `packages/shared/scripts/conventions/r005-baseline.ts`, `packages/shared/scripts/conventions/r005-schema-dto.test.ts`, `scripts/parity/allowlist.ts` | `apps/`, `scripts/` other than the allowlist, `.agents/` |
| docs, qa | this session (claude:opus-5-5) | same | this plan, `.agents/skills/backend-dev-flow/references/rules/api.md`, `docs/reviews/`, `docs/qa/` | `apps/`, `packages/` |

## Execution Context

- Plan approved: user, 2026-11-29 — autonomous run to PR push ("kerjakan semuanya sampai bersih";
  Ready and start bundle approved up front, AskUserQuestion answer)
- Execution mode: 1 (Full execution)
- Transport: orca (worker-start from this session)
- Orchestrator: this session (claude:opus-5-5)
- Doc author: claude:opus-5-5
- Doc reviewer: codex:gpt-6-luna medium (combined DESIGN+PLAN, slices ≤5 files)
- Main executor (contract): claude:sonnet-5-5 (user choice)
- Parallel executors: `be = none; fe = none` (no `apps/` change). User choice for tracks that
  exist in #537: be = opencode:deepseek high, fe = claude:haiku high
- Per-position fields: `SA executor = claude:opus-5-5; Contract executor = claude:sonnet-5-5; be run shape = n/a; fe run shape = n/a; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 3
- Finish: push + PR → `staging` (autonomous run)
- GitHub tracking: yes (issue #550, milestone #46)
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: `SA=Mikael; ARC=Mikael; BE=n/a; FE=n/a; QA=Mikael`
- QA report: `docs/qa/2026-11-29-schema-baselines.md`
- Contract SHA: `7ef6bc0e7`
- Base commit: `f77ac85ba`
- Environment per track: contract = no database (shared tests and gates only)

## GitHub

- Milestone: #46 `schema-contract-followups`
- Issues: #550
- Branch cleanup: auto-delete off; ask after merge

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | T1 | claude:opus-5-5 | `f77ac85ba` → plan commit | discovery greps above | 0 | Every BR has an AC; AC2 and AC5 are negative cases. Ready: autonomous approval |
| doc review | – | codex:gpt-6-luna medium | `2f8fa81d8` → `c13aea7fb` | plan review r1 (slices A, B), r2 delta | REVISE → APPROVED | `docs/reviews/2026-11-29-schema-baselines-plan-r1.md`, `-r2.md` |
| start bundle | – | user | `c13aea7fb` | autonomous approval 2026-11-29 | – | mode 1, executors per Execution Context |
| build | T2 | claude:sonnet-5-5 (Orca `ctx_f74777aa90ed`) | `98f34fde0` → `f1a365632` | parity plant (entry removed) → exit 1; `check-parity --strict`; shared gate; `bun test packages/shared/src`; `test:scripts`; plant `z.enum(["DRAFT","APPROVED"])` → exit 1, reverted | 0 | 18 copies in 10 files; baseline = frozen entry only; inventory rows reported one by one |
| build | T3 | claude:sonnet-5-5 (Orca `ctx_f74777aa90ed`) | `f1a365632` → `7ef6bc0e7` | shared gate; targeted shared tests (229 pass); plant `.omit` → R005 exit 1, reverted; API build; turbo typecheck api+web (`NODE_OPTIONS=--max-old-space-size=8192`, L067) | 0 | R005 baseline empty; new `sign_off` wire test. Deviation: no new `…DTO` lines in `enums.ts` (the rm schema files already export those names) |
| self-review ARC | T4 | claude:opus-5-5 | `7ef6bc0e7` | `git diff f1a365632..7ef6bc0e7` | – | Wire-neutral: `sign_off` keeps the same `.omit` keys on a non-strict object; both DTOs list the same fields as before. No `apps/` file changed. Security: no route, auth, query, or data path changed (n/a) |
| records | T5 | claude:opus-5-5 | `7ef6bc0e7` → records commit | twin grep `r005-baseline\|INLINE_ENUM_BASELINE\|known hits` (L350) | 0 | H01 text, `rules.md` R005, `check-conventions.md` R005, L348 Guard updated |
| code review | T6 | codex:gpt-6-luna medium | `0664d7dc4` | CODE branch r1, slices A–E (≤5 files each) | APPROVED | `docs/reviews/2026-11-29-schema-baselines-code-branch-r1.md`; slice E restated its verdict (template line copied), no lesson |
| verify | T7 | claude:opus-5-5 | `0664d7dc4` (+ records only) | `check:bun`; `apps/api gate` (`NODE_OPTIONS=--max-old-space-size=8192`); `packages/shared gate`; `apps/api test`; `check-parity --strict`; `check:security`; `check:arch` without env files (L065); `check-protected-branch`, `check:positions`, `check-commit-msg`, `check:plan-gate`, `check:golden`, `lessons check` | 0 | API 8899 pass / 0 fail; shared 2198 pass; arch 76 pass; parity 0 error; `security-quality: PASS (25 changed files, 0 security scope(s))`. `test:migration` n/a (no migration). Web gate: typecheck in T3; no `apps/web` file changed |
| self-review QA | T6 | claude:opus-5-5 | `96568a412` | QA report | PASS | `docs/qa/2026-11-29-schema-baselines.md`: BB1–BB9, WB1–WB8, no finding |
| hand-off | T7 | claude:opus-5-5 | finish commit | push + PR → `staging` | – | Positions SA → ARC → QA in one session (autonomous run, boundary recorded). Lessons: no new lesson (close-out: the two incidents of the run have existing guards, review records) |
