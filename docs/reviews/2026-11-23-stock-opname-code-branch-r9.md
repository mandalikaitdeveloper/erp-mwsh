# Stock opname — CODE review whole branch r9

- Reviewed commit: `6bea95cec` (QA finding Q9: RM barcode guard and Sheets escape)
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Scope: the Q9 delta `19fc6845a`..`6bea95cec`; RED evidence saved before the fixes

## Reply

Verdict: REVISE  
Summary: [Likely] Penjagaan kedua jalur barcode RM sudah ada, dan helper dipakai oleh `writeRange` serta `appendRange`. Namun helper menganggap `" =1"` aman, padahal Google Sheets memproses `USER_ENTERED` seperti input UI dan memangkas spasi; formula masih mungkin lolos.

Findings:
- id: F1
  severity: medium
  rule: S18
  path: packages/shared/src/lib/spreadsheet-formula.ts:12-16
  evidence: Tes di `spreadsheet-formula.test.ts:11-14` menetapkan `" =1"` sebagai aman. Google mendokumentasikan bahwa `USER_ENTERED` diproses seperti input UI dan Google Sheets memangkas spasi teks secara default; gabungan perilaku ini berisiko mengubah nilai tersebut menjadi formula. [Panduan nilai Sheets API](https://developers.google.com/workspace/sheets/api/guides/values), [dokumentasi TRIM Google Sheets](https://support.google.com/docs/answer/3094140?hl=en)
  fix: Deteksi awalan formula setelah spasi awal, lalu escape seluruh sel. Tambahkan tes untuk `" =1"` dan awalan whitespace lain yang relevan.

- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-22-stock-opname-gudang.md:146-147
  evidence: T32 dan T33 mencantumkan S07, yaitu aturan CORS. Aturan yang relevan untuk formula escaping adalah S18.
  fix: Ganti S07 dengan S18 pada baris aturan T32 dan T33.

- id: F3
  severity: low
  rule: -
  path: docs/plans/2026-11-22-stock-opname-gudang.md:139
  evidence: Kalimat pertama pada baris ini melampaui batas 25 kata untuk kalimat deskriptif dalam AGENTS.md.
  fix: Pecah kalimat tersebut menjadi kalimat deskriptif yang masing-masing maksimal 25 kata.

Coverage: `delta.diff:1-450`; `red.txt:1-150`; `.agents/skills/backend-code-review/SKILL.md:1-150`; `.agents/skills/backend-dev-flow/references/rules.md:1-260`; `apps/api/src/lib/google-sheets.ts:1-90`; empat layanan sheet: `apps/api/src/modules/application/inventory/{fg,rm}/sheet/sheet.service.ts:1-150`, `apps/api/src/modules/application/suppliers/sheet/sheet.service.ts:1-150`, `apps/api/src/modules/application/suppliers/fragrance/sheet/sheet.service.ts:1-150`; builder FG, RM, dan supplier: `sheet.utils.ts:1-50`; `pair-rm.shared.ts:1-99`; helper serta tesnya: `packages/shared/src/lib/spreadsheet-formula{,.test}.ts:1-29`; skema RM dan impor RM: `packages/shared/src/inventory/rm/rm.schema.ts:1-120`, `packages/shared/src/inventory/rm/import/import.schema.ts:1-120`; skema supplier: `packages/shared/src/suppliers/supplier.schema.ts:1-110`; lesson baru dan indeks: `docs/lessons/L251-sheet-client-escapes-formulas.md:1-24`, `docs/lessons/README.md:276-281`; revisi plan: `docs/plans/2026-11-22-stock-opname-gudang.md:125-165`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku formula melalui Google Sheets langsung; temuan F1 didasarkan pada dokumentasi Google dan perilaku yang diuji helper.

## Disposition

- F1 (medium): accepted as defense in depth. The reviewer labeled it [Likely]; the escape now looks past leading whitespace. Fixed in `5e7307d90`, RED first.
- F2 (low): accepted. T32 and T33 cite S18. Fixed in `5e7307d90`.
- F3 (low): accepted. The sentence is split. Fixed in `5e7307d90`.
