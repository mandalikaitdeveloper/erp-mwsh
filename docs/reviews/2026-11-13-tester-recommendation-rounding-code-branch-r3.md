# CODE review branch r3 — tester-recommendation-rounding

Reviewed commit: see the prompt (code as at 0151231e)
Reviewer: codex exec -s read-only, model gpt-6-luna, effort high
Builder: Claude Code (claude-opus-5-5)
Inputs: /tmp/tester-rounding/review-0151231e-branch-fix.diff; repo-wide search of the Final rule

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** F1 dari r2 sudah diperbaiki pada header kolom dan blok UI. Penelusuran masih menemukan tiga rumusan yang menggambarkan Final sebagai jumlah unit anchor utuh, tanpa menyebut pembulatan akhir ke atas hingga dua desimal sesuai README BR19.

Findings:
- id: F1
  severity: medium
  rule: BR19
  path: docs/modules/forecast/anchor-group/flow.md:16
  evidence: Diagram menyatakan `Final recommendation = ROUNDUP Base / yield x yield`; baris 43 menyebut Final “rounds the Base up to whole anchor units.” Keduanya tidak menyebut pembulatan hasil akhir ke atas hingga dua desimal.
  fix: Jelaskan bahwa setelah perkalian dengan yield, Final dibulatkan lagi ke atas hingga dua desimal.

- id: F2
  severity: medium
  rule: BR19
  path: docs/modules/forecast/anchor-group/README.md:50
  evidence: Ringkasan BR19 menyebut “Member Final Rekomendasi in whole anchor units”; baris 157 mengulang bahwa Final “rounds up to whole anchor units.” Untuk Base `1` dan yield `1.234567`, Final adalah `1.24`, bukan jumlah unit anchor utuh.
  fix: Ubah ringkasan agar membedakan jumlah sheet utuh sebagai hasil pembagian dan Final dalam unit RM yang dibulatkan ke atas hingga dua desimal.

- id: F3
  severity: medium
  rule: BR19
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts:185
  evidence: Komentar menyatakan “a member recommends whole anchor units,” sedangkan baris 187 menetapkan rekomendasi ke `wholeUnits?.final`. Dengan yield `1.234567`, nilai Final untuk satu unit adalah `1.24`.
  fix: Nyatakan bahwa jumlah sheet dibulatkan ke atas, lalu nilai Final dibulatkan ke atas hingga dua desimal.

Coverage: Memeriksa diff `e810f1e1..0151231e`; F1 r2 pada `recommendation-columns.tsx` dan `ui.md`; README BR19; serta hasil pencarian `ROUNDUP`, `Final Rekomendasi`, `whole anchor units`, dan `dibulatkan` di `apps/web/src`, `apps/api/src`, `packages/shared/src`, dan `docs/modules/forecast/anchor-group`. Saya mencocokkan kandidat rumusan dengan kalkulasi backend dan nilai contoh yield desimal.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya memakai diff dan file yang tersedia; saya tidak memverifikasi commit melalui riwayat Git atau menjalankan verifikasi visual.

## Dispositions

- r2 F1: confirmed fixed by the reviewer.
- F1, F2, F3 (medium): accepted. Fixed in b53372c0: flow.md M2 (diagram and text), README scope and decision lines, the read-path comment, and the plan brief now name the round-up to 2 decimals. A grep of "whole anchor units" and "ROUNDUP" left only statements about the sheet count, which are correct. Root cause: the CODE be r1 F1 fix changed BR19 without a grep of every statement of the rule; existing lesson L005 covers it, so no new lesson.
