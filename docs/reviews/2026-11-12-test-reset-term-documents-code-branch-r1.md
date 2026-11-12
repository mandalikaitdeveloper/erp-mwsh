# CODE review r1 — test-reset-term-documents

Reviewed commit: `b5b0d6a7` · Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only` · Builder: Claude Code (`claude-opus-5-5`) · Plan: - (Bug tier)

## Bug report

Bug: `resetDatabase()` fails with Postgres `23001` on `purchase_orders` when `purchase_order_payment_term_documents` holds a row; later suites then see old data (false failures, for example issuance "crossing year boundary").
Root cause: migration `109b2c61` added `purchase_order_payment_term_documents` with `po_id` `onDelete: Restrict`, but `apps/api/src/test/setup.ts` never deletes it before `purchaseOrder.deleteMany()` — evidence: `apps/api/prisma/schema.prisma` model `PurchaseOrderPaymentTermDocument` (`onDelete: Restrict`), `setup.ts:48-51`, RED output below.
Fix: `purchaseOrderPaymentTermDocument.deleteMany()` before `pOWorkOrderAllocation`/`purchaseOrder` in `resetDatabase` (b5b0d6a7).
Test: `resetDatabase > removes payment term documents before the purchase orders they restrict` (`src/test/setup.reset.test.ts`) — failed before with 23001, passes after; with `src/test/purchase/po/term-document/` 28 pass.
Verification: `bun run --cwd apps/api gate` exit 0 (conventions, arch 23 pass, tsc).
Security: none — checked: test-only change (`src/test/`), no production source, no data outside the `_test` database.
Review: this file, APPROVED.
Related risks: sibling scan of every model with `onDelete: Restrict` against `setup.ts`: only `Division` (RBAC seed kept on purpose) and `PurchaseOrderCharge` (Restrict to its category; charges cascade with the PO; system category kept) are not deleted; both intentional.
Lessons: L144 (recorded on `bugfix/issuance-period-closed-month`; its guard becomes the test in this branch)

## Reviewer reply

```text
Verdict: APPROVED  
Summary: [Certain] Perbaikan menghapus dokumen pembayaran sebelum PO yang dibatasi foreign key `Restrict`. Tes baru membuat relasi tersebut, menjalankan `resetDatabase()`, lalu memeriksa kedua tabel kosong.

Findings:
- None.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, laporan bug, seluruh diff, kedua file yang berubah, aturan backend T dan skill backend-testing, serta relasi terkait di Prisma. Urutan hapus sesuai skema. Klaim sibling scan sesuai untuk relasi tabel yang dibersihkan atau dipertahankan oleh `resetDatabase()`: `Division` dipertahankan untuk fixture RBAC, sedangkan charge terhapus melalui cascade dari PO sebelum kategori sistem dipertahankan.  
Limitations: Tidak menjalankan tes, sesuai instruksi. Bukti hasil RED dan gate hanya diperiksa dari laporan bug, bukan dijalankan ulang.```

## Dispositions

- No findings. The CODE gate closes at `b5b0d6a7`.
