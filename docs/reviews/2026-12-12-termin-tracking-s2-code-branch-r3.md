# CODE review r3 (delta, live QA fixes) — branch S2 — termin-tracking S2

- Reviewed SHA: 9e39bf38e (previous dcc317998)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/branch-s2-r3/spec-d1.txt

## Reply

```text
Verdict: REVISE  
Summary: [Certain] Banner Q3 sudah berada di dalam kartu Termin Pembayaran, dan estimasi Q4 dirender oleh kartu untuk nilai tanggal maupun null. Namun, tes belum membuktikan layar daftar mengaktifkan estimasi hanya pada tab `Terbuka`.

Findings:
- id: F1
  severity: medium
  rule: FQ02
  path: apps/web/src/test/purchase/po/components/po-list.test.tsx:174
  evidence: Tes Q4 merender `PurchaseOrderListCard` langsung dengan `showEstimate`, sehingga tidak menguji wiring `query.scope === "open"` di `PurchaseOrderInfiniteDocumentList` (apps/web/src/features/purchase/po/components/po-infinite-lists.tsx:81). Regresi yang menghilangkan atau membalik kondisi tab dapat lolos, meski AC16/AC17 mensyaratkan nilai tampil pada tab `Terbuka`.
  fix: Tambahkan tes untuk daftar pada mode sempit yang merender daftar terbuka dan daftar tab lain, lalu pastikan estimasi hanya terlihat pada daftar terbuka.

Coverage: `apps/web/src/features/purchase/po/components/po-detail.tsx`; `apps/web/src/features/purchase/po/components/po-infinite-lists.tsx`; `apps/web/src/features/purchase/po/components/po-list-card.tsx`; `apps/web/src/features/purchase/po/components/po-payment-terms-card.tsx`; `apps/web/src/features/purchase/po/components/payment/payment-saved-banner.tsx`; `apps/web/src/test/purchase/po/components/payment-saved-banner.test.tsx`; `apps/web/src/test/purchase/po/components/po-detail-payment-banner.test.tsx`; `apps/web/src/test/purchase/po/components/po-list.test.tsx`; bagian S2 `docs/modules/purchase/termin-tracking/ui.md`; AC/BR terkait di `docs/modules/purchase/termin-tracking/README.md`; T12–T15 di `docs/plans/2026-12-11-termin-tracking-s2-s3.md`; aturan frontend, kebijakan tes, checklist review, `docs/DESIGN.md`, bukti security S2, dan disposisi review r2. Integritas: tidak ada API call per baris pada delta; tidak ada mutasi atau lock baru; idempotensi pembayaran tidak berubah.

Limitations: Tes tidak dijalankan sesuai instruksi. Pengujian visual/browser dan verifikasi hasil gate tidak dilakukan.
```

## Dispositions

- F1 (medium) accepted: a list-level test in narrow (card) mode renders tab `Terbuka` and another tab, and asserts the estimate shows only on `Terbuka` (the `query.scope === "open"` wiring of `po-infinite-lists.tsx:81`).
