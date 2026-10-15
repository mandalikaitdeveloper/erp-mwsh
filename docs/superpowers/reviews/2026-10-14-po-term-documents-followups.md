# PO term documents — follow-ups after whole-branch review (2026-10-14)

Recorded from the whole-branch review of `5181c7a9..faf51c2c` and the fix commits after it. Items not fixed on `feature/po-term-payment-invoice`.

| # | Item | Status | Notes |
|---|------|--------|-------|
| 1 | Orphan S3 objects are not swept (failed `putObject` or crash between S3 write and commit) | Open | Needs a periodic job that lists `purchase-term-documents/` keys with no row. Only the delete-failure warning exists today. |
| 2 | `original_name` is stored unsanitized in the database | Open | Download header is now RFC 5987 encoded, so the header is safe. The stored value still holds raw control characters. |
| 3 | Presigned download URLs stay valid up to `S3_PRESIGNED_TTL_SEC` after soft delete | Open (doc) | Inherent to presigning. Not yet noted in the API docs. |
| 4 | One malformed REMOVED timeline row fails the whole PO detail | Accepted | Consistent with sibling timeline types. |
| 5 | Delete dialog prop named `document` shadows the global | Open (cosmetic) | No behavior impact. |
| 6 | Amend drawer does not warn before removing a term that has documents | Open (UI) | The server guard `PAYMENT_TERM_HAS_DOCUMENTS` already refuses it on submit. |
| 7 | Index drift: `supplier_materials_one_preferred_per_rm`, `units_name_trgm_idx` | Open (pre-existing) | In old migrations, not in `schema.prisma`. The new migration deliberately does not touch them. |
| 8 | Cancel Sisa does not rebalance payment terms, and fees are not in its total | Open (pre-existing, out of scope) | Behavior decided in spec §4.4 for terms; fees part is a separate bugfix. |
