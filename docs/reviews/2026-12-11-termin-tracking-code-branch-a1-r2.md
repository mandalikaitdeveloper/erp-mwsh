# CODE review r5 (delta) — whole branch, Amendment 1 contract — termin-tracking S1

- Reviewed SHA: 87b57f891 (delta from 2d2f795c8: the guard race test 791ae0c0d and the record-order allocation 87b57f891)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium

```text
Verdict: APPROVED
Summary: **[Certain]** Finding wa F1 telah diperbaiki: tes membuktikan B menunggu lock A, guard menolak transaksi B, total tersimpan tetap 2.000 dari batas 3.000, dan koneksi serta fixture dibersihkan. Alokasi MANUAL kini mengikuti keputusan pengguna dan dokumen; LEGACY tetap diproses lebih dahulu.

Findings:
- Tidak ada.

Coverage: `apps/api/src/test/migration/po-payment-guard.migration.test.ts`; `apps/api/prisma/migrations/20261211150000_po_payment_guard/migration.sql`; `packages/shared/src/purchase/po/payment/payment-allocation.ts`; `packages/shared/src/purchase/po/payment/payment-allocation.test.ts`; `docs/modules/purchase/termin-tracking/README.md`; `docs/modules/purchase/termin-tracking/flow.md`; `docs/reviews/2026-12-11-termin-tracking-code-branch-a1-r1.md`; `/tmp/purchase-termin-tracking/code-branch-a1-r2/delta.diff`

Limitations: Tidak menjalankan tes, sesuai instruksi. **[Certain]** Pemeriksaan statis mengonfirmasi tidak ada DDL pada tes baru di L214 dan tidak ada `$executeRawUnsafe` pada perubahan yang ditinjau. AC1–AC4, AC7, AC8, dan AC14 tetap sesuai di bawah urutan record; contoh pembayaran 100.000.000 lalu 1.000.000 menghitung ulang dan mempertahankan term 1 tertutup.```

Result: APPROVED. Web tests of the preview pass under record order (orchestrator run: payment-preview 10, record-payment-dialog 29).
