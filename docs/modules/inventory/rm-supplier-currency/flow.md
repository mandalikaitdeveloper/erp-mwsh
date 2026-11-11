# Inventory RM — Currency per supplier price — Flows

## Link currency on write

```mermaid
flowchart TD
    W[Writer: RM form, FG builder, RM import] --> C{Currency sent?}
    C -- yes --> S[Store the sent currency]
    C -- no --> E{Link exists?}
    E -- yes --> K[Keep the stored link currency]
    E -- no --> D[Take Supplier.currency]
```

The RM import never sends a currency (README BR5). The FG builder sends none in this change.

## Cross-module readers

| Caller | Reads | Change | Status |
|---|---|---|---|
| `inventory/rm` list, export, sheet | preferred link | currency and IDR price from the link currency | planned |
| `purchase/po/candidates` bucket | preferred link | `currency` from the link | planned |
| `purchase/po/suppliers` compare | every link of the RM | `currency` from each link | planned |
| `purchase/po` draft save and replace | link of each line | master price default only when the link currency = PO currency | planned |
| `forecast/rm` work order list | preferred link | `preferred_supplier.currency` from the link | planned |
| `forecast/recipe/materials` | preferred link | `commercial.currency` from the link | planned |

## Add To PO and Work Order approve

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
(README BR8). Its callers are the add-to-draft action, the bulk approve of Work Orders, and the
supplier compare (`purchase/po/suppliers/suppliers.service.ts:75`), which shows the draft as
`merge_draft`. All three pass the link currency per supplier, so the compare shows the draft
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
