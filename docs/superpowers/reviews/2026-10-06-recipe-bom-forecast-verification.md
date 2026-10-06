# Recipes BOM Forecast — backend closure verification

Date: 2026-10-06. Branch: `feature/recipe-bom-forecast`. Start head: `20cd110a`.
User resumed BE scopes at 12:00 WIB; approved FULL EXECUTION, Inline and existing
checkout remain in force. FE/browser work is excluded from this closure.

## Scope audit

| Plan task | Observed state | Remaining work addressed here |
| --- | --- | --- |
| 1 — context/database | Models and indexes present; old evidence ledger stale | Read-only EXPLAIN, safe DB/Redis resource ownership and backup/restore |
| 2 — shared contract | `711da8f9`, canonical shared schemas consumed by both tracks | Reuse implemented contract; final shared gate |
| 3 — decimal primitives | `79b0bcbf`, meaningful arithmetic/aggregation tests | No missing implementation |
| 4 — Forecast projection | `adfcf647`, canonical mapper/stock allocation, batched reads | No missing implementation |
| 5 — read services | `dc40df17`, paged list + all-FG material detail | No missing implementation |
| 6 — HTTP/RBAC | `70174de0`, explicit guards/validation and route registration | No missing implementation |
| 11 — integration/docs | `bf0bebfe` HTTP schema proof, `20970c67` docs/Postman | Fix stale README schema/routing/errors and transport excerpts |
| 12 — reviews/gates | `d8276e59` security and `9b07faa2` quality reports | Full BE verification and accurate plan tracking |

No production source, shared contract, env, tooling or migration changed during
closure. Three non-blocking quality suggestions remain deferred: period-key
aggregation, duplicate FG identity read and immutable missing-amount object.
Their existing callers/tests satisfy current behavior; no speculative refactor.
The user's explicit BE continuation authorizes proceeding from the existing
quality-review checkpoint without applying optional suggestions.

Historical RED and pre-implementation baseline logs were not retained in the
committed BE evidence. Existing reports state 118 focused BE tests and 40 shared
recipe tests passed. This audit verifies committed artifacts and runs a fresh full
backend suite; it does not invent historical RED results or relabel old outputs
as fresh verification. Unchecked historical evidence items are not missing code.

## Feature context

Spec: `docs/superpowers/specs/2026-10-06-recipe-bom-forecast-design.md`.
Approved scope: FG list → ingredients → RM detail; four history months and exact
Forecast horizon; operational Forecast × quantity × optional size; Safety from
Forecast; duplicate lines preserved, aggregated by FG; RM stock deducted once;
missing versus zero explicit; commercial metadata restricted. Read-only flow:
route validation/permission → controller → services/RepeatableRead → shared DTO.

### Contract: inspected Prisma models

```prisma
model FGRecipe {
  fg_id       String   @id
  description String?
  updated_by  String?
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt

  fg    FinishGood     @relation(fields: [fg_id], references: [id], onDelete: Cascade)
  items FGRecipeItem[]

  @@index([updated_at])
  @@map("fg_recipes")
}

model FGRecipeItem {
  id            Int      @id @default(autoincrement())
  fg_id         String
  rm_id         String
  quantity      Decimal  @db.Decimal(18, 6)
  use_size_calc Boolean  @default(false)
  created_at    DateTime @default(now())
  updated_at    DateTime @updatedAt

  recipe FGRecipe    @relation(fields: [fg_id], references: [fg_id], onDelete: Cascade)
  rm     RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Restrict)

  @@index([fg_id, rm_id])
  @@index([rm_id])
  @@map("fg_recipe_items")
}
```

Related models inspected: Forecast and FGSafetyStock `[fg_id, month, year]` unique
keys, FGStock/RMStock `[entity_id, location_id, period_month]` keys and period
indexes, FGIssuance keys. Existing indexes support this read path; no new model
or migration justified. EXPLAIN on the safe test database used the existing
`rm_stocks_rm_id_location_id_period_month_key` for as-of stock; the small recipe
table chose a sequential scan for the RM usage filter despite its existing index.
This is a planner observation, not large-production performance certification.

Neighbor: existing Recipes, the explicit plan fallback. Schema re-exports shared;
service `list(query)`/`detail(slug)` owns reads/transactions; controllers use
`getValidated` and `sendSuccess`; mutators retain `logActivity`; routes apply
explicit `requirePerm`, validators and default Hono export. Material GET adds no
activity log. Module docs: `apps/api/docs/application/forecast/recipe/README.md`
and `frontend-integration.md`; stale schema/routing/transport excerpts corrected.
`reference-features.md` and `gotchas.md` are absent as recorded in the plan.
Active reminders: shared SSOT, strict Zod, no any, parameterized SQL, thin HTTP
adapters, explicit RBAC, real isolated tests and no unrelated writes.

