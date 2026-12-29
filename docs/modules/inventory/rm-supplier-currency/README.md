# Inventory RM — Currency per supplier price

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented (plan [2026-11-11-rm-supplier-currency](../../../plans/2026-11-11-rm-supplier-currency.md))
Owner modules: backend `apps/api/src/modules/application/inventory/rm/` and `inventory/shared/`, readers in `purchase/po/`, `forecast/rm/`, `forecast/recipe/materials/`; contract `packages/shared/src/inventory/rm/`; frontend `apps/web/src/features/inventory/rm/` and `apps/web/src/features/purchase/po/`
Base path: `/api/app/inventory/rm`, `/api/app/purchase/po`
Plans: [2026-11-11-rm-supplier-currency](../../../plans/2026-11-11-rm-supplier-currency.md); [currency guard](../../../plans/2026-11-13-supplier-currency-guard.md)

Other files: [data.md](data.md), [flow.md](flow.md), [api.md](api.md), [ui.md](ui.md).

## Purpose

A supplier price for a Raw Material (`SupplierMaterial`, "RM–supplier link") has no currency
today. Every reader takes the currency of the supplier. In practice one supplier quotes some
RMs in USD and other RMs in IDR. This change gives each RM–supplier link its own currency.
`Supplier.currency` stays as the default for a new link.

## Codebase findings

- Exists: `Supplier.currency` is the only currency (`apps/api/prisma/schema.prisma:693`).
  `SupplierMaterial` has `unit_price` with no currency (`schema.prisma:1290-1310`).
- Exists: a PO has one `currency` and one `exchange_rate` (`schema.prisma:1322-1323`). Draft
  create and replace take `body.currency ?? supplier.currency` (`po.service.ts:1504`, `:1877`).
  An amend can change the currency (`amend/amend.service.ts:39-48`).
- Exists: `currencyMismatch` is PO currency ≠ supplier currency, for the whole PO
  (`po.service.ts:1514`, `:1888`). On a mismatch the master price is not used
  (`po.service.ts:1231`), and `sync_master_price` is refused (`po.service.ts:960`,
  `amend.service.ts:144`).
- Exists: `sync_master_price` writes only `unit_price` (`po.service.ts:1404-1424`,
  `amend.service.ts:259-265`).
- Exists: writers of the link have no currency. `syncSuppliers`
  (`inventory/shared/rm-write.shared.ts:30-91`) serves the RM form and the FG builder. The RM
  import upserts with raw SQL (`inventory/rm/import/bulk/bulk.upsert.ts:253-311`); its file has
  no CURRENCY column (`packages/shared/src/inventory/rm/import/import.schema.ts:5-18`).
- Defect: a change of `Supplier.currency` changes the meaning of every stored price of that
  supplier without conversion. The supplier form and the supplier import both can do it
  (`suppliers/supplier.service.ts:139`, `suppliers/import/bulk/bulk.upsert.ts:66-73`).
- Exists: "Add To PO" merges into a draft where `po.currency = supplier.currency`
  (`purchase/po/suppliers/suppliers.service.ts:30`). The candidate action refuses a draft in
  another currency (`candidates.service.ts:566`).
- Affected readers of `supplier.currency` as the price currency: RM list, export, and sheet
  (`rm.service.ts:66`, `:471-473`; `rm/sheet/sheet.utils.ts:29`), candidate buckets and the
  supplier compare (`candidates.service.ts:399`, `suppliers.service.ts:80`), RM forecast work
  orders (`rm-forecast.service.ts:498`), recipe materials (`materials.service.ts:136`), the PO
  editor (`apps/web/src/features/purchase/po/components/form/po-editor.tsx:200`,
  `po-line-editor.tsx:88-117`).
- Affected: the RM edit form loads each row currency from `supplier_currency`
  (`apps/web/src/features/inventory/rm/components/form/edit.tsx:36-41`); it must load the link
  `currency`. The amend drawer disables sync when the PO currency differs from the supplier
  currency (`apps/web/src/features/purchase/po/components/actions/use-amend-drawer-state.ts:112-113`);
  BR7 removes that guard.
- Exists: `ResponseSupplierMaterialSchema` is not strict
  (`packages/shared/src/inventory/rm/rm.schema.ts:54`). The candidate and compare responses
  already carry a `currency` field (`candidates.schema.ts:56`, `:125`).
- Not found: no trigger, view, or `CHECK` on `supplier_materials` or `suppliers.currency`. One
  raw partial unique index exists: `supplier_materials_one_preferred_per_rm`.

