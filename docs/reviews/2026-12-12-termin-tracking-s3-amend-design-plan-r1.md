# DESIGN+PLAN review r1 (S3 amendment) — termin-tracking S3

- Reviewed SHA: 2d63bc0de
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort high

## Reply

```text
Verdict: REVISE  
Summary: [Certain] Semua selisih tanggal AC46–AC48 benar dengan konvensi ATA − ETA. Namun, cakupan QA di README belum mencakup BR33–BR34, dan rencana belum memetakan AC48 ke tes UI meski kriterianya memeriksa tampilan.

Findings:
- id: F1
  severity: medium
  rule: L007
  path: docs/modules/purchase/termin-tracking/README.md:269
  evidence: Cakupan QA menyebut white box BR1–BR32, sedangkan amendment menambah BR33 dan BR34. T52 meminta baris white box untuk keduanya, sehingga README dan rencana berbeda.
  fix: Perbarui cakupan white box menjadi BR1–BR34.
- id: F2
  severity: medium
  rule: L217
  path: docs/plans/2026-12-11-termin-tracking-s2-s3.md:133-134
  evidence: AC48 menyatakan PO Delivery harus menampilkan `Lebih cepat 1 hari`, tetapi AC48 hanya dipetakan ke tes service. Verifikasi T50 tidak menyebut AC48 atau nilai status ETA lama pada layar.
  fix: Tambahkan tes UI PO Delivery untuk status dari ETA lama tanpa transit days, lalu cantumkan dalam Verifikasi T50.
- id: F3
  severity: low
  rule: L268
  path: docs/plans/2026-12-11-termin-tracking-s2-s3.md:132-134
  evidence: Verifikasi T50 merujuk AC46 dan AC47 secara umum. Ia tidak menyatakan kasus UI terpisah untuk hasil terlambat, lebih cepat, tepat waktu, dan status yang tidak tampil saat tanggal tidak lengkap, seperti yang diminta klausa AC46–AC47.
  fix: Sebutkan tiap hasil dan kasus tanggal kosong dalam Verifikasi T50, dengan tes UI yang membuktikan nilai tampil atau tidak tampil.

Coverage: Delta `/tmp/purchase-termin-tracking-s2s4/code/s3-amend-dp-r1/d1.diff`; `tracking-timeline.ts:1-49`; `tracking.service.ts` fungsi `listProductionItems`, `listDeliveries`, dan aturan `deliveryFlags` (`late_days`); README BR33–BR34, AC46–AC48, cakupan QA, dan klarifikasi amendment; `api.md` bagian daftar produksi/pengiriman dan kontrak; `ui.md` bagian Status Timeline, PO Delivery, dan detail; `flow.md` bagian amendment; rencana Amendment S3-A T48–T52. Perhitungan: 2027-04-07−04-04 = +3; 04-01−04-04 = −3; 04-04−04-04 = 0; 04-03−04-05 = −2; 04-08−04-05 = +3; 04-05−04-05 = 0; 2027-01-10−01-11 = −1. Aturan `late_days` tetap bermakna: deviasi positif untuk ATA yang ada, deviasi positif terhadap hari ini tanpa ATA, selain itu 0; null tanpa ETA.
```

## Dispositions

- F1, F2 (medium), F3 (low) accepted and fixed in 415bad129.
