# CODE review whole branch, round 4 fix-only — wo-single-approval

Reviewed commit: b3891a43 (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol (user choice after `gpt-6-luna` answered BLOCKED: it read more than 150 lines in one command) · Effort: medium · Mode: read-only · Scope: `49b44850..b3891a43` without `docs/reviews/`, 16 files plus the Postman and lockfile diffs

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Dua temuan medium: tes arch melemah, dan dua dependency berubah versi. F1 round-3 baru sebagian selesai. Guard database CI tetap ketat; pemeriksaan katalog mempertahankan bukti RESTRICT meski menerima dua SQLSTATE.

Round-3 status:

- F1: partly — `apps/api/src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts:24` menghapus periode saat import. Namun, baris 78 masih menghitung bulan dari jam aktual, bukan tanggal receipt.
- F2: fixed — `docs/testing/purchase-wo-single-approval-fe-uit.md:77` mencatat A4 sebagai aktor aktual dan menyatakan deviasi dari A2.
- F3: fixed — `apps/api/docs/postman/erp-flamboyan.postman_collection.json:11294` memuat kedua flag amend. Baris 11291 menjelaskan pengiriman hanya ketika berubah.

Findings:

- id: F1
  severity: medium
  rule: T05
  path: apps/api/src/test/arch/receipt-legacy-writer.arch.test.ts:25
  evidence: Regex hanya menghitung deklarasi fungsi/variabel; pemeriksaan tambahan menolak named export dan default, tetapi melewatkan `export *`. Skenario: tambahkan `export * from "../../internal/purchase-order.shared.js";` pada receipt service. Kedua tes tetap lolos, meski service kini mengekspor fungsi tambahan seperti `lockPurchaseOrder`. Pemeriksaan namespace sebelumnya menangkap perubahan tersebut.
  fix: Gunakan AST untuk memeriksa seluruh bentuk ekspor. Tolak re-export wildcard dan namespace; pertahankan pemeriksaan tanpa import runtime.

- id: F2
  severity: medium
  rule: -
  path: apps/api/package.json:62
  evidence: Pin `@types/bun` API dan `packages/shared/package.json:18` memakai `1.4.4`. Diff lockfile menunjukkan resolusi sebelumnya `1.4.3`, lalu berubah menjadi `1.4.4` pada `bun.lock:1766` dan `bun.lock:1768`. Dependency transitif `bun-types` ikut berubah. Jadi, dua dari tujuh pin merupakan upgrade; lima lainnya sesuai resolusi sebelumnya. Klaim ledger “pinned to the locked versions” tidak akurat.
  fix: Pin API/shared ke `1.4.3` dan pertahankan resolusi sebelumnya. Jika upgrade disengaja, nyatakan sebagai perubahan terpisah beserta alasan dan bukti verifikasinya.

- id: F3
  severity: low
  rule: T06
  path: apps/api/src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts:78
  evidence: `receivedMonth = jakartaPeriod()` membaca jam setelah `receiveAndCount`. Jika receipt bertanggal 30 November lalu eksekusi mencapai baris 78 pada 1 Desember, `before` menjadi November. Tes kemudian mengharapkan nol untuk bulan receipt sendiri. Tiga pengujian tanggal tetap tidak membuktikan pergantian bulan dalam satu kasus.
  fix: Ambil periode dari `incoming.received_on` hasil fixture. Gunakan tanggal receipt tersebut untuk forecast dan seluruh pembacaan periode.

Coverage:

- (apps/api/package.json: 72 lines)
- (apps/api/src/test/arch/receipt-legacy-writer.arch.test.ts: 30 lines)
- (apps/api/src/test/forecast/rm/anchor-group/anchor-group.qc.test.ts: 114 lines)
- (apps/api/src/test/migration/purchase-database-contract.test.ts: 412 lines)
- (apps/api/src/test/migration/purchase-index-plans.test.ts: 448 lines)
- (apps/api/src/test/migration/qc-incoming.migration.test.ts: 467 lines)
- (apps/api/src/test/migration/rbac-org-structure.migration.test.ts: 95 lines)
- (apps/api/src/test/test-environment.ts: 79 lines)
- (apps/web/package.json: 95 lines)
- (docs/lessons/L064-pin-latest-dependency-specifiers.md: 30 lines)
- (docs/lessons/L065-ci-blocked-run-ci-shape-locally.md: 31 lines)
- (docs/lessons/README.md: 84 lines)
- (docs/plans/2026-10-28-wo-single-approval.md: 185 lines)
- (docs/testing/purchase-wo-single-approval-fe-uit.md: 106 lines)
- (package.json: 35 lines)
- (packages/shared/package.json: 19 lines)

Konteks dibaca: `AGENTS.md`; `CLAUDE.md`; `.agents/prompt-review.md`; `.agents/skills/backend-code-review/SKILL.md`; `.agents/skills/backend-testing/SKILL.md`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-dev-flow/references/rules/testing.md`; `docs/product-context.md`; `docs/conventions/testing-policy.md`; record round-3; `.github/workflows/sop-gate.yml`; seluruh `receipt.service.ts` dan `purchase-order.shared.ts`; `preload.ts`; kedua fixture QC; `docs/ai-development-flow.md:151–300`, termasuk §6.4; bagian resolusi relevan `bun.lock`; bagian amend Postman; kelima review-input wajib.

Limitations: Review statis berdasarkan checkout dan diff yang disediakan. Tanpa git, tes, gates, atau perubahan file. Status CI berasal dari pengguna; tidak diverifikasi langsung. `RTK.md` tidak ditemukan.
## Disposition (author)

- r3 F1 (partly) and r4 F3 (low, T06): accepted. Every period in `anchor-group.qc.test.ts` now comes from
  the stored `incoming.received_on` (`periodOf`); no test reads the clock. 6/6 now, at 2026-10-20,
  2027-01-15, and at 2026-11-30T16:59:59Z (23:59:59 WIB, the last second of the month).
- F1 (medium, T05): accepted. The test reads the exports with ts-morph `getExportedDeclarations()`, which
  follows `export *` and named re-exports, without a runtime import. RED: adding
  `export * from "../../internal/purchase-order.shared.js"` → 1 fail; adding `export { legacyWriter }` → 1 fail;
  the service was restored after each (diff empty). GREEN 2/2.
- F2 (medium): accepted. The pins of `@types/bun` in `apps/api` and `packages/shared` were 1.4.4; `main`
  resolved 1.4.3. Now 1.4.3. Every resolved version in `bun.lock` equals `origin/main`; the lockfile diff
  against `main` changes only the seven specifiers. The ledger row is corrected and L064 has the guard.
