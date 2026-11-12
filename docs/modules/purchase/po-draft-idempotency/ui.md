# Manual PO draft idempotency — UI

No visible change. The PO editor page (`apps/web/src/features/purchase/po/components/form/po-editor.tsx`)
keeps its layout, its "Simpan Draf" button, and its busy text "Menyimpan...".

| Item | Behavior | Rule |
|---|---|---|
| Key | `useFormPurchaseOrder` keeps one `idempotency_key` per form open and sends it with "Simpan Draf" | README BR10, FS10 |
| Retry | A retry after a network error reuses the key, so the server returns the first draft | README BR5 |
| Changed form | A changed payload gets a new key | README BR10 |
| 409 on create | Shows the server message as an error toast (`errorAtom`, as other unmapped form errors), not `PoConflictNotice`. That notice says another user changed the PO version, which is true only for replace. Today every 409 on create shows it, also `WORK_ORDER_ALLOCATION_OVERFLOW` | README BR11, DS message channel |
| Edit ("Simpan Perubahan") | No key; replace keeps `expected_version` | README Scope |
