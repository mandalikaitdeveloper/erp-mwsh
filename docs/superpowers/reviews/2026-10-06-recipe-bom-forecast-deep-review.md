# Recipes BOM — focused security and quality review

Original review snapshot: 2026-10-06, 12:15 WIB. Head `7bc7dc13`; base `bc0675a4`.
Mode: FULL EXECUTION / Inline, same checkout. User explicitly requested focused
FE/BE security and quality review. No agents, browser, DB mutations, broad test
reruns, production fixes, commit or push performed during this review.

Skills applied: frontend-code-review, backend-code-review, frontend-dev-flow,
backend-dev-flow, frontend-security-review, backend-security-review;
rbac-permissions Checklist B. Binding frontend/backend SOP catalogs and backend
architecture/service data-access/Prisma rule references inspected. Existing
security review and unit/service/route/RTL gates are present, not visibly skipped.
Fresh prior closure: 2,662 BE tests, 489 shared tests, API gate/build/security;
retained FE logic/UI and post-fix import regression evidence remains separate.
Passing suites did not cover the four scenarios below.

## Security review

No blocking security finding in the feature changes inspected:

- BE material GET explicitly applies recipe-read permission, parameter/query
  validation and inherited active-account authentication. Restricted/non-system
  actors are covered by real route tests; commercial metadata is omitted by the
  controller unless inventory-RM-read is granted.
- Raw material stock SQL uses bound Prisma.sql values. Schema re-exports remain
  canonical. Existing mutation handlers preserve activity logging.
- FE list/detail guards, sidebar permission and Can write controls match the
  corresponding BE gates. apiFetch handles credentials; no new Web Storage or
  VITE secret. Links use encoded slugs and fixed internal typed destinations;
  names render as React text, with no unsafe HTML.
- New BOM work adds no upload/worker behavior; existing import paths are only
  inspected at the new invalidation boundary.

Code inspection and prior auth/schema tests do not prove live-browser behavior.
No new security fix required. User requested both review tracks together; their
findings are presented together before any remediation.

## Code Review

Found 4 issues requiring fixes, counted once across both tracks.

### 1. Purchase price is labeled IDR even when supplier currency differs (P1)

FilePath: `apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts` lines 40, 138.
Related: `apps/web/src/features/forecast/recipe/materials/components/material-summary.tsx` line 31.

```ts
price: preferred ? Number(preferred.unit_price) : null
// FE:
new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR" })
```

SupplierMaterial.unit_price is denominated in supplier.currency. Existing RM
mapping exposes supplier_currency and RM export treats native price separately
from priceIdr (`inventory/rm/rm.service.ts`, mapResponse and exportRows). The new
material service selects no currency and returns native unit_price unchanged;
FE always labels that number as Rupiah. A USD supplier with unit_price 10 renders
Rp10, not USD10. IDR-only route fixtures hide the defect. No exchange-rate or
currency policy can be inferred from a plain numeric price.

Suggested fix: preserve native purchase-price semantics by including supplier
currency in the canonical commercial DTO and formatting that currency in FE;
keep null price as unavailable. If product instead requires an IDR-only card,
perform explicit BE conversion with the existing exchange-rate policy and handle
unavailable rates; never relabel a native value. Recommended default: native
currency, avoiding an invented conversion business rule. Add shared DTO, service,
route and FE USD/IDR/null-price regressions.

### 2. Active BOM views do not refresh on focus as specified (P2)

FilePath: `apps/web/src/features/forecast/recipe/materials/materials.queries.ts` lines 6–9.
Related: `recipe.queries.ts` lines 6–10; `use.recipe.ts` lines 29–32;
`apps/web/src/lib/query.ts` lines 7, 15.

Material sets refetchOnWindowFocus=true but inherits staleTime=900000. TanStack
refetches on focus only when stale; data cached moments ago remains unchanged
for 15 minutes after another actor edits recipe/Forecast/stock. The list inherits
refetchOnWindowFocus=false. This allows displayed list/material requirements to
disagree across actors, despite the spec's active-focus refresh requirement.

Fresh reproduction used actual MakeQueryClient, factories and QueryObserver:

```text
list staleTime 900000 focus false willRefetchOnFocus false
material staleTime 900000 focus true willRefetchOnFocus false
```

