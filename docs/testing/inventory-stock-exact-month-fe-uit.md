# UIT — Stock exact month and "Belum SO bulan ini" marker

Plan: [2026-11-13-fg-stock-exact-month](../plans/2026-11-13-fg-stock-exact-month.md) · Module docs: [rm-stock](../modules/inventory/rm-stock/README.md) BR8–BR10

- FE routes: `/inventory/rm/stock`, `/inventory/fg/stock`, `/forecast/rm` (Recommendation, every group tab).
- Account: seeded developer account (system position). Permissions: `inventory:rm-stock:read`, `inventory:fg-stock:read`, `forecast:rm:read`.
- Data: development database, period November 2026 (no November stock row for `PB2P-HYP`; October balance 3,119).
- Viewport: 1440 × 900 (desktop). Mobile and tablet: not run.

| ID | Rule | Steps | Expected | Result |
|---|---|---|---|---|
| U01 | BR1, BR8 | Open `/inventory/rm/stock`. Search `PB2P-HYP`. | GOOD, HOLD, REJECT, and TOTAL are 0. TOTAL shows the badge "Belum SO bulan ini" and "Saldo terakhir Okt 2026: 3.119". | Pass (2026-11-13, screenshot kept in the session scratchpad) |
| U02 | BR8, BR10 | Open `/inventory/fg/stock`. | FG without a November row show TOTAL 0 with the badge and the last balance; 5 of 21 rows on page 1. | Pass (2026-11-13, read from the page) |
| U03 | BR9 | Open `/forecast/rm` → Rekomendasi → FP Local. Search `PB2P-HYP`. | Net Stock −393, "Stok fisik: 0", the badge, and "Saldo terakhir Okt 2026: 3.119". | Pass (2026-11-13, screenshot kept in the session scratchpad) |
| U04 | BR8 | On the RM stock list, find an RM with a November row. | No badge. | Pass (component test `columns.test.tsx`; not run in the browser) |
| U05 | BR10 | Open `/outlet/stock` for November. | An outlet FG without a November row is not counted. | Not run (API tests cover it) |

States not checked in the browser: loading, empty, and API error. The screens reuse their existing states; this change adds no data region.