## Fresh verification and isolation

Exclusive owner: `/root`. No Bun/API test runner active during the process audit.
Validated `.env.test`: PostgreSQL `127.0.0.1/flamboyan_test`, Redis DB `1`;
`assertCurrentTestEnvironment` confirmed `_test` name and distinct dev targets.
No credentials logged. Owner PID `64200` (compatible attempt), test PID `64223`;
exact runtime owner PID is recorded in the attempt log/temporary owner artifact.
Backup: `/private/tmp/bom-be-close-20261006.dump` (custom pg_dump, pg_restore list
validated) and `/private/tmp/bom-be-close-20261006.redis.json` (33 original keys,
serialized payloads and original expiry deadlines). The runner restores both in
finally after dependent processes exit. Restore/release completed successfully; recorded in
`/private/tmp/bom-be-close-20261006.owner.json`.

Bun local `1.3.10`, repository target `1.3.14`. Canonical `bun run test` failed
before test discovery because the local runtime treats `--path-ignore-patterns`
as a path filter. Log: `/private/tmp/bom-be-full-final.log`; DB/Redis restored.
Compatibility invocation: `bun test --serial --timeout 60000` with explicit
non-migration file paths (199 under src/test). The remaining two src/lib crypto
files were tested separately with ARCH_ONLY=1: 15 passes, no DB/Redis accesses.
Combined normal non-migration coverage: 2,662 tests / 201 files, 0 failures.
No source/script/runtime/lockfile workaround committed.

| Check | Result | Evidence |
| --- | --- | --- |
| Workflow | PASS, 0 errors | `/private/tmp/bom-be-workflow.log` |
| Parity | PASS, 0 errors/warnings | `/private/tmp/bom-be-parity.log` |
| Postman validation | PASS, valid 284.2 KB JSON | `bun run postman:validate`, API directory |
| Full BE suite | PASS: 2,647 tests / 199 files, 0 failures, 159.70 s | `/private/tmp/bom-be-full-compatible.log` |
| Crypto tests outside src/test | PASS: 15 tests / 2 files; ARCH_ONLY=1, no DB reset | `/private/tmp/bom-be-crypto-final.log` |
| Shared gate | PASS: conventions/typecheck, 489 tests / 32 files | `/private/tmp/bom-shared-gate-final.log` |
| API gate | PASS: conventions, 21 architecture tests, typecheck; exit 0 | `/private/tmp/bom-api-gate-final.log` |
| API build | PASS, Prisma generate + tsc build, exit 0 | `/private/tmp/bom-api-build-final.log` |
| Security source/evidence | PASS with pending evidence included, 0 findings/errors | `/private/tmp/bom-be-security-working-tree.log` |
| Diff check | PASS | `git diff --check` |

The committed-range security checker initially failed with 0 code findings and
one missing frontend evidence error. The original FE review already existed but
its combined report was not named/formatted as `*-security-evidence.md`. Added
`2026-10-06-recipe-bom-forecast-frontend-security-evidence.md`, sourced from the
approved 11:20 WIB review. The same exported scanner/evidence functions pass with
the pending file included. The CLI compares main to committed HEAD, so its final
canonical invocation follows the documentation commit; no gate bypass/config edit.

README recipe/material schema blocks were compared verbatim to shared source.
Workflow rechecked after edits: 0 errors. Existing BE production/shared source
matches the reviewed `d8276e59` version; no new production review cycle necessary.
Final API build is fresh; previous passing FE client/SSR/Nitro build remains valid
for unchanged FE. Root monorepo build/UI suites were not repeated during BE-only
closure. Plan tracking records implemented tasks and historical evidence limits.
Original lockfile change was committed only because user explicitly requested all
uncommitted changes in `20cd110a`; this overrides the earlier exclusion instruction.

## Boundaries

Browser: skipped by explicit no for this feature. No browser/visual, real-server
FE request-path or business sign-off claimed. HTTP integration is actual Hono
`app.request` → middleware/controller/service/DB → serialized JSON parsed with
shared Zod; its route tests cover restricted/commercial actors, errors, as-of
stock, Forecast parity and incomplete totals. Migration tests N/A: no migration.
Root tooling tests N/A: no tooling/config change. Existing FE logic/UI/build
passes remain separate retained evidence, not rerun during BE closure. K6 skipped:
not requested. No cloud Postman publishing, remote CI, push, merge or deployment.
