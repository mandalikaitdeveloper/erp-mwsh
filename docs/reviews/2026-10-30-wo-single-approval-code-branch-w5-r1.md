# CODE review whole branch, slice w5-be-tests-b — wo-single-approval

Reviewed commit: 2b5da2cb (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: 13 backend test files, diff `69ababa8..2b5da2cb`

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Slice w5 pada `2b5da2cb` memiliki dua temuan low; tidak ada high/medium terbuka. Seluruh 13 file dibaca penuh, dan hash blob cocok dengan target diff. Approval hanya mencakup slice ini.

Findings:
- id: F1
  severity: low
  rule: T06, T07
  path: apps/api/src/test/purchase/po/po.publish-races.test.ts:109
  evidence: Jika assertion barrier gagal, `Promise.all(settled)` pada baris 112 dilewati. `holder.end()` melepas lock, tetapi writer belum ditunggu sebelum `afterEach(cleanup)` berjalan. Pola sama terdapat pada `apps/api/src/test/suppliers/supplier-category-lock.fixture.ts:60–69`: kegagalan `waitUntil` melewati `await settled`. Writer dapat menulis bersamaan dengan cleanup dan menyebabkan kegagalan lanjutan.
  fix: Simpan error barrier. Lepaskan holder, tunggu seluruh writer selesai, lalu teruskan error barrier. Terapkan pada kedua helper.

- id: F2
  severity: low
  rule: T01, T06
  path: apps/api/src/test/purchase/po/po.decision.routes.test.ts:376
  evidence: Tes hierarchy menetapkan submitter dan approver sama-sama `staff@test.local`, lalu hanya memeriksa HTTP 403. Service menolak melalui SoD sebelum `assertDecisionHierarchy` (`approval.service.ts:281–288`). Tes tetap lolos jika pemeriksaan hierarchy dihapus. Tes hierarchy terpisah pada `po.approval-hierarchy.test.ts:254–267` memeriksa code dengan benar; cakupan global tetap tersedia.
  fix: Gunakan dua akun berbeda dengan Position yang tidak memenuhi hierarchy. Assert code `PURCHASE_APPROVAL_HIERARCHY`.

Coverage:

Seluruh file slice, total 6.155 baris:

- (apps/api/src/test/purchase/po/po.decision.routes.test.ts: 404 lines)
- (apps/api/src/test/purchase/po/po.destination-warehouse.test.ts: 112 lines)
- (apps/api/src/test/purchase/po/po.detail-extras.test.ts: 260 lines)
- (apps/api/src/test/purchase/po/po.flag-off-publish.test.ts: 312 lines)
- (apps/api/src/test/purchase/po/po.publish-races.test.ts: 253 lines)
- (apps/api/src/test/purchase/po/po.routes.test.ts: 1230 lines)
- (apps/api/src/test/purchase/po/po.service.test.ts: 2933 lines)
- (apps/api/src/test/purchase/po/po.supplier-payable.test.ts: 139 lines)
- (apps/api/src/test/purchase/po/po.wo-locks.test.ts: 162 lines)
- (apps/api/src/test/purchase/po/settings/settings.routes.test.ts: 59 lines)
- (apps/api/src/test/purchase/po/term-document/term-document.fixture.ts: 66 lines)
- (apps/api/src/test/suppliers/supplier-category-lock.fixture.ts: 72 lines)
- (apps/api/src/test/suppliers/supplier-category-lock.test.ts: 153 lines)

Konteks dibaca:

- `AGENTS.md`, `CLAUDE.md`, `.agents/prompt-review.md`, `docs/product-context.md`.
- Lima dokumen `docs/modules/purchase/wo-single-approval/`: README, data, flow, api, ui; seluruh plan `2026-10-28-wo-single-approval.md`.
- Katalog backend `rules.md`; seluruh `rules/{architecture,api,data,jobs,owasp,security,testing,typescript-code}.md`.
- Katalog frontend `references/rules.md`; `docs/conventions/testing-policy.md`.
- Checklist `backend-code-review`, `backend-security-review`, `backend-auth`, `frontend-code-review`, `frontend-security-review`, `frontend-auth`.
- Record BE s1–s3 r1 dan r2–r4; FE r4; BE security beserta re-check; FE security bertanggal 2026-10-28.
- Diff tersimpan: seluruh file baru dicocokkan melalui hash dan pembacaan penuh; seluruh hunk file lama diperiksa.
- Konfirmasi temuan: `po-gate.fixture.ts` penuh; `approval.service.ts:258–298`; `po.approval-hierarchy.test.ts:235–275`.

Coverage (owasp.md):

- Idempotency: not found: skenario retry submit/approve memeriksa replay, konflik payload, paralel, scope actor, nomor PO, dan suppression activity log. T18 memiliki tes 400 tanpa key. FS10 browser di luar slice.
- Race conditions: found: F1. Skenario reservasi berubah saat publish menunggu WO, FG delete melawan submit/approve, dan allocation writer menunggu WO diperiksa.
- N+1: not found: skenario detail satu versus tiga WO line membandingkan jumlah query dan memastikan hitungan positif. Audit produksi penuh berada pada slice lain.
- A01 Access control / API1 / API5 / API7: found: F2 pada bukti hierarchy. Tes 401/403 non-system, kategori lain, dan SoD tersedia. Tenant isolation n/a menurut S09; tidak ada URL outbound baru.
- A02 Misconfiguration / API8: not found: subprocess default flag memakai konfigurasi produksi, variabel dihapus, dan `--no-env-file`.
- A03 Supply chain: n/a: slice tidak mengubah dependency.
- A04 Cryptography: not found: token fixture melalui `encryptAccess`; tidak ditemukan credential nyata. Implementasi kriptografi di luar slice.
- A05 Injection: not found: SQL fixture memakai parameter, tagged template, atau konstanta.
- A06 Insecure design / API6: not found: tes publish permission, completeness, dan double submit tersedia. Self-publish AB6 merupakan keputusan diterima.
- A07 Authentication / API2: not found: tes tanpa token dan token non-system diperiksa. Login/refresh tidak berubah.
- A08 Data integrity: not found: assertion status, version, nomor, approval, change rows, reservasi, dan rollback diperiksa.
- A09 Logging and alerting: not found: tes menghitung log effect pertama dan memastikan replay tidak menambah log. Alerting di luar slice.
- A10 Exceptional conditions: found: F1 pada penanganan kegagalan barrier.
- API3 Object properties: not found: response diparse dengan schema canonical; enam field baru, flags, `item_extras`, dan amend changes diperiksa.
- API4 Resource consumption: not found: batas pagination dan loop barrier terbatas diperiksa. Bulk request berada pada slice lain.
- API9 Inventory: not found: path tes cocok dengan `api.md`; Postman merupakan T16 yang masih terbuka.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API eksternal.

Limitations: Review statis; tanpa git, tes, gate, browser, atau perubahan file. Identitas commit mengikuti input; kecocokan isi dibuktikan terhadap hash target diff. `RTK.md` tidak tersedia. File FE security bertanggal 2026-10-29 tidak tersedia; record 2026-10-28 dibaca. Tidak mencakup approval seluruh branch, T16/T17, CI, atau kesiapan merge.
## Dispositions (author, checked against the code at 2b5da2cb; both fixed in `36cecd26`)

Verdict APPROVED, no high or medium finding. Both low findings are accepted and fixed.

- F1 (low, T06, T07) — **accepted, confirmed, fixed.** `raceAgainstHeldTransaction` in `po.publish-races.test.ts` and
  `runBehindSupplierCategoryLock` in `supplier-category-lock.fixture.ts` keep the barrier error, release the holder, await every
  writer, then rethrow. Verified through the suites that call them (125 tests in the six touched files pass).
- F2 (low, T01, T06) — **accepted, confirmed, fixed.** The hierarchy route test in `po.decision.routes.test.ts` creates a second
  account on the same Role as the staff submitter and decides as that account, so the SoD rule does not refuse first; it asserts
  403 with `code: PURCHASE_APPROVAL_HIERARCHY` and deletes the account in `finally`. RED proof: with
  `assertDecisionHierarchy` removed from `approvePurchaseOrder` the test fails; the service file was restored (empty diff).
