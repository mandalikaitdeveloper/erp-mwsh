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

| Event | Who | Effect | Status |
|---|---|---|---|
| Supplier `source` changes `LOCAL` ↔ `IMPORT` | Supplier admin (`suppliers` module) | Every PO of that supplier moves to the other category. A client that holds only one of Import and Local loses those POs: they leave its list, and their detail gets 404. A client that holds both sees only the new `category` value. | planned |
| Admin unticks one or two PO categories on a client | Integration admin | Every PO of those categories leaves the list, and its detail gets 404. | planned |
| Admin unticks the "Purchase order (baca)" group | Integration admin | The client holds no PO scope. Both PO routes answer 403. | planned |

## Runbook: change the PO categories of a live client

After a complete run, QC asks the detail of every PO that it holds open and did not see. This
includes POs that the ERP already received or cancelled but QC has not closed yet. A detail 404
closes the PO in QC. More than 3 detail 404s in one run fail the run with `SYNC_GUARD`. Any other
error, a list 403 included, fails the run. A failed run stores new POs but opens and closes
nothing (QC `docs/modules/erp/README.md` BR4, BR8, BR17).

Remove one or two categories (at least one stays ticked):

1. Ask the QC team how many POs of the removed categories QC still holds open (QC `erp_po` with
   `ditutup_at` empty and that `kategori`). Do not use the ERP count: QC can hold POs open that the
   ERP already closed.
2. Three or fewer in total: open **Administrasi → Integrasi API**, open the client, and click
   **Ubah**. Untick the categories under **Purchase order (baca)** and click **Simpan**. QC closes
   those POs on its next run.
3. More than three: agree with the QC team first on how QC closes them. Do not untick before that.
4. A QC run fails with `SYNC_GUARD` after the change: tick the categories again and click
   **Simpan**. The POs return to the list, and the next run passes.

Remove all PO access:

5. Agree with the QC team that QC stops its PO sync first. Then untick **Purchase order (baca)**
   and click **Simpan**. Without that, every QC run fails on the list 403.
6. A client keeps at least one scope: the dialog refuses an empty scope list. To stop all
   access of a client, suspend the client instead.

Change a supplier `source`:

7. Before the change, check whether a live client holds only one of Import and Local. If so,
   follow steps 1–4 for the POs of that supplier. The QC client holds all three categories at
   go-live ([README.md#open-questions](README.md#open-questions)), so the change only updates the `category` value it reads.
