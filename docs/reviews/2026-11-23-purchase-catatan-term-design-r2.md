# DESIGN review r2 — Purchase "Catatan" term

- Reviewed commit: b5f02d233; delta `git diff a04aa61ca..b5f02d233 -- docs/modules/purchase/catatan-term`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only

Verdict: REVISE (F1, F2, F3, F4, F6 confirmed fixed)

## Findings and dispositions

- F5 (medium, kept by the reviewer): the BR2 text "When a renamed label would equal another text on the screen" reads
  as covering the checklist row too. **Partly accepted:** the author keeps the design (a checklist row names the same
  field, so it keeps the field's name; `po-incomplete.ts:33` and `po-line-editor.tsx:354` share one name today), but
  the BR2 wording was wider than the user's decision. BR2 now limits the rule to texts that name different content
  and states the same-field case. No AC changes.

## Raw reply

Verdict: REVISE
Summary: [Certain] F1, F2, F3, F4, and F6 sudah diperbaiki. Saya tidak setuju menolak F5: ui.md mempertahankan dua teks identik, padahal BR2 meminta teks yang bertabrakan diberi konteks.

Findings:
- id: F5
  severity: medium
  rule: -
  path: docs/modules/purchase/catatan-term/ui.md:8
  evidence: ui.md menyatakan nama checklist dan field sengaja sama. README BR2 meminta teks lain di layar berubah konteks saat nama label hasil perubahan menjadi sama; kode yang dikutip menunjukkan keduanya kini memakai “Alasan qty beda WO” (`po-incomplete.ts:33`, `po-line-editor.tsx:354`).
  fix: Bedakan nama checklist dan label field dengan konteks yang menjelaskan isi masing-masing, lalu selaraskan tabel UI dan kriteria terkait.

Coverage: Membaca diff R2, README dan ui.md secara penuh, serta seluruh baris kode yang diminta. Memeriksa disposisi F1, F2, F3, F4, F6 dan bukti penolakan F5.
Limitations: Tidak memeriksa perilaku runtime atau tes; review ini terbatas pada desain dan bukti kode yang diminta.