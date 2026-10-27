# CODE review r2 — purchase follow-ups (whole branch, last round: Standard cap 2)

Reviewed commit: da7633b0 (full diff d607ff69..da7633b0; fix diff 7f7f540f..da7633b0)
Reviewer: codex-cli 0.163.0, model gpt-6.1-sol (Codex default; user choice 2026-10-27), read-only (`codex exec -s read-only`), new session
Author: Claude Code (claude-opus-5-5)
Spec: /tmp/purchase-followups/code-r2-spec.md
r1 findings F1–F3: closed (reviewer confirms).

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] R1 F1–F3 tertutup pada `da7633b0`. Satu coverage replay yang masih relevan ikut terhapus; dokumentasi writer juga belum konsisten. Tidak ditemukan bug produksi pada bulk SQL.

Findings:

- id: F4
  severity: medium
  rule: S11, T08, plan N3
  path: apps/api/src/test/purchase/receipt/receipt.routes.test.ts:358
  evidence: Diff menghapus tes “returns persisted po_version on exact retry after later PO mutation”. Tes pengganti membandingkan dua replay tanpa perubahan versi PO di antaranya. Aturan masih berlaku di `receipt.service.ts:180`, melalui `existing.po_version`. Skenario regresi: receipt menyimpan versi 2, PO kemudian versi 3, replay keliru mengembalikan versi 3 → tes tersisa tetap lulus. Tes QC memakai jalur replay berbeda.
  fix: Setelah seed receipt, naikkan versi PO. Replay payload asli; pastikan `po_version` tetap versi receipt, tanpa perubahan receipt, stok, movement, atau activity.

- id: F5
  severity: low
  rule: plan T4
  path: docs/modules/purchase/simplify/README.md:126
  evidence: AB3 masih menyatakan “Removal deferred” dan “implemented (writer kept)”. Baris FU3 dan `flow.md` menyatakan writer sudah dihapus. Pembaca mendapat dua status berbeda untuk kontrol yang sama.
  fix: Perbarui AB3: writer dihapus; SEC-QC-03 melarang definisi dan pemanggilan kembali.

Coverage:

Kedua diff dibaca per 150 baris: full 2.329 baris dan perbaikan r1 205 baris. Seluruh 15 file dibuka; bagian berubah dan konteks terkait diperiksa. Plan T1–T5/N1–N3, Follow-ups/FU2, flow Removed, dispositions r1, serta pemetaan tes dalam commit `4b85bb53` diperiksa.

T1: kalkulator Decimal, pasangan ID/nilai, cast enum/jsonb, SQL NULL versus `Prisma.DbNull`, pengisian `updated_at` dan `addressed_at`, transaksi, serta urutan lock. T3: receipt/item/movement/link, saldo GOOD, missing-only, status/version, reversal, dan tes QC pengganti. Enam endpoint approval/receipt diperiksa melalui route/controller dan coverage 401/403.

### Coverage (owasp.md)

- Idempotency: found: F4. Replay lintas akun, konflik qty/version, permission ulang, unique PO/key, dan reversal paralel diperiksa.
- Race conditions: not found: transaksi, lock PO/item, guarded version, unique reversal, serta tes paralel diperiksa.
- N+1: not found: dua write produksi memakai bulk statement; tes membandingkan 1 versus 30 baris.
- A01 Access control / API1 / API5 / API7: not found: enam route gated; kategori, hierarchy, SoD, dan identitas token diperiksa. Tidak ada URL eksternal baru. Tenant n/a, S09.
- A02 Misconfiguration / API8: n/a: konfigurasi, CORS, headers, dan deployment tidak berubah.
- A03 Supply chain: n/a: dependency dan lockfile tidak berubah.
- A04 Cryptography: n/a: mekanisme token, hash, dan penyimpanan credential tidak berubah.
- A05 Injection: not found: SQL memakai parameter array terikat; identifier dan cast tetap.
- A06 Insecure design / API6: found: F4 pada bukti replay. Guard QC, quantity, hierarchy, dan SoD diperiksa.
- A07 Authentication / API2: not found: middleware identitas, akun ACTIVE berbeda, dan coverage 401/403 diperiksa.
- A08 Data integrity: not found: bulk transactional; nilai dihitung server; reversal menambah correction tanpa mengubah receipt asli.
- A09 Logging and alerting: not found: audit transactional dan replay tanpa activity tambahan diperiksa. Konfigurasi alerting tidak berubah.
- A10 Exceptional conditions: not found: AppError, rollback, stale version, serta konflik reversal diperiksa.
- API3 Object properties: not found: validasi shared, DTO mapping, dan aktor dari token diperiksa; tidak ada field wire baru.
- API4 Resource consumption: not found: bulk menghapus write per baris; batas array receipt tetap 100. Gap timeout database tetap di luar perubahan.
- API9 Inventory: not found: endpoint tetap; writer dihapus dan arch guard diperketat. Ketidaksesuaian dokumentasi dicatat pada F5.
- API10 Third-party APIs: n/a: konsumsi API eksternal tidak berubah.

Limitations: Review statis, terikat `da7633b0`. Tes, gate, dan mutation check tidak dijalankan sesuai instruksi. Hasil author diterima sebagai bukti terlapor; full-suite lama dibedakan dari pemeriksaan incremental setelah r1. Tidak ada file diubah.

## Dispositions

- F4 (medium): **accepted, not fixed yet.** The deleted test "returns persisted po_version on exact retry after later PO mutation" was the only proof that a replay returns the stored `po_version` (`receipt.service.ts:180`, `mapReceiptResponse(existing, existing.po_version)`). The r1 replay test has no PO change between the seed and the replay. Proposed fix: seed the receipt, bump the PO version, replay the original body through the route, assert the stored `po_version` and no new receipt, movement, or activity; mutation check with `mapReceiptResponse(existing, <current PO version>)`.
- F5 (low): **accepted, not fixed yet.** `docs/modules/purchase/simplify/README.md:126` AB3 still says "Removal deferred" and "implemented (writer kept)". Proposed fix: writer deleted (FU3); SEC-QC-03 blocks a definition, a call, and the export.

Cap reached with F4 (medium) open: stopped for the user decision (`review-loop.md` step 7).
