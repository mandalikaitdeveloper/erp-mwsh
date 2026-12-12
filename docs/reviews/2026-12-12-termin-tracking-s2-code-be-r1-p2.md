# CODE review r1 — track be-s2, slice p2 — termin-tracking S2

- Reviewed SHA: 3fdbb5b74 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/be-s2-r1/spec-p2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/be-s2-r1/p2.diff; git status before and after: unchanged
- First try ended BLOCKED (diff output truncated); retried with the diff read in chunks of 150 lines (/tmp/purchase-termin-tracking-s2s4/code/be-s2-r1/out-p2-try1.txt)

## Reply

```text
Verdict: REVISE
Summary: **[Certain]** Perhitungan hari produksi, tanggal selesai, dan penanganan baris legacy sesuai alur S2. Cakupan test AC22 belum membuktikan bahwa kesalahan API menunjuk field `production_days`, sebagaimana diminta plan T7.

Findings:
- id: F1
  severity: low
  rule: T11
  path: apps/api/src/test/purchase/tracking/tracking.routes.test.ts:327
  evidence: Kasus `production_days` 0, 1000, dan tanpa tanggal mulai hanya memeriksa status 422 di baris 331. Test tidak memeriksa lokasi error pada `details[].path`, sehingga kontrak validasi pada `production_days` belum terbukti.
  fix: Periksa `details[].path` bernilai `["production_days"]` untuk tiap kasus AC22.

Coverage: Dibuka penuh: `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`, `tracking.shared.ts`, `apps/api/src/test/purchase/tracking/tracking.fixture.ts`, `tracking.routes.test.ts`, `tracking.write.test.ts`. Dibuka untuk konteks: `packages/shared/src/purchase/tracking/tracking.schema.ts`, `apps/api/src/modules/application/purchase/tracking/tracking.schema.ts`, `apps/api/src/modules/application/purchase/internal/tracking-auto-start.shared.ts`, `docs/modules/purchase/termin-tracking/README.md`, `flow.md`, `data.md`, `docs/plans/2026-12-11-termin-tracking-s2-s3.md`, `docs/reviews/2026-12-11-termin-tracking-s2-be-security.md`, aturan backend, kebijakan testing, dan checklist review backend.

Limitations: Tidak menjalankan tes atau pemeriksaan otomatis sesuai instruksi. Pemeriksaan migrasi dan status gate hanya dinilai dari dokumen serta evidence yang dibuka.
```

## Dispositions

- F1 (low) accepted: the AC22 route cases assert `details[].path` = `["production_days"]` (T11).
