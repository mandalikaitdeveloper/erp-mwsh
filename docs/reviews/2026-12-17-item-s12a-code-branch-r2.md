# Item S12a — CODE review branch r2

Reviewed SHA: af416c631 · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Delta: git diff 0e8060e30..af416c631 · Verdict: REVISE (g2-F1 fixed; one new high outside the delta)

Verdict: REVISE  
Summary: [Certain] ID1 sudah membatasi GAP sesuai finding g2-F1. Namun, ID6-BOM masih dapat menyembunyikan perbedaan BOM yang tidak berasal dari self line.

Findings:
- id: F1 (outside delta)
  severity: high
  rule: BR20/BR21
  path: apps/api/scripts/item-gate/intended-s12.json:22
  evidence: Aturan ini menghapus setiap GAP `bom_need` untuk SKU berpasangan. Hasil BOM dibandingkan per SKU dan bulan (`compare.ts:91-93`), tanpa membedakan resep sumbernya. README menunjukkan KEM-GIF juga menjadi komponen resep GS15-B5 (`docs/modules/item/release/README.md:156`), sehingga perbedaan kebutuhan dari resep lain dapat ikut tersembunyi.
  fix: Jangan menyaring BOM berdasarkan SKU berpasangan pada hasil agregat. Isolasi dampak self line saat membandingkan, atau biarkan GAP BOM tetap terlihat sampai dampaknya dapat dibedakan.

Coverage: Kedua chunk delta dibaca berurutan. Saya memeriksa filter dan pencocokan ID1, pengujian terkait, ID6-BOM, agregasi hasil BOM, serta BR20/BR21.  
Limitations: Tes tidak dijalankan sesuai instruksi.

Disposition F1 (high, outside delta): accepted. ID6-BOM becomes value-based: a bom_need GAP of a paired SKU is removed only when side A minus side B equals the self-line contribution (self-line quantity times the side A FG Forecast of that SKU and month, after the screen rounding). Every other bom_need difference stays a GAP.