Recommendation: add `currency` to `SupplierMaterial`, backfilled from the supplier. Keep one
price per RM per supplier. Every reader takes the link currency. Reason: it solves the field
case with one column, and it removes the silent re-denomination defect.

## Actors and permissions

No new permission key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Inventory staff | Set the currency of an RM–supplier link in the RM form | `inventory:rm:write` | all | implemented |
| Inventory staff | Set the currency of an RM–supplier link in the FG builder | `inventory:fg:write` | all | implemented |
| Purchasing | Write the PO price and the PO currency to the link with `sync_master_price` (draft) | `purchase:po:<category>:write` | PO category | implemented |
| Purchasing | The same through an amend | `purchase:po:<category>:amend` | PO category | implemented |

## Scope

In scope:
- Column `SupplierMaterial.currency` and its backfill.
- RM form create and edit, and the FG builder supplier rows: a required currency per row.
- Every reader in the findings takes the link currency.
- `sync_master_price` writes the price and the currency.
- "Add To PO" picks or creates the draft by supplier and link currency. Work Order approve does
  not touch PO drafts (`candidates.service.ts:166-179`) and does not change.

Out of scope:
- More than one price per RM per supplier.
- A CURRENCY column in the RM import file (user decision).
- A version check against a stale RM form that overwrites a newer price (a lost update that
  exists today). This change keeps each written price paired with its currency (BR3).
- Conversion of a master price into another PO currency.
- A change to the currency list (`SupplierCurrency`).

## Business rules