No network/browser fixture was used. Suggested fix: scope fresh/focus behavior to
BOM factories (e.g. staleTime=0 and refetchOnWindowFocus=true, or deliberate always
focus refetch). Spread factory options in useRecipe before its skipToken override;
otherwise a new list policy would be discarded. Test with actual application
QueryClient defaults, seeded fresh data and an observer focus event for both views.

### 3. A partially persisted failed Forecast run leaves BOM cache unchanged (P2)

FilePath: `apps/web/src/features/forecast/use.forecast.ts` line 180.
Evidence: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` lines 1085–1126.

```ts
if (query.data?.state === "completed") invalidate();
```

MODEL global runs commit each 500-FG chunk separately. The backend explicitly
keeps prior committed chunks and fails the job when a later chunk errors. On
failed terminal status, polling stops but this effect does not invalidate recipe
list/material keys. Cached BOM still reflects pre-run data although Forecast rows
have changed. Existing failed-run test only asserts status; its fixture reports
zero committed records and does not assert BOM invalidation.

Suggested fix: invalidate on completed OR failed terminal state, once per job/state
with retry transition handling. Preserve existing Forecast invalidation. Test a
failed job with nonzero committed counts, both BOM namespaces, repeated polls and
switching job IDs. This is a control-flow finding; no partial-failure DB simulation
was executed during the review.

### 4. Material metadata and demand belong to different snapshots (P2)

FilePath: `apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts` lines 27–46.

```ts
const rm = await prisma.rawMaterial.findFirst(...);
return prisma.$transaction(async (tx) => { /* usages/projection/stock */ });
```

RepeatableRead covers demand/stock but excludes RM identity, deletion check and
preferred supplier/price. Another request can soft-delete the RM or change its
supplier between these awaits. A deletion committed before the transaction starts
still produces 200 using the earlier rm object; metadata can also describe an old
price/name with demand/stock from a newer snapshot. The existing RM softDelete
permits soft deletion of a referenced RM. This contradicts the approved coherent
read snapshot and missing/deleted RM behavior.

Suggested fix: move the RM lookup/select and NotFound check inside the same
RepeatableRead callback, using tx.rawMaterial. Keep all subsequent reads on tx.
Add a coordinated real-DB regression at the lookup/transaction boundary to prove
deleted-material handling and coherent metadata. No concurrency DB reproduction
was run during this review; the two-snapshot control flow is explicit in source.
This is a read-consistency/spec issue, not R003's multi-mutation violation.

## Suggestions

Previous BE suggestions (period-index coupling, repeated FG identity query and
shared missing-amount object) remain non-blocking. No reason to expand this
review into unrelated refactors; prioritize the four correctness issues above.

## Required go-ahead

No production fix applied. Both dev-flow skills mark review checkpoints as
"fixed gate — always pause" before remediation. Request approval for the four
concrete fixes. Currency change needs a canonical shared contract update; its
recommended semantics are stated above rather than silently assumed. Browser
remains skipped and no full-suite rerun scheduled at this checkpoint.


## Approved remediation and systematic debugging

User: “oke fixed gunakan juga $systematic-debugging”. All four suggested fixes approved, including native supplier currency. Continued FULL EXECUTION / Inline / current checkout. No new specification, executor, browser or currency-policy prompt required.

| Finding | Root cause and scoped correction | Reproduction and regression |
| --- | --- | --- |
| Native purchase price mislabeled IDR | Commercial contract omitted supplier currency; service now selects/returns canonical currency and UI formats native price, with null unavailable | Shared RED: currency stripped (6 pass/1 fail); UI RED: USD rendered as Rp (3 pass/1 fail). Shared material GREEN 7; UI final GREEN 5; service/HTTP preserve USD/IDR and restricted omission |
| Focus refresh missing | Application defaults disable list focus and hold material fresh 15 min; scoped factories set staleTime=0/focus=true, list hook spreads options | Actual MakeQueryClient/QueryObserver plus active hook focus event: RED 15 pass/2 fail; GREEN 17 pass |
| Failed run leaves stale BOM | Only completed invalidated despite committed failed chunks; effect now handles both terminal states and depends on jobId/state | RED 26 pass/2 fail for failed chunks and cached terminal job switch; GREEN terminal suite 30. Retry→active→failed and cached terminal StrictMode covered; no extra speculative guard needed |
| Split RM/calculation snapshot | RM/supplier/deletion read happened before transaction; moved into tx.rawMaterial inside RepeatableRead | Coordinated real PostgreSQL soft-delete before transaction: old order resolves incorrectly (18 pass/1 fail); corrected order rejects with RM tidak ditemukan (19 pass). No DB query results replaced |

The initial race spy on the public Prisma proxy did not coordinate writes; discarded as evidence. Final test intercepts the runtime-guarded original client's interactive transaction coordinator, performs the concurrent SQL write, then delegates to the actual transaction. Corrected coordinator was proven against old and fixed ordering. The temporary old ordering was restored before final review.

### Fresh verification

- API complete Recipes scope: 127 passed / 13 files; latest material service/routes after typed coordinator: 19 passed / 2 files.
- FE Recipes/BOM-cache/Forecast logic: 104 passed / 15 files; terminal-status suite after final added case: 30 passed / 1 file. These overlap; do not sum them.
- Material presentation: 5 passed / 1 file (USD, IDR zero, null unavailable, incomplete demand and allocations).
- Shared gate: conventions/typecheck PASS; 490 tests / 32 files PASS.
- API conventions and architecture: PASS; 21 architecture tests / 7 files. Fresh typecheck PASS with NODE_OPTIONS=--max-old-space-size=4096. Initial default-memory typecheck exhausted V8 heap; subsequent compile found two untyped test parameters and an overload mismatch, all corrected before successful final compile.
- PostgreSQL flamboyan_test + Redis DB1 exclusively owned by /root for each serial runner. Backup artifacts /private/tmp/bom-review-*.dump and .redis.json; all owner records released/restored. Final coordinator GREEN log /private/tmp/bom-snapshot-coordinator-green.log. No dev DB/Redis writes.
- FE conventions: 0 error/0 warn; architecture 9 passed / 4 files. Fresh material query test after replacing an untyped empty cache fixture with a canonical response: 2 passed. Final FE typecheck PASS (exit 0); API build PASS (exit 0). FE build PASS (exit 0).
- Security checker: PASS (76 committed-range files / 2 scopes). Explicit current working-tree scan: 77 files, 0 findings, 0 evidence errors. Workflow: 0 errors; enum/module parity: 0 errors/0 warnings; Postman local collection JSON validation and git diff --check PASS. No Postman cloud write.

### Re-review scope

Fresh backend-code-review, frontend-code-review, backend-security-review and frontend-security-review inspect the final working-tree corrections after head 7bc7dc13. No blocking finding remains in the reviewed corrections. Currency stays inside server-authorized commercial metadata; query policies remain scoped; terminal effect scalar dependencies preserve one invalidation per observed terminal transition; all material reads now use the same transaction. Optional older performance/refactor suggestions remain deferred.

API README contains the exact updated shared material schema, frontend integration documents native currency/cache semantics, Postman local collection describes the changed response, CHANGELOG records fixes, and plan tracks approved remediation. No migration, env/lockfile change, agent, browser, push or deployment. Prior full suites for unchanged scopes remain baseline evidence; not rerun merely to repeat earlier results.

### Closure

All four approved corrections and required scoped verification are complete. Documentation and review evidence updated; no blocking quality/security finding remains. Browser remains unverified per explicit user no. Changes remain uncommitted in feature/recipe-bom-forecast; no push/PR/deploy performed.


## User-requested legacy UI alignment — 2026-10-06, 13:52 WIB

User requested frontend-ui-design and a UI matching legacy ERP. Read the actual legacy source `erp/app/src/components/pages/bom/detail.tsx` and compared the supplied KTP-PEL screenshot. Updated only material-detail presentation and its regression coverage; no calculation, BE, shared contract or query changes for this visual follow-up.

- Identity header: round back control, uppercase name and code badge, permission-gated category/supplier and Lokal/Impor badge.
- Period header: separate horizon badge plus inclusive full range, including year rollover.
- Left column: available stock/progress, two requirement/gap cards, status callout and separate material information card.
- Right column: bordered header with allocation icon/title/description, right-aligned monthly values, muted history and strong totals footer. Mobile stacks cards; table uses the existing horizontal-scroll primitive.
- Preserve zero/missing/incomplete semantics, native supplier currency, restricted commercial omission and selected search on back navigation. No fabricated legacy recipe version or generated timestamp.
- Design checklist: Poppins inherited from styles.css; semantic colors only; shadcn Card/Button/Progress/Tooltip/Table primitives; every table cell has borders; full width/mobile-first; all components below 400 lines. Print untouched. Legacy decorative shadows/named palettes are replaced with the required flat Flamboyan tokens.
- Existing decision: browser not run. DOM tests prove structure/data behavior, not pixel parity or visual/mobile acceptance.

Fresh tests: material presentation + page 7 passed / 2 files; required palette suite 2 passed; FE conventions 0 error/0 warn and architecture 9 passed. Final typecheck PASS (exit 0), after adding the required tab to the typed route-search test fixture; latest page suite 2 passed. FE build PASS (exit 0). Current FE code/security review found no blocking issue: new header commercial fields retain the shared discriminator, output remains React text, and navigation retains the fixed internal route. Previous BE/shared/full-suite evidence remains unchanged.

## Superseding full legacy correction — 2026-10-06

User approved full legacy rules at 14:09 WIB. Read `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika/api/src/module/application/bom/bom.service.ts` and legacy BOM list/detail UI; BOM service and detail component match the other legacy checkout byte-for-byte. Earlier decimal/exact-horizon/Forecast-Safety choices are superseded (spec section 12).

Fixed rounding/flooring, minimum 4 months, ACTIVE eligibility, missing Forecast zero, last-three-actual Safety with Others 25% fallback, flagged missing size zero, chronological FG stock allocation and exact-month clamped RM stock. Global Forecast stock helper is unchanged. List groups Sales/Forecast/Safety; expanded material table groups monthly Needs Buy. Commercial permission/native currency/snapshot/cache fixes remain intact.

RED: four existing math regressions failed on old implementation before correction. Initial integration run exposed four intentional old-rule assertions; corrected against independently stated legacy values. GREEN: complete Recipes BE 131 tests/13 files, followed by final material/route/math 34 tests/3 files after Prisma aggregate refinement. DB/Redis backup/restore owner records confirm release. FE Recipes logic 75/14, UI 26/6; canonical shared gate 490/32. Fresh convention/type/build/security results recorded below when complete.

### Backend Code Review Summary

No blocking issues found. R005/R009 canonical schema, R001 typed calculations, D1/L1-L3 layering, batched reads and RepeatableRead boundary checked. No new mutation/controller/auth path. Explicit route 401/403/422, commercial omission, min-horizon and read-only tests pass. ORM aggregate replaces unnecessary raw SQL.

### Frontend Code Review

No blocking issues found. F005 canonical DTOs, typed fixed-route URL normalization, shared grouped period renderer, controlled expansion/accessibility, commercial guard and existing write permission controls checked. No new auth/token/HTML path. Existing component tests pass. Browser remains skipped per user decision; DOM/build evidence does not prove pixel parity.

### Remaining parity limits

Local development DB contains no KTP-PEL/Peluru material or FG; legacy checkout has no API .env. Exact screenshot quantities cannot be compared against identical live rows. Legacy RELEASED booking deduction has no Flamboyan reservation model. Do not infer recipe yield or fake a booking count. No dev/legacy DB mutation performed.

### Final fresh gates for superseding correction

- API gate: conventions 0 error/0 warn, architecture 21/7, typecheck exit 0 with 4096 MB heap; build exit 0.
- FE final check: conventions 0 error/0 warn, architecture 9/4, typecheck exit 0; build exit 0.
- Latest math regression: 14/1 passed (explicit round-before-floor assertion included).
- Security canonical gate PASS; explicit working-tree scan including untracked files: 79 files, zero findings or evidence errors.
- Workflow/parity/Postman JSON/diff checks PASS.
- Logs: `/private/tmp/bom-legacy-api-gate.log`, `bom-legacy-api-build.log`, `bom-legacy-fe-check-final.log`, `bom-legacy-fe-build.log`, `bom-legacy-tests-final.log`, `bom-legacy-stock-final.log`, `bom-legacy-fe-logic-final.log`, `bom-legacy-fe-ui.log`, `bom-legacy-shared.log`. Latest test owner: `/private/tmp/bom-review-legacy-stock-final.owner.json`, released/restored true.

Code correction and scoped gates are complete; no blocking review finding. Full unrelated suites reuse prior baseline only, not fresh CI. Booking/live screenshot/browser limits above remain. Changes remain uncommitted; no push/PR/deploy.
