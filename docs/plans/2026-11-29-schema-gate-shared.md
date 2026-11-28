# Plan: R005 and enum parity see `@erp/shared`

Date: 2026-11-29 · Branch: `chore/schema-gate-shared` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-` · Issue: #536 (milestone #46) · Lesson: L348

## Brief

- Goal: the H01 gates do not see `@erp/shared` (L348). BE R005 reads only local declarations,
  but BE schema files only re-export. Shared R005 checks only the `XSchema` ↔ `XDTO` pair. Enum
  parity compares only the arrays of `enums.ts`, so an inline copy of a Prisma enum passes.
- Expected result: each gate fails on a planted violation (unit test and one real plant). The
  existing hits are in a baseline allowlist with a reason. A stale baseline entry also fails, so
  the list can only shrink. `check:conventions` and `check-parity --strict` stay green on staging.
- Non-goals: fix the baselined hits (each one is an `@erp/shared` contract change, a Standard
  trigger). The `zPaginated` migration (#537). Inline enums outside `packages/shared/src`
  (`apps/api/.../purchase-order.mapper.shared.ts:531` is a BE internal object, not a wire schema).

## Design

1. Mechanical derivative (H01, `rules/api.md`): an exported schema whose initializer is only a
   chain of `.partial()`/`.pick()`/`.omit()`/`.required()` on an identifier, or an exported type
   alias that is `Partial<…>` or an intersection with a `Partial<…>` member. A chain that also has
   `.extend()`, `.strict()`, `.refine()`, or another call is a shape difference and passes.
   Baseline (probe 2026-11-29): `forecast/sign-off/sign-off.schema.ts:158`
   `ResponseSignOffSummarySchema`, `outlet/outlet.schema.ts:44` `UpdateOutletDTO`,
   `warehouse/warehouse.schema.ts:93` `UpdateWarehouseDTO`. Not hits: `UpdateWarehouseSchema`
   (`.partial().extend()`), the integration `.pick().strict()` subsets (handoff grep listed them).
2. BE R005 (T2) reads export declarations: an exported local wire-named const
   (`Request|Response|Query|Param…Schema`) fails, a local mechanical derivative fails, and a
   re-export of a wire-named symbol from a module outside `@erp/shared` fails. The named
   exceptions `RequestCreate*`/`RequestUpdate*` (item, buffer, projection) are re-exports from
   shared, so they pass. The old local `RequestCreate|RequestUpdate` branch is folded into the
   wire-name check. Baseline 0 (probe: 133 re-exports from `@erp/shared`, 2 BE-internal job re-exports).
3. Enum parity (T3): scan `packages/shared/src/**/*.ts` (no tests) for `z.enum([...])` literal
   arrays whose value set equals a Prisma enum. Error per copy: `use <ARRAY> from enums.ts`, or
   `Prisma enum <X> has no array in enums.ts` when no paired array exists. Add a name alias map
   `RM_ANCHOR_ROLES → RmAnchorRole`: today neither side pairs, so its values are never compared.
   Baseline: 16 copies in 9 files (`RMWorkOrderStatus` ×11, `RmPlanningGroup`,
   `RMWorkOrderChangeType`, `ItemType`, `STATUS`, `SupplierCurrency`, frozen `PurchaseChargeTreatment`).
   Build result (T3): 18 copies in 13 entries. The multi-line scan also found `GENDER`
   (`inventory/fg/import/import.schema.ts`) and `SupplierSource` (`suppliers/import/import.schema.ts`).
4. The handoff's 30-minute hang on an `enums.ts` import did not reproduce: `check-parity.ts`
   imports it and exits in 0.03 s; a probe with the same import ran in under 1 s.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | be | ARC | tests | `packages/shared/scripts/conventions/r005-schema-dto.ts`, `packages/shared/scripts/conventions/r005-baseline.ts` (new), `packages/shared/scripts/conventions/r005-schema-dto.test.ts` | `backend-testing` | H01, R005, L348 | `bun test packages/shared/scripts/conventions` (planted derivative and `Partial<…>` DTO fail first; stale baseline entry fails), then `bun run --cwd packages/shared gate`; one real plant in a shared schema file makes `check:conventions` exit 1, revert | – |
| T2 | be | BE | tests | `apps/api/scripts/conventions/r005-schema-dto.ts`, `apps/api/src/test/conventions/r005.test.ts` | `backend-testing` | H01, R005, L348 | `bun test apps/api/src/test/conventions/r005.test.ts` (local wire schema, local derivative, wire re-export from a BE path fail first; shared re-exports pass), then `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; one real plant makes `check:conventions` exit 1, revert | – |
| T3 | be | ARC | tests | `scripts/parity/enum-parity.ts`, `scripts/parity/allowlist.ts`, `scripts/check-parity.ts`, `scripts/__tests__/enum-parity.test.ts`, `scripts/__tests__/check-parity.integration.test.ts`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/api.md`, `.agents/skills/backend-code-review/SKILL.md`, `docs/lessons/L348-gate-blind-after-code-move.md` | `backend-testing`, `lessons-learned` | H01, R005, L348 | `bun run test:scripts` (inline copy, missing array, alias pair, stale baseline fail first), then `bun scripts/check-parity.ts --strict` exit 0; one real plant `z.enum(["DRAFT","APPROVED"])` makes it exit 1, revert. Hand-off: last commit to `branch-finish` (ARC, Mikael), stop | T1, T2 |

T3 updates the docs that name the gap: `rules.md` R005 row, `rules/api.md` H01 row
(`conv (R005, BE files only)`), the `backend-code-review` H01 row, and the L348 Guard line.

## Execution Context

- Plan approved: user, 2026-11-29 (Plan stop, flow §5); baseline per issue, fixes go to a follow-up issue in milestone #46
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When an executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- be executor: claude:sonnet-5-5 (Orca worker; this session coordinates)
- Code reviewer: codex:gpt-6-luna medium (user choice for #536, handoff 2026-11-29)
- Review cap: 3
- Finish: stop before push
- Team mode: team (`docs/team.md` at `origin/staging`)
- Positions: SA=n/a; ARC=Mikael; BE=Mikael; FE=n/a; QA=n/a
- GitHub tracking: yes (issue #536, milestone #46)

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5-5 | `f18facba8` → `659b3c975` | `bun test packages/shared/scripts/conventions` (red first: module `r005-baseline.js` missing); same, green; `bun run --cwd packages/shared gate`; real plant `export const PlantSchema = RequestOutletSchema.partial();` in `outlet.schema.ts`, then `git checkout` | 0 / 0 / 1 (plant) | 17 pass 0 fail; gate: conventions 0 error, tsc, 2151 pass 0 fail. Plant: `src/outlet/outlet.schema.ts:84: [R005] Schema 'PlantSchema' hanya turunan mekanis RequestOutletSchema.partial() (H01 Iron Law) …` and the missing-DTO error, `2 error`, exit 1. Baseline: 3 entries, 0 stale |
| build | T2 | claude:sonnet-5-5 | `659b3c975` → `ed13d0f5a` | `NODE_ENV=test ARCH_ONLY=1 bun test src/test/conventions/r005.test.ts` (from `apps/api`; 9 fail first, then green); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; real plant `RequestPlantSchema` local const + `ResponseOtherSchema` re-export from `../other/other.schema.js` in `auth.schema.ts`, then `git checkout` | 0 / 0 / 1 (plant) | 16 pass 0 fail; gate: conventions 0 error, arch 76 pass, tsc 0 (after `bunx prisma generate`: the generated client was stale). Plant: `auth.schema.ts:6 [R005] Skema wire 'RequestPlantSchema' dilarang dideklarasi di file BE …` and `auth.schema.ts:8 [R005] Re-export skema wire 'ResponseOtherSchema' dari '../other/other.schema.js' dilarang …`, `2 error`, exit 1. Baseline 0 |
| build | T3 | claude:sonnet-5-5 | `ed13d0f5a` → `05fe79b0b` | `bun run test:scripts` (red first: `findInlineEnumCopies` missing); same, green; `bun scripts/check-parity.ts --strict`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; real plant `export const PlantStatusSchema = z.enum(["DRAFT", "APPROVED"]);` in `outlet.schema.ts`, then `git checkout` | 0 / 0 / 0 / 1 (plant) | 312 pass 0 fail; parity: `enum-parity: 0 error`, `enum-inline: 0 error`, `module-parity: 0 error`. Plant: `enum-inline: 1 error` / `outlet.schema.ts:84 inline copy of Prisma enum RMWorkOrderStatus: Prisma enum RMWorkOrderStatus has no array in enums.ts`, exit 1. Baseline: 18 copies in 13 entries (plan probe: 16 in 9 files; the multi-line scan adds `GENDER` and `SupplierSource` in the FG and supplier import schemas) |
| verify | T1–T3 | claude:opus-5-5 | `5b1f28976` | `bun .agents/skills/backend-verify/scripts/backend-verify.ts --skip migrate,test,web`; `bun run test:scripts`; `NODE_ENV=test ARCH_ONLY=1 bun test src/test/conventions/r005.test.ts`; `bun run check:workflow` | 0 | bun, prisma, conventions 0 error, arch, typecheck, shared 2151 pass, parity (`enum-inline: 0 error`), security-quality PASS (16 files, 0 security scopes). Skipped: migrate (no schema change), test (no production source change; the changed convention test ran: 16 pass), web (no contract change). test:scripts 312 pass; workflow-check 0 error |
| self-review ARC | T1, T3 | claude:opus-5-5 | `5b1f28976` | diff read of `packages/shared/scripts/`, `scripts/parity/`, `scripts/check-parity.ts`, docs rows; plan checklist | 0 | Scope matches the plan; baselines carry reasons; stale entries fail. Extra edit: `docs/conventions/check-conventions.md` R005 row (stale gap text, worker note). Known low: `enum-parity.ts` `isCommentLine` skips a line that holds `//` before `z.enum` (URL string) |
| self-review BE | T2 | claude:opus-5-5 | `5b1f28976` | diff read of `apps/api/scripts/conventions/r005-schema-dto.ts` and `r005.test.ts`; `backend-security-review` checklist | 0 | No route, SQL, job, or production source change (security-quality 0 scopes). `export *` stays unread by design (no names) |
| fix r1 | A1 | claude:sonnet-5-5 | `ac6eae586` → `e6775531e` | `bun test packages/shared/scripts/conventions` (1 fail first: describe/meta test); `NODE_ENV=test ARCH_ONLY=1 bun test src/test/conventions/r005.test.ts` from `apps/api` (1 fail first); both green; `bun run --cwd packages/shared check:conventions`; `bun run --cwd apps/api check:conventions` | 0 / 0 / 0 / 0 | shared 19 pass 0 fail; api 18 pass 0 fail; both conventions `0 error, 0 warn`. `.describe()` and `.meta()` are skipped in `mechanicalChain`; `.strict()` still passes (user decision) |
| fix r1 | B1, B2 | claude:sonnet-5-5 | `e6775531e` → `6c2a924f7` | `bun test scripts/__tests__/enum-parity.test.ts` (6 fail first: `A//B`, comment/string, `http://` line, template literal, 2 ambiguity tests); `bun run test:scripts`; `bun scripts/check-parity.ts --strict`; `bunx tsc --noEmit -p scripts/tsconfig.json`; `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; real plant `const u = "http://x"; export const PlantStatusSchema = z.enum(["DRAFT", "APPROVED"]);` in `outlet.schema.ts`, then `git checkout` | 0 / 0 / 0 / 0 / 1 (plant) | `test:scripts` 322 pass 0 fail; parity `enum-parity: 0 error`, `enum-inline: 0 error`, `module-parity: 0 error`; tsc 0 output (the check is not in CI); lessons ok. Real tree: 18 copies, same as r0. Plant: `enum-inline: 1 error` / `outlet.schema.ts:85 inline copy of Prisma enum RMWorkOrderStatus …`, exit 1 (the old regex missed this line). L296 owner line widened, no new lesson; baseline reasons point to #550 |
| review r1 | T1–T3 | codex:gpt-6-luna medium | `5e98d0aa9` | `.agents/prompt-review.md` DESIGN, slices A/B/C | – | A REVISE (A1 accepted in part), B REVISE (B1, B2 accepted), C APPROVED; `docs/reviews/2026-11-29-schema-gate-shared-design-r1.md` |
| review r2 | fix r1 | codex:gpt-6-luna medium | `8e0d1a710` | delta review, slices A/B | – | A APPROVED, B APPROVED; `docs/reviews/2026-11-29-schema-gate-shared-design-r2.md` |
| verify | final | claude:opus-5-5 | `83e75190d` | `backend-verify.ts --skip migrate,test,web`; `bun run test:scripts`; BE `r005.test.ts`; `check:workflow`; `lessons.ts check` | 0 | conventions 0 error (api, shared), arch 76 pass, typecheck, shared 2153 pass, parity (`enum-inline: 0 error`), security-quality PASS (19 files, 0 scopes); test:scripts 322 pass; BE R005 18 pass; workflow 0 error; lessons ok. Skips as in the first verify row |
| verify | merge `origin/staging` (`38cb0f1c1`, PR #551) | claude:opus-5-5 | `a21e438a8` | `backend-verify.ts --skip migrate,test,web`; `bun run test:scripts`; BE `r005.test.ts`; `check:workflow`; `lessons.ts check`; `check:bun`; `bunx turbo run typecheck --filter=@erp/web` (CI blocked, L257) | 0 | Clean merge, no file overlap. conventions 0 error (api, shared), arch 76 pass, typecheck, shared 2197 pass, parity (`enum-inline: 0 error`: the new warehouse schemas pass), security-quality PASS; test:scripts 322 pass; BE R005 18 pass; workflow 0 error; lessons ok; web typecheck 2/2 tasks. The merge keeps the r2 approval (`prompt-review.md` rule 4) |

## Record

Fast: verify on `83e75190d` (ledger row `verify final`). Gates: R005 shared fails a mechanical derivative and a `Partial<…>`
type (baseline 3); R005 BE fails a local wire schema, a local derivative, and a wire re-export from outside `@erp/shared`
(baseline 0); `check-parity` `enum-inline` fails an inline Prisma enum copy (AST scan, baseline 18 copies in 13 entries) and a
normalized-name collision. Each gate failed on a real planted violation. Baseline fixes: issue #550.

QA report: n/a — tooling-only chore: no endpoint, screen, or form changes

Lessons: L348 (guard added); L296 owner line widened to any TypeScript source scan (review r1 B1) · new: none — B1 is the L296 rule, and the r1 full-diff stall broke the existing `prompt-review.md` rule 8
