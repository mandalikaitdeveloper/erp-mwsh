# Inventory RM — Currency per supplier price — Flows

## Link currency on write

```mermaid
flowchart TD
    F[RM form, FG builder] --> C{Currency on the row?}
    C -- no --> R[422 VALIDATION_ERROR]
    C -- yes --> S[Store price and currency together]
    I[RM import] --> E{Link exists?}
    E -- yes --> K[Keep the stored link currency]
    E -- no --> D[Take Supplier.currency]
```

The RM import file has no CURRENCY column (README BR5).

## Cross-module readers

| Caller | Reads | Change | Status |
|---|---|---|---|
| `inventory/rm` list, export, sheet | preferred link | currency and IDR price from the link currency | planned |
| `purchase/po/candidates` bucket | preferred link | `currency` from the link | planned |
| `purchase/po/suppliers` compare | every link of the RM | `currency` from each link | planned |
| `purchase/po` draft save and replace | link of each line | master price default only when the link currency = PO currency | planned |
| `forecast/rm` work order list | preferred link | `preferred_supplier.currency` from the link | planned |
| `forecast/recipe/materials` | preferred link | `commercial.currency` from the link | planned |

## Add To PO

```mermaid
sequenceDiagram
    participant U as Purchasing
    participant C as candidates service
    participant P as po service
    U->>C: add-to-draft (rm, supplier)
    C->>C: read link currency of (supplier, rm)
    C->>C: find draft where supplier = s and currency = link currency
    alt draft found
        C->>P: replace draft with the merged lines
    else no draft
        C->>P: create draft in the link currency
    end
```

`findMergeDrafts` matches `po.currency` with the link currency instead of `suppliers.currency`
(README BR8). Its callers are the add-to-draft action (`candidates.service.ts:547`) and the supplier
compare (`purchase/po/suppliers/suppliers.service.ts:75`), which shows the draft as
`merge_draft`. Both pass the link currency per supplier, so the compare shows the draft
that the merge picks (AC10a).

## sync_master_price

```mermaid
sequenceDiagram
    participant U as Purchasing
    participant P as po or amend service
    participant DB as supplier_materials
    U->>P: save line with sync_master_price = true
    P->>DB: lock the link row
    P->>DB: set unit_price = line price, currency = PO currency
    P->>P: write the activity log of the PO write
```

There is no currency guard any more (README BR7). A line without a link still fails with
"Supplier belum terdaftar untuk RM ini", as today.

## Lock order

One order for every writer of a link (README D14): supplier → PO → RM → link, each set
`ORDER BY id`, inside one transaction. This is the order of the code today; the change keeps it.

| Writer | Locks today | Status |
|---|---|---|
| RM form, FG builder (`syncSuppliers`) | RM (`rm-write.shared.ts:37`) → links (`:44`) | implemented (kept) |
| RM import | supplier → RM → links (`rm/import/bulk/bulk.upsert.ts:26`, `:42`, `:57`) | implemented (kept) |
| PO draft create and replace (`lockDraftResources`) | supplier → RM → links (`po.service.ts:1049-1108`) | implemented (kept) |
| PO amend | supplier and PO (`lockPurchaseOrder`) → items → links (`amend.service.ts:34`, `:136-139`) | implemented (kept) |
| Supplier form and import | supplier only; no link write (README BR4) | implemented (kept) |

A new link has no row to lock. Two writers that insert the same `(supplier_id, raw_material_id)`
both hold the RM row lock first, so they run one after the other. The race test pairs each two
writers of the table on the same link.
