# QC — Handover to FG — UI

Design rules: `docs/DESIGN.md`.

| Screen | Change | Status |
|---|---|---|
| PO Draft editor | "Gudang Tujuan" lists RM warehouses and, when every item is a paired RM (KT), FG warehouses too, grouped "Gudang RM" / "Gudang FG". Choosing FG with another item shows the server error on the field. Label "Gudang Tujuan Raw Material" becomes "Gudang Tujuan". | planned |
| QC Handover editor and detail | The destination shows its kind badge "FG" or "RM". On an FG destination each lot row shows "→ FG <code> <name>" and the quantity field accepts whole numbers only. | planned |
| QC Handover receive dialog and print | The FG code and name appear next to each lot; the print header says "Gudang tujuan (FG)". | planned |
| Recommendation (all tabs) | New column "Di QC" after "Stok fisik" with a formula hint: HOLD + GOOD in QC warehouses; REJECT not counted. The Rekomendasi hint adds "− Di QC". | planned |
| Recommendation CSV / print | Column "Di QC" in the column picker and in the default set. | planned |

```wireframe
Rekomendasi — FP Local @primary
Material | Stok fisik | Di QC | Total Open PO | Total Need | Rekomendasi @table
```
