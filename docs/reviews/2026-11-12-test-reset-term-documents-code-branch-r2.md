# CODE review r2 — test-reset-term-documents

Reviewed commit: `76ddbc2d` · Scope: `b5b0d6a7..76ddbc2d` (Bug 2, forecast groups) · Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only`, new session

## Bug report (both bugs)

Bug: `resetDatabase()` fails with Postgres `23001` on `purchase_orders` when `purchase_order_payment_term_documents` holds a row; later suites then see old data (false failures, for example issuance "crossing year boundary").
Root cause: migration `109b2c61` added `purchase_order_payment_term_documents` with `po_id` `onDelete: Restrict`, but `apps/api/src/test/setup.ts` never deletes it before `purchaseOrder.deleteMany()` — evidence: `apps/api/prisma/schema.prisma` model `PurchaseOrderPaymentTermDocument` (`onDelete: Restrict`), `setup.ts:48-51`, RED output below.
Fix: `purchaseOrderPaymentTermDocument.deleteMany()` before `pOWorkOrderAllocation`/`purchaseOrder` in `resetDatabase` (b5b0d6a7).
Test: `resetDatabase > removes payment term documents before the purchase orders they restrict` (`src/test/setup.reset.test.ts`) — failed before with 23001, passes after; with `src/test/purchase/po/term-document/` 28 pass.
Verification: `bun run --cwd apps/api gate` exit 0 (conventions, arch 23 pass, tsc).
Security: none — checked: test-only change (`src/test/`), no production source, no data outside the `_test` database.
Review: this file's CODE review.
Related risks: sibling scan of every model with `onDelete: Restrict` against `setup.ts`: only `Division` (RBAC seed kept on purpose) and `PurchaseOrderCharge` (Restrict to its category; charges cascade with the PO; system category kept) are not deleted; both intentional.

Bug 2: `forecast-growth.seed` fails locally (groups with `members: 0`); it fails on `main` `8a7db6ac` too.
Root cause: `resetDatabase()` never deletes `forecast_groups`. The local test database held 33 old groups, among them `GORGEOUS TUBEROSE` and `HOLY SWEET` owned by `SYSTEM_IMPORT` (2026-10-07). `previewForecastGroupSeedPlans` skips a group whose `created_by` is not the seed actor (`prisma/seed-data/forecast-groups.ts`, `if (group && group.created_by !== actorEmail) continue;`), so no FG joins it.
Fix: `forecastGroup.deleteMany()` after `prodevProjection.deleteMany()` (projections restrict their group; params are SET NULL) (76ddbc2d).
Test: `resetDatabase > removes forecast groups of any owner, so the seed can create its own` — failed before (33 groups left), passes after; `forecast-growth.seed` passes; full `bun run test` 5329 pass, 0 fail.

Verification: `bun run --cwd apps/api gate` exit 0 on b5b0d6a7 (76ddbc2d changes only src/test files; tsc runs in the full suite load); full `bun run test` on 76ddbc2d: 5329 pass, 0 fail.
Lessons: L144 (on `bugfix/issuance-period-closed-month`; this branch adds its guard, the reset tests).

## Reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] Tes baru gagal sebelum perbaikan karena `resetDatabase()` membiarkan grup yang dibuat tes tetap ada. Urutan penghapusan sesuai relasi Prisma, dan saya tidak menemukan tes yang mengandalkan grup lintas berkas.

Findings:
- None.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, laporan bug, seluruh diff dan kedua file yang berubah; memeriksa aturan T, skill backend-testing, relasi `ForecastGroup` pada skema Prisma, sibling scan, preload, serta penggunaan grup dalam tes terkait. `ProdevProjection` dihapus sebelum grup karena memakai `Restrict`; parameter forecast memakai `SetNull`. Tes yang mengharapkan grup membuat fixture sendiri, dan `forecast-growth.seed.test.ts` menjalankan reset sebelum persiapan seed. Klaim sibling scan yang tercatat di review sebelumnya tetap sesuai: pengecualian yang disebut adalah `Division` yang dipertahankan untuk RBAC dan kategori charge sistem yang dipertahankan setelah charge terhapus melalui cascade.
Limitations: Tidak menjalankan tes atau perintah Git, sesuai instruksi. Bukti hasil tes dan gate berasal dari laporan bug, tidak dijalankan ulang.```

## Dispositions

- No findings. The CODE gate closes at `76ddbc2d`.
