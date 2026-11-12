# DESIGN review r1 — rm-paired-fg-stock

- Reviewed SHA: 816de89a
- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: **[Certain]** PS4 belum punya rancangan yang cocok dengan batas proyeksi per-FG yang ada, dan memakai jalur gross saat ini juga mengubah perlakuan safety. Detail tampilan Stok pada Planning dan keputusan SOP untuk activity log juga perlu diperjelas.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:61-62
  evidence: `grossFgIds` memilih gross atau net per FG. Jika FG yang berisi RM pasangan ditandai gross, `loadBomProjection` memberi forecast gross ke semua baris resep FG itu; PS4 meminta hanya baris RM pasangan gross dan baris lain tetap net (`docs/modules/forecast/paired-fg-stock/README.md:56`). Sumber saat ini memang menyebut batas tersebut (`README.md:18`), tetapi belum menetapkan cara memenuhi split per baris.
  fix: Tetapkan cara memilih forecast per pasangan FG/RM sebelum implementasi. Tambahkan acceptance test untuk FG yang memakai RM pasangan dan RM lain dalam resep yang sama.

- id: F2
  severity: medium
  rule: -
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:126-137
  evidence: Jalur gross juga memberi `NO_SAFETY_ADDITION` untuk seluruh FG sebelum membangun proyeksi. PS4 menyatakan safety FG pada baris pasangan tetap seperti saat ini (`docs/modules/forecast/paired-fg-stock/README.md:56`), tetapi tidak menjelaskan cara mempertahankannya saat memakai jalur gross.
  fix: Jelaskan bagaimana perhitungan mempertahankan safety yang berlaku saat ini sambil menerapkan forecast gross hanya pada baris pasangan. Tambahkan acceptance test untuk safety pada baris pasangan dan baris RM lain.

- id: F3
  severity: low
  rule: -
  path: apps/web/src/features/forecast/rm/components/planning-columns.tsx:175-215
  evidence: Planning menampilkan stok dalam kolom **Stok** dan mengulangnya sebagai sub-baris di sel **Net Stock**. UI spec meminta sub-teks “RM x + FG y” di bawah Net Stock (`docs/modules/forecast/paired-fg-stock/ui.md:17`), tetapi tidak menyatakan apakah kolom **Stok** juga mendapat sub-teks. AC7 tidak mencakup tampilan Planning atau print.
  fix: Tetapkan lokasi sub-teks untuk kolom Planning dan tambahkan acceptance criteria bagi tampilan Planning serta print.

- id: F4
  severity: low
  rule: S02
  path: docs/modules/inventory/fg/README.md:152-178
  evidence: F3 mewajibkan activity log dengan kode FG serta nilai lama dan baru, dan AB23 menguji penolakan write (`README.md:98,150`). Baris keputusan SOP untuk setting hanya mencantumkan H06 dan D11 pada baris 178; keputusan activity log tidak mencantumkan S02.
  fix: Tambahkan S02 ke tabel SOP dengan keputusan pencatatan dan alasannya.

Coverage: Membaca instruksi repo, konteks produk, dokumen forecast paired-FG dan inventory FG yang ditargetkan, katalog aturan backend/frontend, panduan desain UI, serta kode pembaca stok, BOM, scope, detail, report, Work Order, kontrak FG, dan route FG.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa implementasi perubahan karena targetnya tahap desain.```

## Dispositions

- F1 (medium): accepted. `grossFgIds` is per FG (`recipe-bom.shared.ts:127-141`). Fix: README PS4a defines a second, gross forecast on the projection of a PS1 FG; only the paired line reads it. AC3a added.
- F2 (medium): accepted. The gross path sets `NO_SAFETY_ADDITION`. Fix: PS4a builds the gross forecast with the same safety addition and shares the one safety line. AC3a checks the safety on both lines.
- F3 (low): accepted. ui.md items 1–3 set the Planning "Stok" sub-text and the print/CSV rule; AC7 covers Planning and print.
- F4 (low): accepted. FG README SOP row S02 added.
