# Inventory RM — Supplier limit per request — UI

No new route. No new list screen, so no list loading mode question (FD04). Rule IDs refer to
[README.md](README.md#business-rules).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/inventory/rm` (RM form dialog, create and edit) | The add-row button stops at the limit | `inventory:rm:read` | save (`inventory:rm:write`) | implemented |
| `/inventory/fg/builder` (supplier rows of the paired RM and of each NEW recipe item) | The two add-row buttons stop at the limit | `inventory:fg:write` (route guard) | save (`inventory:fg:write`) | implemented |

## Wireframes

### RM form — supplier rows at the limit

```wireframe
+---------------------------------------------------------------------------+
| Supplier                                          [+ Tambah supplier] (x) |
| Maksimal 5 supplier per bahan baku.                                       |
|---------------------------------------------------------------------------|
| Supplier            | Mata Uang | Harga        | MoQ      | Lead | Utama |
| [PT Aroma      v]   | [USD  v]  | $ [ 12.5000] | [  25  ] | [14] |  (o)  |
| [CV Wangi      v]   | [IDR  v]  | Rp[185000  ] | [  10  ] | [ 7] |  ( )  |
| ... 3 more rows ...                                                       |
+---------------------------------------------------------------------------+
```

`(x)` marks the disabled button. The FG builder supplier section uses the same pattern for its
two buttons.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| RM create and edit, supplier rows | No field changes. The row limit comes from the `@erp/shared` constants | 422 → `suppliers` field | implemented |
| FG builder supplier rows | No field changes. The row limit and the builder total come from the `@erp/shared` constants | 422 → the supplier section or the form | implemented |

## States

- Row limit of a section: 5. In the RM edit form of an RM that loads with more than 5 links, the
  row limit is the number of loaded links (BR5).
- Below the row limit: the add-row buttons are enabled. The limit text always shows under the
  section title: "Maksimal 5 supplier per bahan baku."
- At or above the row limit: the add-row buttons are disabled. A removed row enables them again
  only when the row count is below 5 or below the loaded link count.
- RM edit form above 5 loaded links: the text is "Bahan baku ini punya <n> supplier. Maksimal 5:
  hapus supplier untuk menambah yang lain."
- FG builder above the builder total (BR3): the save shows "Total supplier dalam satu produk
  maksimal 100" as a validation message. No button is disabled for the total.
- A 422 from the server on the `suppliers` field shows on the supplier section, as other row
  errors do today.

UIT document: [rm-supplier-limit-fe-uit.md](../../../testing/rm-supplier-limit-fe-uit.md).
