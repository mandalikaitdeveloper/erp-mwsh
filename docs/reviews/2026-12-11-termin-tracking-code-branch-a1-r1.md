# CODE review r4 (Amendment 1 delta) — whole branch — termin-tracking S1

- Reviewed SHA: 2d2f795c8 (delta from 21ecaee1b)
- Reviewer: codex exec -s read-only, gpt-6-luna, effort medium; slices wa (contract), wb (integration), parallel

## Slice wa

```text
Verdict: REVISE  
Summary: Guard, schema, allocation order, and migration contents match the requested contract checks; neither migration contains an unintended `DROP`. The migration tests do not exercise concurrent direct writes, so they do not verify that the new PO row lock prevents concurrent overpayment.

Findings:
- id: F1
  severity: high
  rule: T07, D14
  path: apps/api/src/test/migration/po-payment-guard.migration.test.ts:88
  evidence: The guard’s tests use one client and one transaction at a time. They verify overpayment within one transaction, but not two concurrent transactions inserting payments for the same PO. Without the PO lock, these tests would still pass even though concurrent direct writes could exceed the term total.
  fix: Add a deterministic two-transaction migration test. Hold one transaction at the guard while a second inserts an active payment for the same PO, then assert that the second commit is rejected once the first commits.

Coverage: `apps/api/prisma/migrations/20261211150000_po_payment_guard/migration.sql`; `apps/api/prisma/migrations/20261211180000_po_payment_first_term/migration.sql`; `apps/api/prisma/schema.prisma`; `apps/api/src/test/migration/po-payment-guard.migration.test.ts`; `packages/shared/src/purchase/po/payment/payment-allocation.ts`; `packages/shared/src/purchase/po/payment/payment-allocation.test.ts`; `packages/shared/src/purchase/po/po.schema.ts`; `packages/shared/src/purchase/po/po.schema.test.ts`.

Limitations: Did not run tests, as requested. No `apps/web` files appear in this slice diff. Reviewed slice `wa`; other branch slices are outside this review.```

## Slice wb

```text
Verdict: APPROVED
Summary: [Certain] Tidak ada temuan pada lima file dalam `wb.diff`. Replay pembayaran mengembalikan `recorded_payment` tersimpan, replay pembatalan mengembalikan detail dengan status 200, dan daftar kode post-replay tidak memuat kode yang dilarang.

Findings:
- Tidak ada.

Coverage: `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts`; `apps/web/src/features/purchase/po/components/payment/cancel-payment-dialog.tsx`; `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx`; `apps/web/src/features/purchase/po/po.service.ts`; `apps/web/src/features/purchase/po/use.po.ts`.

Limitations: Saya tidak menjalankan tes sesuai instruksi. Migrasi, skema Prisma, kontrak bersama, dan file tes branch tidak tercantum dalam `wb.diff`, jadi tidak termasuk cakupan file slice ini.```

## Dispositions

- wa F1 (high, T07, D14) — accepted. A deterministic two-transaction migration test: transaction A inserts an active payment and holds the PO row lock (the guard takes it at commit; force the lock with an explicit SELECT ... FOR UPDATE on the PO row inside A, or let A's deferred guard run by a SET CONSTRAINTS ... IMMEDIATE), transaction B inserts a payment for the same PO and blocks on the lock; after A commits, B's guard sees A's payment and B fails with check_violation; the sum never exceeds the term total. Without the lock line in the guard function the test fails (break it once to prove, L036).
- wb — APPROVED.
