# Inventory RM — Supplier limit per request — API

No new endpoint. The endpoints below get a request limit. Wire schemas live in `@erp/shared`.
Rule IDs refer to [README.md](README.md#business-rules).

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/inventory/rm` | At most 5 supplier rows (BR1); body at most 512 KB (BR7) | `inventory:rm:write` | 201 | 401, 403, 413, 422 | implemented |
| PUT | `/api/app/inventory/rm/:slug` | At most 50 supplier rows in the request (BR4); at most `max(5, stored links)` links after the update (BR5); body at most 512 KB (BR7) | `inventory:rm:write` | 200 | 401, 403, 404, 413, 422 | implemented |
| POST | `/api/app/inventory/fg/builder` | At most 5 rows in `paired_rm_suppliers` and per NEW recipe item (BR2); at most 100 supplier rows in total (BR3); body at most 512 KB (BR7) | `inventory:fg:write` | 201 | 401, 403, 413, 422 | implemented |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `VALIDATION_ERROR` | A supplier array above its schema limit (BR1, BR2, BR4), or an FG builder request above the total (BR3). Message: "Maksimal 5 supplier per bahan baku", "Maksimal 50 supplier per permintaan", or "Total supplier dalam satu produk maksimal 100" | implemented |
| 422 | `VALIDATION_ERROR` | An RM update with more suppliers than `max(5, stored links)` (BR5). Message: "Maksimal <n> supplier untuk bahan baku ini", on the `suppliers` field | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | A request body above 512 KB on one of the three routes (BR7) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-13 | `.max()` on the supplier arrays of the RM create request and the FG builder request; a total limit on the FG builder request | yes, for a request above a limit only: 422 (user accepted, README User decisions) | [2026-11-13-rm-supplier-array-limit](../../../plans/2026-11-13-rm-supplier-array-limit.md) |
| 2026-11-13 | The supplier rows of the RM update get their own schema with the request cap 50; the update body is derived inline in the route | yes, for a request above 50 rows only: 422 | [2026-11-13-rm-supplier-array-limit](../../../plans/2026-11-13-rm-supplier-array-limit.md) |
| 2026-11-13 | Body limit of 512 KB on the three write routes | yes, for a body above 512 KB only: 413 | [2026-11-13-rm-supplier-array-limit](../../../plans/2026-11-13-rm-supplier-array-limit.md) |
