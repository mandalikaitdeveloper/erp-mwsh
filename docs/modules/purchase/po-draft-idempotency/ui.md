# Manual PO draft idempotency — UI

The PO editor page (`apps/web/src/features/purchase/po/components/form/po-editor.tsx`) keeps its
layout, its controls, its "Simpan Draf" button, and its busy text "Menyimpan...". Only the error
feedback for a 409 on create changes (README BR11).

| Item | Behavior | Rule |
|---|---|---|
| Key | `useFormPurchaseOrder` keeps one `idempotency_key` per form open and sends it with "Simpan Draf" | README BR10, FS10 |
| Retry | A retry after a network error reuses the key, so the server returns the first draft | README BR5 |
| Changed form | A changed payload gets a new key | README BR10 |
| 409 on create | Shows an error toast (`errorAtom`, the channel of other unmapped form errors), not `PoConflictNotice`. That notice says another user changed the PO version, which is true only for replace. Today every 409 on create shows it, also `WORK_ORDER_ALLOCATION_OVERFLOW` | README BR11, DS-W03 |
| Edit ("Simpan Perubahan") | No key; replace keeps `expected_version` | README Scope |

## Messages for a 409 on create (DS-W03)

The web maps the error code to the text below. The text says what happened and what to do, with
no code or field name.

| Code | Toast text |
|---|---|
| `IDEMPOTENCY_CONFLICT` | "Draf PO belum disimpan karena penyimpanan sebelumnya memakai data yang berbeda. Periksa daftar Draf PO agar tidak ganda, lalu simpan lagi." The hook also makes a new key, so the next save is a new request (README BR10) |
| `WORK_ORDER_ALLOCATION_OVERFLOW` | "Alokasi melebihi sisa Work Order yang disetujui. Kurangi alokasi, lalu simpan lagi." |
| Other 409 code | The server message |
