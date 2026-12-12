# CODE review r1 — branch S3, slice m3 — termin-tracking S3

- Reviewed SHA: ea7e8cac3 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s3-r1/spec-m3.txt; diff /tmp/purchase-termin-tracking-s2s4/code/branch-s3-r1/m3.diff. The orchestrator wrote the S3 records (docs only) in this worktree during the round; no reviewer write.

## Reply

```text
Verdict: REVISE  
Summary: **[Certain]** Slice m3 membuktikan kasus inti S3 dan T40 melalui test berbasis database serta request route. Namun, beberapa kasus kontrak belum dibuktikan sesuai nilai dan cakupan yang ditentukan, terutama perhitungan outstanding, filter status PO Delivery, dan validasi `eta_date` pada update.

Findings:
- id: F1
  severity: medium
  rule: D09, testing-policy
  path: apps/api/src/test/purchase/tracking/tracking.production-items.test.ts:95
  evidence: Tes menyatakan shipped quantity harus sama dengan detail tracking, tetapi membandingkan dua hasil service untuk shipment yang sama. Kasus ini tidak menguji rumus BR22 `shipped − net ordered`, dan fixture membuat nilai shipped positif sementara `outstanding_qty` yang diuji bernilai negatif; AC26 hanya memeriksa `net_ordered_qty` dan `outstanding_qty`, bukan `shipped_qty`.
  fix: Tambahkan assertion nilai `shipped_qty` dan `outstanding_qty` pada AC26, lalu bandingkan list dengan detail menggunakan fixture yang sama.

- id: F2
  severity: medium
  rule: D10, testing-policy
  path: apps/api/src/test/purchase/tracking/tracking.deliveries.test.ts:130
  evidence: Tes hanya memastikan PO `DRAFT` dan `PENDING_APPROVAL` tidak muncul. BR25 merujuk scope detail tracking, yang juga mengecualikan cancelled PO; tidak ada shipment dari `CANCELLED` PO dalam fixture ini.
  fix: Tambahkan shipment dari PO `CANCELLED` dan pastikan tidak muncul dalam hasil PO Delivery.

- id: F3
  severity: medium
  rule: H02, testing-policy
  path: apps/api/src/test/purchase/tracking/tracking.shipment-days.test.ts:37
  evidence: Tes T40 mengirim `eta_date` pada POST dan PATCH serta memeriksa 422, tetapi hanya memastikan data tersimpan tetap tidak berubah. Ia tidak memastikan PATCH yang ditolak tidak menulis change journal atau aktivitas; POST baru memeriksa shipment tersimpan kosong.
  fix: Setelah PATCH ditolak, periksa jumlah change journal dan aktivitas tetap sama seperti sebelum request.

- id: F4
  severity: low
  rule: D09, testing-policy
  path: apps/api/src/test/purchase/tracking/tracking.deliveries.test.ts:64
  evidence: Plan T18 meminta pencarian case-insensitive pada reference, tetapi tes hanya mencari huruf kecil pada reference huruf besar. Tes tidak menetapkan apakah pencarian reference huruf besar juga tidak peka huruf, karena hanya satu arah yang diuji.
  fix: Tambahkan assertion pencarian reference dengan kapitalisasi berbeda pada kedua arah.

Coverage: Membaca diff m3 sampai rentang 901–1050; `tracking.deliveries.test.ts`, `tracking.production-items.test.ts`, `tracking.shipment-days.test.ts`, dan bagian diff untuk fixture serta update test tracking yang disentuh. Membaca aturan backend-dev-flow, checklist backend-code-review dan backend-security-review, testing policy, plan S3/T40, serta bagian BR/AC dan flow S3 yang relevan. Tidak membuka file sumber produksi m1/m2 karena di luar slice yang ditetapkan.

Limitations: Tidak menjalankan tes sesuai instruksi. Tidak memeriksa implementasi sumber, hasil pemeriksaan keamanan, atau seluruh abuse case karena cakupan review dibatasi pada slice m3.
```

## Dispositions

- F1 (medium) accepted: AC26 asserts `shipped_qty` 600, `net_ordered_qty` 900, and `outstanding_qty` −300 from one fixture, and the list value equals the detail value of the same fixture.
- F2 (medium) rejected with evidence: flow.md → "Slice S3 — Delivery list query (BR25)" scopes PO "status not `DRAFT` or pending approval, as the tracking detail"; the tracking detail serves CANCELLED PO as history (docs/modules/purchase/tracking/api.md → Access: "Reads of draft and pending approval POs also return 404"; README BR19, BR23). Tab `Semua` lists every shipment of a PO in scope, cancelled PO included.
- F3 (medium) accepted: the refused POST and PATCH with `eta_date` leave the change journal count and the activity count unchanged.
- F4 (low) accepted: the reference search is tested in both letter cases.
