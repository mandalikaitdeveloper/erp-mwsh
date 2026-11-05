# Integration — Purchase orders — Flows

## Read flow

```mermaid
sequenceDiagram
    participant C as Integration client (QC app)
    participant A as apps/api /api/integration/v1
    participant S as purchase-order service
    participant DB as Postgres
    C->>A: GET /purchase-orders?take&cursor (Bearer API key)
    A->>A: authenticateIntegration, rate limit per client
    A->>A: any PO category scope, else 403
    A->>S: categories from the client's scopes
    S->>S: read server_time
    S->>DB: POs: ORDERED or PARTIALLY_RECEIVED, po_number set, supplier in the categories, slug > cursor, take + 1
    S->>DB: one coverage query for every line on the page
    S-->>A: items, next_cursor, server_time
    A-->>C: 200
    C->>A: GET /purchase-orders/{po_number}
    A->>S: po_number + categories
    S->>DB: PO by po_number with its supplier
    alt unknown, or category not held
        S-->>A: NotFoundError
        A-->>C: 404 NOT_FOUND
    else found
        S->>DB: coverage of its lines
        A-->>C: 200 one PO
    end
```

| Step | Rule | Status |
|---|---|---|
| Category of a PO | `derivePurchaseOrderCategory` on the supplier; filter with `supplierCategoryWhere` ([README.md#business-rules](README.md#business-rules) BR3) | planned |
| Line quantities | `supplierCoverageCtes` + `deriveSupplierCoverage`, set-based per page (BR7) | planned |

## Category changes

A PO has no stored category. Two events change what a client reads:

| Event | Who | Effect on a client that holds only some categories | Status |
|---|---|---|---|
| Supplier `source` changes `LOCAL` ↔ `IMPORT` | Supplier admin (`suppliers` module) | Every PO of that supplier moves to the other category. It leaves the list of a client without that category, and its detail gets 404. | planned |
| Admin unticks a PO category scope on a client | Integration admin | Every PO of that category leaves the list, and its detail gets 404. | planned |

A client with all three PO scopes sees no change from either event, except the `category` value.

## Runbook: remove a PO category from a live client

QC treats a detail 404 as a closed PO. It fails a sync run when more than 3 detail calls of one
run answer 404 (QC `docs/modules/erp/README.md` BR4, BR17). A failed run still stores new POs,
but opens and closes nothing.

1. Count the open POs of the category: the ERP Purchase Order list of that category (Fragrance,
   Import, or Local), status Ordered or Partially Received.
2. Three or fewer: open **Administrasi → Integrasi API**, open the client, and click **Ubah**.
   Untick the scope and click **Simpan**. QC closes those POs on its next run.
3. More than three: agree with the QC team first. Untick the scope only after QC can close
   those POs without the 404 guard (for example, a later additive `categories` field; H06).
4. A client must keep at least one scope: the dialog refuses an empty scope list. To stop all
   access, suspend the client instead.
