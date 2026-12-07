# Master unit

Status: implemented
Owner modules: backend `apps/api/src/modules/application/master/unit/`, contract `packages/shared/src/master/unit/`, frontend `apps/web/src/features/master/unit/`
Base path: `/api/app/master/unit`
Plans: [2026-11-13-master-unit-global-read](../../../plans/2026-11-13-master-unit-global-read.md)
Legacy docs: `apps/api/docs/application/master/unit/` (model and first CRUD)

## Purpose

A unit is the unit of measure of an FG or an RM, for example `PCS`. The unit list is reference
data: the FG forms, the FG builder, the RM form, and the RM list filter read it. This folder
records the access decision for that list (issue #256) and the unit name rule (Foundation F3,
issue #796).

## Problem and impact

- Problem: `POST /api/app/master/unit` with a name that an existing unit already has (for example
  `kg` when `KG` exists) creates a second unit with the slug `kg-2` (issue #796, found in the F1 QA).
- Who has it: every user who picks a unit. Two `KG` rows look the same in every picker. The item
  create, edit, and import resolve a unit name to the slug `kg`, so a unit conversion made on the
  `kg-2` row gives a 422 on the item.
- Outcome: one unit per name. A create or a rename to a taken name is refused with a clear message.
- Success signal: AC3 to AC9 pass; no new `-2` slug appears after release.
- Non-goals: no merge or rename of existing duplicate rows; no unique index migration; no change to
  `normalizeSlug`; no delete endpoint for sizes or categories; no change to the item unit resolution.
- Affected: `master/unit` (backend service, frontend form dialog). No `@erp/shared` schema change.

## Codebase findings

- `apps/api/src/modules/application/app.routes.ts:19` applies `authenticate` and `requireActive`
  to every application route.
- `apps/web/src/features/master/unit/use.unit-picker.ts` (`useUnitSelector`) calls the list.
  Callers: `inventory/rm/components/rm-filters.tsx`, `inventory/rm/components/form/rm-form-fields.tsx`,
  `inventory/fg/components/form/fg-form-fields.tsx`, `inventory/fg/builder/components/step-product.tsx`,
  `inventory/fg/builder/components/recipe-item-row.tsx`. None of them checks `master:unit:read`.
- Before this change, an account without `master:unit:read` got 403 on the list. The RM list
  filter and the FG forms then showed no unit choices (browser run 2026-11-13, issue #256).
- F3 discovery (2026-12-07) [Certain]: only the unit has a delete endpoint
  (`unit.route.ts:48`, `:54`). The size (`size.route.ts:7`), FG category (`fg-category.route.ts:7`),
  RM category (`rm-category.route.ts:7`), and item category (`category.route.ts:9`) modules have a
  list only. The S6 line "the delete guards count items" has no delete path left to guard; BR4
  already covers the unit.
- `unit.service.ts` `generateUniqueSlug` adds `-2`, `-3`, ... when the slug exists. That is the
  cause of #796. `units.slug` is `@unique` (`schema.prisma`, model `Unit`), so a create with the
  plain slug fails with P2002 when the name is taken; no migration is needed for the guard.
- `lib/get-or-create.ts` `getOrCreateUnit` and `item/category/category.service.ts`
  `findOrCreateItemCategories` resolve a name through `normalizeSlug` (trim, lower case, symbols
  removed, spaces to `-`). A name that differs only by case or spaces already resolves to the same row.
- `normalizeSlug` removes symbols, so `M²` and `M` have the same slug `m`. With BR5 the second one
  is refused. Out of scope by decision (Clarifications 2026-12-07).
- Items use `item_categories`, not `finish_good_categories` or `raw_mat_categories`
  (`schema.prisma`, model `Item`). Only `finish_goods` and `raw_materials` read those two tables;
  the forecast filters and the old FG and RM screens show them. They go with S12
  (`docs/modules/item/slices-todo.md` → S6, S12).
- The unit form dialog (`unit-form-dialog.tsx:52`) passes errors to `handleApiFormError`, which maps
  only 400 and 422 with `details`. Today the 400 "Slug unit sudah digunakan" shows no message.
  Neighbor pattern: `forecast/rm/buffer/buffer.service.ts:38` answers 409 with
  `details: [{ path: ["name"] }]`, and `buffer-form-dialog.tsx` shows it on the name field.
- Development database (2026-12-07): 4 units, no duplicate name by `lower(trim(name))`, no slug
  with a number suffix. Production is not checked; the user runs the read-only query of BR7.
- Practice: a unique rule on a key column makes the database refuse the second row atomically
  (PostgreSQL, "Unique Constraints", https://www.postgresql.org/docs/current/ddl-constraints.html).
  The slug is that key here.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Any active account | Read the unit list | none (S01 global lookup read) | all units | implemented |
| Unit reader | Open the unit screen and read one unit | `master:unit:read` | all units | implemented |
| Unit editor | Create, update, delete units | `master:unit:create`, `master:unit:update`, `master:unit:delete` | all units | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Access to `GET /api/app/master/unit` (the list).
- The unit name rule on create and update (BR5–BR8, F3).

Out of scope:
- The unit model and the CRUD rules (legacy docs).
- The size and category lists. They have the same exception in `BSEC001`, but this folder
  does not document them.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Any active account reads the unit list. The list returns `id`, `slug`, and `name` only. | route (no `requirePerm`), `ResponseUnitSchema` | implemented |
| BR2 | Reading one unit and every write keep their permission key. | route `requirePerm` | implemented |
| BR3 | The list search text has at most 100 characters. | `QueryUnitSchema` | implemented |
| BR4 | A unit that an item, a finish good, a raw material, or a unit conversion (base or level) uses cannot be deleted: 409 `UNIT_IN_USE`, also when a parallel write wins (FK error P2003 or P2039). | `unit.service.ts` (`remove`, `bulkRemove`) | implemented ([unit conversion BR13](../unit-conversion/README.md)) |
| BR5 | A unit name is unique by its slug (`normalizeSlug(name)`): case, outer spaces, and removed symbols do not count. A create or a rename to a slug that another unit has is refused: 409 `UNIT_NAME_TAKEN`, message "Nama unit sudah ada", `details` path `name`. The slug has no number suffix. A parallel create that wins the race gives the same 409 (P2002). | `unit.service.ts` (`create`, `update`), `units.slug` unique | implemented ([plan](../../../plans/2026-12-07-item-master-data-guards.md), #796) |
| BR6 | A rename whose slug equals the slug of the unit's current name keeps the stored slug. A case-only rename succeeds, and an existing `kg-2` row stays editable. | `unit.service.ts` (`update`) | implemented ([plan](../../../plans/2026-12-07-item-master-data-guards.md)) |
| BR7 | Existing duplicate units stay as they are: no merge, no rename, no migration. Before release, the user runs a read-only query for duplicates on production. | Rollout note | implemented ([plan](../../../plans/2026-12-07-item-master-data-guards.md)) |
| BR8 | The unit form shows the BR5 message under the name field and stays open. | `unit-form-dialog.tsx` | implemented ([plan](../../../plans/2026-12-07-item-master-data-guards.md)) |
| BR9 | The unit dialog follows DS-M07: a lost answer shows an uncertain outcome, never a failure; "Kirim Ulang" resends the same payload, and "Periksa Data" searches the list by the sent name. The unit contract has no `idempotency_key`, so a resend gives no replay proof. A resend cannot make a second row (BR5). A 409 `UNIT_NAME_TAKEN` on any resend keeps the outcome uncertain with a name-taken message: the first send may have saved it, and another user may have changed the unit or taken the name since. | `unit-form-dialog.tsx`, `use.unit.ts`, `unit.service.ts` (web) | implemented ([plan](../../../plans/2026-12-07-item-master-data-guards.md)) |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given an active account without `master:unit:read`, when it opens the RM list or the FG form, then the unit choices load. | `lets an active account without a permission read the unit list (S01 global lookup read)`; UIT U-01, U-02 |
| AC2 | Given no token, when a client calls any unit endpoint, then the API answers 401. | `requires a token on every unit endpoint` |
| AC3 | BR5. Given unit `KG` (slug `kg`), when a unit editor posts the name ` kg `, then the API answers 409 `UNIT_NAME_TAKEN` with `details` path `name`, and the unit count stays the same. | `AC3: refuses a create whose slug another unit has`; `AC3: answers 409 UNIT_NAME_TAKEN with a name detail for a look-alike unit`; Screen: unit dialog |
| AC4 | BR5. Given unit `KG`, when a unit editor posts `Liter`, then the API answers 201 with slug `liter`. | `AC4: creates a different name with its plain slug` |
| AC5 | BR5. Given units `KG` and `Liter`, when a unit editor renames `Liter` to `Kg`, then the API answers 409 `UNIT_NAME_TAKEN`, and `Liter` keeps its name and slug. | `AC5: refuses a rename to a slug another unit has` |
| AC6 | BR5. Given no unit `Box`, when two unit editors post `Box` at the same time, then one gets 201 and one gets 409 `UNIT_NAME_TAKEN`, and one `box` row exists. | `AC6: one of two parallel creates wins, the other gets 409` |
| AC7 | BR6. Given unit `KG` (slug `kg`), when a unit editor renames it to `Kg`, then the API answers 200 with name `Kg` and slug `kg`. | `AC7: a case-only rename succeeds and keeps the slug` |
| AC8 | BR6. Given units `KG` (slug `kg`) and `KG` (slug `kg-2`), when a unit editor saves `kg-2` with the name `KG`, then the API answers 200 and the slug stays `kg-2`. When it renames `kg-2` to `Kilogram`, the slug becomes `kilogram`. | `AC8: a unit with a legacy suffix slug stays editable` |
| AC9 | BR8. Given unit `KG`, when a unit editor adds `kg` in the "Tambah Unit" dialog, then "Nama unit sudah ada" shows under the name field and the dialog stays open. | `shows a 409 UNIT_NAME_TAKEN under Nama Unit and stays open on create (AC9)`; `... on edit (AC9)`; Screen: unit dialog ([ui.md](ui.md)) |
| AC10 | BR9. Given the answer to "Simpan" of a new unit `Box` is lost, when the dialog shows it, then the title "Status penyimpanan belum pasti", the DS-M07 body, "Periksa Data", and "Kirim Ulang" show, the field is read-only, and no error toast shows. When the user clicks "Kirim Ulang" and the API answers 201, then the dialog closes, the success toast shows, and the list refreshes. | `shows the uncertain state for a lost answer: DS-M07 text, read-only field, no error toast (AC10)`; `Kirim Ulang that answers 201 closes the panel and shows the success toast (AC10)`; `Kirim Ulang sends the same payload; a 201 resolves success (AC10)`; Screen: unit dialog |
| AC11 | BR9. (a) Given a lost create of `Box`, when "Kirim Ulang" gets 409 `UNIT_NAME_TAKEN`, then the dialog stays uncertain with "Nama unit sudah ada. Unit ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan." (b) When the user clicks "Periksa Data", then the dialog closes and the list search holds `Box`. (c) Given a lost rename to `Kg`, when "Kirim Ulang" gets 409 `UNIT_NAME_TAKEN`, then the dialog stays uncertain with the same name-taken message. (d) Given a lost send, when "Kirim Ulang" gets 403, then the dialog stays uncertain. | `a create resend that answers 409 shows the name-taken message and stays uncertain (AC11 a)`; `Periksa Data closes the panel without a question and hands the sent name to the list (AC11 b)`; `puts the sent name in the list search when the form asks to check the data (AC11 b)`; `a rename resend that answers 409 shows the name-taken message and stays uncertain (AC11 c)`; `a resend that answers 403 stays uncertain (AC11 d)`; Screen: unit dialog |
| AC12 | BR9. Given "Simpan" or "Kirim Ulang" of `Box` gets 201, when the list refresh after it fails, then the success toast shows, the side panel closes, and the list shows the warning `Alert` "Unit tersimpan. Data terbaru gagal dimuat." with "Muat Ulang"; no error toast shows. "Muat Ulang" refetches the list and removes the `Alert` on success. | `shows the saved-but-stale Alert on the list when the refresh after a save fails, and Muat Ulang clears it (AC12)`; `shows the same Alert when Kirim Ulang answers 201 and the refresh after it fails (AC12)`; Screen: unit list (DS-M07) |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | No token | Call any of the six unit endpoints without a token | 401; no unit changes | S01, S20 | `requires a token on every unit endpoint` | implemented |
| AB2 | Read without a permission | An active account without a unit key reads the list | 200 by decision; reference names only | S01 (global lookup read) | `lets an active account without a permission read the unit list (S01 global lookup read)` | implemented |
| AB3 | Detail or write without a permission | An active account without a unit key reads one unit, or creates, updates, or deletes one | 403; no unit changes | S01 | `keeps the unit permissions on detail, create, update, and delete`; `supports authorized bulk delete and rejects it without delete permission` | implemented |
| AB4 | Long search text | Send a `search` of more than 100 characters | 422 `VALIDATION_ERROR` | H03, S22 | `QueryUnitSchema bounds the search text at 100 characters` | implemented |
| AB5 | Look-alike unit | Create `KG ` or `kg` next to `KG` so pickers show two `KG` and items get the wrong conversion | 409 `UNIT_NAME_TAKEN`; no new row | BR5, D14 | AC3, AC6 tests | implemented |

The model has no scope (warehouse, outlet, client), so no cross-scope row applies (S09).

## SOP decisions

| Rule | Decision |
|---|---|
| S01 | The list is a global lookup read: no `requirePerm`, listed in `GLOBAL_LOOKUP_READ_ROUTES` (`scripts/check-security-quality.ts`). Owner decision 2026-11-13. |
| T02 | The list tests 401 and 200 for a token without a permission; it has no 403 test. |
| D13 | BR5 has its database constraint already: `units.slug` `@unique` (`schema.prisma`, model `Unit`). |
| D13 (race) | BR5 needs no check-then-act lock (D14 n/a): a create or rename writes the plain slug, and the `units.slug` unique key refuses the second row atomically; P2002 maps to 409 `UNIT_NAME_TAKEN`. A pre-check read may give the same 409 early. AC6 is the parallel test (T07). |
| D11 | No schema change, no migration. Existing duplicate rows stay (BR7). |
| H06 | No `@erp/shared` change: the error code is a `ConflictError` string, the 409 body follows the existing `details` shape. |
| DS-F04 | The unit create and edit form moves from a `Dialog` to a side panel (`Sheet`), per the DESIGN.md adoption row (user 2026-12-07, found while writing the fe worker spec). |
| DS-M07, FS12 | The unit dialog adopts DS-M07 (user 2026-12-07, design review r1 F1). FS12 binds a hook with an `idempotency_key`; the unit contract has none, so the outcome layer uses a client attempt key that is not sent. BR9 states why a resend is safe. |
| DRY (AGENTS.md coding guideline 3) | The web helper `isConflictDetailsBody` (`apps/web/src/features/forecast/settings/conflict-details.ts`) gets its first use outside forecast; it moves to `apps/web/src/lib/utils/` and the two forecast dialogs import it from there. |


## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Issue #796; user 2026-12-07 |
| C2 | Actors, permissions, scope | Clear | Actors table; no new key; no scope (S09) |
| C3 | Scope and non-goals | Clear | Problem and impact; Clarifications 2026-12-07 |
| C4 | Rules and examples | Clear | BR5–BR9, AC3–AC12 |
| C5 | Data, lifecycle, delete strategy | Clear | No schema change; BR4 hard delete with guard; BR7 keeps rows |
| C6 | States and transitions | N/A | A unit has no status |
| C7 | UX flow and list mode | Clear | Existing "Tambah Unit" and "Ubah Unit" dialog; list mode unchanged |
| C8 | Edge, failure, and abuse cases | Clear | AC6 race, AC8 legacy row, AB5 |
| C9 | Integrations and background work | N/A | No job, sheet, or storage path; item import resolution unchanged |
| C10 | Non-functional, privacy, compliance | Clear | Activity log on create and update stays; no personal data |
| C11 | Impact on modules and the contract | Clear | `master/unit` only; error code is a string in `ConflictError`, no `@erp/shared` change [Likely, design confirms] |
| C12 | Terminology | Clear | Unit (`docs/product-context.md`) |
| C13 | Completion signal | Clear | AC3–AC8 API tests, AC9–AC12 logic and UI tests |

## Clarifications

### Session 2026-12-07

- Q: S6 has no delete path except the unit (BR4 done). What does F3 hold? → A: #796 unit name rule
  plus a doc correction of S6 and an S12 checklist line for the old category tables.
- Q: Unit name rule form? → A: refuse with 409, no migration; the slug without a suffix, guarded by
  `units.slug` unique. Existing production rows stay.
- Q: `finish_good_categories` and `raw_mat_categories` after S12? → A: S12 drops them after S5
  moves the forecast filters. Sizes and units stay (items use them).
- Q: GitHub tracking? → A: yes (milestone and phase issues; the PR closes #796).
- Q (design review r1 F1): adopt DS-M07 in the unit dialog? → A: yes, without an `idempotency_key` (BR9, AC10, AC11).
- ASSUMPTION: the `M²` / `M` slug collision stays out of scope (first round option not chosen).

## Rollout

- Before the release of F3 to production, the user runs this read-only query and keeps the result with the release: `SELECT k, string_agg(slug || ':' || name, ', ') FROM (SELECT slug, name, regexp_replace(regexp_replace(regexp_replace(lower(regexp_replace(name, '^[[:space:]]+|[[:space:]]+$', '', 'g')), '[^a-z0-9[:space:]-]', '', 'g'), '[[:space:]]+', '-', 'g'), '-+', '-', 'g') AS k FROM units) u GROUP BY k HAVING count(*) > 1;` (the key repeats `normalizeSlug`, BR5). Limit: `[[:space:]]` covers ASCII whitespace; JS `\s` also covers Unicode spaces such as U+00A0. Also run `SELECT slug, name FROM units WHERE name ~ '[^\x20-\x7E]';` and compare any row by hand Rows found stay (BR7); a later job may merge them.
- No migration. The deploy needs no step beyond the code.

## Ready

Ready: 2026-12-07, user (SA: Mikael Aditya N). Next: SA (`ui.md` requirements for AC9), then ARC.

See [api.md](api.md) and [ui.md](ui.md).
