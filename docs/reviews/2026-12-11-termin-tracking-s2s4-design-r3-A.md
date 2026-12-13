# DESIGN review r3 — slice A — termin-tracking S2–S4

- Reviewed SHA: d84aa520e
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking-s2s4/spec-design-A-r3.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] F1–F3 dari review sebelumnya sudah ditangani melalui kebijakan backfill per bentuk legacy, cakupan uji eksplisit, dan perubahan tiga bagian save produksi. Delta menambahkan ketidaksesuaian kecil: instruksi uji meminta setiap bentuk baris diuji pada kedua tabel, walau selisih negatif produksi dilarang CHECK yang sudah ada.

Findings:
- id: F1
  severity: low
  rule: D1 / migration integrity
  path: docs/modules/purchase/termin-tracking/data.md:163,166-167
  evidence: Baris matriks menyatakan gap negatif hanya berlaku untuk shipments dan production CHECK forbids it, tetapi kalimat berikutnya meminta satu kasus per baris tabel untuk masing-masing tabel. Itu mengharuskan kasus gap negatif produksi yang tidak dapat lolos skema lama dan membuat cakupan migrasi ambigu.
  fix: Ubah instruksi menjadi uji setiap bentuk legacy yang mungkin untuk tabel terkait; tetapkan kasus gap negatif hanya pada tabel shipment dan tandai baris lain yang eksklusif shipment secara serupa.

Coverage: docs/reviews/2026-12-11-termin-tracking-s2s4-design-r2-A.md (reply dan dispositions); delta docs/modules/purchase/termin-tracking/data.md:150-170 dan flow.md:135-147; diff a498f51a3..d84aa520e untuk docs/modules dan docs/reviews.
```

## Dispositions

- F1 (low) accepted and fixed in the next batch: the test sentence names the shapes that exist per table. Only a low
  finding is open, so the round counts as `APPROVED` (review-loop step 6). DESIGN loop closed for slices A, B, C.
