# Purchase — approval hierarchy UI

| Screen | Route | Change | Status |
|---|---|---|---|
| PO detail | `/purchase/po/$slug` | "Setujui PO" and "Minta Koreksi" show when `po.viewer_can_decide` is true (replaces the client check of key, creator, and submitter at `po-detail.tsx:98-109`). The key check stays for the read. | implemented |
| Approval inbox | `/purchase/po/approvals` | No UI change; the API returns fewer rows. Empty state text stays. | implemented |

A 403 `PURCHASE_APPROVAL_HIERARCHY` from a stale page shows the backend message in the error toast
and refreshes the PO detail.

List loading mode: unchanged (paged).
