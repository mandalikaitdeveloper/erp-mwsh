# Integration API on items (S11) — UI

No new screen, route, or menu. Delta on the existing outlet item stock screens (S7f, S7g) and the integration docs
panel. Rules: [README](README.md#business-rules).

## Screen flow

Unchanged. The screens of [outlet items ui](../../outlet/items/ui.md) and the item stock outlet screens stay.

## Messages (BR16)

The server answers 409 `STOCK_LOCATION_INTEGRATION_MANAGED` with the text "Stok outlet ini dikelola client integrasi.
Ubah stok lewat dokumen stok client." (`lib/stock-ledger.ts:81-82`). Each screen shows it in the channel it already uses
for a refusal of its write (`docs/DESIGN.md` → message channel by situation):

| Screen | Action | Channel | Text |
|---|---|---|---|
| Outlet adjust panel (`outlet-adjust-panel.tsx`) | Simpan | the panel Alert, as for `STOCK_INSUFFICIENT` | server text |
| Outlet condition panel (`outlet-condition-panel.tsx`) | Simpan, Batalkan (reverse) | the panel Alert | server text |
| Sales import wizard, preview step (`outlet-sales-wizard.ts`) | Unggah | error row reason (the preview answers 200; no 409) | "Outlet dikelola client integrasi" |
| Sales import wizard, status step | Proses | the failed status text | server text |
| Sales import cancel dialog (`outlet-sales-cancel-dialog.tsx`) | Batalkan impor | the dialog message | server text |

The web maps the code to the same text in the message tables (`outlet/outlet-messages.ts`, `outlet-sales/outlet-sales-wizard.ts`),
so the text does not depend on the server fallback. The transfer screens need no change (BR16).

## Integration docs panel (BR20)

The panel in `features/integration-client/` renders `docs/integration/openapi.v1.json`. Its purpose texts and parameter
hints (`integration-docs.openapi.ts`: `ENDPOINT_PURPOSE`, `PARAM_HINTS`) drop `slug` and `fg_slug` and describe `code`
and `fg_code` as the item SKU.
