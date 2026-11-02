# CODE review whole branch, slice w4-be-tests-a — wo-single-approval

Reviewed commit: 2b5da2cb (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: 12 backend test files, diff `69ababa8..2b5da2cb`

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Seluruh 12 file slice dibaca penuh; hash cocok dengan target diff `2b5da2cb`. Satu temuan medium dan dua low tersisa pada pembuktian tes. Perbaikan review terdahulu tetap ada.

Findings:
- id: F1
  severity: medium
  rule: T07; README AC14; plan T8
  path: apps/api/src/test/purchase/po/po.charge-choices.test.ts:174
  evidence: Race hanya mengubah `no_additional_charges` dan memasukkan `LANDED_COST`. AC14 mewajibkan kedua konflik. Tidak ditemukan race `vat_exempt` melawan insert `INPUT_VAT`; migration test VAT hanya menjalankan satu transaksi. Regresi serialisasi pada cabang VAT belum memiliki penjaga concurrency.
  fix: Parameterkan race untuk kedua pasangan flag/treatment. Periksa satu commit berhasil, alasan kegagalan lainnya, dan invariant DB setelah keduanya selesai.

- id: F2
  severity: low
  rule: T01; README AC12
  path: apps/api/src/test/purchase/po/po.completeness-gate.test.ts:120
  evidence: `completeDraftForGate(rest.slug)` mengisi `manual_reason` pada setiap WO line tanpa alasan (`po-gate.fixture.ts:30–32`). Jadi skenario 70 dengan reservasi 30 tidak menguji submit tanpa alasan. Submit yang keliru meminta alasan pada kondisi tersebut tetap dapat lolos. Tes detail terpisah mencakup predicate read-only.
  fix: Setelah melengkapi fixture, kosongkan kembali `manual_reason`. Pastikan nilainya null sebelum submit, lalu assert submit berhasil.

- id: F3
  severity: low
  rule: T06; G06
  path: apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts:374
  evidence: Kedua tes writer-first/bulk-first melepas holder hanya setelah seluruh `waitUntil` berhasil. Jika barrier melempar, `holder.release()` dan await writer terlewati. Holder tetap aktif sampai timeout transaksi 30 detik; cleanup dapat bertabrakan dengan writer. Helper menetapkan timeout tersebut pada `supplier-category-lock.fixture.ts:19`.
  fix: Lepaskan holder melalui `finally`. Selalu tunggu semua writer selesai sebelum meneruskan error barrier dan menjalankan cleanup.

Coverage:

File slice, seluruhnya dibaca sampai baris terakhir:

- (apps/api/src/test/arch/purchase-po-contract-boundary.test.ts: 51 lines)
- (apps/api/src/test/inventory/supplier-category-lock.test.ts: 107 lines)
- (apps/api/src/test/migration/wo-single-approval.migration.test.ts: 237 lines)
- (apps/api/src/test/purchase/po/amend/amend.service.test.ts: 570 lines)
- (apps/api/src/test/purchase/po/candidates/candidates.bulk-approve.test.ts: 554 lines)
- (apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts: 232 lines)
- (apps/api/src/test/purchase/po/po-gate.fixture.ts: 89 lines)
- (apps/api/src/test/purchase/po/po.approval-hierarchy.test.ts: 268 lines)
- (apps/api/src/test/purchase/po/po.approval.test.ts: 355 lines)
- (apps/api/src/test/purchase/po/po.charge-choices.test.ts: 525 lines)
- (apps/api/src/test/purchase/po/po.completeness-gate.test.ts: 225 lines)
- (apps/api/src/test/purchase/po/po.correction.test.ts: 472 lines)

Konteks dibaca:

- `AGENTS.md`, `CLAUDE.md`, `.agents/prompt-review.md`, `docs/product-context.md`.
- Kelima dokumen `docs/modules/purchase/wo-single-approval/`: README, data, flow, api, ui.
- Seluruh `docs/plans/2026-10-28-wo-single-approval.md`, termasuk SOP decisions, task verification, dan ledger.
- Katalog backend `references/rules.md` serta seluruh detail: architecture, api, data, jobs, owasp, security, testing, typescript-code.
- Katalog frontend `references/rules.md`; `docs/conventions/testing-policy.md`.
- Keenam checklist lokal: backend/frontend code-review, security-review, dan auth.
- Review BE s1–s3 r1, BE r2–r4 beserta dispositions; FE r4; BE security beserta re-check.
- Seluruh supplied diff, 2.089 baris. Hash blob 12 file cocok dengan indeks target diff.
- Konfirmasi terarah: supplier-category lock fixture, preload, external-IO reference, completeness utility, migration SQL, detail-extras baris 76–122.
- Pencarian terarah pada tes purchase/migration untuk memastikan cakupan VAT race, AC12, idempotensi, serta route tanpa key.

Coverage (owasp.md):

- Idempotency: not found: helper mempertahankan key eksplisit. Tes khusus di luar slice ditemukan untuk replay, konflik, paralel, scope actor, dan 400 tanpa key.
- Race conditions: found: F1 dan F3. Barrier terurut merge/cancel dan create/replace, waiter `ExclusiveLock`, serta invariant amend/pay diperiksa.
- N+1: not found: tes approval/resubmit membandingkan jumlah query untuk 1 dan 30 baris. Loop fixture tidak dianggap query produksi.
- A01 Access control / API1 / API5 / API7: not found: tes kategori asing menyamakan `NOT_FOUND`; token non-system menguji permission. Tenant isolation n/a, S09; outbound URL n/a.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi transport, CORS, atau headers.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: not found: token fixture melalui `encryptAccess`; tidak ditemukan credential nyata. Implementasi kriptografi di luar slice.
- A05 Injection: not found: SQL fixture memakai parameter atau konstanta kode; fragmen barrier tidak berasal dari input pengguna.
- A06 Insecure design / API6: found: celah pembuktian F1–F2. AB1–AB5 diperiksa pada tes terkait; AB6 merupakan risiko diterima.
- A07 Authentication / API2: not found: bulk, amend, create, replace, financials memiliki tes 401/403. Autentikasi produksi tidak diaudit ulang.
- A08 Data integrity: found: F1–F2. Trigger deferred, version, jumlah approval/change row, snapshot uang, dan grant idempoten diperiksa.
- A09 Logging and alerting: not found: bulk memeriksa satu activity entry; amend memeriksa before/after. Truncation bulk sudah diterima; alerting di luar slice.
- A10 Exceptional conditions: found: F3. Error route dan klasifikasi kegagalan single/bulk turut diperiksa.
- API3 Object properties: not found: response bulk diparse dengan schema canonical; flag dan audit diuji. Audit kontrak produksi penuh berada pada slice lain.
- API4 Resource consumption: not found: tes bulk mencakup 101 baris, array kosong, dan ID duplikat. Timeout/pool produksi di luar slice.
- API9 Inventory: not found: path tes sesuai `api.md`. Postman merupakan T16 yang masih terbuka.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga baru dalam slice.

Limitations: Review statis; tanpa git, tes, gate, atau perubahan file. Identitas commit mengikuti supplied diff; kecocokan worktree dibuktikan melalui hash blob. `RTK.md` tidak tersedia. Approval seluruh branch, hasil runtime, CI, dan kesiapan merge tidak termasuk verdict slice ini.
## Dispositions (author, checked against the code at 2b5da2cb; all three fixed in `36cecd26`)

- F1 (medium, T07, AC14) — **accepted, confirmed, fixed.** README AC14 requires the parallel race for both conflicts, but
  `po.charge-choices.test.ts:174` raced only `no_additional_charges` against a `LANDED_COST` insert. The race is now a `test.each`
  over both pairs (`no_additional_charges` against `LANDED_COST`, `vat_exempt` against `INPUT_VAT`). It asserts one commit and one
  failure, that the failure is `purchase_order_charge_choice_check` or `deadlock detected`, and that the stored row holds no
  conflict. Raw SQL skips the service's PO row lock, so the two deferred triggers (each `FOR UPDATE` on the PO row at commit) can
  also deadlock; both outcomes reject exactly one writer and keep the invariant, so both are accepted and nothing else is.
  RED proof on the worktree `_test` database: with both triggers disabled the two races fail 2/2; enabled, 2/2 pass; the trigger
  state was verified `O` (enabled) afterwards.
- F2 (low, T01, AC12) — **accepted, confirmed, fixed.** `po.completeness-gate.test.ts` clears `manual_reason` again after the
  fixture, asserts it is `null`, then asserts submit succeeds. RED proof: with the gate changed to ask a reason at the exact open
  quantity (`!item.orderedQty.equals(...)` removed) the test fails; the gate file was restored (empty diff).
- F3 (low, T06) — **accepted, confirmed, fixed.** The writer-first and bulk-first tests keep the barrier error, release the
  holder, await the writer and the bulk call, and only then rethrow, so no call outlives the test and races the cleanup.
