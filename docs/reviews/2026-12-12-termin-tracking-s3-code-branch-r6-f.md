# CODE review r6 (Amendment S3-C) — branch S3, slice f

- Reviewed SHA: f7e4ff35a
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s3-r6/spec-f.txt

```text
Verdict: REVISE
Summary: [Certain] Pengiriman baru tidak dapat disimpan oleh pemegang izin `purchase:tracking:write` yang tidak memiliki izin QC, karena form mewajibkan dokumen tetapi menyembunyikan kontrol unggah. Aksi `Kirim` tetap tampil bagi pengguna tersebut.

Findings:
- id: F1
  severity: medium
  rule: BR36
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:103
  evidence: `canSend` hanya mengatur opsi gudang dan isi bagian dokumen; tombol `Simpan` hanya memeriksa `TRACKING_WRITE` (baris 398). Tanpa izin QC, bagian dokumen tidak menyediakan unggah, sedangkan validasi di `tracking-form.schema.ts:305` mewajibkan dokumen. Akibatnya, pengguna dengan izin tracking saja melihat `Kirim`, tetapi tidak dapat menyimpan shipment baru.
  fix: Selaraskan akses tulis dan izin dokumen dengan aturan BR36. Pastikan pengguna yang dapat memulai shipment juga dapat melampirkan dokumen dan memenuhi izin QC; jika tidak, jangan tampilkan aksi yang tidak dapat diselesaikan.

Coverage: `f.diff`; `docs/modules/purchase/termin-tracking/README.md`, `flow.md`, `ui.md`, `api.md`; `docs/modules/purchase/shipment-arrival/README.md`; `docs/plans/2026-12-11-termin-tracking-s2-s3.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx`, `tracking-items-table.tsx`, `tracking-shipment-documents.tsx`, `tracking-shipment-form-body.tsx`, `tracking-shipment-sheet.tsx`; `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `tracking-access.ts`, `use.tracking.ts`; `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx`, `tracking-detail-send-lock.test.tsx`, `tracking-form.test.ts`, `tracking-shipment-sheet.test.tsx`.```

## Dispositions

- F1 (medium) accepted: Kirim and the shipment save need the document keys (docs 110f7f0be; FE fix dispatched).
