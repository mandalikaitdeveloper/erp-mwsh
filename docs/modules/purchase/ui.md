# Purchase — approval hierarchy UI

| Screen | Route | Change | Status |
|---|---|---|---|
| PO detail | `/purchase/po/$slug` | The header shows `Lihat PO Tracking` for trackable PO statuses when the user has tracking read and a PO category read grant. The link opens the tracking detail and selects Aktif or Riwayat from the PO status. `Setujui PO` and `Minta Koreksi` show when `po.viewer_can_decide` is true (replaces the client check of key, creator, and submitter at `po-detail.tsx:98-109`). The key check stays for the read. | implemented |
| Approval inbox | `/purchase/po/approvals` | An empty queue points submitters to the Waiting Approval tab in plain text. Empty search or filter results keep their own message. | implemented |

A 403 `PURCHASE_APPROVAL_HIERARCHY` from a stale page shows the backend message in the error toast
and refreshes the PO detail.

List loading mode: unchanged (paged).
