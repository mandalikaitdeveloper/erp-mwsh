# Plan: unit conversion

Date: 2026-12-01 · Branch: `feature/uom-conversion` (flow §2.0) · Tier: Full
Modules: [master/unit-conversion](../modules/master/unit-conversion/README.md) (new), [master/unit](../modules/master/unit/README.md), [item](../modules/item/README.md)

## Change brief

- Today a unit is a label only. KT recipe lines hide "sheets per piece" decimals in a KG line (README → Problem and impact).
- New: named, stacked unit conversions with branches in the unit master (`/master/unit`, tab "Konversi"), entered as two numbers per level, computed as exact fractions ([data](../modules/master/unit-conversion/data.md), [flow](../modules/master/unit-conversion/flow.md)).
- FG and RM items select one conversion whose base unit is the item unit; the database holds that rule by a composite FK ([data → Invariants](../modules/master/unit-conversion/data.md#invariants-and-their-constraints)).
- "Cek hitung" in the conversion side panel; unit lines in the item side panels ([ui](../modules/master/unit-conversion/ui.md)).
- The unit delete also counts items and conversions (BR13), which closes a 500 on a used unit.
- Endpoints: [api](../modules/master/unit-conversion/api.md). Rules BR1–BR18, examples AC1–AC19, abuse cases AB1–AB7.
- Non-goals: recipe units, forecast, the anchor group, purchase, item CSV and print (README → Scope). S3b decisions: [item slices TODO → S3b](../modules/item/slices-todo.md#s3b--rm-recommendation-reads-items-migrate).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2026-12-01); SA hand-off note with the self-review (README → Ready) | ARC (Mikael) |
| ARC | Mikael | T4–T6, T21–T22 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row, Postman, agent-doc lines | BE (Mikael), FE (Mikael); after T22: QA (Mikael) |
| BE | Mikael | T7–T13 | `be` tasks in the ledger, affected tests and API type check green, security checklist self-review, track merged into `feature/uom-conversion` | ARC (Mikael) for records |
| FE | Mikael | T14–T20 | `fe` tasks in the ledger, affected tests and web type check green, security checklist self-review, track merged into `feature/uom-conversion` | ARC (Mikael) for records |
| QA | Mikael | T23–T26 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/master/unit-conversion/README.md`, `ui.md` (Screen flow, Elements) | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-01 (commit 1f8b53c35); ui.md ab82d45ae | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from README → Ready (SA hand-off): pass | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off ab82d45ae; #643 closed, #644 commented. SA stopped | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (models `UnitConversion`, `UnitConversionLevel`; `Item.unit_conversion_id` with the composite relation; `Unit` back-relations), `apps/api/prisma/migrations/<ts>_unit_conversions/migration.sql` (plus hand-written: quantity CHECKs, `parent_unit_id <> child_unit_id` CHECK, unique index on `lower(name)`; see N2), `apps/api/src/test/migration/unit-conversion.migration.test.ts`, `apps/api/src/test/setup.ts` (`resetDatabase()` order: items → unit_conversions → units), `packages/shared/src/master/unit-conversion/unit-conversion.schema.ts`, `unit-conversion.schema.test.ts`, `packages/shared/src/item/item.schema.ts` (optional `unit_conversion_id` on the four request schemas, optional `unit_conversion` on `ResponseItemSchema`; N3), `packages/shared/src/item/item.schema.test.ts` | `backend-database`, `backend-module`, `backend-testing` | D01, D07, D11, D13, H01, H06, H07, S10, S12, T13 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → main session writes `migration.sql` with `migrate diff` (L085) → worker reviews the SQL (no unintended `DROP`, L014) and adds the hand-written constraints. From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (the new test asserts each hand-written constraint, L261; fails first). Then `cd packages/shared && bun test src/master/unit-conversion src/item` (fails first: AC3, AC19, AB5, AB6, AB7 schema cases); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint has a consumer, every BR and AC maps to a Verification (L007) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA in Execution Context; next BE (Mikael) and FE (Mikael); boundary question for parallel `be` and `fe`. ARC stops until T13 and T20 | T4, T5 |
| T7 | be | BE | lib | `apps/api/src/lib/unit-ratio.ts` (exact fraction: parse a 6-decimal number, multiply, divide, round half-up to 6 decimals as a string; N1), `apps/api/src/test/lib/unit-ratio.test.ts` | `backend-dev-flow`, `backend-testing` | A08, D07, S12, C01 | `bun run --cwd apps/api test src/test/lib/unit-ratio.test.ts` fails first, then passes (AC4–AC6 values: `0.001437`, `33.333333`, `2197.265625`, `732.421875`, `0.90625`; half-up at the 7th decimal; 19 levels of 1,000,000,000 without overflow); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/master/unit-conversion/unit-conversion.schema.ts` (re-export only), `unit-conversion.service.ts` (list with counts, detail with `units[]`, convert, create, update with version, delete; tree check; N4), `apps/api/src/test/master/unit-conversion/unit-conversion.service.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, A05, D03, D07, D09, D12, D13, D14, E01, S10, T07, T09 | `bun run --cwd apps/api test src/test/master/unit-conversion/unit-conversion.service.test.ts` fails first (AC1–AC7, AC12–AC15, AC19; AB2 parallel create; AB3 parallel delete vs item assign; one list query batch, no N+1); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/master/unit-conversion/unit-conversion.{controller,route}.ts`, `apps/api/src/modules/application/master/master.route.ts` (mount `/unit-conversion`), `scripts/check-security-quality.ts` (`GLOBAL_LOOKUP_READ_ROUTES` gains the route file; N5), `scripts/__tests__/check-security-quality.test.ts`, `apps/api/src/test/master/unit-conversion/unit-conversion.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A03, H02, H03, S01, S02, S10, T02, T03 | `bun run --cwd apps/api test src/test/master/unit-conversion/unit-conversion.routes.test.ts` fails first: 401 on every route; 200 on `GET /` without a key (S01 global lookup read); `GET /:id` 200 with `master:unit:read` or an item write key, 403 without (A6); 403 on convert and writes without their key (AB1); 422 on a computed field in the body (AB7); activity log on POST, PUT, DELETE with old and new values (BR9); `bun test scripts/__tests__/check-security-quality.test.ts`; `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build` | T8 |
| T10 | be | BE | service, endpoint | `apps/api/src/modules/application/item/shared/item.shared.ts` (BR7, BR14 on create and edit; `unit_conversion` in the response; N3), `apps/api/src/modules/application/item/import/import-classify.shared.ts` (BR14 row error; N6), `apps/api/src/test/item/fg/routes.test.ts`, `apps/api/src/test/item/item-unit-conversion.test.ts`, `apps/api/src/test/item/import/import.unit-conversion.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A04, D12, D13, D14, H06, S10, T02, T07 | `bun run --cwd apps/api test src/test/item/item-unit-conversion.test.ts src/test/item/import/import.unit-conversion.test.ts` fails first (AC8–AC11, AC17; omitted id keeps, null clears; a parallel conversion delete makes the item save 422, AB3); `bun run --cwd apps/api test src/test/item/` stays green; `bun run --cwd apps/api typecheck` | T8 |
| T11 | be | BE | service | `apps/api/src/modules/application/master/unit/unit.service.ts` (`remove`, `bulkRemove`: count items, conversion base units, level units; map P2003 to 409), `apps/api/src/test/master/unit/unit.service.test.ts`, `apps/api/src/test/master/unit/unit.routes.test.ts` | `backend-database`, `backend-testing` | D13, D14, E01, T02 | `bun run --cwd apps/api test src/test/master/unit/` fails first (AC16: 409, never 500, for a unit used by an item, a conversion base, or a level); `bun run --cwd apps/api typecheck` | T6 |
| T12 | be | BE | self-review | `docs/reviews/2026-12-01-uom-conversion-be-security.md` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file with the OWASP coverage block; ledger row `self-review BE`. No full gate here | T9, T10, T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/uom-conversion-be` settled; CODE track review (codex:gpt-6-luna medium) `APPROVED`; merged into `feature/uom-conversion`; next ARC (Mikael) for records. BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/master/unit-conversion/unit-conversion.service.ts`, `unit-conversion.queries.ts` (infinite list: `nextListPage`, page size 20, `maxPages` 10; detail; convert), `use.unit-conversion.ts` (`useFormUnitConversion`, `useActionUnitConversion`), `apps/web/src/test/master-unit-conversion/unit-conversion.service.test.ts`, `use.unit-conversion.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FA03, FQ01, FQ07, FT01, FT02 | `bun run --cwd apps/web test:logic src/test/master-unit-conversion` fails first (exact call list per service function, FQ07); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | route, ui | `apps/web/src/app/(application)/master/unit/index.tsx` (`validateSearch`: `tab`, `search`, `panel`, `id`), `apps/web/src/features/master/unit/components/index.tsx` (tabs "Satuan" and "Konversi"; the primary action follows the tab), `apps/web/src/features/master/unit-conversion/components/unit-conversion-list.tsx`, `components/table/columns.tsx`, `apps/web/src/test/master-unit-conversion/unit-conversion-list.test.tsx` | `frontend-design`, `frontend-route`, `frontend-ui`, `frontend-testing` | FD04, FU01, FU08, FU09, FS01 | `bun run --cwd apps/web test:ui src/test/master-unit-conversion/unit-conversion-list.test.tsx` fails first (AC18: infinite next page, search; empty state; Hapus 409 toast AC15); `bun run --cwd apps/web typecheck`; visual: `/master/unit?tab=conversion` | T14 |
| T16 | fe | FE | form, ui | `apps/web/src/features/master/unit-conversion/unit-conversion-form.schema.ts` (`.extend()` of the shared request schema; FF04 converters), `components/unit-conversion-sheet.tsx`, `components/unit-conversion-level-rows.tsx`, `components/unit-conversion-check.tsx`, `components/unit-conversion-delete-dialog.tsx`, `apps/web/src/test/master-unit-conversion/unit-conversion-sheet.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF02, FF03, FF04, FF05, FU02, FU08 | `bun run --cwd apps/web test:ui src/test/master-unit-conversion/unit-conversion-sheet.test.tsx` fails first (AC1 create with branches; AC2, AC3, AC19 field errors; AC13 remove control disabled with its reason; AC4 Cek hitung `0,001437` KG; unsaved-change hint; read-only panel without `master:unit:update`); `bun run --cwd apps/web typecheck`; visual: the side panel | T15 |
| T17 | fe | FE | api-client, form | `apps/web/src/features/item/item-unit-conversion.service.ts`, `item-unit-conversion.queries.ts` (own reads, no cross-feature service import; N7), `apps/web/src/features/item/components/item-unit-conversion-field.tsx`, `apps/web/src/features/item/rm/rm-item-form.schema.ts` (`toRmItemRequest`), `rm/components/rm-item-form-sheet.tsx`, `fg/builder/builder.schema.ts`, `fg/builder/builder.utils.ts` (`toFgBuilderRequest`), `fg/builder/components/fg-builder-step-identitas.tsx`, `fg-builder-step-review.tsx`, `apps/web/src/test/item/item-unit-conversion.test.ts`, `apps/web/src/test/item/item-unit-conversion-field.test.tsx`; existing exact-object request tests (L148): `apps/web/src/test/item/rm/rm-item-form.schema.test.ts` (`toStrictEqual` at 98-110, 129-139), `apps/web/src/test/item/fg/builder/builder.utils.test.ts` (`toEqual` at 40-55, 62-95), and any body assertion in `apps/web/src/test/item/ui/fg-builder.test.tsx`, `item-list.rm.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FA02, FF02, FF05, FT02, FU08 | `bun run --cwd apps/web test:logic src/test/item/item-unit-conversion.test.ts` and `bun run --cwd apps/web test:ui src/test/item/item-unit-conversion-field.test.tsx` fail first (AC8 lines `1 PCS KTP = 0,001437 KG`; AC9 base filter; AC10 FG; AC17 a unit change clears the field; "Tanpa konversi" hint); the converter tests assert `unit_conversion_id` (create: null when empty; edit: the chosen id or null); `bun run --cwd apps/web test:logic src/test/item` and `bun run --cwd apps/web test:ui src/test/item` green; `bun run --cwd apps/web typecheck`; visual: RM form and FG Builder Identitas, Tinjau | T14 |
| T18 | fe | FE | ui | `apps/web/src/features/master/unit/components/index.tsx` (tab Satuan delete: show the server 409 message; owned with T15, same commit order) | `frontend-ui`, `frontend-testing` | FU08 | `bun run --cwd apps/web test:ui src/test/master-unit` (AC16 toast with the server message); `bun run --cwd apps/web typecheck` | T15 |
| T19 | fe | FE | self-review | `docs/reviews/2026-12-01-uom-conversion-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity` (warnings only before the be merge); each `ui.md` `Elements` row and permission matrix line checked against the component (L230); security evidence file; ledger row `self-review FE` | T16, T17, T18 |
| T20 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/uom-conversion-fe` settled; CODE track review (claude:sonnet medium) `APPROVED`; merged into `feature/uom-conversion`; next ARC (Mikael). FE stops | T19 |
| T21 | docs | ARC | docs | `docs/modules/master/unit-conversion/` (status `implemented`), `docs/modules/master/unit/README.md` (BR for the delete check), `docs/prd/README.md` (row `qa`, `Next: QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (six endpoints), `AGENTS.md` (global lookup list adds unit conversion), `.agents/skills/backend-dev-flow/references/rules.md` (S01 list, if it names the lookups), `.agents/skills/feature-design/SKILL.md` step 1 (L388 line), `docs/lessons/L388-prisma-composite-fk-probe.md` (guard), `.agents/skills/feature-plan/SKILL.md` → Ownership rules (the L148 line also names request converters: PLAN r1 F1) | `module-documentation`, `lessons-learned` | – | Links resolve; `bun run --cwd apps/api postman:validate`; `bun run check:workflow` (AGENTS.md budget); `bun .agents/skills/lessons-learned/scripts/lessons.ts check`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T13, T20 |
| T22 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: records commit, next QA (Mikael). ARC stops | T21 |
| T23 | qa | QA | black box | `docs/qa/2026-12-01-uom-conversion.md` → Black box | `frontend-testing`, `backend-testing` | – | `docs/qa/README.md` → Black box: one case per AC1–AC19 with negative, boundary, and permission cases; every row PASS | T22 |
| T24 | qa | QA | white box | `docs/qa/2026-12-01-uom-conversion.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR18 with `path:line` and its test; security evidence files PASS; CODE branch review (agy gemini-4-neon-high) `APPROVED` | T22 |
| T25 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T23, T24 |
| T26 | qa | QA | hand-off | `docs/qa/2026-12-01-uom-conversion.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T25 |

T4 is the contract lock: one task and one commit (L111). It is additive for `apps/api`: new
tables, one nullable column, optional request and response fields (L212).

Notes:
- N1: `apps/api/src/lib/unit-ratio.ts` holds `bigint` numerator and denominator. It never calls `Number` arithmetic on a value (D07). `src/lib/` imports no module (A08). S3b reuses it.
- N2: Prisma declares the composite relation `Item.unit_conversion (unit_conversion_id, unit_id) → UnitConversion (id, base_unit_id)` with `onDelete: Restrict, onUpdate: Restrict`, and `@@unique([id, base_unit_id])` (probe: Prisma CLI 7.9.1, `data.md` → Invariants). Hand-written SQL only for what Prisma cannot express: the CHECKs and the `lower(name)` unique index; a `schema.prisma` comment names each (L014, L261).
- N3: `unit_conversion_id` in the item body: create default null; edit omitted keeps the stored value, null clears it, an id sets it (`flow.md` → Select a conversion). The response field `unit_conversion` (`id`, `name`) is optional in the lock; T10 fills it (L212).
- N4: `PUT` replaces the levels as a set inside one transaction after a conditional version update (D12). The tree check runs on the body before the transaction (`flow.md` → Save).
- N5: `GET /` has no `requirePerm` (user Q14). `GET /:id` uses `requireAnyPerm(master:unit:read, item:fg:write, item:rm:write)` (ASSUMPTION A6).
- N6: `bulk.upsert.ts:193` writes `unit_id` with one raw `INSERT … ON CONFLICT DO UPDATE` per chunk. The BR14 check must run in `import-classify.shared.ts` as a row error, before that write; an FK error in the chunk would fail every row.
- N7: the item feature reads the conversion list and detail through its own service file (FA02; no cross-feature `.service.ts` import, AGENTS.md → Frontend rules).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC: Mikael (claude:sonnet worker) | `feature/uom-conversion` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/unit-conversion.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/master/unit-conversion/`, `packages/shared/src/item/item.schema.ts`, `packages/shared/src/item/item.schema.test.ts`. ARC keeps them after the lock | `apps/web/`, `apps/api/src/modules/`, `apps/api/src/lib/` |
| be | BE: Mikael (claude:sonnet worker) | `feature/uom-conversion-be` | `apps/api/src/lib/unit-ratio.ts`, `apps/api/src/modules/application/master/unit-conversion/`, `apps/api/src/modules/application/master/master.route.ts`, `apps/api/src/modules/application/master/unit/unit.service.ts`, `apps/api/src/modules/application/item/shared/item.shared.ts`, `apps/api/src/modules/application/item/import/import-classify.shared.ts`, `apps/api/src/test/lib/unit-ratio.test.ts`, `apps/api/src/test/master/unit-conversion/`, `apps/api/src/test/master/unit/`, `apps/api/src/test/item/`, `scripts/check-security-quality.ts`, `scripts/__tests__/check-security-quality.test.ts`, `docs/reviews/2026-12-01-uom-conversion-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE: Mikael (codex:gpt-6.1-terra worker; bypass flag with limits, see Execution Context) | `feature/uom-conversion-fe` | `apps/web/src/features/master/unit-conversion/`, `apps/web/src/features/master/unit/components/index.tsx`, `apps/web/src/app/(application)/master/unit/index.tsx`, `apps/web/src/features/item/` (files of T17 only), `apps/web/src/test/master-unit-conversion/`, `apps/web/src/test/master-unit/`, `apps/web/src/test/item/` (T17 files only), `apps/web/src/routeTree.gen.ts`, `docs/reviews/2026-12-01-uom-conversion-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC: Mikael (orchestrator session, claude:opus-5-5) | `feature/uom-conversion`, after the tracks merge | the T21 files, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA: Mikael | `feature/uom-conversion`, after the records commit | `docs/qa/2026-12-01-uom-conversion.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

§6.3 files in this plan and their one owner: `schema.prisma`, `migrations/`, `setup.ts`,
`packages/shared/src/master/unit-conversion/`, `packages/shared/src/item/item.schema.ts` (contract);
`apps/api/src/lib/`, `scripts/check-security-quality.ts` (be); `routeTree.gen.ts` (fe);
`AGENTS.md`, `.agents/`, `docs/prd/README.md` (docs). No new permission key, so no
`permission-scopes.ts` change.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-01)
- Transport: `orca`
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: Mikael (`claude:opus-5-5`, orchestrator session) for SA and ARC
- Doc reviewer: `codex:gpt-6-luna`, effort `high` (user kept it over the L083 proposal `gpt-6.1-sol`)
- Main executor (contract): Mikael (`claude:sonnet`, Orca worker)
- Parallel executors: `be = Mikael (claude:sonnet, Orca worker)` (user first chose haiku, changed after the `roster.md` warning); `fe = Mikael (codex:gpt-6.1-terra, Orca worker)`
- fe bypass approval (user, 2026-12-01): `--dangerously-bypass-approvals-and-sandbox` only in the `fe` track worktree, with no `apps/api/.env`, launched with `env -u DATABASE_URL -u REDIS_HOST -u REDIS_PORT -u REDIS_DB` (L092)
- Per-position fields: `SA executor = claude:opus-5-5 (this session); Contract executor = claude:sonnet; be run shape = Orca worker; fe run shape = Orca worker; Code reviewer (branch) = agy gemini-4-neon-high read-only; QA final reviewer = agy gemini-4-hydrogen-high read-only (user, start bundle)`
- Code reviewer: contract and `be` track = `codex:gpt-6-luna` medium; `fe` track = `claude:sonnet` medium; whole branch = `agy gemini-4-neon-high` read-only (`--mode plan --sandbox`, saved diff file, no shell); fallback = `agy gemini-4-hydrogen-high` read-only
- Review cap: 5 per stage (Full)
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-01-uom-conversion.md` (black box AC1–AC19, white box BR1–BR18)
- Contract SHA: `971a65c6e` (T4, 2026-12-01)
- Fork SHA: `971a65c6e` (worktrees `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/feature-UOM-be`, `-fe`)
- Base commit: `07c58d2b2` (plan approval)
- Environment per track (O3, 2026-12-01): contract = this worktree, dev `flamboyan_uom_contract` (Redis 6379 index 0, no tests), test `flamboyan_uom_contract_test` + Redis 6380 index 15; be = `feature/uom-conversion-be`, dev `flamboyan_uom_be` (6379 index 0), test `flamboyan_uom_be_test` + Redis 6380 index 14; fe = `feature/uom-conversion-fe`, Vitest only, no `apps/api/.env`. Every 6379 index holds keys (L105), so the test slots use the no-persistence test Redis 6380 (indexes 14 and 15 empty at assignment; the parallel full run uses 1..N). API and Vite ports: not used by workers
- Start bundle (user, 2026-12-01): docs and plan approved as one set; D1, A5, A6 confirmed. Open data question (140 vs 150 packs) stays for S3b

## GitHub

- Milestone: #57
- Phase issues: SA #643 (closed), ARC #644, BE #645, FE #646, QA #647
- Issues: contract #648, be #649, fe #650, docs #651
- Branch cleanup: `PENDING` (memory: the repo keeps merged branches; ask "hapus branch?" after the merge)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | 1f8b53c35 → ab82d45ae | `feature-design` step 6 part A | pass | README → Ready (SA hand-off note) |
| launch | DESIGN r1 | codex:gpt-6-luna high (orca) | 019ab4370 | `orca orchestration worker-start` ctx_136931e58ade | 0 | `/tmp/uom-conversion/design-r1.spec.md` |
| review-DESIGN | r1 | codex:gpt-6-luna high | 019ab4370 | DESIGN review | REVISE, open h/m 0 after dispositions (F1 rejected, F2–F4 fixed in f4d0b51af) | [r1](../reviews/2026-12-01-uom-conversion-design-r1.md); lesson L388 |
| launch | DESIGN r2 | codex:gpt-6-luna high (orca) | f4d0b51af | `orca orchestration worker-start` ctx_a88067540adf | 0 | `/tmp/uom-conversion/design-r2.spec.md` |
| review-DESIGN | r2 | codex:gpt-6-luna high | f4d0b51af | DESIGN review (delta) | APPROVED, open h/m 0 | [r2](../reviews/2026-12-01-uom-conversion-design-r2.md) |
| self-review ARC | – | claude:opus-5-5 | 27304f343 → plan commit | `feature-plan` checklist | pass | Every task has Owner, skill, rules, Verification; AC1–AC19 map to T4, T7–T11, T15–T18; one owner per path and per §6.3 file; fe depends on T6; roster copied, mode PENDING |
| launch | PLAN r1 | codex:gpt-6-luna high (orca) | c8e6e35b4 | `orca orchestration worker-start` ctx_5a9b2c8224de | 0 | `/tmp/uom-conversion/plan-r1.spec.md` |
| review-PLAN | r1 | codex:gpt-6-luna high | c8e6e35b4 | PLAN review | REVISE, open h/m 0 after F1 fixed | [r1](../reviews/2026-12-01-uom-conversion-plan-r1.md) |
| launch | PLAN r2 | codex:gpt-6-luna high (orca) | eff65264a | `orca orchestration worker-start` ctx_12bf1d249d29 | 0 | `/tmp/uom-conversion/plan-r2.spec.md` |
| review-PLAN | r2 | codex:gpt-6-luna high | eff65264a | PLAN review (delta) | APPROVED, open h/m 0 | [r2](../reviews/2026-12-01-uom-conversion-plan-r2.md) |
| launch | smoke | claude:sonnet (orca, Claude 2.1.326, Orca 1.4.284) | 07c58d2b2 | worker probe ctx_f5a9e11874ec | pass | two commits ec098db8a, 04e1bd2a3; bun, git, pg_isready, redis-cli exit 0 |
| launch | smoke | codex:gpt-6.1-terra (orca, Codex 0.172.0) | 07c58d2b2 | worker probe ctx_ece3e3766d66 | pass | two commits f3e310682, fc4bcbaee; every command exit 0 |
| launch | smoke | agy gemini-4-neon-high (orca antigravity, AGY 1.5.21) | 07c58d2b2 | reviewer probe ctx_cd9272fd9871 | pass | read-only; worktree status clean after |
| cleanup | smoke | claude:opus-5-5 | – | `git worktree remove` + `git branch -D` of the three `chore/uom-probe-*` | 0 | own probe worktrees only |
| launch | T4 phase A | claude:sonnet (orca) | 356f83096 | `worker-start` ctx_3c52e721102e | 0 | schema.prisma only; `prisma validate` 0; incident: the worker ran `git checkout` on its own uncommitted schema.prisma (the phase A spec omitted the template line "Use git apply -R, not git checkout"); result checked by diff, no other file touched; no lesson (author slip, the template already has the rule) |
| task | T4 migration.sql | claude:opus-5-5 | – | `env DATABASE_URL=<contract dev> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` (L085) | 0 | output held 3 unintended `DROP INDEX` (L014); phase B removed them |
| launch | T4 phase B | claude:sonnet (orca) | 356f83096 | `worker-start` ctx_8e1fa93ab036 | 0 | spec `/tmp/uom-conversion/t4-phaseB.spec.md` |
| task | T4 | claude:sonnet (orca) | 356f83096 → 971a65c6e | `bun run test:migration`; `bun test src/master/unit-conversion src/item`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | migration test RED 14 fail → 539 pass; shared RED 5 fail + module missing → 216 pass; shared gate 2511 pass; parity 0 errors; typecheck green (first run OOM 137, L067) |
| verify | T4 | claude:opus-5-5 | 971a65c6e | `shasum -a 256` vs `_prisma_migrations.checksum` on both contract DBs; `bun test src/master/unit-conversion src/item` | 0 | checksum equal on dev and test; no `DROP` in migration.sql; 216 pass; tree clean |
| launch | be-1 (T7, T11) | claude:sonnet (orca) | 971a65c6e | `worker-start` ctx_e6077fd9177d | 0 | `/tmp/uom-conversion/specs/be-1.md` |
| launch | fe-1 (T14) | codex:gpt-6.1-terra (orca) | 971a65c6e | `worker-start` ctx_148550016545 | 0 | `/tmp/uom-conversion/specs/fe-1.md` |
| task | T14 | codex:gpt-6.1-terra (orca) | 971a65c6e → 6eb793062 | `bun run --cwd apps/web test:logic src/test/master-unit-conversion`; `bun run --cwd apps/web typecheck` | 0 | RED missing modules → GREEN 3 tests (exact call list of 6 service calls, keys, maxPages 10, skipToken, invalidation); orchestrator rerun: 2 files pass |
| launch | fe-2 (T15, T18) | codex:gpt-6.1-terra (orca) | 6eb793062 | `worker-start` ctx_cdae5c929b52 | 0 | `/tmp/uom-conversion/specs/fe-2.md` |
