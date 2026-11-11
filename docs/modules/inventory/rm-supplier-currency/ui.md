# Inventory RM — Currency per supplier price — UI

No new route. No new list screen, so no list loading mode question (FD04).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/inventory/rm` (RM form dialog, create and edit) | Supplier rows get a currency select | `inventory:rm:read` | save (`inventory:rm:write`) | planned |
| `/inventory/fg/builder` (supplier rows of the paired RM and of the recipe items) | Supplier rows get a currency select | `inventory:fg:write` (route guard) | save (`inventory:fg:write`) | planned |
| `/inventory/rm` (list) | Price column shows the link currency | `inventory:rm:read` | – | planned |
| PO candidate lists and the supplier compare dialog | Currency from the link | candidate read key | – | planned |
| PO editor and amend drawer | Master price default per line by link currency; the sync checkbox is allowed on a currency mismatch | PO read key | save (`purchase:po:<category>:write`), amend (`purchase:po:<category>:amend`) | planned |

## Wireframes

### RM form — supplier rows

```wireframe
+---------------------------------------------------------------------------+
| Supplier            | Mata Uang | Harga        | Min Beli | Lead | Utama |
|---------------------+-----------+--------------+----------+------+-------|
| [PT Aroma      v]   | [USD  v]  | $ [ 12.5000] | [  25  ] | [14] |  (o)  |
| [CV Wangi      v]   | [IDR  v]  | Rp[185000  ] | [  10  ] | [ 7] |  ( )  |
| [+ Tambah supplier]                                                       |
+---------------------------------------------------------------------------+
```

One RM has at most one row per supplier. PT Aroma can quote another RM in IDR. The price prefix follows the row currency (`CURRENCY_SYMBOL`). Picking a supplier sets the row
currency to the supplier currency; an existing link opens with its own currency (README BR11).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| RM create and edit, supplier rows | `supplier_slug`, `currency`, `unit_price`, `min_buy`, `lead_time`, `is_preferred` | 422 → row fields | planned |
| FG builder supplier rows | `supplier_slug` or `supplier`, `currency`, `unit_price`, `min_buy`, `lead_time`, `is_preferred` | 422 → row fields | planned |
| PO editor and amend lines | `sync_master_price` is enabled on a currency mismatch; the hint says the link becomes the PO currency | 400 → line field | planned |

## States

- PO line on a currency mismatch: no master price default, as today. The sync checkbox shows
  "Simpan ke harga master (mata uang menjadi <PO currency>)". ASSUMPTION: exact text is a UI
  choice.
