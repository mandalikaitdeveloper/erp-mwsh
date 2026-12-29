# L685 — List flows at the edges

Date: 2026-12-28 · Area: docs · Source: execution · Status: active
Keywords: stock, warehouse, flow, inflow, outflow, receipt, shipment, return, spreadsheet, cutover, go-live, discovery, production

## Symptom

The requirements of the material request (P2), the production result (P3), and the rework were Ready. P2 lets a user ask only for what GM has in ERP. P3 adds each output to the main FG Warehouse. The go-live discovery then found four flows that nobody records in ERP: most vendor deliveries, the shipments out of the FG Warehouse, the returns of shops, and materials that ERP keeps at another Warehouse.

## Cause

Each discovery described the flow of its own slice. It assumed that the stock before and after that flow was right already.

## Rule

Before a module takes over a Warehouse stock, list each flow into and out of it, with its recorder.

## Guard

`docs/modules/production/go-live/README.md` BR3, BR6, BR25, BR26, and conditions G3 and G12. No line in `feature-discovery` yet; that is a follow-up.

## Evidence

The workbook `INCOMING` with 100 entries up to 2026-12-20, next to 9 receipt lines that had become stock on the copy of the live data (`docs/modules/item/release/README.md`, S12f findings). The user answers Q2, Q3, Q12, and Q13 in the go-live README.
