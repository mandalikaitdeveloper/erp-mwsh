# Integration — Purchase orders — Flows

> **Removed** (item slice S4-1, BR19): these flows no longer run. See [PO and QC on items](../../purchase/po-qc-items/README.md). This file stays as history.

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
| Category of a PO | `derivePurchaseOrderCategory` on the supplier; filter with `supplierCategoryWhere` ([README.md#business-rules](README.md#business-rules) BR3) | implemented |
| Line quantities | `supplierCoverageCtes` + `deriveSupplierCoverage`, set-based per page (BR7) | implemented |

## Category changes

A PO has no stored category. A change of the client's PO scopes, or of a supplier `source`, changes
what a client reads.

Admin changes on a client:

| Event | Effect | Status |
|---|---|---|
| Untick one or two categories under "Purchase order (baca)" | Every PO of those categories leaves the list, and its detail gets 404. | implemented |
| Untick the "Purchase order (baca)" group | The client holds no PO scope. Both PO routes answer 403. | implemented |

Supplier `source` changes from category A to category B (`LOCAL` ↔ `IMPORT`), by a supplier
admin in the `suppliers` module. Every PO of that supplier moves from A to B:

| The client holds | Effect on the POs of that supplier | Status |
|---|---|---|
| A and B | Only the `category` value changes. | implemented |
| A, not B | They leave the list, and their detail gets 404. | implemented |
| B, not A | They enter the list, and their detail answers 200. | implemented |
| Neither A nor B | No change: the client never read them. | implemented |

## Runbooks for a live client

How QC reacts (QC `docs/modules/erp/README.md` BR4, BR8, BR17): after a complete run, QC asks the
detail of every PO that it holds open and did not see. This includes POs that the ERP already
closed and POs whose category changed since QC stored them. QC updates its stored `kategori` when a
PO appears on a list page, or when a detail returns it closed. A PO that QC holds open and no longer
sees keeps its last stored category. A detail 404 closes the PO in QC. More than 3 detail 404s in one
run fail the run with `SYNC_GUARD`. Any other error, a list 403 included, fails the run. A failed
run stores new POs but opens and closes nothing.

The runbooks that keep PO access end with the same check: the QC team confirms that the next QC
run passes. The runbook that removes all PO access ends when the QC team confirms that its PO sync
stays stopped.

### Remove one or two PO categories

At least one category stays ticked; the dialog refuses an empty group
([README.md#business-rules](README.md#business-rules) BR11).

1. The QC team runs a PO sync and confirms that it passes. QC then holds the current ERP category
   of every PO it holds open.
2. The QC team counts the POs of the removed categories that QC holds open, in its own copy.
   Do not use the ERP count.
3. More than three in total: stop. Agree with the QC team on how QC closes them first.
4. Three or fewer: open **Administrasi → Integrasi API**, open the client, and click **Ubah**.
   Untick the categories under **Purchase order (baca)** and click **Simpan**.
5. Check: the next QC run passes and closes those POs. It fails with `SYNC_GUARD`: tick the same
   categories again and click **Simpan**. The POs return to the list, and the next run passes.

### Remove all PO access

6. The QC team stops its PO sync first. Without that, every QC run fails on the list 403.
7. The client must keep another scope, because the dialog refuses an empty scope list. Untick
   **Purchase order (baca)** and click **Simpan**. A client with no other scope: suspend the client
   instead. Check: the QC team confirms that its PO sync stays stopped.

### Change a supplier `source`

8. Before the change, list the live clients that hold exactly one of Import and Local. A client
   that holds A and B, or neither, needs no action. The QC client holds all three categories at
   go-live ([README.md#open-questions](README.md#open-questions)).
9. A client that holds B, not A: the POs of the supplier enter its list. Tell its team; no other
   action.
10. A client that holds A, not B: its team counts the POs of that supplier that it holds open,
    after a passing sync (steps 1–2). More than three: stop and agree with that team first.
11. Change the `source`. Check: the next run of each client from step 10 passes. It fails with
    `SYNC_GUARD`: either change the `source` back, or tick category B on that client and click
    **Simpan**. The integration admin and the supplier admin choose one.
