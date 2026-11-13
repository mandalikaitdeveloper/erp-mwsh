# DESIGN review r1 — tester-recommendation-rounding

Reviewed commit: 6d9a6a84
Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Desain sudah mencatat keputusan utama dengan jelas, tetapi flowchart tidak memuat semua komponen Base yang diwajibkan BR19. Ada juga tautan ke plan yang belum tersedia.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/anchor-group/flow.md:15
  evidence: Flow mendefinisikan Base sebagai “need + safety - member stock - open PO”, sedangkan [README.md:87](README.md) juga mengurangi “Di QC” dan “Prodev adjustment”. Implementasi saat ini memasukkan keduanya sebagai suplai dalam perhitungan.
  fix: Samakan rumus Base pada flowchart dengan BR19, termasuk Di QC dan Prodev adjustment.

- id: F2
  severity: low
  rule: -
  path: docs/modules/forecast/anchor-group/api.md:55
  evidence: Addendum A4 menautkan `docs/plans/2026-11-13-tester-recommendation-rounding.md`, tetapi file itu tidak tersedia; daftar plan hanya memuat `2026-11-13-fg-stock-exact-month.md`. Tautan serupa ada di README, flow, dan ui.
  fix: Hapus tautan plan sampai plan tersedia, atau tambahkan plan pada tahap yang sesuai.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; README, api, flow, ui, dan data module anchor-group; bagian kontrak A4, BR19, AC16–AC18, AB8, H06, Addendum A4, M2, serta blok Final Rekomendasi; rule catalogs backend/frontend dan pola layar relevan di docs/DESIGN.md; kode perhitungan dan response planning, report/export, komponen rekomendasi dan Work Order, planning report, serta pencarian konsumen `recommendation_quantity` termasuk bulk approve dan prodev.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan kode berfokus pada bagian yang relevan dengan rekomendasi, report, export, dan konsumennya.

## Dispositions

- F1 (medium): accepted. Fixed in 8e925ccc: the flowchart Base now subtracts Di QC and the Prodev adjustment, never below 0, as in BR19.
- F2 (low): rejected. `feature-design` step 4 tells the author to mark new items `planned (<plan path>)`; `feature-plan` creates that plan next on this branch, before the PLAN review.
