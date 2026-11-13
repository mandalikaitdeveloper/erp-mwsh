# Post-merge verification

Verified merge: c5f9d76d, origin/main 7ccefd1e.
CODE merge review: APPROVED, zero findings.
Backend-verify --skip web: exit 0. API 5377 pass, shared 1306 pass, 0 fail.
Migration suite: 250 pass, 3 existing skip, 0 fail.
Bun, Prisma, migration status, conventions, architecture, typecheck, parity, security passed.
Lessons check: 152 lessons, 12 active, 139 folded, 1 retired.
Web verification skipped because this branch changes no frontend or wire contract; incoming main changes retain their own review evidence.
Only conflict: lesson ID collision. Main keeps L152; this branch now uses L153.
Historical review references were renumbered as required by L118; their conclusions and other wording remain unchanged.

# Final approval and verification status

CODE review round 4 approved e911303571c7c0137c6e7130dd1c376a28b0a7d7 with zero findings.
Earlier statements that independent review or cap authorization were pending are superseded by rounds 3 and 4.
The user authorized review until approval.

Verification remains valid: API 5375 pass; shared 1303 pass; migration 250 pass, 3 existing skip, 0 fail.
Final source typecheck, conventions, parity, security, migration status, and lessons checks passed in this session.
One existing R007 convention warning remains outside this change.
Later changes were documentation only and received independent review.
No frontend or shared wire contract change; web verification is not applicable.
No dependencies changed; audit is not applicable. No push or production deployment occurred.

# Latest verification after low-finding remediation

The historical transcript was whitespace-normalized in 962d4ea8: control characters became line breaks, and trailing spaces were removed.

Final follow-up source commit: 650dfec728695824f76358859e07626fddad7d2a.
Final typecheck, conventions, security, and lessons check passed.
Conventions retain one existing R007 warning. Security reports 60 changed files and zero scanned production-source scopes.

The earlier transcript below is historical. Its migration results are superseded by the following runs.

- Full backend-verify --skip web after commit 30abf76e source: exit 0.
- API: 5375 pass, 0 fail. Shared: 1303 pass, 0 fail.
- Final currency migration tests: 18 pass, 0 fail.
- Final migration suite: 250 pass, 3 existing skip, 0 fail.
- The last API edits change property formatting only; API behavior evidence is unchanged.
- No frontend or shared wire contract changed. Web verification is not applicable.
- Final follow-up source has no independent review yet; Standard review cap 2 is exhausted.

# Backend verification — supplier currency guard

Verified code commit: b7d0778c98c3e16d88987368622c7c2c4774c77d
Command: bun .agents/skills/backend-verify/scripts/backend-verify.ts --skip test,web
Exit: 0

Full API evidence is reused: 5375 pass, 0 fail, 399 files, 200.62 seconds.
Migration evidence is reused: 246 pass, 3 pre-existing skip, 0 fail, 35 files.
Focused currency evidence: 14 pass, 0 fail.
Code and migration inputs are unchanged since those runs.
Web verification is not applicable: no frontend or shared wire contract change.
Dependencies are unchanged; bun audit is not applicable.
Branch prefix and nine commit subjects passed their checks.
Lessons check: 150 lessons, 10 active, 139 folded, 1 retired; pass.

## Fresh gate output

