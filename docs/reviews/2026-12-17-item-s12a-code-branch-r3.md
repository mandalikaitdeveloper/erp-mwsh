# Item S12a — CODE review branch r3

Reviewed SHA: be9aa67fc · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Delta: git diff af416c631..be9aa67fc · Verdict: REVISE (r2 F1 fixed; one new medium)

Verdict: REVISE
Summary: [Certain] Nilai beda untuk self-line dihitung dengan pendekatan berbasis nilai dan arah selisih yang benar. Namun, pembulatan kontribusi memakai aturan berbeda dari tahap compare, sehingga GAP tertentu dapat terhapus secara keliru.

Findings:
- id: F2
  severity: medium
  rule: ID6-BOM
  path: apps/api/scripts/item-gate/intended.ts:91; apps/api/scripts/item-gate/compare.ts:49
  evidence: Compare memakai `toFixed(2)`, sedangkan `toCents` memakai `Math.round`. Untuk nilai batas seperti `1.005`, aturan tersebut dapat memberi hasil berbeda. Kontribusi yang seharusnya dibulatkan menjadi `1.00` dapat dianggap `1.01`, lalu menghapus GAP sebesar `1.01` yang memuat selisih tambahan.
  fix: Hitung pembulatan kontribusi dengan aturan yang sama seperti `normalizeValue` di compare, lalu bandingkan hasilnya.

Coverage: [Certain] Membaca kedua chunk delta. Memeriksa arah selisih, pencocokan bulan, pemetaan SKU, serta perilaku SKU tanpa self line.
Limitations: [Certain] Tes tidak dijalankan sesuai instruksi. Tidak memeriksa data clone aktual.

Disposition F2 (medium): accepted. The contribution uses the same rounding function as the compare step (`normalizeValue`).
