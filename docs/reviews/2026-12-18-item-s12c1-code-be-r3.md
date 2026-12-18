# Item S12c-1 — CODE review be r3

Reviewed SHA: 1a3601d8b · codex gpt-6-luna high · delta f04dfcfe2..1a3601d8b · Verdict: REVISE

Verdict: REVISE  
Summary: [Certain] Dua temuan masih perlu diperbaiki. Perbaikan cakupan fixture dan uji rasio unit sudah terlihat.

Findings:
- id: F1
  severity: medium
  rule: N2
  path: apps/api/scripts/item-gate/intended-relations.ts:118
  evidence: Peta rasio memakai kunci SKU resep dan komponen. Skema mengizinkan beberapa baris resep untuk pasangan itu, termasuk unit berbeda; `Map` menyimpan rasio terakhir, sementara SQL tidak menetapkan urutan. X1 dapat menghitung kuantitas yang salah.
  fix: Ekspor dan cocokkan rasio memakai ID baris resep yang stabil, lalu uji dua baris untuk pasangan resep dan komponen yang sama dengan rasio berbeda.
- id: F2
  severity: high
  rule: -
  path: docs/reviews/2026-12-18-item-s12c1-be-security.md:20
  evidence: Catatan Re-review mencatat PASS pada `f04dfcfe2`, lalu menyatakan pemindaian setelah perbaikan ronde 2 akan dijalankan. Hasil PASS pada commit yang ditinjau, `1a3601d8b`, belum tercatat di catatan ini.
  fix: Tambahkan baris Re-review yang mencatat hasil `check:security` pada `1a3601d8b` dan cakupan pemindaian.

Coverage: Membaca ketiga bagian diff berurutan; memeriksa rasio BOM, skema baris resep, ekspor relasi X1, cakupan pembersihan fixture, uji cakupan, dan catatan keamanan. Mengandalkan fakta orchestrator bahwa pemindaian keamanan PASS dan gate rerun 8 menunjukkan 0 GAP pada kedua mode.  
Limitations: Tidak menjalankan tes atau Git sesuai instruksi.
## Dispositions

- F1 (medium): accepted; key the ratio by a stable recipe line id; test two lines of one recipe and component pair with different ratios.
- F2 (high): accepted; from now on the orchestrator records the scan of the final code head in its own docs commit (the scan at 1a3601d8b printed `security-quality: PASS (35 changed files, 1 security scope(s))`).
