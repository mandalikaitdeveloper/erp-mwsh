# CODE review r1 — purchase follow-ups (whole branch)

Reviewed commit: 7f7f540f (diff d607ff69..7f7f540f)
Reviewer: codex-cli 0.163.0, model gpt-6.1-sol (Codex default; user choice 2026-10-27), read-only (`codex exec -s read-only`)
Author: Claude Code (claude-opus-5-5)
Spec: /tmp/purchase-followups/code-r1-spec.md

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Dua celah coverage idempotency masih terbuka pada `7f7f540f`. Bukti security juga belum memenuhi format OWASP wajib.

Findings:

- id: F1
  severity: medium
  rule: T08, plan T2
  path: apps/api/src/test/purchase/receipt/receipt.routes.test.ts:257
  evidence: Token pertama dan token “otherActor” sama-sama memakai `sub: TEST_STAFF_ID`; hanya email berbeda. Middleware menetapkan `actor.id = claims.sub`. Skenario regresi: replay dibatasi berdasarkan `actor.id` → tes tetap lulus, tetapi dua akun berbeda gagal replay. Keputusan FU2 belum terbukti lintas akun.
  fix: Gunakan dua akun ACTIVE dengan ID berbeda dan token non-system. Pertahankan assertion replay, 403, 409, created_by asli, serta tanpa efek tambahan.

- id: F2
  severity: medium
  rule: T01, T08, T11, plan N3
  path: apps/api/src/test/purchase/receipt/receipt.service.test.ts:59
  evidence: Diff menghapus tes receipt “changed canonical payload” dan “changed expected_version”. Jalur `createReceiptWithReplayInfo` tetap menegakkan konflik tersebut melalui `hashReceiptRequest`. Coverage tersisa hanya menguji receipt identik; tes konflik reversal memakai `hashReversalRequest`, sedangkan QC memakai mekanisme hash/replay berbeda. Skenario: konflik receipt lama salah menjadi `QC_RECEIPT_REQUIRED` → seluruh tes receipt tersisa tetap bisa lulus.
  fix: Seed receipt lama dengan hash kanonis. Uji perubahan qty dan expected_version melalui endpoint receipt. Pastikan 409 `PURCHASE_RECEIPT_IDEMPOTENCY_CONFLICT`, tanpa perubahan data atau activity log.

- id: F3
  severity: low
  rule: -
  path: docs/reviews/2026-10-27-purchase-followups-be-security.md:26
  evidence: Bagian Coverage hanya berisi tujuh kelompok ringkas. `owasp.md` mewajibkan setiap baris report block terisi. A02, A03 supply chain, A04, A07, A09, A10, API3, API4, dan API10 tidak dilaporkan eksplisit. Injection juga dilabeli A03; pemetaan 2025 menetapkannya A05.
  fix: Salin report block lengkap. Isi setiap baris dengan found, not found beserta pemeriksaan, atau n/a beserta alasan.

Coverage:

Seluruh diff 2.194 baris dan 14 file berubah dibaca, termasuk semua tes. Diperiksa: plan T1–T5/N1–N3, Follow-ups/FU2, flow Removed, commit message `4b85bb53`, serta pemetaan tes QC dan stock ledger.

T1: formula Decimal, pasangan ID/nilai, cast enum/jsonb, SQL NULL versus `Prisma.DbNull`, pengisian timestamp, transaksi, dan urutan lock. T3: receipt/item/movement/link, GOOD balance, missing-only, status/version, reversal, dan penghapusan writer. Enam endpoint approval/receipt diperiksa melalui route/controller, termasuk permission dan coverage 401/403.

### Coverage (owasp.md)

- Idempotency: found: F1–F2; scope PO/key disetujui FU2, tetapi coverage lintas akun dan konflik receipt belum lengkap.
- Race conditions: not found: lock PO/item, transaksi bulk, unique reversal/key, guarded version, dan tes reversal paralel diperiksa.
- N+1: not found: kedua write produksi memakai satu bulk statement; tes membandingkan 1 versus 30 baris.
- A01 Access control / API1 / API5 / API7: not found: enam route gated, kategori dicek service, hierarchy/SoD dipertahankan. Tenant n/a, S09.
- A02 Misconfiguration / API8: n/a: konfigurasi deployment, CORS, dan headers tidak berubah.
- A03 Supply chain: n/a: dependency dan lockfile tidak berubah.
- A04 Cryptography: n/a: mekanisme kriptografi dan penyimpanan credential tidak berubah.
- A05 Injection: not found: array SQL terikat parameter; cast dan identifier tetap.
- A06 Insecure design / API6: found: F1–F2; bukti abuse-case replay belum lengkap.
- A07 Authentication / API2: not found: token menjadi identitas melalui middleware; coverage 401/403 diperiksa.
- A08 Data integrity: not found: bulk tetap transactional; reversal menambah correction, tidak mengubah receipt asli.
- A09 Logging and alerting: not found: audit reversal transactional dan replay tanpa audit tambahan diperiksa; konfigurasi alerting tidak berubah.
- A10 Exceptional conditions: not found: AppError, rollback, stale version, dan konflik reversal diperiksa.
- API3 Object properties: not found: validasi shared, DTO mapping, aktor dari token, snapshot dihitung server.
- API4 Resource consumption: not found: bulk mengganti write per baris; batas receipt 100 item tetap.
- API9 Inventory: not found: writer legacy dihapus; arch guard melarang definisi/panggilan kembali; endpoint tetap.
- API10 Third-party APIs: n/a: tidak ada perubahan konsumsi API eksternal.

Limitations: Review statis; tes, gate, dan mutation check tidak dijalankan sesuai instruksi. Hasil verifikasi berasal dari author. `RTK.md` tidak ditemukan. Tidak ada file diubah.



## Dispositions

- F1 (medium): **accepted.** Both tokens used `sub: TEST_STAFF_ID`, and `requireActive` (`apps/api/src/middleware/active.ts:10-13`) reads the account by `sub`. Fix: the test creates a second ACTIVE staff account and signs its tokens with that id; it asserts the ids differ. Mutation check: a replay limited to the first actor fails the test (`MUT` instead of 409), reverted.
- F2 (medium): **accepted.** `createReceiptWithReplayInfo` still enforces the hash conflict, and no remaining test covered it. Fix: new route test "a receipt key reused with a changed quantity or version returns 409 and changes nothing" seeds a pre-cutover receipt with the canonical hash. Mutation check: a replay that skips the hash check returns 400 `QC_RECEIPT_REQUIRED`, and the test fails; reverted.
- F3 (low): **accepted.** The evidence file now has the full `owasp.md` report block with every line filled, and injection under A05.
