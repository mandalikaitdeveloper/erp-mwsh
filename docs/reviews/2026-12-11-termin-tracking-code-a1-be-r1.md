# CODE review r1 — Amendment 1, track be — termin-tracking S1

- Reviewed SHA: 45c0a0608 (delta from fbfe6a63c)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium; slices ba, bb (parallel)

## Slice ba

```text
Verdict: REVISE
Summary: [Certain] Replay pembayaran dapat mengubah `first_term_slug` setelah pembayaran dibatalkan, sehingga respons replay berbeda dari respons pertama. [Certain] Tes guard belum membuktikan error layanan dipetakan menjadi 409 `PAYMENT_TOTAL_EXCEEDED`.

Findings:
- id: F1
  severity: medium
  rule: S11
  path: apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts:116
  evidence: Replay menghitung `first_term_slug` ulang dari pembayaran aktif; jika pembayaran yang sama sudah dibatalkan, hasilnya `null`. Tes di `apps/api/src/test/purchase/po/payment/payment.service.test.ts:488` mengharapkan replay mengembalikan nilai awal.
  fix: Simpan `first_term_slug` sebagai bagian dari hasil idempotensi saat pembayaran dibuat, lalu kembalikan nilai tersimpan pada replay.
- id: F2
  severity: medium
  rule: T02
  path: apps/api/src/test/purchase/po/payment/payment.service.test.ts:572
  evidence: Tes memeriksa `isPaymentTotalGuardError`, tetapi tidak memeriksa bahwa `recordPurchaseOrderPayment` memetakan error commit menjadi status 409 dengan kode `PAYMENT_TOTAL_EXCEEDED`.
  fix: Tambahkan tes yang memicu atau menyimulasikan error guard melalui jalur pemetaan layanan, lalu pastikan status dan kode responsnya.

Coverage: `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`; `apps/api/src/modules/application/purchase/po/payment-term/payment-term.controller.ts`; `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`; `apps/api/src/test/purchase/po/payment/payment.service.test.ts`; `apps/api/src/test/purchase/po/payment/payment.race.test.ts`; `packages/shared/src/purchase/po/payment/payment-allocation.ts`; `packages/shared/src/purchase/po/po.schema.ts`; `apps/api/prisma/migrations/20261211150000_po_payment_guard/migration.sql`; `apps/api/src/modules/application/purchase/po/payment-term/payment-term.route.ts`; docs modul termin-tracking yang disebut pada prompt.
Limitations: Tes tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/main` tidak terjangkau; review tetap dilakukan secara read-only.```

## Slice bb

```text
Verdict: REVISE
Summary: [Certain] Cakupan slice yang dibuka hanya tes; replay pembatalan, konflik payload, paralel key sama, batas tanggal, dan alokasi `recorded_payment` memiliki bukti. Satu tes guard memverifikasi pengenalan error, tetapi tidak membuktikan pemetaan service menjadi 409 seperti klaim nama tesnya.

Findings:
- id: F1
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/payment/payment.service.test.ts:572-585
  evidence: Tes memicu kegagalan trigger dan memeriksa `isPaymentTotalGuardError(error)`, tetapi tidak memanggil service untuk memastikan error guard dipetakan menjadi 409 `PAYMENT_TOTAL_EXCEEDED`; judul tes mengklaim pemetaan tersebut.
  fix: Tambahkan pemeriksaan jalur service yang memicu guard dan memastikan respons berupa 409 dengan kode `PAYMENT_TOTAL_EXCEEDED`, atau ubah judul agar hanya mengklaim klasifikasi error.

Coverage: `apps/api/src/test/purchase/po/payment/payment.detail.test.ts`; `apps/api/src/test/purchase/po/payment/payment.fixture.ts`; `apps/api/src/test/purchase/po/payment/payment.race.test.ts`; `apps/api/src/test/purchase/po/payment/payment.routes.test.ts`; `apps/api/src/test/purchase/po/payment/payment.service.test.ts`; `apps/api/src/test/purchase/po/term-document/term-document.service.test.ts`. Dokumen modul `README.md`, `api.md`, dan `data.md` pada worktree fitur juga dibaca.
Limitations: Saya tidak membuka implementasi service, kontrak yang disebutkan, file evidence security, atau seluruh route modul. Karena itu, pemetaan guard di implementasi, urutan lock PO dan trigger tertunda, serta checklist route/security tidak dapat diverifikasi dari slice tes ini. Tes tidak dijalankan sesuai instruksi.```

## Dispositions

- ba F1 (medium, S11) — accepted. The record replay must return the first result. A new nullable column
  `purchase_order_payments.first_term_slug` stores the first term the payment touched, written in the create transaction; the replay
  and `recorded_payment` read it (contract change: ARC migration `po_payment_first_term`, then BE).
- ba F2 (medium, T02) and bb F1 (low, T01) — accepted. A service test drives the guard error through `recordPurchaseOrderPayment`
  (a spy on the transaction commit or a forced guard state) and asserts 409 `PAYMENT_TOTAL_EXCEEDED`; the classification test keeps
  a title that claims only classification.
