# Security review: recipe line unit, track be

Date: 2026-12-07 · Branch: `feature/item-recipe-line-unit-be` · Range: `git diff c002fcb49..b341622be -- apps/api` (HEAD `b341622be`, after T10)
Plan: `docs/plans/2026-12-07-item-recipe-line-unit.md` (task T11, security part) · Module docs: `docs/modules/production/recipe/` (F1 delta)

Scope: apps/api (lib/recipe-usage.ts, lib/unit-ratio.ts; modules/application/item/shared/item.shared.ts; master/unit-conversion/unit-conversion.service.ts; master/unit/unit.service.ts; production/recipe: recipe.service.ts, recipe-write.shared.ts, recipe-read.shared.ts, recipe-lookup.shared.ts, recipe-report.shared.ts, import/*; test/ for the same files)
Skill: backend-security-review
Findings: 0 high, 0 medium open, 1 medium fixed in T10 (F1 race gap AB22c), 2 low (F2 `UNIT_IN_RECIPE_LINE` names FG SKUs to an actor without `production:recipe:read`, accepted; F3 the import `UNIT` cell echo has no length cap, fixed in `c3f0e493f`), 3 notes (N1 to N3). No 🔴 finding is open. Each has a proposed fix and a disposition in "Findings and proposed fixes".
Remediation: F1 fixed in the T10 commit `b341622be` (`FOR SHARE` on the target conversion in `updateItem`, test AB22c); the orchestrator added the Races row to recipe `flow.md` and step 2a to `item/purchase/flow.md` (`8e26de40e`). F2 accepted with evidence (same exposure as BR30 and `ITEM_IN_RECIPE`; the user decided the wording). F3 fixed in `c3f0e493f`: `resolveUnit` echoes at most 60 characters of the cell and adds `…` when it cuts; no contract change.
Re-review: after the F3 fix at `c3f0e493f`: `bun run --cwd apps/api test src/test/production/recipe/import` exit 0 (76 pass, 0 fail; the new F3 test failed first, 27 pass 1 fail, then passed); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` exit 0; `bun run check:parity` exit 0 (0 error, 0 warn). Earlier, at `b341622be`: gate exit 0, `bun run --cwd apps/api test src/test/production src/test/master src/test/item src/test/lib` exit 0 (1505 pass, 0 fail). Method of the first pass: read the whole be diff (12 source files, 17 test files), every changed route path (the routes did not change; the services behind `PUT /api/app/master/unit-conversion/:id`, `PUT /api/app/item/{fg,rm}/:id`, `PUT /api/app/production/recipe/:item_id`, and the four recipe import routes did). Mutation checks on the new race tests ran in this session. No `check:security` scan (the orchestrator runs it), no `bun audit` (no dependency changed).
Section result: every finding has a disposition (F1 fixed, F2 accepted with evidence, F3 fixed). The last line of this file is the status.

## What the diff changes

- Contract and read side (T7 to T9): the recipe line has a nullable `unit_id`. Save, detail, list, lookup, report, and import carry it. The save and the import worker check the unit under the item row locks and the conversion `FOR SHARE` locks.
- Guards (T10): `findLineUnitUsage` and `lineUnitInUseError` in `src/lib/recipe-usage.ts`. The conversion `update` calls the guard after its conditional `UPDATE`. `updateItem` calls it after the item row `FOR UPDATE`, only when `unit_conversion_id` changes.
- No route, controller, permission key, Prisma schema, or migration change in the T10 commit.

## Business rules without a test (L007)

None open for T10. BR46: AC103, AC104 (routes test), `recipe-usage.test.ts`. BR47: AC105, AC106 (`item-unit-conversion.test.ts`). AB21a, AB21b, AB22a, AB22b, AB22c: `recipe.race.test.ts`. For T7 to T9, a grep of BR37 to BR45, AC102, and AB23 finds a test file for each; the rows were not audited one by one in this launch.

## Findings and proposed fixes

### F1 (medium, fixed in T10): an item edit that moves a component to a conversion races the edit of that conversion (D14, T07)

- Where: `item.shared.ts` `updateItem`, `flow.md` → F1 delta → Races, row "Conversion edit vs item edit".
- Risk: the design says that pair needs no wait. It holds for the base unit. It fails for the line unit. Item edit moves `KA-0.6MM` to conversion B. It reads the levels of B, which still hold PCS KTP, so the check passes. The B edit then runs its line query. It reads committed rows, so it does not see the item yet. It removes PCS KTP and commits. The item commits on B. The line with PCS KTP is now outside its conversion (BR38 broken, AB22 intent).
- Fix (applied in T10): `updateItem` takes the target conversion row `FOR SHARE` after the item row lock, then reads its levels (`lockConversionUnits`). The lock order stays items, then conversions, the order of the recipe save. The conversion edit takes only its own row, so no cycle exists. Test AB22c holds the edit of the target and proves the item edit waits, then answers 409. If the item edit runs first, the B edit waits for its share lock, then its line query finds the line.
- Disposition: accepted and fixed in `b341622be`. The orchestrator recorded the Races row in recipe `flow.md` and step 2a in `docs/modules/item/purchase/flow.md` on the plan branch (`8e26de40e`). No further change.

### F2 (low, S01, S14, API3): `UNIT_IN_RECIPE_LINE` names FG SKUs to an actor without `production:recipe:read`

- Where: `lineUnitInUseError` in `src/lib/recipe-usage.ts`. Two writers reach it: `PUT /api/app/master/unit-conversion/:id` (`master:unit:update`) and `PUT /api/app/item/{fg,rm}/:id` (item write keys). Neither key includes `production:recipe:read`. This is the frontend hand-over item (fe evidence, Info 2).
- Evidence for the existing behavior: `COMPONENT_USED_IN_RECIPE` (BR30, `item-recipe-usage.shared.ts`) returns `details.used_in[].recipes` (FG SKUs, at most 20) to the actor of the item edit. `ITEM_IN_RECIPE` (`item-trash.shared.ts:181`) does the same on permanent delete. Both need no `production:recipe:read`. Only `recipe_line_count` is gated (AC80, `fg.controller.ts:32`). `api.md` and README BR46 fix the message wording, with the SKU list, as the user's decision.
- Risk: a holder of `master:unit:update` and no item read key learns which FG SKUs use a unit of a conversion. That is a link between a raw material group and FG SKUs, at most 20 SKUs per unit. It gives no quantity, no line, and no RM SKU. A holder of an item write key can already read the FG SKUs of the list.
- Decision: accepted. The 409 must name the recipes, or the user cannot act on "Ubah baris resep itu dulu". The exposure equals BR30 and the permanent delete, so a different rule here would be inconsistent. The new surface is the conversion editor only, and a conversion editor changes shared master data that every recipe uses.
- Optional hardening (not applied; needs a product decision): in the two controllers, when `!hasPerm(c, PERMISSIONS.production.recipeRead)`, answer `recipes: []` and the message without the SKU list, keep `recipes_total`. The wording of README BR46 would then have a second form. If the user wants it, apply it to `COMPONENT_USED_IN_RECIPE` and `ITEM_IN_RECIPE` in the same change, so the three codes behave the same.
- Disposition: accepted with this evidence (orchestrator, 2026-12-07). No change; the optional hardening stays unapplied.

### F3 (low, H03, S06, S22): the import `UNIT` cell has no length cap

- Where: `packages/shared/src/production/recipe/import/import.schema.ts` (`UNIT: z.string().trim().optional()`, `unit_text: z.string().optional()`) and `import-classify.shared.ts` `resolveUnit`, which echoes the cell in the row message `Satuan '<cell>' tidak ada di konversi <SKU>`.
- Evidence: `quantity_text` and `use_size_calc_text` have the same shape today. The route has `bodyLimit` and the parser caps the file at 50,000 rows (`PRODUCTION_RECIPE_IMPORT_MAX_ROWS`). One cell cannot exceed the body limit.
- Risk: a file with a very long `UNIT` cell makes a long message that is stored in the preview snapshot and returned to the same actor. It adds no new capability. The size bound is the body limit.
- Proposed fix: truncate the cell to 60 characters inside the message (backend only, no contract change).
- Disposition: accepted for a fix now (repo rule: no deferred low follow-ups) and fixed in `c3f0e493f`. `import-classify.shared.ts` `resolveUnit` echoes `echoedCell(cell)`: at most 60 characters, plus `…` when cut. Tests in `import.preview.test.ts`: a 300-character cell gives `Satuan '<60 characters>…' tidak ada di konversi <SKU>`; a 60-character cell stays whole. RED before the fix, GREEN after. The stored `unit_text` of the snapshot stays the trimmed cell and is bounded by the body limit; the message is the only echo.

### Notes

- N1: `lineUnitInUseError` caps the SKU list in the message at 20 and adds "dan N lainnya". `details.units[]` holds at most 20 SKUs per unit. The unit count is bounded by `UNIT_CONVERSION_MAX_LEVELS`.
- N2: the usage query reads under READ COMMITTED inside the writer transaction, after the lock that serializes it with a recipe save. A recipe of an FG item in Trash counts (A-F1-2): the query has no `deleted_at` filter. Test: AC104 and `recipe-usage.test.ts`.
- N3: deadlock check of the new lock. `updateItem` takes items, then the target conversion `FOR SHARE` (only when the conversion changes). The recipe save takes items, then conversions. The conversion edit takes its own row only; a base unit change needs zero items on the conversion, so its foreign key check finds no item row to wait for. The conversion delete has the same shape (zero items). No wait cycle found. The existing `isConversionForeignKeyViolation` mapping still covers a conversion deleted between the plain read and the `FOR SHARE`.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /master/unit-conversion/:id | ok: body has no computed field (AB7); guard reads the stored lines | ok: `version` makes the second call 409 STALE_VERSION | ok: 403 without `master:unit:update` (AB1) | n/a: global master data (S01) | n/a | n/a | n/a |
| PUT /item/{fg,rm}/:id | ok: the conversion id is checked against the unit and the lines | ok: `version` 409 | ok: item write keys, unchanged | n/a | n/a | n/a | n/a |
| PUT /production/recipe/:item_id | ok: a line unit outside the options answers 400 INVALID_RECIPE_UNIT | ok: `version` 409 (AB4) | ok: 403 without `production:recipe:write` | n/a | ok: quantity range unchanged | n/a | n/a |
| POST /production/recipe/import/* | ok: the worker re-checks the unit under the locks (AC102) | ok: marker per group (F1 import marker) | ok: write key | ok: import cache owner unchanged | n/a | n/a | ok: `UNIT` cell is matched by name, never stored as text; the echo in a message is cut to 60 characters (F3) |
| POST /production/recipe/report/{csv,print} | n/a | n/a | ok: `production:recipe:read` | n/a | n/a | n/a | ok: a unit name that starts with `=` gets the apostrophe (AB23) |

## Coverage (owasp.md)

- Idempotency: n/a. The change adds no stock, money, or document POST. The edits use `version` (D12). The recipe save is a replace with `version`. The import keeps its per-group marker.
- Race conditions: found F1 (fixed). Checked: the four held-lock cases AB21a, AB21b, AB22a, AB22b plus AB22c. Mutation check: removing `FOR SHARE` from `lockConversionsInOrder` fails AB21b; removing `FOR UPDATE OF i` from `lockItemsInOrder` fails AB22b. The save, the import worker, the conversion edit, and the item edit follow one order (N3).
- N+1: not found. `findLineUnitUsage` is one query; the kept units of an item edit are one lock query and one levels read. The report reads one levels query per batch of whole items, not per row. The lookup and the list read the levels of the page in one query. There is no ERP statement-count helper (T09), so this is a hand review.
- A01 Access control / API1 / API5 / API7: found F2 (low, accepted). Checked: no route or key changed; the 409 data comes from the stored lines of any recipe (no owner scope exists for recipes, S09). No outbound call (API7: n/a).
- A02 Misconfiguration / API8: not found. No CORS, header, body limit, or route change.
- A03 Supply chain: n/a. No dependency changed.
- A04 Cryptography: n/a. No secret, token, or password code touched.
- A05 Injection: not found. Every new query is a tagged template or `Prisma.sql`; the scope fragment of `findLineUnitUsage` is `Prisma.sql` with bound values; no `$queryRawUnsafe`. The CSV unit name is escaped (AB23). The import cell is matched, not interpolated into SQL.
- A06 Insecure design / API6: found F1 (fixed). The abuse-case walk above is done; the server computes the stored unit (a unit equal to the item unit is stored as null).
- A07 Authentication / API2: n/a. No auth code changed.
- A08 Data integrity: not found. The invariant "a stored line unit is a unit of its component's conversion" has the service checks (save, worker, two guards) and no database constraint; a cross-table constraint needs a trigger (D13). Proposed for ARC, not a finding of this change: a deferred check or a trigger would close any future writer path. The activity log of the conversion edit and the item edit is unchanged.
- A09 Logging and alerting: not found. A refused edit throws before the controller logs; no activity row is written (AC103 asserts it). The new error text carries unit names and SKUs only.
- A10 Exceptional conditions: not found. The refusal is an `AppError` subclass (`ConflictError`, 409). The transaction rolls back the version bump and the level write.
- API3 Object properties: found F2. The new response fields are mapped DTO fields; no credential field.
- API4 Resource consumption: not found. The usage query is bounded by the lines of one conversion or one component and returns at most 20 SKUs per unit; F3 (the `UNIT` cell echo) is fixed: the message cuts the cell to 60 characters, and the file stays bounded by `bodyLimit` and the 50,000 row cap. No new list, no new `take`.
- API9 Inventory: not found. No new route; the existing routes keep their keys and their `docs/modules/production/recipe/api.md` rows.
- API10 Third-party APIs: n/a. No third-party response is consumed.

Status: PASS
