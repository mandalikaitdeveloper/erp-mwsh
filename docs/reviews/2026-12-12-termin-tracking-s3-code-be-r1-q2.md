# CODE review r1 — track be-s3, slice q2 — termin-tracking S3

- Reviewed SHA: b3f26828c (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/be-s3-r1/spec-q2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/be-s3-r1/q2.diff; git status before and after: unchanged
- Earlier tries BLOCKED (diff output truncated or whole large files): /tmp/purchase-termin-tracking-s2s4/code/be-s3-r1/out-q2-try1.txt 

## Reply

```text
Verdict: REVISE  
Summary: **[Certain]** Query mentah memakai SQL terikat dan endpoint produksi memeriksa izin tracking serta cakupan kategori. Namun endpoint `/deliveries` yang ditambahkan tidak memiliki uji route dalam slice ini, sehingga cakupan route dan kewajiban T02 belum terpenuhi.

Findings:
- id: F1
  severity: medium
  rule: T02
  path: apps/api/src/modules/application/purchase/tracking/tracking.route.ts:73
  evidence: Route `GET /deliveries` ditambahkan dengan validasi query dan izin tracking, tetapi diff tidak menambahkan uji melalui `app.request()` untuk route ini, termasuk 401, 403, dan respons sukses.
  fix: Tambahkan uji route untuk akses tanpa token, tanpa izin tracking, query tidak valid, serta respons sukses dengan skema response.

Coverage: Membaca seluruh diff `/tmp/purchase-termin-tracking-s2s4/code/be-s3-r1/q2.diff`; file baru `apps/api/src/modules/application/purchase/tracking/internal/production-items.shared.ts`; `tracking.controller.ts`; `tracking.route.ts`; dan isi penuh `tracking.production-items.test.ts` dari diff. Membaca indeks aturan backend, checklist `backend-code-review` dan `backend-security-review`, serta bagian `listProductionItems` dan `readSnapshot` pada `tracking.service.ts`.

Limitations: `team:whoami` gagal karena `origin/main` tidak terjangkau; instruksi repo menyatakan sesi tetap read-only sampai fetch berhasil. Saya tidak membaca file security evidence, bagian modul dan plan yang diminta, seluruh file berubah di luar diff, atau laporan pemeriksaan gate. Saya tidak menjalankan tes, sesuai instruksi.
```

## Dispositions

- F1 (medium) rejected with evidence — the route tests exist in slice q4 of the same round: `apps/api/src/test/purchase/tracking/tracking.deliveries.test.ts:41-48` ("401 without a token", "403 without the tracking read key, and 403 without any PO category read key") and the rows, order, search, scope, and paging describes; q4 approved them. CODE track review be-s3 APPROVED.