`link` means one `SupplierMaterial` row. `link currency` means its `currency`.

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Every link has a currency. `unit_price` is always in the link currency. | DB `NOT NULL` + service | implemented |
| BR2 | The migration sets each link currency to the currency of its supplier. No price changes. | migration | implemented |
| BR3 | The RM form and the FG builder send a currency on every supplier row; the API refuses a row without it with 422 `VALIDATION_ERROR`. The service stores the price and the currency together. A price is never written without its currency, except by the RM import (BR5). | shared schema + service | implemented |
| BR4 | A change of `Supplier.currency` (form or supplier import) changes no link. It changes only the default for a new link and for a new PO. | service (no cascade) | implemented |
| BR5 | The RM import file has no CURRENCY column. For an existing link, PRICE is read in the stored link currency. A new link takes `Supplier.currency`. The import writes the currency explicitly. | import worker | implemented |
| BR6 | A PO line uses its master price only when its link currency equals the PO currency. Otherwise the line has no master price, as on a currency mismatch today. This per-line compare replaces every compare of the PO currency with `Supplier.currency`: the draft `currencyMismatch` (`po.service.ts:1514`, `:1888`), the completeness check (`po.service.ts:1231`), and the PO editor (`po-editor.tsx:200`, `po-line-editor.tsx:88-117`). | service + PO editor | implemented |
| BR7 | A line with `sync_master_price = true` writes the line unit price and the PO currency to its link, in the draft save and in the amend. The old guard "PO currency ≠ supplier currency" is removed. | service | implemented |
| BR8 | One PO has one currency. "Add To PO" merges only into a draft of the same supplier whose currency equals the link currency of the RM. If none exists, it creates a draft in the link currency. The supplier compare shows as `merge_draft` the same draft that the merge picks. | service | implemented |
| BR9 | A new PO from the PO editor takes `Supplier.currency` as its default currency, as today. | PO editor | implemented (kept) |
| BR10 | Every reader that shows or converts a master price uses the link currency: RM list, export, sheet, candidate bucket, supplier compare, RM forecast work order, recipe materials. IDR conversion uses the same rate source as today. | service | implemented |
| BR11 | The RM form and the FG builder show a currency select on each supplier row. For an existing link, the default is the link currency; for a new row, the currency of the selected supplier. | RM form + FG builder | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given a USD supplier with two links, when the migration runs, then both links are USD and the prices are equal to before. | migration test |
| AC2 | Given an RM form save with supplier rows in USD and IDR of the same supplier on two RMs, when read back, then each link has its own currency. | service test + route test |
| AC3 | Given an RM form or FG builder request with a supplier row without `currency`, then 422 `VALIDATION_ERROR` and nothing is written. | shared schema test + route test |
| AC4 | Given a new link in the RM import, then it takes the supplier currency. Given an existing USD link in the import, then it stays USD. | worker test |
| AC4a | Given a link changed from IDR to USD by a PO sync, when an RM form saves the row with `currency` IDR and price 185000, then the link is IDR 185000: the price and the currency come from the same request. | service test |
| AC5 | Given a supplier with an IDR link, when the supplier currency is changed to USD by the form or the import, then the link stays IDR. | service test |
| AC6 | Given an RM import row for an existing USD link, when the import runs, then the price is stored and the link stays USD. | worker test |
| AC7 | Given a USD PO and an RM with an IDR link, when the draft is saved, then the line has no master price default and the save succeeds with a manual price. | service test + web logic test |
| AC7a | Given a supplier with default IDR, a USD link for RM-1, and a USD PO, when the draft is saved, submitted, and checked for completeness, then RM-1 uses its master price and no mismatch is reported; the PO editor fills the same default. | service test + web logic test |
| AC8 | Given an IDR link and a USD draft, when a line has `sync_master_price = true`, then the link becomes USD with the line unit price. | service test |
| AC9 | Given the case of AC8 on an ordered PO, when an amend sends `sync_master_price = true`, then the link becomes the PO currency with the new price. | service test |
| AC10 | Given one supplier with RM-1 in USD and RM-2 in IDR, when both are added to PO from the candidates, then two drafts exist, one per currency. | service test |
| AC10a | Given a supplier with default IDR, a USD link for the RM, and a USD draft, when the supplier compare is read, then that supplier row shows the USD draft as `merge_draft`, and "Add To PO" merges into it. | service test |
| AC11 | Given a USD link, when the RM list, export, sheet, candidate bucket, supplier compare, RM forecast work order, and recipe materials are read, then each shows USD and converts with the USD rate. | service tests per reader |
| AC12 | Given a USD supplier, when a user picks it in an RM form row, then the row currency defaults to USD and can be changed. | web logic test + visual |
| AC13 | The original rollout migration fills missing currency and backfills existing links. The historical migration test preserves this behavior in rollback transactions. | historical migration test |
| AC14 | After rollout, omitted or null currency fails with SQLSTATE 23502. A failed conflict upsert preserves the stored price and currency. Explicit currency succeeds. | guard migration tests |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Unknown currency | Client sends a currency outside `SupplierCurrency` for a link | 422 `VALIDATION_ERROR`; nothing written | S12 | shared schema test | implemented |
| AB2 | Master change through a PO without the key | An actor without the PO category key sends `sync_master_price` | 403 `FORBIDDEN`; link unchanged | S05 | existing category-key route tests | implemented |
| AB3 | Silent re-denomination | An actor changes the supplier currency to change the value of stored prices | No link changes (BR4) | S13 | service test (AC5) | implemented |
| AB4 | Mixed-currency PO | Client merges an RM whose link is USD into an IDR draft through "Add To PO" | The service picks or creates a USD draft (BR8); the IDR draft is unchanged | S10 | service test (AC10) | implemented |
| AB5 | Mixed pair on a link | A stale RM form (opened before a PO sync changed the currency) or a request without `currency` saves a price | A request without `currency` gets 422. A request with `currency` writes the price and the currency together, so the stored pair always comes from one writer (BR3) | D14 | route test (AC3) + service test (AC4a) + held-lock race test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D01 | The original migration fills missing currency during rollout. After rollout, migration `20261113090000_supplier_material_currency_guard` removes that trigger and function. `NOT NULL` rejects omitted or null currency. | Every writer must supply the currency of its price. A conflict upsert cannot silently use the supplier default. |
| D13 | `NOT NULL` on `supplier_materials.currency` | BR1 holds for every writer, also raw SQL |
| D09 | `syncSuppliers` resolves the suppliers in one query and writes the links in one statement, as the RM import does | Today it runs a resolve and an upsert per row (`rm-write.shared.ts:50-83`); this change rewrites that function |
| D14 | Keep the one lock order of today: supplier → PO → RM → link, each set `ORDER BY id`. A writer may skip a step but never inverts two. A new link is serialized by the lock on its RM row, which every link writer takes first. Per writer, see [flow.md#lock-order](flow.md#lock-order) | Lock on links alone cannot prevent a deadlock when a writer holds an earlier resource |
| H06 | Responses are additive: `ResponseSupplierMaterialSchema` gets `currency`; `supplier_currency` stays and keeps the supplier currency; the candidate and compare `currency` fields keep their shape and take the link currency. One request break, told to the user: `RequestSupplierMaterialSchema.currency` is required, so an old browser tab gets 422 on an RM or FG builder save until the page is reloaded | A safe failure is better than a price stored in the wrong currency (BR3) |
| S13 | Posted POs are not changed. The migration changes no price | Only the column is new; its value equals the current reading |
| D11 | No delete strategy change | No new table |

## User decisions (2026-11-11)

- Each RM–supplier link has one currency (option A). The RM form create and edit have a
  currency per price.
- A change of the supplier currency changes no link.
- The RM import gets no CURRENCY column.
- One PO per currency. "Add To PO" splits drafts by link currency.
- `sync_master_price` writes the price and the PO currency to the link. The user accepts that a
  PO writer can change the master currency. The PO activity log records the write.

- 2026-11-11 (DESIGN review r3): the RM form and the FG builder must send a currency on every
  supplier row. An old browser tab fails with 422 until it is reloaded. The user accepted it.

- 2026-11-13: rollout confirmed complete. Remove the fill trigger and use `NOT NULL` as the guard (issue #266).

## Rollout

1. Stop every API and worker instance of the old version. Then run `migrate deploy`. Then start
   the new API, worker, and web. The two versions never serve at the same time. Reason: only the
   new version changes a link currency (BR7), and an old instance would still write a price
   without a currency on a conflict update (`rm-write.shared.ts:67-80`,
   `rm/import/bulk/bulk.upsert.ts:299-311`).
2. Every user of the RM screen, the FG builder, and the PO screens reloads the page. A tab that
   is not reloaded gets 422 on an RM or FG builder save (SOP decisions, H06); a reload fixes it.
3. Confirm that every active API and worker instance sends currency on new supplier links.
4. Never resume an old writer after the guard migration.
5. Pause all API and worker writes to supplier links. Wait for active transactions to finish.
   Keep those writes paused until deployment or recovery checks finish.
6. Save the link snapshot query results shown below before deployment.
7. Deploy `20261113090000_supplier_material_currency_guard` with `bunx prisma migrate deploy` from `apps/api` against the confirmed deployment database.
8. Compare the saved link snapshot and run the object check below. Confirm that both object flags are false.
9. Resume writes after successful checks. The existing `NOT NULL` constraint rejects missing currency.

### Recover a blocked guard migration

Set `DATABASE_URL` to the confirmed deployment database for every Prisma command.

The migration waits at most five seconds for its table lock.
Prisma 7.9.1 can report `current transaction is aborted` after this timeout.
A retry without resolving the failed migration then reports P3009.

1. Confirm that the failure came from the blocked guard migration.
2. Run the object check below and confirm that both flags are true.
3. Compare the link snapshot query results with the saved pre-deployment results. Confirm that every value is unchanged.
4. Wait until the blocking transaction finishes.
5. Run `bunx prisma migrate resolve --rolled-back 20261113090000_supplier_material_currency_guard` against the same confirmed database.
6. Retry `bunx prisma migrate deploy` from `apps/api` against that database.
7. Run `bunx prisma migrate status` and confirm that the migration is applied.
8. Run the object check below and confirm that both flags are false.
9. Compare the link snapshot again, then resume writes only after all recovery checks pass.

### Database checks

Run these read-only queries against the same confirmed database.
The object check must return true for both objects after rollback, and false after successful deployment.

```sql
SELECT EXISTS (
  SELECT 1 FROM information_schema.triggers
  WHERE event_object_schema = 'public'
    AND event_object_table = 'supplier_materials'
    AND trigger_name = 'supplier_materials_fill_currency'
) AS fill_trigger_exists,
to_regprocedure('public.supplier_materials_fill_currency()') IS NOT NULL AS fill_function_exists;
```

Record the snapshot time and save these ordered values while all supplier-link writes are paused.
Keep writes paused until comparison finishes after deployment or recovery.
If values differ, keep writes paused and investigate before resolving or resuming deployment.

```sql
SELECT id, unit_price, currency, updated_at
FROM supplier_materials
ORDER BY id;
```

This recovery was rehearsed on an isolated database clone with a held table lock.
The failed deployment preserved a USD link of an IDR supplier, including its price.
Resolve followed by deployment succeeded and preserved the same values.

## Accepted risks and follow-ups

- Accepted risk (low, CODE review be r2–r3): a refused RM update waits on the `SUPPLIER_CATEGORY`
  advisory lock before its 403. BR18 requires that lock as the first statement.
- Follow-up (security review be F2, pre-existing): the `suppliers` array of the RM and FG builder
  requests has no maximum length (S22). A limit is a contract change outside this design.
  Design: [rm-supplier-limit](../rm-supplier-limit/README.md) (issue #263).

## Open questions

- The supplier form label "Mata Uang" is unchanged (no task renamed it). Renaming it to "Mata
  Uang Default" is a UI choice for the user.
- Resolved: the RM list supplier popover shows each link's price with its own link currency
  (`apps/web/src/features/inventory/rm/components/table/columns.tsx:148`); the export, the sheet,
  and PRICE IDR use the preferred link (BR10).
