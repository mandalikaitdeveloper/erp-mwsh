# Inventory RM — Currency per supplier price

Status: designed
Owner modules: backend `apps/api/src/modules/application/inventory/rm/` and `inventory/shared/`, readers in `purchase/po/`, `forecast/rm/`, `forecast/recipe/materials/`; contract `packages/shared/src/inventory/rm/`; frontend `apps/web/src/features/inventory/rm/` and `apps/web/src/features/purchase/po/`
Base path: `/api/app/inventory/rm`, `/api/app/purchase/po`
Plans: TBD (written by `feature-plan`)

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
| Inventory staff | Set the currency of an RM–supplier link in the RM form | `inventory:rm:write` | all | planned |
| Purchasing | Write the PO price and the PO currency to the link with `sync_master_price` (draft) | `purchase:po:<category>:write` | PO category | planned |
| Purchasing | The same through an amend | `purchase:po:<category>:amend` | PO category | planned |

## Scope

In scope:
- Column `SupplierMaterial.currency` and its backfill.
- RM form create and edit: a currency per supplier row.
- Every reader in the findings takes the link currency.
- `sync_master_price` writes the price and the currency.
- "Add To PO" picks or creates the draft by supplier and link currency. Work Order approve does
  not touch PO drafts (`candidates.service.ts:166-179`) and does not change.

Out of scope:
- More than one price per RM per supplier.
- A CURRENCY column in the RM import file (user decision).
- A currency control in the FG builder supplier rows. The builder sends no currency (BR3).
- Conversion of a master price into another PO currency.
- A change to the currency list (`SupplierCurrency`).

## Business rules

`link` means one `SupplierMaterial` row. `link currency` means its `currency`.

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Every link has a currency. `unit_price` is always in the link currency. | DB `NOT NULL` + service | planned |
| BR2 | The migration sets each link currency to the currency of its supplier. No price changes. | migration | planned |
| BR3 | A write that sends a currency for a link stores it. A write that sends no currency keeps the stored link currency; a new link takes `Supplier.currency`. This covers the RM form, the FG builder, and the RM import. | service + DB trigger for an insert without currency | planned |
| BR4 | A change of `Supplier.currency` (form or supplier import) changes no link. It changes only the default for a new link and for a new PO. | service (no cascade) | planned |
| BR5 | The RM import file has no CURRENCY column. Its PRICE is read in the link currency of BR3. | import worker | planned |
| BR6 | A PO line gets the master price as its default only when the link currency equals the PO currency. Otherwise the line has no master price, as on a currency mismatch today. | service + PO editor | planned |
| BR7 | A line with `sync_master_price = true` writes the line unit price and the PO currency to its link, in the draft save and in the amend. The old guard "PO currency ≠ supplier currency" is removed. | service | planned |
| BR8 | One PO has one currency. "Add To PO" merges only into a draft of the same supplier whose currency equals the link currency of the RM. If none exists, it creates a draft in the link currency. The supplier compare shows as `merge_draft` the same draft that the merge picks. | service | planned |
| BR9 | A new PO from the PO editor takes `Supplier.currency` as its default currency, as today. | PO editor | planned (kept) |
| BR10 | Every reader that shows or converts a master price uses the link currency: RM list, export, sheet, candidate bucket, supplier compare, RM forecast work order, recipe materials. IDR conversion uses the same rate source as today. | service | planned |
| BR11 | The RM form shows a currency select on each supplier row. Its default is the currency of the selected supplier. | RM form | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given a USD supplier with two links, when the migration runs, then both links are USD and the prices are equal to before. | migration test |
| AC2 | Given an RM form save with supplier rows in USD and IDR of the same supplier on two RMs, when read back, then each link has its own currency. | service test + route test |
| AC3 | Given a link in USD, when the RM form saves the row without a currency, then the link stays USD. | service test |
| AC4 | Given a new link with no currency, when it is saved by the RM form, the FG builder, or the import, then it takes the supplier currency. | service test |
| AC5 | Given a supplier with an IDR link, when the supplier currency is changed to USD by the form or the import, then the link stays IDR. | service test |
| AC6 | Given an RM import row for an existing USD link, when the import runs, then the price is stored and the link stays USD. | worker test |
| AC7 | Given a USD PO and an RM with an IDR link, when the draft is saved, then the line has no master price default and the save succeeds with a manual price. | service test + web logic test |
| AC8 | Given an IDR link and a USD draft, when a line has `sync_master_price = true`, then the link becomes USD with the line unit price. | service test |
| AC9 | Given the case of AC8 on an ordered PO, when an amend sends `sync_master_price = true`, then the link becomes the PO currency with the new price. | service test |
| AC10 | Given one supplier with RM-1 in USD and RM-2 in IDR, when both are added to PO from the candidates, then two drafts exist, one per currency. | service test |
| AC10a | Given a supplier with default IDR, a USD link for the RM, and a USD draft, when the supplier compare is read, then that supplier row shows the USD draft as `merge_draft`, and "Add To PO" merges into it. | service test |
| AC11 | Given a USD link, when the RM list, export, sheet, candidate bucket, supplier compare, RM forecast work order, and recipe materials are read, then each shows USD and converts with the USD rate. | service tests per reader |
| AC12 | Given a USD supplier, when a user picks it in an RM form row, then the row currency defaults to USD and can be changed. | web logic test + visual |
| AC13 | Given an insert into `supplier_materials` without a currency (old API version during deploy), before or after the trigger exists, then after the migration the row has the supplier currency and the column is `NOT NULL`. | migration test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Unknown currency | Client sends a currency outside `SupplierCurrency` for a link | 422 `VALIDATION_ERROR`; nothing written | S12 | shared schema test | planned |
| AB2 | Master change through a PO without the key | An actor without the PO category key sends `sync_master_price` | 403 `FORBIDDEN`; link unchanged | S05 | existing category-key route tests | planned |
| AB3 | Silent re-denomination | An actor changes the supplier currency to change the value of stored prices | No link changes (BR4) | S13 | service test (AC5) | planned |
| AB4 | Mixed-currency PO | Client merges an RM whose link is USD into an IDR draft through "Add To PO" | The service picks or creates a USD draft (BR8); the IDR draft is unchanged | S10 | service test (AC10) | planned |
| AB5 | Lost update on a link | A PO sync and an RM form save change the same link at the same time | The link row lock serializes them; the last commit holds a price and currency that came from one writer | D14 | held-lock race test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D01 | One migration: add the column nullable, add a `BEFORE INSERT` trigger that fills a null currency from the supplier, backfill from `suppliers`, then set `NOT NULL` | The old API version still inserts links without the column during `migrate deploy` (AC13) |
| D13 | `NOT NULL` on `supplier_materials.currency` | BR1 holds for every writer, also raw SQL |
| H06 | Additive only. `ResponseSupplierMaterialSchema` gets `currency`; `supplier_currency` stays and keeps the supplier currency. The candidate and compare `currency` fields keep their shape and take the link currency. `RequestSupplierMaterialSchema` gets an optional `currency` | No strict response schema changes shape; an old browser tab keeps working |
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

## Open questions

- ASSUMPTION: the supplier form label "Mata Uang" stays as it is. Renaming it to "Mata Uang
  Default" is a UI choice for the user.
- ASSUMPTION: the RM list column shows the link currency of the preferred link, as it shows the
  supplier currency today.
