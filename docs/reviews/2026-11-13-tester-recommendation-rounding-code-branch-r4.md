# CODE review branch r4 — tester-recommendation-rounding

Reviewed commit: 5df5414e (code as at b53372c0)
Reviewer: codex exec -s read-only, model gpt-6-luna, effort high
Builder: Claude Code (claude-opus-5-5)
Inputs: /tmp/tester-rounding/review-b53372c0-branch-fix.diff; repo-wide search of the Final rule

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** F1–F3 dari ronde 3 sudah diperbaiki. Masih ada kriteria AC18 yang tidak mencantumkan pembulatan Final ke atas hingga dua desimal; dua judul tes juga menyebut Final seolah-olah selalu dalam lembar utuh.

Findings:
- id: F1
  severity: medium
  rule: BR19
  path: docs/modules/forecast/anchor-group/README.md:115
  evidence: AC18 menyebut hover menampilkan “(Base ÷ yield, sheets rounded up, × yield)” tanpa pembulatan hasil akhir ke atas hingga dua desimal. Untuk Base 1 dan yield 1.234567, langkah itu belum menjelaskan Final 1.24 seperti BR19.
  fix: Tambahkan pembulatan hasil akhir ke atas hingga dua desimal pada rumusan AC18.

- id: F2
  severity: low
  rule: BR19
  path: apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts:218
  evidence: Judul tes menyatakan “the member Final rounds the Base up to whole sheets”; Final adalah kuantitas RM, dan yield desimal dapat membuat nilai Final bukan jumlah lembar utuh.
  fix: Ubah judul agar menyatakan Base dibulatkan menjadi jumlah lembar utuh, lalu dikalikan yield dan Final dibulatkan ke atas hingga dua desimal.

- id: F3
  severity: low
  rule: BR19
  path: apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx:120
  evidence: Judul tes menyatakan “the Final Rekomendasi in whole sheets”, padahal dialog menerima kuantitas RM Final, bukan jumlah lembar.
  fix: Ubah judul agar menyebut dialog mengusulkan Final Rekomendasi dalam unit RM.

Coverage: Membaca diff `/tmp/tester-rounding/review-b53372c0-branch-fix.diff`; memeriksa perbaikan r3 pada `flow.md` M2, ringkasan dan keputusan BR19 di `README.md`, serta komentar dekat `applyRmPlanning`. Menelusuri istilah formula dan pembulatan di `apps/web/src`, `apps/api/src`, `packages/shared/src`, dan `docs/modules/forecast/anchor-group`; mencocokkan temuan dengan BR19 dan contoh yield desimal.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Commit tidak diverifikasi melalui riwayat Git; pemeriksaan menggunakan diff dan berkas yang tersedia.

## Dispositions

- r3 F1-F3: confirmed fixed by the reviewer.
- F1 (medium), F2 (low), F3 (low): accepted. Fixed in b4151c40: AC18 names the round-up to 2 decimals; the two test titles describe Final as whole sheets × yield and as member RM units. A new grep of "whole sheets" leaves only statements about the sheet count or the Base.
