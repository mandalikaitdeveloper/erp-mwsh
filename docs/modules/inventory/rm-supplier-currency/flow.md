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
| `inventory/rm` list, export, sheet | preferred link | currency and IDR price from the link currency | implemented |
| `purchase/po/candidates` bucket | preferred link | `currency` from the link | implemented |
| `purchase/po/suppliers` compare | every link of the RM | `currency` from each link | implemented |
| `purchase/po` draft save and replace | link of each line | master price default only when the link currency = PO currency | implemented |
| `forecast/rm` work order list | preferred link | `preferred_supplier.currency` from the link | implemented |
| `forecast/recipe/materials` | preferred link | `commercial.currency` from the link | implemented |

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
`ORDER BY id`, inside one transaction. Before any row lock, a supplier-category writer takes the
`SUPPLIER_CATEGORY` advisory lock as its first statement (purchase BR18).

| Writer | Locks today | Status |
|---|---|---|
| RM form, FG builder | `SUPPLIER_CATEGORY` (BR18) → fragrance access check → suppliers `FOR KEY SHARE` (`resolveSuppliers`, `rm-write.shared.ts:58-93`) → RM → links. Before this change the RM was locked first; that order deadlocked with PO submit (security review be F1, race 5) | implemented |
| RM import | supplier → RM → links (`rm/import/bulk/bulk.upsert.ts:26`, `:42`, `:57`) | implemented (kept) |
| PO draft create and replace (`lockDraftResources`) | supplier → RM → links (`po.service.ts:1049-1108`) | implemented (kept) |
| PO amend | supplier and PO (`lockPurchaseOrder`) → items → links (`amend.service.ts:34`, `:136-139`) | implemented (kept) |
| Supplier form and import | supplier only; no link write (README BR4) | implemented (kept) |

Link creators and link updaters differ:

- Creators insert, update, and delete links: RM form, FG builder, RM import. Each locks the RM
  row first, so two creators of the same `(supplier_id, raw_material_id)` run one after the other.
- Updaters only update an existing link: PO draft sync and PO amend sync. They never insert a
  link. The amend locks the link rows, not the RM row.

Race results:

| Race | Result |
|---|---|
| Two creators on the same link | Serialized by the RM row lock; the second sees the first's row |
| Creator and updater on an existing link | Serialized by the link row lock; the stored price and currency come from the last commit, as one pair (README BR3, BR7) |
| Amend sync while a creator inserts the missing link | The amend reads the links under its lock. A link that is not committed yet is not found, and the amend fails with "Supplier belum terdaftar untuk RM ini", as today. A retry after the commit succeeds |
| PO submit (supplier → RM) while an RM form adds a link of the same supplier and RM | Serialized: the form locks the supplier before the RM (no `40P01`) |
| Amend sync while a creator deletes the link | The second writer waits on the link row lock. If the delete commits first, the amend fails with the same error; if the amend commits first, the delete then removes the link |

The race test covers each row of this table.
