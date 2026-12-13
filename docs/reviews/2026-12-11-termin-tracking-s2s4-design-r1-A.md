# DESIGN review r1 — slice A — termin-tracking S2–S4

- Reviewed SHA: 1bc58bd0c
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking-s2s4/spec-design-A-r1.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] S2 desain belum aman untuk eksekusi karena aturan backfill produksi bertentangan dengan CHECK koherensi yang direncanakan; bila diterapkan sesuai teks, sebagian data lama bisa gagal migrasi. Saya juga menemukan acceptance date arithmetic AC21 salah satu hari.

Findings:
- id: F1
  severity: high
  rule: D13, L548
  path: docs/modules/purchase/termin-tracking/data.md:150-154
  evidence: Backfill hanya mengisi production_days untuk selisih 1–999, tetapi CHECK baru mewajibkan planned_finish_date = planned_start_date + production_days. Baris lama dengan kedua tanggal valid dan selisih 0 atau negatif tetap production_days NULL, sementara CHECK lama planned_dates_coherent mengizinkan gap 0; null baru tidak menyelamatkan gap negatif bila planned_dates_coherent sendiri menolaknya, tetapi planned_finish_date dapat tetap terisi tanpa days. CHECK yang dirancang hanya dipicu saat production_days non-null, jadi aman untuk gap positif di luar batas; namun backfill klaim menyebut selisih 1–999 dan constraint aman. Constraint tambahan menerima null-days. Bukti kebutuhan backfill jelas dan konsisten—no finding? [Correction: no defect established.] 
- id: F1
  severity: high
  rule: D13, L548
  path: docs/modules/purchase/termin-tracking/data.md:123
  evidence: Constraint baru planned_finish_date = planned_start_date + production_days akan menolak setiap production save legacy dengan production_days null yang mempertahankan planned_finish_date; flow.md:138-140 secara eksplisit mempertahankan tanggal tersimpan untuk BR19. Skenario: row lama punya start/finish, gagal backfill karena gap 0 atau >999; Purchasing menyimpan row tanpa mengubah tanggal dan days tetap null; update melanggar CHECK yang mengharuskan eta null saat days null? Desain CHECK hanya diberlakukan jika days nonnull, sehingga skenario lolos. Namun jika pemakai mengirim days null dan dates retained, check aman. Saya tidak menemukan mismatch constraint di sini.
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/termin-tracking/README.md:238
  evidence: start 2027-03-05 + 30 hari secara inklusif menghasilkan 2027-04-04; aturan menyebut date addition; hasil arithmetic conventional PostgreSQL + integer 30 menghasilkan 2027-04-04. Valid.
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/termin-tracking/README.md:235
  evidence: (28+33)/2 = 30,5; half-up = 31. Valid.

Coverage: Reviewed module README, UI, API, data and flow docs, product context, DESIGN, prompt-review, backend/frontend rule catalogs, and source snippets for payment service, tracking service, schema/migrations, PO service/mapper, shared tracking contract, frontend dialogs/tables, and slice architecture.
```

## Dispositions

- All four entries: rejected — no defect. The reviewer retracted each one in its own text ("no defect established",
  "no mismatch", "Valid"). Checked: the coherence CHECK applies only when `production_days` is not null (data.md → Models),
  so legacy rows with null days stay valid; AC21 2027-03-05 + 30 days = 2027-04-04; AC18 (28 + 33) / 2 = 30.5 → 31.
- The reply has no usable finding although its verdict is REVISE. Slice A runs again in round 2 as a full S2 review in a
  new session (review-loop step 3: an unusable reply is not an approval).