```text

$ bun scripts/check-bun-version.ts
Bun 1.3.14: sesuai packageManager

$ (cd apps/api) bunx prisma validate
Loaded Prisma config from prisma.config.ts.

Prisma schema loaded from prisma/schema.prisma.
The schema at prisma/schema.prisma is valid 🚀

$ (cd apps/api) bunx prisma generate
Loaded Prisma config from prisma.config.ts.

Prisma schema loaded from prisma/schema.prisma.

✔ Generated Prisma Client (v7.9.1) to ./../../node_modules/.bun/@prisma+client@7.9.1+a780a2b2891b801b/node_modules/@prisma/client in 337ms

Start by importing your Prisma Client (See: https://pris.ly/d/importing-client)



$ (cd apps/api) bunx prisma migrate status   # development database flamboyan_supplier_currency_guard
Loaded Prisma config from prisma.config.ts.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "flamboyan_supplier_currency_guard", schema "public" at "localhost:5432"

126 migrations found in prisma/migrations

Database schema is up to date!

$ (cd apps/api) bunx prisma migrate status   # test database flamboyan_supplier_currency_guard_test
Loaded Prisma config from prisma.config.ts.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "flamboyan_supplier_currency_guard_test", schema "public" at "localhost:5432"

126 migrations found in prisma/migrations

Database schema is up to date!

$ (cd apps/api) bun run check:conventions
$ bun scripts/check-conventions.ts
src/modules/application/forecast/settings/settings.service.ts:171: [R007] 'upsert' tanpa try/catch — petakan P2025/P2002 via prisma-errors.ts (warn)

0 error, 1 warn

$ (cd apps/api) bun run check:arch
$ NODE_ENV=test ARCH_ONLY=1 bun test --timeout 60000 src/test/arch/
bun test v1.3.14 (0d9b296a)

src/test/arch/purchase-po-contract-boundary.test.ts:
(pass) purchase PO backend memakai canonical shared schema tanpa category barrels [0.41ms]
(pass) PO Draft consumer memakai z.output inline dan tidak mengekspor derivative type [0.75ms]
(pass) retired PO Open endpoint implementations are absent [0.05ms]
(pass) candidate service exposes only category-authorized entry points [0.35ms]

src/test/arch/naming.arch.test.ts:
(pass) N1: files in src/modules/** use an approved suffix [6683.94ms]
(pass) N2: canonical layer files reside only under src/modules/** [134.40ms]
(pass) N2b: no repository layer (no *.repository.ts, no repositories/ dir) [11.30ms]

src/test/arch/dependencies.arch.test.ts:
(pass) B1: src/lib/** must not depend on src/modules/** [69.02ms]
(pass) C1: src/modules/** has no import cycles [49.44ms]
(pass) C2: src/lib/** has no import cycles [47.16ms]

src/test/arch/queue.arch.test.ts:
(pass) Q1: *.queue.ts must not import ioredis directly (use bullConnection from config/queue.ts) [4.65ms]
(pass) Q2: *.queue.ts must use bullConnection from src/config/queue.ts [4.36ms]
(pass) Q3: src/worker.ts must not import ioredis directly [0.25ms]
(pass) Q4: *.processor.ts must not import ioredis directly [5.03ms]

src/test/arch/layers.arch.test.ts:
(pass) L1: *.schema.ts must not depend on service/controller/route [219.45ms]
(pass) L2: *.service.ts must not depend on controller/route [146.87ms]
(pass) L3: *.controller.ts must not depend on route [73.11ms]
(pass) D1: controller/route/schema must not import config/prisma.ts [216.96ms]
(pass) D1 forecast: internal modules do not import the Prisma singleton [11.82ms]

src/test/arch/receipt-legacy-writer.arch.test.ts:
(pass) SEC-QC-03: src/modules/** has no legacy receipt writer [18.23ms]
(pass) SEC-QC-03: the receipt service exports no direct receipt writer [891.78ms]

src/test/arch/forecast-settings-contract-boundary.test.ts:
(pass) Forecast bootstrap confirm route validates with the canonical shared contract [0.15ms]

src/test/arch/slices.arch.test.ts:
(pass) S1: services do not import across top-level features [13.45ms]

 23 pass
 0 fail
 51 expect() calls
Ran 23 tests across 8 files. [8.90s]

$ (cd apps/api) bun run typecheck:heap
$ NODE_OPTIONS=--max-old-space-size=8192 tsc --noEmit

$ (cd packages/shared) bun run gate
$ bun run check:conventions && tsc --noEmit && bun test
$ bun scripts/check-conventions.ts

0 error, 0 warn
bun test v1.3.14 (0d9b296a)

src/index.test.ts:
(pass) idParamSchema accepts a valid uuid [1.36ms]
(pass) idParamSchema rejects a non-uuid [0.05ms]
(pass) paginationQuerySchema applies defaults [0.19ms]

scripts/conventions/r005-schema-dto.test.ts:
(pass) R005 flags any shared schema without its DTO pair [6.44ms]
(pass) R005 accepts a Purchase schema with its DTO pair [0.70ms]

src/forecast/forecast.schema.test.ts:
(pass) Forecast report column query > preserves ordered report columns [0.70ms]
(pass) Forecast report column query > rejects invalid selection  [0.05ms]
(pass) Forecast report column query > rejects invalid selection actions [0.02ms]
(pass) Forecast report column query > rejects invalid selection select [0.01ms]
(pass) Forecast report column query > rejects invalid selection fg_code,fg_code [0.01ms]
(pass) Forecast report column query > rejects invalid selection fg_code,unknown
(pass) Forecast report column query > rejects invalid selection fg_code,
(pass) Forecast report column query > rejects invalid selection xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx [0.04ms]
(pass) Forecast response percentage parameters > preserves numeric EDAR %s and nullable Acuan %s [0.19ms]
(pass) Forecast response percentage parameters > preserves numeric EDAR %s and nullable Acuan %s
(pass) Forecast response percentage parameters > preserves numeric EDAR %s and nullable Acuan %s
(pass) Forecast response percentage parameters > requires both fields, with null allowed only for Acuan [0.02ms]
(pass) Forecast response percentage parameters > rejects invalid percentage 25 [0.01ms]
(pass) Forecast response percentage parameters > rejects invalid percentage %s [0.02ms]
(pass) Forecast response percentage parameters > rejects invalid percentage %s [0.02ms]
(pass) Forecast response percentage parameters > rejects invalid percentage %s [0.01ms]
(pass) Forecast response percentage parameters > rejects invalid percentage %s
(pass) Forecast response percentage parameters > rejects invalid percentage %s
(pass) Forecast response stock allocation fields > preserves gross, surplus and covered-until [1.47ms]
(pass) Forecast response stock allocation fields > requires the new fields; gross and covered-until may be null [0.15ms]
(pass) Forecast response stock allocation fields > rejects non-finite values 1 [0.05ms]
(pass) Forecast response stock allocation fields > rejects non-finite values %s [0.04ms]
(pass) Forecast response stock allocation fields > rejects non-finite values %s [0.03ms]
(pass) Forecast response stock allocation fields > rejects non-finite values %s [0.03ms]
(pass) Forecast response stock allocation fields > rejects negative surplus and out-of-range covered month [0.08ms]
(pass) RequestForecastSchema — base contract > accepts base fields [0.31ms]
(pass) RequestForecastSchema — base contract > does not materialize defaults when omitted [0.02ms]
(pass) RequestForecastSchema — base contract > rejects invalid model_used [0.24ms]
(pass) RequestForecastSchema — base contract > rejects PERCENTAGE as a run model (it is a result marker, not runnable) [0.05ms]
(pass) RequestForecastSchema — base contract > rejects numeric strings in JSON request fields while query numbers stay convertible [0.19ms]
(pass) RequestForecastSchema — ETS/THETA > accepts model_used MA3 [0.01ms]
(pass) RequestForecastSchema — ETS/THETA > accepts model_used ETS [0.01ms]
(pass) RequestForecastSchema — ETS/THETA > accepts model_used THETA
(pass) RequestForecastSchema — ratio bounds > rejects additional_ratio below -100 [0.04ms]
(pass) RequestForecastSchema — ratio bounds > rejects additional_ratio above 999.99 [0.03ms]
(pass) RequestForecastSchema — ratio bounds > accepts additional_ratio boundary values [0.02ms]
(pass) RequestForecastSchema — decimal quantity bounds > rejects values that cannot be represented safely as Decimal(18,2) [0.05ms]
(pass) RequestForecastSchema — add_ss_ratio bounds > rejects add_ss_ratio below -100 [0.02ms]
(pass) RequestForecastSchema — add_ss_ratio bounds > rejects add_ss_ratio above 999.99 [0.02ms]
(pass) RequestForecastSchema — add_ss_ratio bounds > accepts add_ss_ratio boundary values [0.02ms]
(pass) RequestForecastSchema — safety percentage > accepts safety_percentage within the persisted decimal bounds [0.01ms]
(pass) RequestForecastSchema — safety percentage > rejects negative, excessive, and string safety percentages [0.02ms]
(pass) QueryForecastSchema — search normalization > parses the optional is_others boolean query filter strictly [0.04ms]
(pass) QueryForecastSchema — search normalization > trims search and normalizes whitespace-only values to undefined [0.03ms]
(pass) QueryForecastSchema — search normalization > rejects search longer than 100 characters [0.04ms]
(pass) ResponseForecastSchema — nested contracts > requires and preserves FG category, size, and UOM metadata [0.12ms]
(pass) ResponseForecastSchema — nested contracts > requires nullable forecast group membership [0.23ms]
(pass) ResponseForecastSchema — nested contracts > sales_history accepts 1-13 entries, rejects 0 or 14 [0.14ms]
(pass) ResponseForecastSchema — nested contracts > monthly_data.model_used accepts canonical values including AUTO and rejects invalid [0.12ms]
(pass) ResponseForecastSchema — nested contracts > monthly_data.model_used accepts the PERCENTAGE result marker [0.04ms]
(pass) Response mutation/run/count/reset contracts > ResponseForecastMutationSchema validates message [0.11ms]
(pass) Response mutation/run/count/reset contracts > ResponseForecastCountSchema validates count [0.08ms]
(pass) Response mutation/run/count/reset contracts > ResponseForecastResetSchema validates counts + skipped_count [0.11ms]
(pass) Response mutation/run/count/reset contracts > ResponseForecastRunSchema requires all fields [0.19ms]
(pass) Response mutation/run/count/reset contracts > ResponseForecastRunSchema keeps skipped_details additive and typed [0.11ms]
(pass) Forecast async run contracts > validates enqueue response [0.11ms]
(pass) Forecast async run contracts > validates queued, active, completed, and failed status responses [0.59ms]
(pass) Forecast async run contracts > requires a result for completed jobs and an error for failed jobs [0.04ms]
(pass) Forecast async run contracts > rejects unsupported public job states [0.04ms]
(pass) RequestForecastSchema — route derivative (bulk reset) > accepts a valid fg_slugs array with month/year [0.14ms]
(pass) RequestForecastSchema — route derivative (bulk reset) > rejects an empty fg_slugs array [0.04ms]
(pass) RequestForecastSchema — route derivative (bulk reset) > rejects more than 500 fg_slugs [0.09ms]
(pass) RequestForecastSchema — route derivative (bulk reset) > rejects a non-uuid entry [0.02ms]
(pass) RequestForecastSchema — route derivative (bulk reset) > rejects month out of range [0.02ms]
(pass) RequestForecastSchema — route derivative (manual) > accepts valid final_forecast only [0.16ms]
(pass) RequestForecastSchema — route derivative (manual) > accepts valid additional_ratio only [0.01ms]
(pass) RequestForecastSchema — route derivative (manual) > rejects empty payload [0.02ms]
(pass) RequestForecastSchema — route derivative (manual) > rejects both fields [0.03ms]
(pass) RequestForecastSchema — route derivative (manual) > enforces additional_ratio inclusive bounds [0.03ms]
(pass) RequestForecastSchema — route derivative (safety) > accepts valid add_ss_ratio [0.13ms]
(pass) RequestForecastSchema — route derivative (safety) > enforces add_ss_ratio inclusive bounds [0.03ms]
(pass) R005 export-pair audit > every exported XSchema has a matching exported XDTO [0.26ms]
(pass) forecast list query accepts product filters and rejects malformed ones [0.08ms]

src/forecast/forecast-period.test.ts:
(pass) full Forecast period range > accepts %s/%s + %s [0.03ms]
(pass) full Forecast period range > accepts %s/%s + %s
(pass) full Forecast period range > accepts %s/%s + %s
(pass) full Forecast period range > accepts %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s
(pass) full Forecast period range > rejects %s/%s + %s

src/forecast/table-report.schema.test.ts:
(pass) FG table report > validates typed selected and ALL contracts [1.30ms]
(pass) FG table report > rejects empty/duplicate/wrong IDs, invalid columns and legacy query fields [0.25ms]
(pass) FG table report > rejects inconsistent totals, extra row cells, nonfinite values and unknown response columns [0.17ms]
(pass) Others table report > validates typed selected and ALL contracts [0.13ms]
(pass) Others table report > rejects empty/duplicate/wrong IDs, invalid columns and legacy query fields [0.11ms]
(pass) Others table report > rejects inconsistent totals, extra row cells, nonfinite values and unknown response columns [0.07ms]
(pass) RM table report > validates typed selected and ALL contracts [0.84ms]
(pass) RM table report > rejects empty/duplicate/wrong IDs, invalid columns and legacy query fields [0.11ms]
(pass) RM table report > rejects inconsistent totals, extra row cells, nonfinite values and unknown response columns [0.07ms]
(pass) Recipe table report > validates typed selected and ALL contracts [0.48ms]
(pass) Recipe table report > rejects empty/duplicate/wrong IDs, invalid columns and legacy query fields [0.10ms]
(pass) Recipe table report > rejects inconsistent totals, extra row cells, nonfinite values and unknown response columns [0.04ms]
(pass) RM report query carries the Status WO filter and rejects unknown values [0.05ms]
(pass) forecast JSON period/boolean fields are strict and reject horizons beyond 2100 [0.15ms]
(pass) forecast dynamic columns preserve order and must reference declared periods [0.12ms]
(pass) recipe JSON periods normalize to four and reject invalid calendar ranges [0.09ms]
(pass) history at the earliest forecast anchor retains the preceding calendar year [0.14ms]
(pass) validates RM presentation metadata and aligns it with report rows [0.52ms]

src/forecast/forecast-report.test.ts:
(pass) export query accepts explicit modes and keeps omission backward compatible [0.05ms]
(pass) Pure uses gross including adjustments, omits production and leaves display untouched [1.22ms]
(pass) Pure preserves zero gross, falls back only for missing gross, and matches sparse periods [0.08ms]
(pass) legacy Percentage rows do not export current master percentages as historical values [0.03ms]
(pass) snapshot availability is optional and accepts only booleans [0.21ms]
(pass) whole-period finalization metadata validates booleans and preserves old list responses [0.29ms]
(pass) outlet and warehouse safety stock validate whole units and stay apart from FC Safety in reports [0.18ms]
(pass) CSV target writes FC Safety as a plain number and labels FG size in ml with its type [0.08ms]
(pass) PURE Total Demand adds only the FC Safety that the response counts outside Total Fc [0.03ms]

src/rbac/permission-levels.test.ts:
(pass) permission levels > every registry key appears exactly once, and no unknown key appears [0.16ms]
(pass) permission levels > each level equals the default by the last segment unless an override with a reason says otherwise [0.16ms]
(pass) permission levels > the default maps read keys to view, daily writes to manage, and the rest to full [0.02ms]
(pass) permission levels > prodev:read is view, prodev:manage is manage by an override, prodev:finish is full [0.01ms]

src/rbac/permission-dependencies.test.ts:
(pass) permission dependencies > covers every registry key and names only registry keys [1.41ms]
(pass) permission dependencies > has no cycle and no self dependency [0.14ms]
(pass) permission dependencies > a non-read key needs the read key of its own scope [0.03ms]
(pass) permission dependencies > a scope without a view key adds no read prerequisite [0.01ms]
(pass) permission dependencies > each PO write key needs its draft bundle [0.04ms]
(pass) permission dependencies > prodev:manage and prodev:finish need prodev:read; prodev:read needs nothing [0.07ms]
(pass) permission dependencies > dependents are the reverse of prerequisites [0.13ms]

src/rbac/permissions.test.ts:
(pass) wo-single-approval: amend and publish keys per category; order no longer covers amend (BR7, BR16) [0.17ms]
(pass) getAllPermissions returns every catalog entry with key/description/module [0.06ms]
(pass) PERMISSIONS exposes flat string leaves matching the catalog keys [0.04ms]
(pass) registry has only category-scoped PO lifecycle permissions [0.17ms]
(pass) PERMISSIONS exposes every forecast permission leaf [0.02ms]
(pass) forecast permission keys are registered [0.09ms]
(pass) outlet upload permission keys are registered [0.05ms]
(pass) isValidPermissionKey accepts real keys and rejects unknown ones [0.05ms]
(pass) getAllPermissionKeys returns every catalog key with no duplicates [0.11ms]
(pass) PERMISSIONS exposes every forecastRm permission leaf [0.01ms]
(pass) forecastRm permission keys are registered [0.06ms]
(pass) PERMISSIONS exposes rmForecastRead/Write on inventory
(pass) registers the Forecast FG horizon permission with its read dependency [0.02ms]
(pass) registers Forecast Settings field permissions [0.02ms]
(pass) forecastRecipe permission keys are registered [0.02ms]
(pass) prodev permission keys are registered with Indonesian descriptions [0.07ms]
(pass) purchase permissions carry three independent catalog groups [0.07ms]
(pass) read requires only the PO category permission — master lookups are not a page prerequisite [0.04ms]
(pass) supplier read permission follows the PO category [0.01ms]
(pass) Import draft reports missing shared master lookups in stable order [0.01ms]
(pass) Fragrance draft uses Fragrance Supplier permission regardless of source [0.01ms]
(pass) draft requires read, write, Supplier, Warehouse and RM permissions
(pass) system bypass clears all dependencies but ordinary users need every key [0.01ms]
(pass) all capability keys are registered and category grants do not cross-satisfy [0.19ms]
(pass) draft capability requires the charge category read key [0.02ms]
(pass) system exposes integration client permissions [0.01ms]
(pass) outlet stock read permission key is registered [0.02ms]
(pass) system role management key is registered [0.01ms]
(pass) registers QC Incoming, Goods Issue, and handover permissions [0.07ms]
(pass) QC permissions do not replace the Purchase category boundary [0.10ms]

src/prodev/projection.schema.test.ts:
(pass) Projection create request > accepts a valid body [0.69ms]
(pass) Projection create request > is strict: unknown fields fail, so the client cannot send role, stock, or status (S10, AB5) [0.20ms]
(pass) Projection create request > members: 1 to 20 [0.12ms]
(pass) Projection create request > BOM: 1 to 200 items per FG, and the rules of the Recipe item apply by import [0.52ms]
(pass) Projection create request > group NEW needs a name, an abbreviation, and a gender; ADOPT needs a group id [0.30ms]
(pass) Projection create request > the old group_name field is gone, and the group object is strict [0.06ms]
(pass) Projection create request > member: an adopted FG by fg_slug or a new FG by code, never both or neither [0.07ms]
(pass) Projection create request > a new FG takes the code only: status, is_others, size, name, params are refused (S10, AB15) [0.21ms]
(pass) Projection create request > fg_created is never accepted on a member (AB19) [0.04ms]
(pass) Projection create request > a new FG code follows FG_CODE_SCHEMA and its max [0.09ms]
(pass) Projection create request > two equal codes in one body fail on both rows (BR24) [0.09ms]
(pass) Projection create request > a body of 21 members fails with the 20 FG cap (AC31) [0.10ms]
(pass) Projection create request > every string has a max [0.08ms]
(pass) Projection create request > horizon 1-12, launch month 1-12, launch year 2000-2100, whole numbers only [0.14ms]
(pass) Projection create request > does not coerce a string to a number, and the reference group id must be a UUID [0.03ms]
(pass) Projection update request > needs a version (BR22) [0.23ms]
(pass) Projection update request > is strict and keeps the member and BOM caps [0.02ms]
(pass) Projection param and list query > param needs a UUID id [0.04ms]
(pass) Projection param and list query > accepts the documented params and string numbers from the URL [0.17ms]
(pass) Projection param and list query > rejects take 0 and 101, page 0, an unknown status, an unknown sort, and a long search [0.04ms]
(pass) Projection responses > one schema serves the list item and the detail; members only on the detail [0.95ms]
(pass) Projection responses > default_abbreviation and gender: optional on a list item, present on the detail (N10) [0.08ms]
(pass) Projection responses > the detail carries group_adopted and, per member, fg_created [0.08ms]
(pass) Projection responses > status is OPEN or FINISHED; numbers stay numbers [0.05ms]
(pass) Projection responses > list wraps items with the paging fields and the echoed query [0.19ms]
(pass) Projection responses > delete response is a message [0.03ms]
(pass) Projection responses > sales response: months per member, 12 at most [0.28ms]
(pass) Projection responses > BOM response: lines per member [0.27ms]

src/prodev/finish.schema.test.ts:
(pass) Selesai Proyeksi response (BR13) > returns the finished Projection [0.26ms]
(pass) Selesai Proyeksi response (BR13) > only FINISHED is a valid result [0.09ms]
(pass) Projection status enum > matches the Prisma enum ProdevProjectionStatus [0.01ms]
(pass) prodev index > re-exports every endpoint schema [0.04ms]

src/prodev/forecast.schema.test.ts:
(pass) Prodev run request > an empty body runs with the AUTO model by default (BR4) [0.09ms]
(pass) Prodev run request > accepts a runnable model, rejects PERCENTAGE (Prodev uses the MODEL engine), unknown models, and extra keys [0.04ms]
(pass) Prodev forecast adjust request (BR22) > accepts one member and month with the row version [0.19ms]
(pass) Prodev forecast adjust request (BR22) > needs the version, and the version must be a positive integer [0.02ms]
(pass) Prodev forecast adjust request (BR22) > rejects a negative, a 3-decimal, a string, or a huge forecast [0.04ms]
(pass) Prodev forecast adjust request (BR22) > bounds month and year, caps the slug, and is strict [0.04ms]
(pass) Prodev run and forecast responses > run response counts members and rows [0.08ms]
(pass) Prodev run and forecast responses > lists the forecast per member and month with numbers as numbers [0.42ms]
(pass) Prodev run and forecast responses > a member without a run has no model and no months [0.01ms]
(pass) Prodev run and forecast responses > rejects a string quantity and more than 12 months [0.04ms]

src/prodev/work-order.schema.test.ts:
(pass) Work Order upsert request (BR18, S11) > accepts a new row (both expected fields null) and a row that updates a Work Order [0.37ms]
(pass) Work Order upsert request (BR18, S11) > needs a UUID idempotency_key [0.05ms]
(pass) Work Order upsert request (BR18, S11) > every row names expected_work_order_id and expected_version (nullable, never missing) [0.04ms]
(pass) Work Order upsert request (BR18, S11) > the id and the version go together: both null or both set [0.05ms]
(pass) Work Order upsert request (BR18, S11) > 1 to 100 rows [0.31ms]
(pass) Work Order upsert request (BR18, S11) > rejects a duplicate RM and period, but allows one RM in two months [0.05ms]
(pass) Work Order upsert request (BR18, S11) > quantity is positive with at most 2 decimals; month and year are bounded [0.12ms]
(pass) Work Order upsert request (BR18, S11) > is strict: the client cannot send status, created_by, or the Projection [0.05ms]
(pass) Work Order upsert response > lists one result per row, in request order [0.28ms]
(pass) Work Order upsert response > a saved Work Order is DRAFT; action is CREATED or UPDATED [0.03ms]
(pass) Work Order discard request (BR20) > each row carries work_order_id and expected_version [0.17ms]
(pass) Work Order discard request (BR20) > 1 to 100 rows, no duplicate Work Order, strict [0.15ms]
(pass) Work Order discard request (BR20) > response reports the discarded Work Orders [0.09ms]

src/prodev/recommendation.schema.test.ts:
(pass) Recommendation list query > page, take, and search only [0.12ms]
(pass) Recommendation list query > rejects take 101, page 0, and a long search [0.03ms]
(pass) Recommendation list query > has no month or year filter: the list covers the whole Projection (BR7) [0.01ms]
(pass) Recommendation corrections request (BR7, BR22) > accepts a set row, a clear row (quantity null), and an optional reason [0.20ms]
(pass) Recommendation corrections request (BR7, BR22) > 1 to 100 rows [0.20ms]
(pass) Recommendation corrections request (BR7, BR22) > every row carries a version of 0 or more (0 = no correction yet) [0.03ms]
(pass) Recommendation corrections request (BR7, BR22) > rejects a duplicate RM, a negative or 3-decimal quantity, and long strings [0.08ms]
(pass) Recommendation corrections request (BR7, BR22) > is strict at both levels: a client cannot send stock, open PO, or the result (S10, AB5) [0.04ms]
(pass) Recommendation responses (BR5, BR6, BR7) > parses a row with its correction and Work Orders; correction may be null [0.74ms]
(pass) Recommendation responses (BR5, BR6, BR7) > has no stock, in-QC, or open-PO field (BR6) [0.02ms]
(pass) Recommendation responses (BR5, BR6, BR7) > numbers are numbers; Work Order status is DRAFT or APPROVED [0.05ms]
(pass) Recommendation responses (BR5, BR6, BR7) > corrections response lists the saved rows with their new versions [0.16ms]

src/prodev/options.schema.test.ts:
(pass) fg-options query > reference_group_id is required, with an abbreviation, and optionally adopt_group_id [0.21ms]
(pass) fg-options query > adopt_group_id without an abbreviation is refused; the old group_name is not parsed any more [0.02ms]
(pass) fg-options query > bounds: take 1-100, string max, UUID ids, abbreviation follows the FG code rule, string numbers accepted [0.10ms]
(pass) fg-options response > rows carry a kind: NEW_FG with a suggested code, or ADOPTED with the group FG [0.53ms]
(pass) fg-options response > null reference fields are valid only on an ADOPTED row (AC29) [0.06ms]
(pass) fg-options response > a NEW_FG row has no fg and needs a suggested_code; an ADOPTED row has an fg and no suggested_code [0.05ms]
(pass) fg-options response > a reference code may be null (an FG without a code) on a row that has a reference [0.01ms]
(pass) fg-options response > a suggested role is a forecast role or null; the suggested code is bounded [0.03ms]
(pass) adoptable groups > query: paged, search by name, take 1-100 [0.06ms]
(pass) adoptable groups > list response: member count and a default abbreviation that may be null [0.21ms]
(pass) reference groups > query: paged, search by name, take 1-100 [0.04ms]
(pass) reference groups > list response [0.15ms]
(pass) reference groups > member preview: param, query take ≤ 100, response with role, status, and sales [0.34ms]
(pass) reference BOM > param needs an FG slug with a max [0.06ms]
(pass) reference BOM > response lists the lines with the line count [0.14ms]
(pass) rm-options > query: paged, search by name or barcode, take ≤ 100 [0.04ms]
(pass) rm-options > response [0.16ms]

src/suppliers/supplier-report.schema.test.ts:
(pass) Supplier report preserves scope, slug IDs and canonical columns [9.78ms]
(pass) Supplier response is a flat exact table with allowed keys [0.38ms]
(pass) Supplier report columns match existing import and export headers [0.02ms]
(pass) Supplier report reuses its exact filter and sort validators [0.06ms]

src/suppliers/supplier.schema.test.ts:
(pass) Supplier list query source scope > accepts optional Local and Import source filters [0.31ms]
(pass) Supplier list query source scope > rejects unsupported source values [0.01ms]

src/integration/scope.test.ts:
(pass) registry lists the catalog, outlet stock, stock write, and the three PO category scopes [0.01ms]
(pass) schema and guard reject unknown or user permission keys [0.03ms]
(pass) each PO category maps to one registry scope [0.02ms]
(pass) PO categories of a client follow its scopes, in registry order [0.03ms]

src/user/user.schema.test.ts:
(pass) ParamUserSchema id format (guid, not strict uuid) > accepts a non-RFC-version guid (version nibble 0) [0.04ms]
(pass) ParamUserSchema id format (guid, not strict uuid) > accepts a standard v4 uuid [0.01ms]
(pass) ParamUserSchema id format (guid, not strict uuid) > rejects a non-hex string [0.03ms]
(pass) ParamUserSchema id format (guid, not strict uuid) > rejects a malformed guid (wrong group lengths) [0.02ms]
(pass) RequestUserSchema rejects the old position_id field as the only Role reference [0.28ms]

src/inventory/request-number-boundaries.test.ts:
(pass) inventory/location request JSON number boundaries > FG request numbers reject strings while query numbers still accept them [0.82ms]
(pass) inventory/location request JSON number boundaries > RM request numbers reject strings while nullable blanks remain null [0.69ms]
(pass) inventory/location request JSON number boundaries > warehouse/outlet coordinates require numbers or null while queries accept strings [0.68ms]

src/lib/period-month.test.ts:
(pass) currentPeriodMonth > uses the Asia/Jakarta calendar month, not UTC (#140) [0.08ms]
(pass) currentPeriodMonth > crosses the year in Asia/Jakarta
(pass) latestClosedPeriod > returns the month before the current Asia/Jakarta month [0.06ms]
(pass) latestClosedPeriod > returns December of the year before in January [0.01ms]
(pass) latestClosedPeriod > uses the Jakarta month at the UTC month boundary [0.02ms]
(pass) addPeriodMonths > subtracts across a year
(pass) addPeriodMonths > adds across a year and pads the month
(pass) periodMonthDiff > counts months from `from` to `to` across a year [0.01ms]
(pass) periodMonthRange > returns an ascending inclusive range of 7 months [0.03ms]
(pass) periodMonthRange > returns one month when from equals to
(pass) periodMonthRange > returns an empty range when from is after to
(pass) PeriodMonthSchema > accepts YYYY-MM and rejects other shapes [0.04ms]

src/lib/ambiguous-number.test.ts:
(pass) isAmbiguousNumberText > a dot before groups of three digits is ambiguous (thousands dot or decimal) [0.03ms]
(pass) isAmbiguousNumberText > a comma that is not a thousands comma is ambiguous (decimal comma) [0.02ms]
(pass) isAmbiguousNumberText > plain numbers, decimals, and thousands commas are not ambiguous [0.01ms]
(pass) isAmbiguousNumberText > a value that is not text is not ambiguous

src/lib/boundary.test.ts:
(pass) explicit boundary schemas > query number accepts numeric URL strings and native numbers [0.02ms]
(pass) explicit boundary schemas > query number rejects blank, non-numeric, and boolean input [0.10ms]
(pass) explicit boundary schemas > query number accepts signed decimal values and surrounding whitespace [0.01ms]
(pass) explicit boundary schemas > optional query number accepts an omitted value [0.10ms]
(pass) explicit boundary schemas > query boolean accepts only booleans and true/false URL strings [0.02ms]
(pass) explicit boundary schemas > date boundary accepts native and wire dates and rejects invalid strings [0.12ms]

src/lib/unit-price.test.ts:
(pass) UnitPriceSchema > accepts zero and up to 4 decimals [0.44ms]
(pass) UnitPriceSchema > rejects a 5th decimal, negatives, above the cap and non-finite values [0.06ms]

src/lib/sanitize-number.test.ts:
(pass) sanitizeNumber > normalizes decimal CSV values and blank cells [0.04ms]
(pass) sanitizeNumber > rejects non-decimal numeric notation

src/lib/decimal.test.ts:
(pass) hasMaxDecimals > accepts valid 2-decimal values of 10,000,000 or more (#144) [0.02ms]
(pass) hasMaxDecimals > accepts valid 4- and 6-decimal values that the scaled epsilon rejected
(pass) hasMaxDecimals > rejects one decimal too many [0.01ms]
(pass) hasMaxDecimals > accepts every n / 100 up to 1,000,000,000 in a seeded sweep [2.83ms]

src/report/report.schema.test.ts:
(pass) report limits and typed generic request branches [6.98ms]
(pass) flat report response enforces keys, totals, columns and strict finite cells [14.68ms]

src/warehouse/warehouse.stock-role.schema.test.ts:
(pass) warehouse stock_role request > accepts STANDARD, QC_INCOMING with RAW_MATERIAL, and an omitted role [0.17ms]
(pass) warehouse stock_role request > rejects QC_INCOMING without RAW_MATERIAL and an unknown role [0.06ms]
(pass) warehouse stock_role request > a partial update keeps the base schema usable and applies the rule when both fields are sent [0.19ms]
(pass) warehouse stock_role response and query > response requires stock_role [0.43ms]
(pass) warehouse stock_role response and query > query filters by stock_role [0.03ms]

src/forecast/settings/settings.schema.test.ts:
(pass) Forecast Settings contracts > validates compact forecast group membership [0.11ms]
(pass) Forecast Settings contracts > accepts both MODEL and PERCENTAGE for global updates [0.31ms]
(pass) Forecast Settings contracts > rejects PERCENTAGE while FG forecast is inactive, accepts it when active [0.08ms]
(pass) Forecast Settings contracts > validates windows, roles, and nullable ACUAN [0.34ms]
(pass) Forecast Settings contracts > rejects numeric strings across settings JSON request schemas [0.31ms]
(pass) Forecast Settings contracts > accepts Forecast member percentage value %s [0.01ms]
(pass) Forecast Settings contracts > accepts Forecast member percentage value %s
(pass) Forecast Settings contracts > accepts Forecast member percentage value %s
(pass) Forecast Settings contracts > accepts Forecast member percentage value %s
(pass) Forecast Settings contracts > rejects Forecast member percentage value %s [0.02ms]
(pass) Forecast Settings contracts > rejects Forecast member percentage value %s
(pass) Forecast Settings contracts > accepts 200 in GROUP history snapshots [0.35ms]
(pass) Forecast Settings contracts > accepts 200 in BOOTSTRAP history snapshots [0.12ms]
(pass) Forecast Settings contracts > history member snapshots may carry display labels for UI diffs [0.02ms]
(pass) Forecast Settings contracts > composes group create and update variants only at the consumer [0.28ms]
(pass) Forecast Settings contracts > requires UUID group identities and optional diagnostic context [0.14ms]
(pass) Forecast Settings contracts > distinguishes growth zero from missing and rejects duplicate months [0.16ms]
(pass) Forecast Settings contracts > normalizes fg-option search and enforces pagination and year bounds [0.27ms]
(pass) Forecast Settings contracts > history query rejects ambiguous search and invalid date ordering [0.26ms]
(pass) Forecast Settings contracts > history clear schema accepts olderThan/all and rejects invalid days [0.15ms]
(pass) Forecast Settings contracts > group summary carries counts/totals and no members [0.24ms]
(pass) Forecast Settings contracts > bootstrap candidate carries no persisted id/version/timestamps [0.59ms]
(pass) Forecast Settings contracts > typed history snapshots are discriminated by kind [0.41ms]
(pass) Forecast Settings contracts > legacy history defaults only a missing safety percentage [0.02ms]
(pass) Forecast Settings contracts > history rejects provided malformed safety percentage invalid [0.02ms]
(pass) Forecast Settings contracts > history rejects provided malformed safety percentage %s
(pass) Forecast Settings contracts > history rejects provided malformed safety percentage %s
(pass) Forecast Settings contracts > fg_forecast_active/auto_selection_metric/auto_mape_threshold default when omitted [0.02ms]
(pass) Forecast Settings contracts > accepts auto_selection_metric value MAE [0.01ms]
(pass) Forecast Settings contracts > accepts auto_selection_metric value MAPE
(pass) Forecast Settings contracts > rejects an unknown auto_selection_metric value
(pass) Forecast Settings contracts > accepts auto_mape_threshold value %s while FG forecast is inactive [0.01ms]
(pass) Forecast Settings contracts > accepts auto_mape_threshold value %s while FG forecast is inactive
(pass) Forecast Settings contracts > accepts auto_mape_threshold value %s while FG forecast is inactive
(pass) Forecast Settings contracts > rejects auto_mape_threshold while FG forecast is active even when auto_selection_metric is MAPE [0.03ms]
(pass) Forecast Settings contracts > rejects auto_mape_threshold value %s [0.01ms]
(pass) Forecast Settings contracts > rejects auto_mape_threshold value %s
(pass) Forecast Settings contracts > auto_mape_threshold accepts explicit null
(pass) Forecast Settings contracts > SETTINGS snapshot requires fg_forecast_active, auto_selection_metric, and auto_mape_threshold [0.01ms]
(pass) outlet service level defaults to 80 and only accepts the shared Z levels [0.04ms]

src/forecast/settings/percentage.schema.test.ts:
(pass) Growth persisted precision > rejects excess precision: %s [0.03ms]
(pass) Growth persisted precision > rejects excess precision: %s
(pass) Growth persisted precision > rejects excess precision: %s
(pass) Growth persisted precision > rejects excess precision: %s
(pass) Growth persisted precision > rejects excess precision: %s
(pass) Growth persisted precision > rejects excess precision: %s
(pass) Growth persisted precision > accepts database-representable value: %s
(pass) Growth persisted precision > accepts database-representable value: %s
(pass) Growth persisted precision > accepts database-representable value: %s
(pass) Growth persisted precision > accepts database-representable value: %s
(pass) Growth persisted precision > accepts database-representable value: %s
(pass) Growth persisted precision > accepts database-representable value: %s
(pass) Growth persisted precision > duplicate month uses Indonesian validation [0.03ms]

src/forecast/recipe/recipe.schema.test.ts:
(pass) RequestFGRecipeSchema > rejects quantities that cannot be stored in Decimal(18,6) [0.14ms]
(pass) RequestFGRecipeSchema > accepts representable small, fractional and large quantities [0.02ms]
(pass) RequestFGRecipeSchema > accepts a valid single-item payload [0.01ms]
(pass) RequestFGRecipeSchema > rejects empty items array
(pass) RequestFGRecipeSchema > accepts repeated material rows and preserves their quantities and modes [0.02ms]
(pass) RequestFGRecipeSchema > accepts fully identical material rows [0.01ms]
(pass) RequestFGRecipeSchema > rejects non-positive quantity
(pass) RequestFGRecipeSchema > rejects a numeric string quantity while query numbers stay convertible [0.26ms]
(pass) ResponseFGRecipeMaterialOptionSchema > returns only material selector fields [0.10ms]
(pass) ResponseFGRecipeSchema > parses a full detail payload [0.28ms]
(pass) ResponseFGRecipeSchema > parses empty-recipe shape (item_count 0) [0.02ms]
(pass) QueryFGRecipeSchema / ParamFGRecipeSchema > Query applies defaults [0.01ms]
(pass) QueryFGRecipeSchema / ParamFGRecipeSchema > Query scopes recipe presence and export excludes pagination [0.20ms]
(pass) QueryFGRecipeSchema / ParamFGRecipeSchema > report row keeps nullable cells required for empty-recipe output [0.23ms]
(pass) QueryFGRecipeSchema / ParamFGRecipeSchema > Param rejects empty slug [0.02ms]
(pass) QueryFGRecipeSchema / ParamFGRecipeSchema > list query accepts optional BOM period fields and defaults remain [0.02ms]
(pass) QueryFGRecipeSchema / ParamFGRecipeSchema > list, export and table-report queries carry FG category and size filters [0.09ms]
(pass) QueryFGRecipeBOMSchema > normalizes minimum four-month horizon and rejects invalid bounds [0.15ms]
(pass) QueryFGRecipeBOMSchema > rejects a cross-year range that spills past 2100 and accepts the lower bound [0.02ms]
(pass) QueryFGRecipeBOMSchema > requires every period field [0.03ms]
(pass) ResponseFGRecipeSchema calculation projection > stays optional so existing mutation and detail payloads still parse [0.01ms]
(pass) ResponseFGRecipeSchema calculation projection > parses an enriched payload with the BOM calculation [0.53ms]
(pass) ResponseFGRecipeBOMSchema > distinguishes a missing amount from a recorded zero [0.04ms]
(pass) ResponseFGRecipeBOMSchema > requires exactly four history periods and a bounded forecast horizon [0.08ms]
(pass) ResponseFGRecipeBOMSchema > rejects non-finite amounts [0.03ms]
(pass) BOM response holds one Safety Stock; the removed Outlet and Total fields and report keys are gone [0.07ms]

src/forecast/discontinue/discontinue.schema.test.ts:
(pass) period query (month 1-12, year 2000-2100) > parses URL strings to numbers and bounds month and year [0.19ms]
(pass) FG list query (BR1, D5 paged) > defaults page 1, take 20, order asc [0.19ms]
(pass) FG list query (BR1, D5 paged) > take is 1 to 500; page is positive [0.06ms]
(pass) FG list query (BR1, D5 paged) > sorts only by code or name, asc or desc (D05) [0.04ms]
(pass) FG list query (BR1, D5 paged) > search is trimmed and at most 100 characters [0.02ms]
(pass) FG param > fg_slug is 1 to 150 characters [0.04ms]
(pass) anchor save body (BR4, D2) > accepts a valid body [0.16ms]
(pass) anchor save body (BR4, D2) > quantity is > 0 and <= 999,999,999 with at most 6 decimals (N10) [0.07ms]
(pass) anchor save body (BR4, D2) > month 1-12 and year 2000-2100 as JSON numbers [0.04ms]
(pass) anchor save body (BR4, D2) > slugs are required and bounded [0.03ms]
(pass) anchor save body (BR4, D2) > is strict: the client cannot send created_by, the equivalent FG, or ids (S10) [0.02ms]
(pass) FG row response > parses a row with and without an anchor [0.38ms]
(pass) FG row response > an invalid anchor keeps its quantity and reports equivalent_fg 0 (BR5) [0.02ms]
(pass) loss response (BR6, BR7) > parses rows and totals [0.39ms]
(pass) loss response (BR6, BR7) > a row without a price has null price and null values (BR7) [0.02ms]
(pass) loss response (BR6, BR7) > quantities are non-negative [0.04ms]
(pass) anchor reset response > is { reset: true } [0.06ms]
(pass) material list query (BR8, D5 paged) > defaults page 1, take 20, order asc [0.05ms]
(pass) material list query (BR8, D5 paged) > sorts only by code, name, total_need, or recommendation (D05) [0.03ms]
(pass) material list query (BR8, D5 paged) > take <= 500 and month is required [0.03ms]
(pass) material row response (BR8) > parses a row with and without a Discontinue Work Order [0.45ms]
(pass) material row response (BR8) > note is optional and nullable (rm-notes BR1, H06) [0.14ms]
(pass) material row response (BR8) > the Work Order status is DRAFT or APPROVED [0.02ms]
(pass) material row response (BR8) > the recommendation is non-negative (BR8) [0.01ms]
(pass) Work Order save body (BR9, S11) > accepts month, year, and a UUID idempotency_key [0.09ms]
(pass) Work Order save body (BR9, S11) > needs a UUID idempotency_key [0.02ms]
(pass) Work Order save body (BR9, S11) > bounds month and year [0.02ms]
(pass) Work Order save body (BR9, S11) > is strict: the client cannot send quantities or rows; the server recomputes them (S10) [0.02ms]
(pass) Work Order save response (BR9) > parses counts, skipped rows with a code, and replayed [0.19ms]
(pass) Work Order save response (BR9) > skip codes are a closed list [0.02ms]
(pass) Work Order save response (BR9) > counts are non-negative integers [0.02ms]
(pass) material report request (BR12, S18) > ALL takes the filter and sort query without page or take [0.22ms]
(pass) material report request (BR12, S18) > both scopes need the query, because the period picks the material view [0.05ms]
(pass) material report request (BR12, S18) > the report query needs month and year as JSON numbers [0.03ms]
(pass) material report request (BR12, S18) > SELECTED takes 1 or more unique rm_slug values [0.04ms]
(pass) material report request (BR12, S18) > columns come from DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS and are unique [0.03ms]
(pass) barrel > index.ts re-exports the contract

src/forecast/rm/rm-forecast.schema.test.ts:
(pass) Forecast RM prodev_reservation (BR8, H06) > the field exists and is optional [0.02ms]
(pass) Forecast RM prodev_reservation (BR8, H06) > accepts a nonnegative number, rejects negative, string, and null [0.03ms]
(pass) Forecast RM prodev_reservation (BR8, H06) > the row schema is not strict, so an old client keeps parsing new rows
(pass) Forecast RM note (rm-notes BR1, H06) > the field is optional and nullable, so old responses still parse [0.02ms]
(pass) Forecast RM note (rm-notes BR1, H06) > parses the note object and refuses a bare string [0.03ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row keeps paired_fg_stock when PS1 applies [1.16ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row omits paired_fg_stock outside PS1, so old responses still parse [0.02ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape null [0.02ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape 890 [0.01ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape "GIFT-CARD"
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  rm_stock: 0,
  fg_stock: 890,
} [0.01ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  fg_code: "GIFT-CARD",
  fg_stock: 890,
} [0.01ms]
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  fg_code: "GIFT-CARD",
  rm_stock: 0,
}
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  fg_code: null,
  rm_stock: 0,
  fg_stock: 890,
}
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  fg_code: "GIFT-CARD",
  rm_stock: "0",
  fg_stock: 890,
}
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  fg_code: "GIFT-CARD",
  rm_stock: 0,
  fg_stock: "890",
}
(pass) Forecast RM paired FG stock (paired-fg-stock PS1, PS3, H06) > the row rejects the paired_fg_stock shape {
  fg_code: "GIFT-CARD",
  rm_stock: 0,
  fg_stock: NaN,
} [0.01ms]
(pass) Forecast RM contracts > RequestForecastRmSchema accepts a full run payload [0.28ms]
(pass) Forecast RM contracts > RequestForecastRmSchema rejects PERCENTAGE as a run model [0.02ms]
(pass) Forecast RM contracts > RequestForecastRmSchema accepts model_used MA3 [0.01ms]
(pass) Forecast RM contracts > RequestForecastRmSchema rejects an out-of-range month [0.01ms]
(pass) Forecast RM contracts > rejects numeric strings in JSON request fields while query numbers stay convertible [0.47ms]
(pass) Forecast RM contracts > ParamForecastRmSchema requires a non-empty rm_slug [0.06ms]
(pass) Forecast RM contracts > ResponseForecastRmSchema accepts 1-13 sales_history entries [0.10ms]
(pass) Forecast RM contracts > ResponseForecastRmRunSchema carries skipped_rms summary [0.14ms]
(pass) Forecast RM contracts > QueryForecastRmSchema mirrors QueryForecastSchema's shape [0.01ms]
(pass) Forecast RM contracts > QueryForecastRmSchema parses the optional Others filter [0.02ms]
(pass) Forecast RM contracts > ResponseForecastRmSchema requires safety_percentage [0.01ms]
(pass) Forecast RM contracts > ResponseForecastRmSchema requires the recipe_safety_stock_avg field [0.06ms]
(pass) Forecast RM contracts > ResponseForecastRmSchema accepts finite and null row-level mape [0.04ms]
(pass) Forecast RM contracts > buffer read fields are additive: old response parses, new fields parse, null forecast_buffer parses [0.48ms]
(pass) Forecast RM contracts > QueryForecastRmSchema strips recipe_sales_months/recipe_horizon_months (no longer valid params) [0.01ms]
(pass) Forecast RM contracts > RequestForecastRmSchema validates the Workorder quantity [0.04ms]
(pass) Forecast RM contracts > completed and failed RM run statuses require their state payload [0.17ms]
(pass) Forecast RM contracts > ResponseForecastRmWorkOrderSchema exposes the persisted status [0.14ms]
(pass) Forecast RM contracts > Work Order list exposes reservation and coverage [0.50ms]
(pass) Forecast RM contracts > Work Order query accepts status, period, RM, and coverage [0.26ms]
(pass) Forecast RM contracts > QueryForecastRm menerima po_months 1..12 dan menolak di luar rentang [0.05ms]
(pass) Forecast RM contracts > open_po_monthly menolak kuantitas negatif, bulan invalid, dan array > 36 [0.13ms]
(pass) Forecast RM contracts > work_order_po_gaps is optional, kept when present, and bounded [0.23ms]
(pass) Forecast RM contracts > QueryForecastRmOpenPo mewajibkan month dan year, take maksimal 100 [0.13ms]
(pass) Forecast RM contracts > ResponseForecastRmOpenPo tidak mengizinkan status di luar Open PO [0.27ms]
(pass) Forecast RM contracts > QueryForecastRmSchema carries the planning group/visibility filters [0.03ms]
(pass) Forecast RM contracts > ResponseForecastRmSchema accepts an optional planning overlay [0.47ms]
(pass) Forecast RM stock_last_balance (rm-stock BR9, H06) > is optional and nullable, so an older response still parses
(pass) Forecast RM stock_last_balance (rm-stock BR9, H06) > holds the month and the operational quantity of the latest earlier balance [0.08ms]

src/forecast/rm/note.schema.test.ts:
(pass) RM note save body > accepts a valid body [0.19ms]
(pass) RM note save body > accepts an empty text: an empty save clears the note (BR2, BR3) [0.02ms]
(pass) RM note save body > keeps line breaks and does not trim (the service trims)
(pass) RM note save body > refuses a text over 2000 characters [0.03ms]
(pass) RM note save body > refuses month and year out of range (BR9) [0.03ms]
(pass) RM note save body > version is an integer >= 0 (0 = no note yet, BR5) [0.02ms]
(pass) RM note save body > is strict: client-set fields are refused (AB1) [0.04ms]
(pass) RM note save body > requires a string text [0.02ms]
(pass) RM note param > trims the slug and refuses an empty or long one [0.07ms]
(pass) RM note history query > parses query strings and accepts no period [0.16ms]
(pass) RM note history query > accepts one period: month and year together [0.01ms]
(pass) RM note history query > refuses month without year and year without month [0.02ms]
(pass) RM note history query > caps take at 100 and refuses page 0 [0.02ms]
(pass) RM note history query > is strict: unknown query keys are refused
(pass) RM note responses > note object parses wire dates [0.02ms]
(pass) RM note responses > history row: create, change, and clear [0.23ms]
(pass) RM note responses > history list is paginated [0.08ms]

src/forecast/rm/recommendation-settings.schema.test.ts:
(pass) RM recommendation settings contract > param accepts only planning groups [0.09ms]
(pass) RM recommendation settings contract > request requires both horizons as integers 1–12 [0.11ms]
(pass) RM recommendation settings contract > response carries group, horizons, actor and a Date [0.18ms]

src/forecast/rm/rm-planning.schema.test.ts:
(pass) RM planning request contract > accepts large two-decimal quantities without accepting extra precision [0.26ms]
(pass) RM planning request contract > required pick accepts quantity 0 (zero is a valid present override) [0.20ms]
(pass) RM planning request contract > rejects string numbers in JSON request fields [0.02ms]
(pass) RM planning request contract > rejects duplicate slugs and empty selections [0.04ms]
(pass) RM planning request contract > ParamRmPlanningSchema requires a non-empty slug [0.03ms]
(pass) RM planning query contract > converts string month/year from the URL boundary [0.18ms]
(pass) RM planning query contract > rejects an unknown supplier group [0.02ms]
(pass) RM planning query contract > accepts only VISIBLE/HIDDEN/ALL visibility [0.01ms]
(pass) RM planning query contract > accepts table export mode with valid unique columns [0.03ms]
(pass) RM planning query contract > rejects unknown or duplicate export columns and non-table modes [0.02ms]
(pass) RM planning query contract > validates comma-separated selected slugs for uniqueness [0.03ms]
(pass) RM planning query contract > every documented export column id is a valid enum member [0.02ms]
(pass) RM planning Work Order review filter > accepts the four Status WO values and rejects others [0.03ms]
(pass) RM planning response contract > accepts override 0 and null side by side [0.03ms]
(pass) RM planning response contract > accepts a null group and invalid supplier flag [0.01ms]
(pass) RM planning response contract > rejects negative override, safety and recommendation values [0.03ms]
(pass) RM planning response contract > rejects an empty monthly array [0.01ms]
(pass) RM planning response contract > carries the purchase category of the preferred supplier [0.05ms]
(pass) RM planning response contract > accepts the TESTER group [0.02ms]
(pass) RM planning response contract > anchor row object > is optional and nullable [0.02ms]
(pass) RM planning response contract > anchor row object > parses a member and an anchor object [0.34ms]
(pass) RM planning response contract > anchor row object > requires the minimum order fields and rejects a non-finite value [0.06ms]
(pass) RM planning response contract > anchor row object > rejects an unknown role and a non-finite number [0.04ms]
(pass) planning reports hold one Safety Stock column; the removed Outlet SS and Total SS keys are rejected

src/forecast/rm/anchor-group.schema.test.ts:
(pass) anchor group request contract > accepts a valid group [0.41ms]
(pass) anchor group request contract > trims the name and the unit label [0.02ms]
(pass) anchor group request contract > rejects unknown fields (client-computed values) [0.07ms]
(pass) anchor group request contract > rejects an empty or too long name and label [0.05ms]
(pass) anchor group request contract > units_per_pack is an integer from 1 to 100000 [0.10ms]
(pass) anchor group request contract > reference_packs is an integer from 1 to 100000 [0.10ms]
(pass) anchor group request contract > reference_stock_quantity is above 0, at most 100000000000, with at most 9 decimals [0.10ms]
(pass) anchor group request contract > minimum_order_packs is an integer from 1 to 100000, null, or omitted [0.09ms]
(pass) anchor group request contract > yield is above 0, at most 1000000, with at most 6 decimals [0.10ms]
(pass) anchor group request contract > accepts 1 to 200 members and rejects 0 or 201 [0.23ms]
(pass) anchor group request contract > rejects a duplicate member RM [0.06ms]
(pass) anchor group request contract > rejects the anchor RM among the members [0.02ms]
(pass) anchor group request contract > safety_percentage defaults to 25 when omitted [0.01ms]
(pass) anchor group request contract > safety_percentage accepts 0 to 200 and rejects values outside or non-numbers [0.08ms]
(pass) anchor group request contract > rejects an empty RM slug and a missing anchor [0.03ms]
(pass) anchor group query and param contract > list query converts page and take from the URL and caps take at 100 [0.17ms]
(pass) anchor group query and param contract > param id is a positive integer [0.05ms]
(pass) anchor group query and param contract > preview query needs a valid month and year [0.11ms]
(pass) anchor group response contract > parses a group with items [0.64ms]
(pass) anchor group response contract > keeps invalid reasons and allows a null barcode and updated_by [0.03ms]
(pass) anchor group response contract > parses safety_percentage and rejects a missing or non-numeric value [0.04ms]
(pass) anchor group response contract > parses the reference fields and a null minimum order [0.02ms]
(pass) anchor group response contract > rejects a response without the reference fields [0.04ms]
(pass) anchor group response contract > rejects an unknown role [0.02ms]
(pass) anchor group preview response contract > parses a preview [0.50ms]
(pass) anchor group preview response contract > rejects a non-finite number [0.02ms]

src/forecast/rm/buffer.schema.test.ts:
(pass) buffer request create > accepts a valid body and defaults is_active to false [0.15ms]
(pass) buffer request create > trims the name [0.01ms]
(pass) buffer request create > rejects empty, blank, and too long names [0.04ms]
(pass) buffer request create > percentage accepts 0.01 and 999.99, rejects 0, negative, 1000, 3 decimals, NaN, Infinity [0.05ms]
(pass) buffer request create > rejects a string percentage (no coercion) [0.02ms]
(pass) buffer request create > rejects unknown fields (S10) [0.03ms]
(pass) buffer request update > accepts each field alone [0.16ms]
(pass) buffer request update > rejects an empty body
(pass) buffer request update > does not default is_active
(pass) buffer request update > rejects unknown fields and bad values [0.02ms]
(pass) buffer param and query > param id is a positive integer from a string [0.07ms]
(pass) buffer param and query > query defaults and bounds [0.14ms]
(pass) buffer responses > unit parses, normalizes dates, and exposes no name_key [0.23ms]
(pass) buffer responses > percentage is a number, not a string [0.01ms]
(pass) buffer responses > list uses the PaginatedResponse envelope [0.09ms]
(pass) buffer responses > active is a unit or null [0.02ms]
(pass) applyRmForecastBuffer > final 1200 base 1000 percentage 10 -> final 1300 quantity 100 [0.02ms]
(pass) applyRmForecastBuffer > final 0 base 0 percentage 10 -> final 0 quantity 0
(pass) applyRmForecastBuffer > final 1200 base 0 percentage 10 -> final 1200 quantity 0
(pass) applyRmForecastBuffer > final 1000 base 1000 percentage null -> final 1000 quantity 0
(pass) applyRmForecastBuffer > final 100 base 5 percentage 10 -> final 101 quantity 1
(pass) applyRmForecastBuffer > final 1000 base 1000 percentage 999.99 -> final 11000 quantity 10000
(pass) applyRmForecastBuffer > a non-finite result leaves the final unchanged

src/rbac/role/role.schema.test.ts:
(pass) RequestRoleSchema > requires division_id and position_id as GUIDs [0.12ms]
(pass) RequestRolePermissionSchema > accepts an empty list and rejects non-strings [0.07ms]
(pass) ResponseRoleSchema > parses ISO dates and a null rank [0.49ms]

src/rbac/division/division.schema.test.ts:
(pass) RequestDivisionSchema > trims the name and strips an unknown slug [0.11ms]
(pass) RequestDivisionSchema > rejects a name that normalizes to an empty slug: "   " [0.01ms]
(pass) RequestDivisionSchema > rejects a name that normalizes to an empty slug: "!!!"
(pass) RequestDivisionSchema > rejects a name that normalizes to an empty slug: "---"
(pass) RequestDivisionSchema > accepts a name with slug-safe alphanumeric content
(pass) RequestDivisionSchema parent_id > accepts a GUID, null, or no parent [0.02ms]
(pass) ResponseDivisionTreeNodeSchema > parses nested children [0.37ms]
(pass) QueryDivisionSchema visibility > defaults to active Divisions only [0.12ms]
(pass) QueryDivisionSchema visibility > accepts hidden and all [0.02ms]
(pass) QueryDivisionSchema visibility > rejects an unknown visibility with an Indonesian message [0.03ms]

src/rbac/position/position.schema.test.ts:
(pass) RequestPositionSchema > trims the name and defaults nothing for is_cross_division [0.09ms]
(pass) RequestPositionOrderSchema > accepts unique GUIDs [0.07ms]
(pass) RequestPositionOrderSchema > rejects duplicates and an empty list [0.02ms]
(pass) QueryPositionSchema > reads include_system from a URL string [0.07ms]

src/rbac/account/account.schema.test.ts:
(pass) RequestRbacAccountRoleSchema > requires a GUID role_id [0.09ms]
(pass) QueryRbacAccountSchema > defaults page and take and caps take at 100 [0.13ms]

src/test/conventions/r009.test.ts:
(pass) R009: passes when schema uses strict types + explicit transform [2.64ms]
(pass) R009: flags z.coerce.* in shared contract [159.97ms]
(pass) R009: flags aliased zod coerce in a non-schema production file [81.74ms]
(pass) R009: ignores unrelated object.coerce [63.26ms]
(pass) R009: ignores shadowed zod bindings and excluded sources [58.53ms]

src/integration/purchase-order/purchase-order.schema.test.ts:
(pass) list query > defaults take to 50 and reads take from the query string [0.25ms]
(pass) list query > rejects take outside 1–100 [0.05ms]
(pass) list query > accepts a full-mode cursor and rejects an incremental or garbage cursor [0.57ms]
(pass) list query > rejects an unknown query param, a category filter included [0.02ms]
(pass) detail param > accepts a PO number of 1–20 characters [0.10ms]
(pass) detail param > rejects an empty or over-long PO number [0.02ms]
(pass) response > parses the contract example as one PO and as a page [2.98ms]
(pass) response > accepts a line without an RM code, unit, or category, and decimal ML quantities [0.06ms]
(pass) response > accepts the closed statuses and refuses a status without a PO number [0.16ms]
(pass) response > rejects money and actor fields on the PO and on a line (BR6) [0.25ms]
(pass) response > rejects a PO without lines and a negative quantity [0.07ms]

src/integration/stock-document/stock-document.schema.test.ts:
(pass) the kind enum lists the ten wire values in order [0.74ms]
(pass) a minimal document parses with only the required fields [0.02ms]
(pass) each required field is reported by path when missing [0.12ms]
(pass) a full POS document keeps its optional fields [0.41ms]
(pass) unknown keys are stripped at every depth (BR15) [0.02ms]
(pass) ids are UUIDs [0.08ms]
(pass) a document has 1 to 200 lines (BR16) [0.76ms]
(pass) a movement_id appears once per document [0.06ms]
(pass) qty is a signed integer, zero allowed, bounded like FG adjust [0.12ms]
(pass) only an outlet location is accepted, keyed by its code [0.08ms]
(pass) occurred_at and recorded_at are ISO date-times with an offset [0.05ms]
(pass) part index is 1-based and not above the count [0.05ms]
(pass) text fields fit their stored columns [0.08ms]
(pass) the response lists the movement ids of an applied or replayed document [0.13ms]

src/integration/catalog/catalog.schema.test.ts:
(pass) take defaults to 100 and is capped at 500 [0.19ms]
(pass) full cursor round-trips without updated_since [0.06ms]
(pass) incremental cursor round-trips with updated_since [0.05ms]
(pass) codes is a unique comma list (1–100) and search is trimmed [0.13ms]
(pass) cursor mode must match the sync mode; tampered cursors, page and unknown params are rejected [0.07ms]
(pass) FG item is strict and excludes internal fields [0.41ms]
(pass) outlet item is strict and excludes supplies [0.30ms]
(pass) page envelope is exactly { items, next_cursor, server_time } [0.12ms]
(pass) codes is capped by total length so it never hits the global 2000-char query limit (review I1) [0.12ms]
(pass) cursor accepts slugs up to the outlet column width (255) and rejects longer (review M3) [0.03ms]
(pass) integrationCodeList names its field in every message (spec A14) [0.13ms]
(pass) catalog codes keeps its messages after the helper extraction [0.03ms]

src/integration/outlet-stock/outlet-stock.schema.test.ts:
(pass) outlet code is trimmed and limited to 1–50 characters [0.08ms]
(pass) query without fg_codes accepts take 1–500 and a full cursor [0.15ms]
(pass) incremental and broken cursors are rejected [0.03ms]
(pass) fg_codes is a trimmed unique list and rejects take or cursor (spec U7) [0.07ms]
(pass) fg_codes total length: 1900 passes, 1901 fails with the field name [0.08ms]
(pass) unknown query keys are rejected [0.01ms]
(pass) response is strict and excludes internal fields [0.56ms]

src/integration/client/client.schema.test.ts:
(pass) client code is lowercase snake and immutable-safe [0.26ms]
(pass) scopes must be non-empty, known, and unique [0.03ms]
(pass) BR12: create and update accept any subset of the PO category scopes and drop a form-only group field [0.22ms]
(pass) update body is the partial request without code [0.07ms]
(pass) query numbers come from URL strings without coercion [0.13ms]
(pass) api key expiry must be a future ISO date-time or null [0.14ms]
(pass) key param prefix is exactly 8 lowercase alphanumerics [0.09ms]
(pass) responses are strict: hashes never pass [0.86ms]
(pass) stock_outlet_codes is optional, 0 to 500 unique trimmed outlet codes (BR5) [0.37ms]
(pass) the detail response adds stock_outlets and stays strict; the list item does not carry it [0.45ms]
(pass) the outlet option search pages by 20 with take at most 100 (D10, FD04) [0.16ms]

src/outlet/safety-stock/safety-stock.schema.test.ts:
(pass) query applies defaults and accepts URL strings without z.coerce [0.40ms]
(pass) query rejects service levels outside the fixed table and impossible periods [0.09ms]
(pass) query parses comma-separated status and category lists strictly [0.12ms]
(pass) query treats blank filters as absent and only accepts boolean literals for include_others [0.04ms]
(pass) service-level table is fixed to nine levels with the legacy Z values [0.02ms]
(pass) detail response accepts a consistent payload [1.33ms]
(pass) detail response rejects inconsistent weeks, revisions, pagination and reconciliation [0.28ms]
(pass) detail response accepts an absent period as empty with null revisions [0.04ms]
(pass) summary response accepts nullable ratios and rejects negative totals [0.65ms]

src/outlet/view/view.schema.test.ts:
(pass) view query validates URL numbers and calendar/period boundaries [0.32ms]
(pass) pivot response retains zero and rejects inconsistent snapshots/cell keys [1.18ms]
(pass) read keys registered independently from uploads [0.05ms]

src/outlet/stock/stock.schema.test.ts:
(pass) summary query applies defaults and normalizes blank search [0.29ms]
(pass) summary query rejects bad period, take, type and sort [0.08ms]
(pass) detail query parses include_zero from URL strings and defaults to false [0.20ms]
(pass) param requires a non-empty slug [0.08ms]
(pass) summary row accepts null last_updated_at and converts ISO strings to Date [0.33ms]
(pass) detail response keeps negative qty in items and validates period [0.71ms]
(pass) summary row adds GOOD/REJECT, physical, and available balances next to total_qty [0.05ms]
(pass) detail items and summary separate GOOD and REJECT; qty stays the physical total [0.08ms]
(pass) summary and detail balances above the command cap parse (aggregates have no 1,000,000,000 cap) [0.04ms]
(pass) a negative GOOD balance from a stock document parses in summary and detail; REJECT stays nonnegative (BR19) [0.06ms]

src/outlet/upload/upload.schema.test.ts:
(pass) strict quantity and calendar date [1.36ms]
(pass) legacy extras are discarded [0.16ms]
(pass) quantity zero is valid and codes are trimmed and bounded [0.04ms]
(pass) date year is bounded to 2000-2100 and format is strict [0.03ms]
(pass) preview round-trips through the JSON wire boundary [0.48ms]
(pass) preview rejects inconsistent counts and bad revision [0.08ms]
(pass) detail reuses the canonical pagination shape [0.33ms]
(pass) detail rejects invalid pagination total that disagrees with preview [0.04ms]
(pass) execute result revision is sha-256 hex [0.24ms]
(pass) query defaults and caps invalid pagination [0.05ms]
(pass) shared upload limits are exported

src/master/unit/unit.schema.test.ts:
(pass) RequestUnitSchema accepts a trimmed name without a client slug [0.08ms]
(pass) RequestUnitSchema rejects an empty name [0.04ms]
(pass) QueryUnitSchema validates sorting fields [0.17ms]
(pass) RequestUnitParamSchema validates positive numeric IDs [0.05ms]
(pass) RequestUnitBulkDeleteSchema validates a bounded list of positive IDs [0.06ms]

src/master/charge-category/charge-category.schema.test.ts:
(pass) RequestChargeCategorySchema > accepts a percent category with a default percent [0.20ms]
(pass) RequestChargeCategorySchema > rejects a default percent when the default type is not PERCENT [0.03ms]
(pass) RequestChargeCategorySchema > accepts a DISCOUNT category billed by the supplier (po-discount BR1) [0.01ms]
(pass) RequestChargeCategorySchema > rejects a DISCOUNT category billed by a third party on billed_by (po-discount BR1, AC9 schema part) [0.02ms]
(pass) RequestChargeCategorySchema > keeps a third party allowed for the other treatments
(pass) RequestChargeCategorySchema > base schema supports partial for PUT [0.17ms]
(pass) RequestChargeCategorySchema > rejects unknown treatment and a string is_active [0.02ms]
(pass) QueryChargeCategorySchema > parses is_active and paging from URL strings [0.15ms]
(pass) ResponseChargeCategorySchema > accepts an ISO date and nullable defaults [0.31ms]
(pass) RequestChargeCategoryBaseSchema.partial (PUT body) > does not inject is_active when it is omitted [0.07ms]

src/me/signature/signature.schema.test.ts:
(pass) ResponseSignatureSchema > parses a valid wire payload and converts created_at to Date [0.14ms]
(pass) ResponseSignatureSchema > accepts a native Date for created_at [0.01ms]
(pass) ResponseSignatureSchema > nullable variant accepts null (no active signature) [0.01ms]
(pass) ResponseSignatureSchema > rejects a non-uuid id [0.02ms]
(pass) ResponseSignatureSchema > rejects an empty url
(pass) ResponseSignatureSchema > rejects an invalid date [0.02ms]

src/inventory/document-attachment/document-attachment.schema.test.ts:
(pass) document attachment limits > follow the existing term-document limits [0.01ms]
(pass) document attachment limits > cap every row of a document, deleted ones included, at three times the active limit (#136)
(pass) RequestDocumentAttachmentSchema > accepts multipart strings for expected_version and trims the title [0.20ms]
(pass) RequestDocumentAttachmentSchema > rejects a bad version, a bad key, title bounds, and unknown fields [0.08ms]
(pass) ResponseDocumentAttachmentSchema > parses metadata and keeps the tombstone nullable [0.25ms]
(pass) ResponseDocumentAttachmentSchema > rejects an unknown MIME type, a size above 50 MiB, and an internal file key [0.04ms]
(pass) ResponseDocumentAttachmentSchema > download response carries a URL and an expiry time [0.20ms]
(pass) ParamDocumentAttachmentSchema > requires the owner slug and the attachment slug [0.09ms]

src/inventory/stock-condition/stock-condition.schema.test.ts:
(pass) stock condition enums > RM allows GOOD/HOLD/REJECT and FG has no HOLD [0.03ms]
(pass) stock condition enums > warehouse role and document enums match the contract
(pass) stock quantity rules > RM quantity is 0.01 to 1,000,000,000 with at most two decimals [0.04ms]
(pass) stock quantity rules > RM nonnegative quantity accepts zero but keeps the two-decimal rule [0.02ms]
(pass) stock quantity rules > FG quantity is a positive integer; the nonnegative form accepts zero [0.02ms]
(pass) response balance quantities > FG balance is a nonnegative integer above the command cap, up to the safe integer limit [0.04ms]
(pass) response balance quantities > RM balance is a nonnegative two-decimal number above the command cap [0.04ms]
(pass) response balance quantities > the command quantities keep the 1,000,000,000 cap [0.01ms]
(pass) stock text and date rules > business date is a real YYYY-MM-DD calendar date [0.07ms]
(pass) stock text and date rules > reason is trimmed 1-500 and notes are trimmed up to 2,000 [0.02ms]
(pass) ResponseStockConditionSchema > parses an RM document and converts created_at to Date [1.08ms]
(pass) ResponseStockConditionSchema > an FG document cannot carry HOLD and must keep integer quantities [0.31ms]
(pass) ResponseStockConditionSchema > balances and movement balances may exceed the command cap; the document qty may not [0.07ms]
(pass) ResponseStockConditionSchema > rejects a response without condition fields, a bad version, or an unknown location type [0.12ms]
(pass) QueryStockConditionSchema and ParamStockConditionSchema > query applies list defaults and parses URL strings [0.30ms]
(pass) QueryStockConditionSchema and ParamStockConditionSchema > query rejects take above 100, page 0, and unknown sort or filter values [0.07ms]
(pass) QueryStockConditionSchema and ParamStockConditionSchema > param requires a trimmed slug of 1-255 characters [0.03ms]

src/inventory/issuance/issuance.schema.test.ts:
(pass) issuance contract exports > exports four schema and DTO pairs for FG issuance [0.02ms]
(pass) issuance contract exports > exports four schema and DTO pairs for RM issuance
(pass) issuance contract exports > exports four schema and DTO pairs for issuance channels
(pass) issuance quantity contracts > accepts representative FG integer request [0.27ms]
(pass) issuance quantity contracts > rejects decimal FG issuance quantities [0.02ms]
(pass) issuance quantity contracts > accepts finite nonnegative RM quantities with at most two decimals [0.20ms]
(pass) issuance quantity contracts > rejects invalid RM JSON quantities [0.04ms]
(pass) issuance quantity contracts > rejects non-number RM JSON quantities [0.03ms]
(pass) issuance quantity contracts > validates normalized RM CSV quantities with the same precision rules [0.15ms]
(pass) FG contract behavior > parses representative list, rekap, and lock contracts [1.21ms]
(pass) FG contract behavior > preserves CODE,QTY import behavior and status result semantics [0.24ms]
(pass) RM contract behavior > requires stable RM identity and representative response fields [0.33ms]
(pass) RM contract behavior > parses eligibility query booleans [0.04ms]
(pass) RM contract behavior > bounds bulk eligibility actions to 1 through 500 slugs [0.21ms]
(pass) RM contract behavior > defaults create eligibility without injecting it into partial updates [0.32ms]
(pass) boolean query filters > parses issuance channel active true and false exactly [0.09ms]
(pass) boolean query filters > retains native booleans for channel and RM filters [0.01ms]
(pass) issuance import contracts > uses exactly BARCODE,QTY for RM issuance imports [0.01ms]
(pass) issuance import contracts > rejects formula-like RM barcodes but accepts ordinary barcodes [0.04ms]
(pass) issuance import contracts > normalizes barcode whitespace before formula validation [0.12ms]
(pass) issuance import contracts > parses trimmed case-insensitive OTHERS values [0.30ms]
(pass) issuance import contracts > preserves blank OTHERS as undefined [0.02ms]
(pass) issuance import contracts > preserves RM CSV blank numeric defaults and optional z value [0.02ms]
(pass) issuance import contracts > parses FALSE and rejects invalid OTHERS values [0.03ms]

src/inventory/fg/fg-report.schema.test.ts:
(pass) FG report preserves scope, slug IDs and canonical columns [9.28ms]
(pass) FG response is a flat exact table with allowed keys [0.27ms]
(pass) FG report columns match existing import and export headers [0.02ms]
(pass) FG report reuses its exact filter and sort validators [0.22ms]

src/inventory/fg/fg.schema.test.ts:
(pass) FG lifecycle statuses > accepts PENDING across create, update, query and response [0.96ms]
(pass) FG lifecycle statuses > accepts ACTIVE across create, update, query and response [0.14ms]
(pass) FG lifecycle statuses > accepts FAVOURITE across create, update, query and response [0.13ms]
(pass) FG lifecycle statuses > accepts DISCONTINUE across create, update, query and response [0.11ms]
(pass) FG lifecycle statuses > accepts NEW_LAUNCHING across create, update, query and response [0.10ms]
(pass) FG lifecycle statuses > rejects invalid status DISCONTINUED [0.02ms]
(pass) FG lifecycle statuses > rejects invalid status NEW LAUNCHING
(pass) FG lifecycle statuses > rejects invalid status discontinue
(pass) FG lifecycle statuses > rejects invalid status INVALID
(pass) FG bulk status contract > accepts 500 entries and preserves duplicate slugs for the server to deduplicate [0.14ms]
(pass) FG bulk status contract > rejects invalid requests 0
(pass) FG bulk status contract > rejects invalid requests 1
(pass) FG bulk status contract > rejects invalid requests 2
(pass) FG bulk status contract > rejects invalid requests 3
(pass) FG bulk status contract > rejects invalid requests 4
(pass) FG bulk status contract > rejects invalid requests 5
(pass) FG bulk status contract > rejects invalid requests 6
(pass) FG bulk status contract > rejects invalid requests 7
(pass) FG bulk status contract > rejects invalid requests 8
(pass) FG bulk status contract > parses the changed count and both blocker reasons [0.28ms]
(pass) FG response forecast group membership > requires an explicit grouped or ungrouped value [0.03ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the request keeps %s [0.01ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the request keeps %s
(pass) FG paired FG stock setting (README F1–F3, H06) > the request leaves an omitted value undefined, so an edit keeps the stored value [0.01ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the request rejects the non-boolean "true" with an Indonesian message [0.04ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the request rejects the non-boolean 1 with an Indonesian message [0.01ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the request rejects the non-boolean 0 with an Indonesian message
(pass) FG paired FG stock setting (README F1–F3, H06) > the request rejects the non-boolean null with an Indonesian message
(pass) FG paired FG stock setting (README F1–F3, H06) > the request rejects the non-boolean {} with an Indonesian message
(pass) FG paired FG stock setting (README F1–F3, H06) > the FG Builder request inherits the field through RequestFGSchema [0.31ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the response keeps %s [0.01ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the response keeps %s
(pass) FG paired FG stock setting (README F1–F3, H06) > the response field is optional, so a row without it still parses
(pass) FG paired FG stock setting (README F1–F3, H06) > the response rejects the non-boolean "true" [0.01ms]
(pass) FG paired FG stock setting (README F1–F3, H06) > the response rejects the non-boolean 1
(pass) FG paired FG stock setting (README F1–F3, H06) > the response rejects the non-boolean null
(pass) FG paired RM contract > parses a row without a paired RM and a row with a live or trashed paired RM [0.13ms]
(pass) FG paired RM contract > rejects an invalid paired RM on the row 0 [0.01ms]
(pass) FG paired RM contract > rejects an invalid paired RM on the row 1
(pass) FG paired RM contract > rejects an invalid paired RM on the row 2
(pass) FG paired RM contract > rejects an invalid paired RM on the row 3
(pass) FG paired RM contract > parses the delete response with and without a trashed paired RM [0.18ms]
(pass) FG paired RM contract > parses the paired RM in use details from 1 to 20 FG codes [0.13ms]
(pass) FG paired RM contract > rejects invalid paired RM in use details 0
(pass) FG paired RM contract > rejects invalid paired RM in use details 1
(pass) FG paired RM contract > rejects invalid paired RM in use details 2
(pass) FG paired RM contract > rejects invalid paired RM in use details 3
(pass) FG paired RM contract > rejects invalid paired RM in use details 4
(pass) FG paired RM contract > rejects invalid paired RM in use details 5
(pass) FG paired RM contract > rejects invalid paired RM in use details 6
(pass) FG code spreadsheet safety > RequestFGSchema rejects 'FG-001 [0.01ms]
(pass) FG code spreadsheet safety > RequestFGSchema rejects =1+1
(pass) FG code spreadsheet safety > RequestFGSchema rejects +SUM(A1:A2)
(pass) FG code spreadsheet safety > RequestFGSchema rejects -1+1
(pass) FG code spreadsheet safety > RequestFGSchema rejects @cmd
(pass) FG code spreadsheet safety > RequestFGSchema rejects 	=1+1
(pass) FG code spreadsheet safety > RequestFGSchema rejects
=1+1
(pass) FG code spreadsheet safety > FGImportRowSchema rejects 'FG-001 [0.29ms]
(pass) FG code spreadsheet safety > FGImportRowSchema rejects =1+1
(pass) FG code spreadsheet safety > FGImportRowSchema rejects +SUM(A1:A2)
(pass) FG code spreadsheet safety > FGImportRowSchema rejects -1+1
(pass) FG code spreadsheet safety > FGImportRowSchema rejects @cmd
(pass) FG code spreadsheet safety > FGImportRowSchema rejects 	=1+1
(pass) FG code spreadsheet safety > FGImportRowSchema rejects
=1+1
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects 'FG-001 [0.04ms]
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects =1+1
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects +SUM(A1:A2)
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects -1+1
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects @cmd
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects 	=1+1
(pass) FG code spreadsheet safety > FGIssuanceImportRowSchema rejects
=1+1
(pass) FG percentage bounds > accepts CRUD percentage value %s [0.02ms]
(pass) FG percentage bounds > accepts CRUD percentage value %s
(pass) FG percentage bounds > accepts CRUD percentage value %s
(pass) FG percentage bounds > accepts CRUD percentage value %s
(pass) FG percentage bounds > rejects CRUD percentage value %s [0.02ms]
(pass) FG percentage bounds > rejects CRUD percentage value %s
(pass) FG percentage bounds > accepts import percentage value %s [0.01ms]
(pass) FG percentage bounds > accepts import percentage value %s
(pass) FG percentage bounds > accepts import percentage value %s
(pass) FG percentage bounds > accepts import percentage value %s
(pass) FG percentage bounds > rejects import percentage value %s [0.02ms]
(pass) FG percentage bounds > rejects import percentage value %s [0.01ms]
(pass) FG percentage bounds > parses CSV numeric strings while preserving blank defaults and optionals [0.03ms]
(pass) FG request validation messages > returns Bahasa Indonesia messages for invalid required and numeric fields [0.06ms]
(pass) FG request validation messages > keeps empty category and unit as strings after trimming [0.06ms]
(pass) FG create forecast group assignment > preserves assignment in the create contract [0.13ms]
(pass) FG create forecast group assignment > rejects invalid assignment 0 [0.02ms]
(pass) FG create forecast group assignment > rejects invalid assignment 1
(pass) FG create forecast group assignment > rejects invalid assignment 2
(pass) FG create forecast group assignment > rejects invalid assignment 3
(pass) FG create forecast group assignment > rejects invalid assignment 4
(pass) FG create forecast group assignment > rejects invalid assignment 5
(pass) FG create forecast group assignment > allows an incomplete role for settings diagnostics [0.01ms]
(pass) FG category slug and actual size query > trims category and parses URL size while preserving legacy IDs [0.03ms]
(pass) FG category slug and actual size query > accepts absent filters and numeric size [0.02ms]
(pass) FG category slug and actual size query > rejects invalid category slug
(pass) FG category slug and actual size query > rejects invalid category slug
(pass) FG category slug and actual size query > rejects invalid category slug aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
(pass) FG category slug and actual size query > rejects invalid actual size  [0.02ms]
(pass) FG category slug and actual size query > rejects invalid actual size abc
(pass) FG category slug and actual size query > rejects invalid actual size 0
(pass) FG category slug and actual size query > rejects invalid actual size -1
(pass) FG category slug and actual size query > rejects invalid actual size 1.5
(pass) FG category slug and actual size query > rejects invalid actual size %s
(pass) FG category slug and actual size query > rejects invalid actual size %s
(pass) FG category slug and actual size query > rejects invalid actual size %s
(pass) FG category slug and actual size query > accepts maximum category length and rejects non-string category [0.02ms]
(pass) ResponseFGCleanSchema > accepts purge and skipped counts [0.07ms]
(pass) ResponseFGCleanSchema > accepts a zero purge with skips
(pass) ResponseFGCleanSchema > rejects {"count":-1,"skipped_count":0}
(pass) ResponseFGCleanSchema > rejects {"count":1}
(pass) ResponseFGCleanSchema > rejects {"count":1.5,"skipped_count":0}
(pass) ResponseFGCleanSchema > rejects {"count":"1","skipped_count":0}
(pass) ResponseFGCleanSchema > rejects {"count":1,"skipped_count":-1}
(pass) FG paired RM link contract (README P1–P5, AB11) > RequestFGPairedRmSchema accepts both modes [0.10ms]
(pass) FG paired RM link contract (README P1–P5, AB11) > RequestFGPairedRmSchema refuses an unknown mode, an extra field, and an RM slug in NEW mode [0.04ms]
(pass) FG paired RM link contract (README P1–P5, AB11) > the pair error codes are stable
(pass) FG paired RM link contract (README P1–P5, AB11) > RMBarcodeTakenDetailsSchema names the RM and refuses extra keys [0.11ms]
(pass) FG pair at create and delete option (README PC1, PC3, TD1, TD4, AB26) > RequestFGSchema accepts no pair, mode EXISTING, and mode NEW [0.04ms]
(pass) FG pair at create and delete option (README PC1, PC3, TD1, TD4, AB26) > RequestFGSchema refuses an RM slug in mode NEW and an unknown mode [0.02ms]
(pass) FG pair at create and delete option (README PC1, PC3, TD1, TD4, AB26) > QueryFGDeleteSchema defaults to true and parses the string values [0.06ms]
(pass) FG pair at create and delete option (README PC1, PC3, TD1, TD4, AB26) > ResponseFGDeleteSchema parses with and without released_rm [0.02ms]

src/inventory/rm/rm-report.schema.test.ts:
(pass) RM report preserves scope, slug IDs and canonical columns [8.64ms]
(pass) RM response is a flat exact table with allowed keys [0.23ms]
(pass) RM report columns match existing import and export headers [0.02ms]
(pass) RM report reuses its exact filter and sort validators [0.10ms]

src/inventory/rm/rm.schema.test.ts:
(pass) RM forecast param field > import fragrance capability cannot be supplied as a string [0.11ms]
(pass) RM forecast param field > RM edit capability is a strict optional boolean [0.06ms]
(pass) RM forecast param field > supplier unit_price accepts up to 4 decimals and rejects a fifth (no silent rounding) [0.08ms]
(pass) RM forecast param field > RM import PRICE accepts up to 4 decimals and rejects a fifth [0.02ms]
(pass) RM forecast param field > RequestRMSchema rejects more than one preferred supplier [0.03ms]
(pass) RM forecast param field > RequestRMSchema accepts an optional z_value override [0.01ms]
(pass) RM forecast param field > RequestRMSchema still accepts omitting z_value entirely
(pass) RM forecast param field > RequestRMSchema preserves omitted z_value for the service layer default [0.01ms]
(pass) RM forecast param field > ResponseRMSchema includes a nullable z_value [0.41ms]
(pass) RM supplier link currency (BR1, BR3, AB1) > AB1: a request refuses a currency outside SupplierCurrency [0.04ms]
(pass) RM supplier link currency (BR1, BR3, AB1) > a request keeps the link currency, also when it differs from the supplier currency [0.02ms]
(pass) RM supplier link currency (BR1, BR3, AB1) > AC3: a request refuses a supplier row without currency (H06) [0.02ms]
(pass) RM supplier link currency (BR1, BR3, AB1) > a response carries the link currency next to supplier_currency [0.24ms]
(pass) RM supplier link currency (BR1, BR3, AB1) > a response refuses a currency outside SupplierCurrency [0.01ms]
(pass) RM supplier link currency (BR1, BR3, AB1) > a response refuses a supplier row without currency (H06) [0.02ms]
(pass) RM pair filters and is_paired (FG paired RM link P3, N2) > QueryRMSchema parses paired and an exact barcode [0.03ms]
(pass) RM pair filters and is_paired (FG paired RM link P3, N2) > QueryRMSchema refuses a barcode over 50 characters [0.02ms]
(pass) RM pair filters and is_paired (FG paired RM link P3, N2) > ResponseRMSchema parses a row with and without is_paired [0.05ms]

src/purchase/receipt/receipt.schema.test.ts:
(pass) Purchase Receipt shared contract > accepts an idempotent receipt request [0.35ms]
(pass) Purchase Receipt shared contract > accepts an optional over-receipt reason without a client over-receipt flag [0.03ms]
(pass) Purchase Receipt shared contract > rejects the removed nested is_over_receipt flag [0.02ms]
(pass) Purchase Receipt shared contract > rejects string numeric inputs in request body [0.03ms]
(pass) Purchase Receipt shared contract > derives a full-line reversal request [0.15ms]
(pass) Purchase Receipt shared contract > validates the immutable receipt response and public param [0.85ms]
(pass) Purchase Receipt QC links (additive) > a legacy receipt without QC fields still parses [0.03ms]
(pass) Purchase Receipt QC links (additive) > a QC receipt links its Incoming, lot, and immutable count corrections [0.41ms]

src/purchase/po/po-deletion-audit.test.ts:
(pass) deleted draft audit contract > normalizes pagination and rejects invalid bounds [0.17ms]
(pass) deleted draft audit contract > normalizes dates and validates snapshot JSON [0.44ms]

src/purchase/po/po.discount.schema.test.ts:
(pass) po-discount: a discount charge is sent with a positive value (BR2, AB1) > accepts a FIXED and a PERCENT discount charge as a normal charge [0.22ms]
(pass) po-discount: a discount charge is sent with a positive value (BR2, AB1) > refuses a negative or zero fixed_amount [0.07ms]
(pass) po-discount: a discount charge is sent with a positive value (BR2, AB1) > refuses a negative, zero, or above-100 percent_value [0.04ms]
(pass) po-discount: a discount charge is sent with a positive value (BR2, AB1) > drops a client treatment, billed_by, or amount inside a charge (AB2 schema part) [0.02ms]
(pass) po-discount: PO response (BR7, H06) > a charge row carries the treatment DISCOUNT with a positive amount [0.28ms]
(pass) po-discount: PO response (BR7, H06) > charge_discount is an optional PO-level amount pair [1.72ms]
(pass) po-discount: PO response (BR7, H06) > charge_discount refuses a negative amount and an unknown key [0.10ms]
(pass) po-discount: PO response (BR7, H06) > charge_breakdown keeps its five keys (L034) [0.04ms]
(pass) po-discount: compatibility with the pre-discount schema (AC25, AC31) > AC25: a list item and a detail without a discount pass the frozen pre-discount schema [1.48ms]
(pass) po-discount: compatibility with the pre-discount schema (AC25, AC31) > the frozen pre-discount schema refuses the value DISCOUNT (the H06 break that the Rollout reload covers) [0.05ms]
(pass) po-discount: compatibility with the pre-discount schema (AC25, AC31) > AC31: a detail with a discount passes the frozen schema with only DISCOUNT added; charge_discount is dropped [0.64ms]
(pass) po-discount: compatibility with the pre-discount schema (AC25, AC31) > the two frozen copies differ only by the header and the charge treatment enum [0.44ms]
(pass) po-discount: error codes (api.md) > adds PO_DISCOUNT_EXCEEDS_SUBTOTAL to the PO lifecycle codes [0.01ms]

src/purchase/po/po.schema.test.ts:
(pass) Purchase Order shared contract > public PO percentage consumers accept 0.01 [0.17ms]
(pass) Purchase Order shared contract > public PO percentage consumers accept 33.33
(pass) Purchase Order shared contract > public PO percentage consumers accept 100
(pass) Purchase Order shared contract > public PO percentage consumers reject 0.001 [0.02ms]
(pass) Purchase Order shared contract > public PO percentage consumers reject 33.333
(pass) Purchase Order shared contract > public PO percentage consumers reject 99.999
(pass) Purchase Order shared contract > accepts and retains an existing payment-term slug [0.02ms]
(pass) Purchase Order shared contract > AMENDED timeline records ETA before and after with null supported [0.48ms]
(pass) Purchase Order shared contract > AMENDED timeline rejects obsolete total-only snapshots [0.05ms]
(pass) Purchase Order shared contract > requires a Supplier-derived category only in PO responses [0.01ms]
(pass) Purchase Order shared contract > accepts an IDR manual draft [0.64ms]
(pass) Purchase Order shared contract > allows an internal draft command to omit a warehouse but rejects an explicit null [0.04ms]
(pass) Purchase Order shared contract > accepts the Phase 0 pending approval status in a PO response
(pass) Purchase Order shared contract > retains ORDERED as a historical change-type value
(pass) Purchase Order shared contract > accepts sync_master_price as a boolean request command [0.03ms]
(pass) Purchase Order shared contract > rejects string sync_master_price values [0.02ms]
(pass) Purchase Order shared contract > rejects a raw material duplicated across PO items [0.04ms]
(pass) Purchase Order shared contract > rejects quantity precision above two decimals [0.02ms]
(pass) Purchase Order shared contract > accepts a zero unit_price for a free sample line [0.02ms]
(pass) Purchase Order shared contract > accepts unit_price up to four decimals and rejects a fifth [0.04ms]
(pass) Purchase Order shared contract > rejects manual_qty precision above two decimals [0.02ms]
(pass) Purchase Order shared contract > rejects string numeric inputs in request body [0.14ms]
(pass) Purchase Order shared contract > derives order and explicit cancellation requests [0.35ms]
(pass) Purchase Order shared contract > derives a strict header-only amend request [0.16ms]
(pass) Purchase Order shared contract > rejects duplicate item_slug across cancellations [0.04ms]
(pass) Purchase Order shared contract > rejects duplicate work_order_id inside one item's allocation_cancellations [0.03ms]
(pass) Purchase Order shared contract > rejects duplicate work_order_id inside one item's allocations [0.11ms]
(pass) Purchase Order shared contract > strips removed open_only and accepts every exact PO status [0.29ms]
(pass) Purchase Order shared contract > accepts only canonical Purchase Order list scopes [0.03ms]
(pass) Purchase Order shared contract > derives delete draft request from expected version [0.04ms]
(pass) Purchase Order shared contract > validates list query and public slug [0.08ms]
(pass) Purchase Order shared contract > accepts only exact Supplier-derived category list filters [0.03ms]
(pass) Purchase Order shared contract > parses pagination from URL query strings [0.02ms]
(pass) Purchase Order shared contract > accepts every table page size up to 500 [0.02ms]
(pass) Purchase Order shared contract > PO detail receipt history exposes reversal and reversibility links [0.67ms]
(pass) Purchase Order shared contract > parses a full PO detail response with typed timeline [0.89ms]
(pass) Purchase Order shared contract > requires historical missing quantities in PO line and total responses [0.07ms]
(pass) Purchase Order shared contract > parses a free-sample detail line with zero unit_price [0.05ms]
(pass) Purchase Order shared contract > accepts estimated arrival dates on regular PO items [0.03ms]
(pass) purchase order charge & payment enums > charge type accepts PERCENT and FIXED only [0.01ms]
(pass) purchase order charge & payment enums > charge treatment has the five values, DISCOUNT last (po-discount G12)
(pass) purchase order charge & payment enums > aggregate payment status has three states [0.02ms]
(pass) purchase order charge & payment enums > per-term status has two states
(pass) purchase order charge & payment enums > change type gains the two new audit kinds
(pass) PurchaseOrderChargeInputSchema > accepts percent and fixed charges [0.02ms]
(pass) PurchaseOrderChargeInputSchema > rejects invalid charge shape [0.03ms]
(pass) PurchaseOrderPaymentTermInputSchema > requires a positive percent and absolute due date [0.03ms]
(pass) PurchaseOrderPaymentTermInputSchema > payment terms must total exactly 100 percent when supplied [0.08ms]
(pass) pay endpoint and response contracts > validates pay params, body, and payment status query [0.12ms]
(pass) pay endpoint and response contracts > parses charge and payment term responses [0.22ms]
(pass) pay endpoint and response contracts > parses new timeline entries using the existing timeline wire shape [0.34ms]
(pass) pay endpoint and response contracts > requires a strict unpay request with a bounded reason [0.08ms]
(pass) pay endpoint and response contracts > requires non-null paid snapshot and nonblank reason for unpay timeline [0.21ms]
(pass) pay endpoint and response contracts > provides category-specific pay permissions [0.01ms]
(pass) Purchase Order approval Phase 1 contract > parses approval inbox defaults and strict query boundaries [0.17ms]
(pass) Purchase Order approval Phase 1 contract > corrects the approval timeline union [0.16ms]
(pass) Purchase Order approval Phase 1 contract > parses detail-only approval history fields [0.91ms]
(pass) Purchase Order approval Phase 1 contract > rate lock header keys are required; the old correction count is dropped [0.08ms]
(pass) Purchase Order approval Phase 1 contract > list row accepts correction_requested, rate_locked and exchange_rate_history_id [0.03ms]
(pass) Purchase Order line contract > requires a lifecycle status and parses URL numbers [0.25ms]
(pass) Purchase Order line contract > accepts every table page size up to 500 [0.02ms]
(pass) Purchase Order line contract > rejects non-lifecycle status "DRAFT" [0.01ms]
(pass) Purchase Order line contract > rejects non-lifecycle status "PENDING_APPROVAL"
(pass) Purchase Order line contract > rejects scope, unknown fields and take above 500 [0.02ms]
(pass) Purchase Order line contract > accepts every PO list filter except scope [0.02ms]
(pass) Purchase Order line contract > parses a valid line row into dates [0.66ms]
(pass) Purchase Order line contract > keeps every PO list filter except scope so the item view never drops one [0.02ms]
(pass) Purchase Order line contract > rejects unknown fields inside nested RM and supplier objects [0.04ms]
(pass) Purchase Order line contract > rejects unknown fields and detail-only line fields [0.04ms]
(pass) AMENDED timeline audit > legacy ETA-only rows still parse [0.03ms]
(pass) AMENDED timeline audit > price, currency, charge and total snapshots parse [0.28ms]
(pass) AMENDED timeline audit > PurchaseOrderAmendAuditSchema rejects unknown keys
(pass) AMENDED timeline audit > detail supplier currency is optional [0.01ms]
(pass) charge category contract > charge input requires category_slug [0.03ms]
(pass) charge category contract > charge response carries category snapshot [0.02ms]
(pass) charge category contract > PO response requires supplier payable and accepts an optional breakdown [0.11ms]
(pass) charge category contract > AMENDED audit keeps accepting legacy charge entries and the new category fields [0.03ms]
(pass) payment term documents on the PO contract > documents are optional on a term [0.22ms]
(pass) payment term documents on the PO contract > document timeline entries parse [0.29ms]
(pass) QC supplier coverage summary on PO responses (additive) > a count shortage is a signed adjustment; supplier open quantity stays nonnegative [0.19ms]
(pass) QC supplier coverage summary on PO responses (additive) > PO header and items accept the QC summary and keep parsing without it [0.08ms]
(pass) QC supplier coverage summary on PO responses (additive) > receipt summaries link the QC Incoming and lot when present [0.14ms]
(pass) QC supplier coverage summary on PO responses (additive) > PO line accepts the QC summary and keeps parsing without it [0.04ms]
(pass) ResponsePurchaseOrderSchema viewer_can_decide (#110) > accepts a boolean from the detail endpoint
(pass) ResponsePurchaseOrderSchema viewer_can_decide (#110) > stays optional so list items omit it
(pass) ResponsePurchaseOrderSchema viewer_can_decide (#110) > rejects a non-boolean value
(pass) po-draft-idempotency contract (N1, BR1, BR11) > the base request keeps a UUID idempotency_key [0.03ms]
(pass) po-draft-idempotency contract (N1, BR1, BR11) > the base request refuses a non-UUID idempotency_key [0.02ms]
(pass) po-draft-idempotency contract (N1, BR1, BR11) > the base request keeps the key optional, so replace and cancel do not need it [0.01ms]
(pass) po-draft-idempotency contract (N1, BR1, BR11) > the PO error codes include WORK_ORDER_ALLOCATION_OVERFLOW

src/purchase/po/po.wo-single-approval.schema.test.ts:
(pass) wo-single-approval: draft flags (BR11, H06) > draft create and replace accept both flags as optional booleans [0.09ms]
(pass) wo-single-approval: draft flags (BR11, H06) > omitted flags have no Zod default, so the service can keep the stored value [0.02ms]
(pass) wo-single-approval: RequestPurchaseOrderFinancialsSchema (AC33 schema part) > accepts charges, terms, or a flag alone [0.22ms]
(pass) wo-single-approval: RequestPurchaseOrderFinancialsSchema (AC33 schema part) > refuses a request with no change and unknown fields [0.04ms]
(pass) wo-single-approval: RequestPurchaseOrderFinancialsSchema (AC33 schema part) > omitted flags stay undefined [0.02ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > parses a detail with every new field [0.50ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > parses a list item with null detail-only fields [0.03ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > a response without no_additional_charges fails [0.04ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > a response without vat_exempt fails [0.03ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > a response without published_without_approval fails [0.07ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > a response without completeness_missing fails [0.04ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > a response without item_extras fails [0.03ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > a response without amend_choice_changes fails [0.03ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > null is accepted for the nullable detail-only fields [0.04ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > the baseline of the wrong-shape cases parses [0.03ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > no_additional_charges must be a boolean, not null [0.11ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > an item_extras entry needs both manual_reason and wo_open_qty [0.06ms]
(pass) wo-single-approval: ResponsePurchaseOrderSchema PO-level fields (N3) > amend_choice_changes.field accepts only the two flags [0.08ms]
(pass) wo-single-approval: compatibility with the main schemas (AC32) > a deployed web build parses the new detail and list responses with the main schema [1.51ms]
(pass) wo-single-approval: compatibility with the main schemas (AC32) > the frozen main schema still refuses an item-level field (the item schema is strict) [0.04ms]
(pass) wo-single-approval: error codes (api.md) > names the four new codes [0.01ms]

src/purchase/po/po.decimal-precision.test.ts:
(pass) Purchase and forecast decimal rules accept large valid values (#144) > PO quantity, nonnegative decimal, and positive money [1.30ms]
(pass) Purchase and forecast decimal rules accept large valid values (#144) > exchange rate with 6 decimals [0.02ms]
(pass) Purchase and forecast decimal rules accept large valid values (#144) > approval correction quantity and charge amount [0.58ms]
(pass) Purchase and forecast decimal rules accept large valid values (#144) > forecast final_forecast [0.08ms]

src/purchase/po/settings.schema.test.ts:
(pass) ResponsePurchaseSettingsSchema (BR9) > parses po_approval_enabled [0.07ms]
(pass) ResponsePurchaseSettingsSchema (BR9) > requires a boolean and rejects unknown fields [0.02ms]

src/purchase/po/po-prodev-source.schema.test.ts:
(pass) prodev-sources query > splits a comma-separated list into trimmed slugs [0.10ms]
(pass) prodev-sources query > accepts exactly 100 slugs and rejects 101 [0.10ms]
(pass) prodev-sources query > rejects missing, empty, blank-segment, and over-long input [0.06ms]
(pass) prodev-sources query > rejects a non-string value
(pass) prodev-sources response > accepts lines with and without Prodev allocations [0.21ms]
(pass) prodev-sources response > rejects a missing flag; the response stays non-strict (L034) [0.02ms]
(pass) L034: the strict PO item schema does not change > the PO response schema still rejects an unknown key on a line (strict stays strict) [0.02ms]

src/purchase/approval/correction-outcome.test.ts:
(pass) resolveCorrectionOutcome > APPLIED when current equals suggestion (2-dp tolerant) [0.08ms]
(pass) resolveCorrectionOutcome > UNCHANGED when current equals the snapshot [0.01ms]
(pass) resolveCorrectionOutcome > CHANGED when current differs from both
(pass) resolveCorrectionOutcome > REMOVED when the anchor disappeared [0.01ms]
(pass) resolveCorrectionOutcome > charge type flipped → CHANGED with null value
(pass) resolveCorrectionOutcome > due dates compare by day [0.01ms]
(pass) helpers > correctionValuesEqual: unit_price at 4 dp, other numbers at 2 dp, dates by day [0.01ms]
(pass) helpers > toCorrectionDay normalizes Date and ISO strings [0.02ms]
(pass) helpers > readCurrentCorrectionValue reports not_applicable for the other charge type
(pass) a 4-decimal current unit price is kept in the outcome value [0.01ms]

src/purchase/approval/approval.schema.test.ts:
(pass) Purchase approval shared contract > requires a correction reason [0.18ms]
(pass) Purchase approval shared contract > uses optimistic locking for approval [0.12ms]
(pass) Purchase approval shared contract > parses an immutable approval attempt with correction history [0.08ms]
(pass) RequestPurchaseOrderCorrectionSchema > accepts reason-only and anchored suggestions [0.12ms]
(pass) RequestPurchaseOrderCorrectionSchema > anchored rows reject client previous_value, target_id and wrong field types [0.10ms]
(pass) RequestPurchaseOrderCorrectionSchema > legacy row shape and header scope are rejected [0.07ms]
(pass) RequestPurchaseOrderCorrectionSchema > reason-only stays valid; 100 corrections pass and 101 are rejected [0.31ms]
(pass) RequestPurchaseOrderCorrectionSchema > enforces precision and ranges [0.33ms]
(pass) RequestPurchaseOrderCorrectionSchema > rejects duplicate anchor+field [0.02ms]
(pass) RequestPurchaseOrderCorrectionSchema > still requires a non-empty general reason [0.01ms]
(pass) approve + preview + correction response > approve no longer needs the previewed snapshot id but still accepts it from an old build [0.03ms]
(pass) approve + preview + correction response > preview carries the PO version it was computed for [0.44ms]
(pass) approve + preview + correction response > preview parses [0.02ms]
(pass) approve + preview + correction response > preview keeps its strict shape and allows a missing master snapshot [0.02ms]
(pass) approve + preview + correction response > correction response requires the anchored keys and an enum field [0.06ms]
(pass) approve + preview + correction response > correction response accepts a legacy row [0.02ms]
(pass) approval preview carries supplier payable and third-party totals [0.03ms]
(pass) wo-single-approval: submit and approve idempotency (BR13, T18 required step) > submit requires a UUID idempotency_key [0.09ms]
(pass) wo-single-approval: submit and approve idempotency (BR13, T18 required step) > approve requires a UUID idempotency_key

src/qc/attachment/attachment.schema.test.ts:
(pass) QC attachment contract > uses the term-document limits
(pass) QC attachment contract > upload accepts a multipart version string; delete needs a reason [0.33ms]
(pass) QC attachment contract > rejects a free owner id and an uploader field in the request [0.06ms]
(pass) QC attachment contract > response hides the file key and allows a tombstone [0.32ms]
(pass) QC attachment contract > param whitelists the owner type [0.10ms]

src/qc/handover/handover.schema.test.ts:
(pass) RequestQCHandoverSchema > accepts a draft of GOOD lots from one QC warehouse to one RM warehouse [0.32ms]
(pass) RequestQCHandoverSchema > rejects the same warehouse, a duplicate lot, and a zero quantity [0.07ms]
(pass) RequestQCHandoverSchema > rejects client status, revision, and approver fields [0.27ms]
(pass) RequestQCHandoverSchema > approval carries the expected version and revision [0.10ms]
(pass) RequestQCHandoverSchema > receive names the surrendering user; reverse needs physical return confirmation [0.24ms]
(pass) ResponseQCHandoverSchema > parses a detail with items and approval history of older revisions [1.50ms]
(pass) ResponseQCHandoverSchema > rejects an approval without revision or actor, and a response without revision [0.08ms]
(pass) ResponseQCHandoverPrintDataSchema > carries five signature positions, references, and the status watermark [0.58ms]
(pass) ResponseQCHandoverListSchema > parses the page envelope of the list endpoint [0.34ms]
(pass) ResponseQCHandoverListSchema > rejects a page without the query, with a bad count, or with a bad item [0.12ms]
(pass) QueryQCHandoverSchema and ParamQCHandoverSchema > parses the approval queue filter and pagination [0.03ms]
(pass) QueryQCHandoverSchema and ParamQCHandoverSchema > requires a slug param [0.02ms]
(pass) handover to FG contract (Kertas Tester) > destination_kind and item fg are optional and additive [0.08ms]

src/qc/issue/issue.schema.test.ts:
(pass) RequestQCIssueSchema > accepts a loan and a permanent consumption with a reason [0.50ms]
(pass) RequestQCIssueSchema > rejects an invalid type, purpose, or source condition [0.04ms]
(pass) RequestQCIssueSchema > Goods Issue takes GOOD or HOLD stock only and refuses REJECT [0.07ms]
(pass) RequestQCIssueSchema > purpose OTHER needs a detail; consumption needs a reason and has no due date [0.08ms]
(pass) RequestQCIssueSchema > a loan due date cannot be before the issue date [0.02ms]
(pass) RequestQCIssueSchema > rejects zero or imprecise quantities and a duplicate lot and condition [0.06ms]
(pass) RequestQCIssueSchema > rejects server-owned status and actors [0.03ms]
(pass) RequestQCIssueSchema > return and settlement items reference issue items once [0.29ms]
(pass) RequestQCIssueSchema > reverse needs a reason and a version [0.05ms]
(pass) ResponseQCIssueSchema > parses a detail with outstanding loan per item and its events [1.29ms]
(pass) ResponseQCIssueSchema > still parses a historic item that took REJECT stock [0.05ms]
(pass) ResponseQCIssueSchema > rejects a response without the loan summary or with a negative outstanding quantity [0.05ms]
(pass) ResponseQCIssueListSchema > parses the page envelope of the list endpoint [0.39ms]
(pass) ResponseQCIssueListSchema > rejects a page without the query, with a bad count, or with a bad item [0.13ms]
(pass) QueryQCIssueSchema and ParamQCIssueSchema > parses filters and pagination [0.03ms]
(pass) QueryQCIssueSchema and ParamQCIssueSchema > accepts the issue slug and an optional event slug [0.08ms]

src/qc/incoming/incoming.schema.test.ts:
(pass) QC enums > shared arrays match the Prisma enum values [0.04ms]
(pass) QC enums > enum schemas reject unknown values [0.01ms]
(pass) RequestQCIncomingSchema > accepts a create from one PO and one SJ [0.39ms]
(pass) RequestQCIncomingSchema > rejects a server-owned status, actor, or final received quantity on create [0.55ms]
(pass) RequestQCIncomingSchema > requires a UUID idempotency key and positive versions [0.19ms]
(pass) RequestQCIncomingSchema > keeps RM quantity precision and positive received quantity [0.05ms]
(pass) RequestQCIncomingSchema > validates the business date and rejects a duplicate item or supplier batch [0.08ms]
(pass) RequestQCIncomingSchema > count accepts a matching SJ tick, an actual zero with a reason, and rejects a duplicate lot [0.34ms]
(pass) RequestQCIncomingSchema > decision moves a positive total and needs a reason for REJECT [0.31ms]
(pass) RequestQCIncomingSchema > correction names one kind, one source event, and a reason [0.15ms]
(pass) ResponseQCIncomingSchema > parses a list projection and a detail with items, lots, and events [2.48ms]
(pass) ResponseQCIncomingSchema > rejects a response without the custody summary or with a negative balance [0.07ms]
(pass) ResponseQCIncomingSchema > lot reference keeps PO, SJ, and warehouse snapshots [0.02ms]
(pass) ResponseQCIncomingListSchema > parses the page envelope of the list endpoint [0.36ms]
(pass) ResponseQCIncomingListSchema > rejects a page without the query, with a bad count, or with a bad item [0.16ms]
(pass) QueryQCIncomingSchema and ParamQCIncomingSchema > parses URL numbers, defaults, and whitelisted sort [0.06ms]
(pass) QueryQCIncomingSchema and ParamQCIncomingSchema > requires a slug param [0.03ms]

src/forecast/recipe/materials/materials.schema.test.ts:
(pass) QueryRecipeMaterialSchema / ParamRecipeMaterialSchema > reuses the required BOM period fields [0.14ms]
(pass) QueryRecipeMaterialSchema / ParamRecipeMaterialSchema > param requires a nonempty trimmed rm_slug within 255 chars [0.05ms]
(pass) ResponseRecipeMaterialSchema > preserves supplier currency and rejects an unsupported currency [1.12ms]
(pass) ResponseRecipeMaterialSchema > omits commercial metadata when access is false and rejects smuggled fields [0.29ms]
(pass) ResponseRecipeMaterialSchema > requires commercial metadata when access is true, allowing a null price [0.06ms]
(pass) ResponseRecipeMaterialSchema > parses every allocation and incomplete totals row [0.03ms]
(pass) ResponseRecipeMaterialSchema > rejects non-finite stock values [0.03ms]
(pass) material totals hold one Safety Stock; the removed Outlet and Total fields are gone [0.03ms]

src/forecast/recipe/import/import.schema.test.ts:
(pass) recipe import contract > public preview drops worker-only master identity [0.26ms]
(pass) recipe import contract > preserves barcode leading zeroes and explicit flags [0.18ms]
(pass) recipe import contract > requires canonical mode and explicit CSV boolean tokens [0.11ms]
(pass) recipe import contract > rejects missing barcode and quantities outside exact storage precision [0.06ms]
(pass) recipe import contract > declares exact round-trip headers [0.01ms]
(pass) recipe import contract > CSV text marker round-trips =SUM(A1) [0.03ms]
(pass) recipe import contract > CSV text marker round-trips +1
(pass) recipe import contract > CSV text marker round-trips 	=1
(pass) recipe import contract > CSV text marker round-trips 'ERP-TEXT:literal
(pass) recipe import contract > CSV text marker round-trips 00123

src/inventory/issuance/fg/issuance.report.schema.test.ts:
(pass) FGIssuance strict membership [0.55ms]
(pass) FGIssuance public response [0.23ms]
(pass) FGIssuanceRekap strict membership [0.33ms]
(pass) FGIssuanceRekap public response [0.21ms]
(pass) FG issuance strict period and metadata boundaries [18.09ms]
(pass) FG dynamic period keys retain numeric bounds [0.08ms]
(pass) FG rekap requires its explicit period for both scopes [0.06ms]

src/inventory/issuance/rm/issuance.report.schema.test.ts:
(pass) RMIssuance strict membership [0.54ms]
(pass) RMIssuance public response [0.13ms]
(pass) RMIssuanceRekap strict membership [0.35ms]
(pass) RMIssuanceRekap public response [0.12ms]
(pass) RM issuance strict period and metadata boundaries [12.95ms]
(pass) RM dynamic period keys retain numeric bounds [0.07ms]
(pass) RM rekap requires its explicit period for both scopes [0.05ms]

src/inventory/fg/grouping/grouping.schema.test.ts:
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":null,"next":null} [0.14ms]
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":null,"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}} [0.01ms]
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":null} [0.08ms]
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"22222222-2222-4222-8222-222222222222","version":3,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"VIAL"}}
(pass) RequestFGGroupingChangeSchema > accepts explicit current/next boundaries: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":null}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {} [0.01ms]
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: null
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"},"extra":true}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2,"extra":true},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE","extra":true}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"invalid","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":"2"},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":0},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":1.5},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":"2","role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"INVALID"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE","mirror_source_fg_slug":"fg-source"}}
(pass) RequestFGGroupingChangeSchema > rejects malformed or inconsistent change: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":3,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > reports same-group version mismatch at next.version [0.04ms]
(pass) RequestFGGroupingChangeSchema > uses Indonesian messages: {} [0.05ms]
(pass) RequestFGGroupingChangeSchema > uses Indonesian messages: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"},"extra":true} [0.01ms]
(pass) RequestFGGroupingChangeSchema > uses Indonesian messages: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2,"extra":true},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE"}}
(pass) RequestFGGroupingChangeSchema > uses Indonesian messages: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":0,"role":"MAIN_BOTTLE"}} [0.01ms]
(pass) RequestFGGroupingChangeSchema > uses Indonesian messages: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"INVALID"}}
(pass) RequestFGGroupingChangeSchema > uses Indonesian messages: {"current":{"id":"11111111-1111-4111-8111-111111111111","version":2},"next":{"id":"11111111-1111-4111-8111-111111111111","version":2,"role":"MAIN_BOTTLE","mirror_source_fg_slug":1}}

src/inventory/fg/stock/stock.schema.test.ts:
(pass) RequestAdjustFGStockSchema > requires a UUID idempotency_key [0.27ms]
(pass) RequestAdjustFGStockSchema > does not accept stock_condition and keeps FG quantities whole [0.02ms]
(pass) RequestAdjustFGStockSchema > caps qty at 1,000,000,000 like the other FG stock commands (#143) [0.02ms]
(pass) ResponseFGStockSchema > adds GOOD/REJECT, physical, and available balances without HOLD [0.50ms]
(pass) ResponseFGStockSchema > rejects missing condition fields and fractional balances [0.05ms]
(pass) ResponseFGStockSchema > a negative GOOD balance from a stock document parses; REJECT stays nonnegative (BR19) [0.03ms]
(pass) ResponseFGStockSchema > aggregate balances above the command cap parse [0.29ms]
(pass) ResponseFGStockSchema > summary month cells carry GOOD/REJECT balances [0.03ms]
(pass) ResponseFGStockSchema > adjust response reports replay [0.19ms]
(pass) QueryFGStockSchema > filters by FG condition and rejects HOLD [0.17ms]
(pass) QueryFGStockSummarySchema period range (#140) > accepts YYYY-MM for period_month and period_month_to [0.14ms]
(pass) QueryFGStockSummarySchema period range (#140) > rejects a bad month format [0.02ms]
(pass) ResponseFGStockSchema last_balance (rm-stock BR8, H06) > is optional and nullable, so an older response still parses
(pass) ResponseFGStockSchema last_balance (rm-stock BR8, H06) > holds the month and the integer physical quantity of the latest earlier balance [0.08ms]

src/inventory/fg/builder/builder.schema.test.ts:
(pass) RequestFGBuilderSchema > V9: plain FG without recipe or pairing is valid [0.06ms]
(pass) RequestFGBuilderSchema > accepts recipe with EXISTING items [0.29ms]
(pass) RequestFGBuilderSchema > accepts mixed EXISTING and NEW items [0.23ms]
(pass) RequestFGBuilderSchema > V1: pairing without fg.unit is rejected [0.02ms]
(pass) RequestFGBuilderSchema > V2: pairing with fg.code over 50 chars is rejected [0.02ms]
(pass) RequestFGBuilderSchema > V3: paired_rm_suppliers without pairing is rejected [0.03ms]
(pass) RequestFGBuilderSchema > V4: duplicate EXISTING rm_slug is rejected [0.04ms]
(pass) RequestFGBuilderSchema > V5: duplicate NEW rm.name is rejected [0.04ms]
(pass) RequestFGBuilderSchema > V6: empty items without pairing is rejected [0.04ms]
(pass) RequestFGBuilderSchema > V6: empty items with pairing is valid [0.02ms]
(pass) RequestFGBuilderSchema > V7: two preferred suppliers is rejected [0.03ms]
(pass) RequestFGBuilderSchema > V8: 51 recipe items is rejected [0.04ms]
(pass) RequestFGBuilderSchema > V10: NEW item with rm.is_others=true is rejected [0.02ms]
(pass) RequestFGBuilderSchema > V11: paired_rm_quantity without pairing is rejected [0.01ms]
(pass) RequestFGBuilderSchema > V11: paired_rm_quantity of 0 is rejected [0.02ms]
(pass) RequestFGBuilderSchema > V11: paired_rm_quantity of 2 is valid [0.02ms]
(pass) RequestFGBuilderSchema > quantity with 7 decimals is rejected [0.02ms]
(pass) RequestFGBuilderSchema > EXISTING item carrying an rm object is rejected [0.02ms]
(pass) RequestFGBuilderSchema refuses the create pair field (README PC3) > fg.paired_rm is not accepted; the builder has its own pair fields [0.04ms]

src/inventory/rm/stock/stock.schema.test.ts:
(pass) RequestAdjustRMStockSchema > requires a UUID idempotency_key [0.25ms]
(pass) RequestAdjustRMStockSchema > targets GOOD on the server: stock_condition is not accepted [0.02ms]
(pass) RequestAdjustRMStockSchema > RM quantity keeps at most two decimals [0.03ms]
(pass) ResponseRMStockSchema > keeps total and qty as physical and adds condition and available balances [0.53ms]
(pass) ResponseRMStockSchema > rejects a response without condition fields or with a negative balance [0.06ms]
(pass) ResponseRMStockSchema > aggregate balances above the command cap parse with two decimals [0.31ms]
(pass) ResponseRMStockSchema > summary month cells carry condition balances next to total_qty [0.03ms]
(pass) ResponseRMStockSchema > adjust response reports replay [0.17ms]
(pass) QueryRMStockSchema > filters by RM condition [0.08ms]
(pass) QueryRMStockSummarySchema period range (#140) > accepts YYYY-MM for period_month and period_month_to [0.07ms]
(pass) QueryRMStockSummarySchema period range (#140) > rejects a bad month format [0.02ms]
(pass) ResponseRMStockSchema last_balance (rm-stock BR8, H06) > is optional and nullable, so an older response still parses
(pass) ResponseRMStockSchema last_balance (rm-stock BR8, H06) > holds the month and the physical quantity of the latest earlier balance [0.04ms]

src/purchase/po/candidates/candidates.schema.test.ts:
(pass) canonical purchase RM candidate contract > candidate contract is available from one canonical module [0.97ms]
(pass) canonical purchase RM candidate contract > bucket remaining_qty is optional and nonnegative (audit #5, #6) [0.17ms]
(pass) canonical purchase RM candidate contract > candidate add-to-draft accepts a 4-decimal master price and rejects a fifth decimal [0.26ms]
(pass) canonical purchase RM candidate contract > candidate add-to-draft requires a UUID idempotency_key (Codex r1 A-F3) [0.03ms]
(pass) canonical purchase RM candidate contract > candidate add-to-draft remains discriminated by currency [0.28ms]
(pass) canonical purchase RM candidate contract > accepts IDR and requires exchange snapshots for foreign currencies [0.06ms]
(pass) canonical purchase RM candidate contract > rejects coercion, IDR exchange fields, and unknown fields [0.08ms]
(pass) canonical purchase RM candidate contract > parses a supplier comparison payload and rejects nullable supplier codes [0.24ms]
(pass) canonical purchase RM candidate contract > supplier row names the draft that Add To PO merges into, with its rate [0.11ms]
(pass) canonical purchase RM candidate contract > validates bucket supplier fields and source [0.36ms]
(pass) canonical purchase RM candidate contract > correction delete request is strict and requires an existing version [0.18ms]
(pass) canonical purchase RM candidate contract > approve and correction requests are strict and versioned [0.26ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > an old bucket without work_order_source still parses [0.01ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > accepts the GENERAL source [0.07ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > accepts the PRODEV source with the Projection name, FG names, and finished flag [0.13ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > a Prodev bucket carries correction null [0.02ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > rejects an unknown kind and a PRODEV source without its fields [0.06ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > the source and the bucket stay non-strict, so a later additive key does not break an old client (L034) [0.02ms]
(pass) prodev: work_order_source on the bucket (BR11, H06) > SELF_APPROVAL is a bulk approve code, and a FAILED row with it parses (BR21, N9) [0.24ms]
(pass) forecast-discontinue: DISCONTINUE work_order_source (BR11, H06) > accepts the DISCONTINUE source with correction null [0.03ms]
(pass) forecast-discontinue: DISCONTINUE work_order_source (BR11, H06) > GENERAL, PRODEV, and a bucket without a source still parse [0.03ms]
(pass) forecast-discontinue: DISCONTINUE work_order_source (BR11, H06) > the DISCONTINUE source stays non-strict for a later additive key (L034)
(pass) wo-single-approval: bulk WO approve (BR2, AB2) > accepts 1 to 100 rows and rejects 0 or 101 [0.19ms]
(pass) wo-single-approval: bulk WO approve (BR2, AB2) > rejects a duplicate work_order_id at the row path [0.03ms]
(pass) wo-single-approval: bulk WO approve (BR2, AB2) > is strict: month and year come from the WO row, not the request [0.02ms]
(pass) wo-single-approval: bulk WO approve (BR2, AB2) > code enum holds the api.md codes in check order, SELF_APPROVAL last (N9)
(pass) wo-single-approval: bulk WO approve (BR2, AB2) > parses a partial result in request order [0.21ms]
(pass) wo-single-approval: bulk WO approve (BR2, AB2) > rejects a failed row without a code or an approved row with a code [0.04ms]

src/purchase/po/term-document/term-document.schema.test.ts:
(pass) term document contract > constants [0.02ms]
(pass) term document contract > request requires a known type and a trimmed 1–120 char title [0.18ms]
(pass) term document contract > delete requires a 1–500 char reason [0.07ms]
(pass) term document contract > params [0.13ms]
(pass) term document contract > responses parse ISO dates and are strict [0.08ms]
(pass) term document contract > no coercion of numbers [0.02ms]

src/purchase/po/amend/amend.schema.test.ts:
(pass) RequestPurchaseOrderAmendSchema > accepts an ETA-only amend [0.29ms]
(pass) RequestPurchaseOrderAmendSchema > accepts price, charges and nominal terms together [0.28ms]
(pass) RequestPurchaseOrderAmendSchema > requires at least one amendable section [0.03ms]
(pass) RequestPurchaseOrderAmendSchema > rejects unknown fields such as notes, supplier, and a line manual_qty [0.05ms]
(pass) RequestPurchaseOrderAmendSchema > rejects an empty items array [0.01ms]
(pass) RequestPurchaseOrderAmendSchema > rejects duplicate item slugs and duplicate term slugs [0.08ms]
(pass) RequestPurchaseOrderAmendSchema > item unit_price allows 4 decimals while the term amount stays at 2 [0.03ms]
(pass) RequestPurchaseOrderAmendSchema > term amount must be positive with at most 2 decimals [0.04ms]
(pass) RequestPurchaseOrderAmendSchema > currency requires expected_exchange_rate_history_id to be present (null allowed) [0.02ms]
(pass) RequestPurchaseOrderAmendSchema > accepts a rate-only amend and checks the rate bounds [0.03ms]
(pass) RequestPurchaseOrderAmendSchema > currency with a negotiated rate needs no master snapshot id [0.01ms]
(pass) RequestPurchaseOrderAmendSchema > does not coerce numeric strings [0.01ms]
(pass) rejects amend charges without category_slug [0.03ms]
(pass) wo-single-approval: amend flags (BR14, AC33 schema part) > accepts a flag-only change as a change [0.01ms]
(pass) wo-single-approval: amend flags (BR14, AC33 schema part) > omitted flags stay undefined (no schema default) [0.02ms]
(pass) wo-single-approval: amend flags (BR14, AC33 schema part) > rejects a non-boolean flag
(pass) amend ordered_qty > accepts a quantity-only line [0.01ms]
(pass) amend ordered_qty > accepts quantity and price together [0.01ms]
(pass) amend ordered_qty > rejects a line with neither price nor quantity [0.02ms]
(pass) amend ordered_qty > rejects sync_master_price without a price [0.02ms]
(pass) amend ordered_qty > rejects a zero or negative quantity [0.03ms]

src/inventory/issuance/fg/import/import.schema.test.ts:
(pass) FG multi-channel import contract > retains channel identity and explicit zero [0.58ms]
(pass) FG multi-channel import contract > requires complete multi metadata and channel membership [0.15ms]
(pass) FG multi-channel import contract > rejects inconsistent counts and missing mode with multi metadata [0.06ms]
(pass) FG multi-channel import contract > accepts legacy preview without metadata [0.03ms]
(pass) FG multi-channel import contract > enforces int32 quantity at CSV and response boundaries [0.05ms]
(pass) FG multi-channel import contract > multi results do not fabricate a single ALL channel [0.38ms]

src/inventory/fg/stock/reject/reject.schema.test.ts:
(pass) RequestRejectFGSchema > accepts a reject from a warehouse or an outlet and trims text [0.27ms]
(pass) RequestRejectFGSchema > rejects fractional, zero, or negative FG quantities [0.04ms]
(pass) RequestRejectFGSchema > rejects a free stock_condition, a client actor, or a client status [0.03ms]
(pass) RequestRejectFGSchema > requires a UUID idempotency key and a known location [0.06ms]
(pass) RequestRejectFGSchema > validates the business date, the reason, the notes, and the expected version [0.04ms]
(pass) RequestRejectFGSchema > a consumer can pick the reverse fields from the base schema [0.09ms]
(pass) ResponseRejectFGSchema > parses GOOD 50 to GOOD 47 and REJECT 3 [0.57ms]
(pass) ResponseRejectFGSchema > parses a reversal document with its reference [0.13ms]
(pass) ResponseRejectFGSchema > balances above the command cap parse; the document qty keeps the cap [0.04ms]
(pass) ResponseRejectFGSchema > rejects missing balances, fractional quantities, and a negative balance [0.08ms]
(pass) QueryRejectFGSchema and ParamRejectFGSchema > query applies list defaults and filters [0.28ms]
(pass) QueryRejectFGSchema and ParamRejectFGSchema > param requires a slug [0.03ms]
(pass) stock permission registry > registers the three stock condition keys once each [0.12ms]
(pass) stock permission registry > outlet stock read and FG stock read/write do not grant reject [0.02ms]

src/inventory/fg/stock/import/import.schema.test.ts:
(pass) FG stock import CONDITION column > the template order is CODE/LOCATION/CONDITION/QTY [0.01ms]
(pass) FG stock import CONDITION column > accepts GOOD and REJECT [0.17ms]
(pass) FG stock import CONDITION column > rejects HOLD and a missing or unknown CONDITION with a row message [0.08ms]
(pass) FG stock import CONDITION column > QTY 0 is accepted; negative and fractional QTY are rejected [0.04ms]

src/inventory/rm/stock/import/import.schema.test.ts:
(pass) RM stock import CONDITION column > the template order is BARCODE/LOCATION/CONDITION/QTY
(pass) RM stock import CONDITION column > accepts GOOD, HOLD, and REJECT [0.16ms]
(pass) RM stock import CONDITION column > rejects a missing, empty, or unknown CONDITION with a row message [0.06ms]
(pass) RM stock import CONDITION column > QTY 0 sets the condition balance to zero; negative QTY is rejected [0.03ms]
(pass) RM stock import CONDITION column > QTY keeps at most two decimals and requires a number [0.04ms]

 1303 pass
 0 fail
 4558 expect() calls
Ran 1303 tests across 91 files. [880.00ms]

$ bun scripts/check-parity.ts --strict
enum-parity: 0 error
module-parity: 0 error

0 error, 0 warn

$ bun run check:security
$ bun scripts/check-security-quality.ts
security-quality: PASS (53 changed files, 0 security scope(s))

Backend verification:
- bun ✅
- prisma ✅
- migrate ✅
- conventions ✅
- arch ✅
- typecheck ✅
- shared ✅
- test ⏭️ skipped
- parity ✅
- web ⏭️ skipped
- security ✅
```
