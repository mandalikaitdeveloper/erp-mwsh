# CODE review r1 — stock-month SOP debt (PR #299, PR #306, commit b1870273, branch bugfix/stock-month-sop-debt)

Reviewed commit: df1fa637 (base 4e59151b, 30 files to open, one slice)
Reviewer: Codex CLI 0.167.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only` (user choice, 2026-11-12)
Author: Claude Code

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Impor dengan QTY 0 melewati transaksi ketika saldo terbawa juga 0. Akibatnya row bulan target tidak dibuat, dan pembacaan stok bulan itu tidak mencerminkan aturan BR6.

Findings:
- id: F1
  severity: medium
  rule: D14, T07, BR6
  path: apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:58-73,96-100
  evidence: `findNoOpZeroKeys` memasukkan semua baris QTY 0 ke `noOp`, lalu hanya menghapus key jika saldo terakhir bukan 0. `applyRMStockImport` langsung melewati key tersebut sebelum transaksi. Skenario: bulan sebelumnya bersaldo 0, bulan target belum memiliki row, lalu impor QTY 0 → hasil dihitung `unchanged`, tetapi row bulan target tidak dibuat. Ini bertentangan dengan BR6. Pemeriksaan tanpa lock juga dapat melewati perubahan bersamaan: saldo terbaca 0, impor lain menulis 5, lalu impor QTY 0 melewati transaksi sehingga saldo akhir tetap 5. Jalur serupa ada di `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:58-73,97-101`.
  fix: Jangan optimalkan QTY 0 jika bulan target belum memiliki row. Proses lewat transaksi dan lock yang sama, buat row target tanpa movement bila kuantitas sama dengan saldo terbawa, lalu tambahkan tes untuk saldo terbawa 0 dan impor paralel.

Coverage:
- Berkas dan bagian yang ditinjau: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, laporan bug, seluruh diff yang diberikan, berkas target dan caller yang disebut, katalog backend/frontend, checklist review, kebijakan tes, `docs/DESIGN.md`, `docs/modules/inventory/rm-stock/README.md` termasuk SOP decisions, `docs/modules/forecast/anchor-group/{api.md,ui.md}`, `docs/modules/qc/handover-to-fg/README.md` BR9, bukti keamanan, dan baris indeks lessons.
- Idempotency: **not found** untuk replay perubahan nonzero; tes impor kedua membuktikan tidak ada row tambahan. **Found (F1)** untuk QTY 0 yang melewati transaksi dan lock, termasuk skenario impor bersamaan.
- Race conditions: **Found (F1)** pada jalur QTY 0 yang membaca saldo sebelum lock lalu melewati transaksi. Jalur nonzero memakai lock parent dan constraint unik.
- N+1: **not found** pada perubahan; query dalam loop tidak ditambahkan. Helper deteksi QTY 0 memakai query per chunk.
- A01 Access control / API1 / API5 / API7: **n/a** untuk diff ini; tidak ada route, scope, identitas, atau URL eksternal baru.
- A02 Misconfiguration / API8: **n/a**; konfigurasi dan header keamanan tidak berubah.
- A03 Supply chain: **n/a**; tidak ada dependency berubah.
- A04 Cryptography: **n/a**; tidak ada rahasia atau alur kriptografi berubah.
- A05 Injection: **not found**; SQL memakai tagged template, `Prisma.join`, dan teks QTY tidak dipakai sebagai SQL.
- A06 Insecure design / API6: **Found (F1)**; impor QTY 0 tidak menjamin row periodik atau urutan serial.
- A07 Authentication / API2: **n/a**; autentikasi dan rate limit tidak berubah.
- A08 Data integrity: **Found (F1)**; BR6 tidak terpenuhi untuk kuantitas nol.
- A09 Logging and alerting: **not found** dalam perubahan; tidak ada logging baru atau nilai sensitif.
- A10 Exceptional conditions: **not found** dalam perubahan; tidak ada error handling baru yang mengirim detail internal.
- API3 Object properties: **not found**; kontrak response hanya menambah field yield opsional, tanpa field otoritas.
- API4 Resource consumption: **not found**; batas impor yang ada tetap berlaku, dan query zero lookup di-chunk.
- API9 Inventory: **n/a**; tidak ada route atau dokumentasi API publik berubah.
- API10 Third-party APIs: **n/a**; tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. **[Certain]** Kesimpulan berasal dari pembacaan diff, kode, kontrak, dokumentasi, tes yang tersedia, dan bukti keamanan yang disertakan.
## Dispositions

- F1, part 1 (QTY 0 on a carried balance of 0 writes no period row; BR6): accepted as a docs
  and test gap, not as a code change. A month without a row reads 0 in every exact-month reader
  (`stock.service.ts` `list` and `summary`, `loadOperationalRmStock`), so the missing row
  changes no value. The batched shortcut `findNoOpZeroKeys` is deliberate (096b965c,
  2026-10-12: "skip empty and no-op zero rows"). Fix: BR6 now states the exception, AC6a names
  the test, and `bulk.test.ts` (RM and FG) has "QTY 0 on a carried balance of 0 writes no
  period row".
- F1, part 2 (the zero check reads before the lock; a parallel import that writes 5 wins):
  rejected for this change. The check is from 096b965c and is not in this diff. The result
  (5) equals the serial order "zero import first, then the import of 5", so no balance is
  lost or invented; two imports of one row in parallel have no defined order. The stock
  ledger lock order and the nonzero path are unchanged. Left as a note for the user in the
  PR; no lesson (a rejected finding with evidence).

Next: round 2, scope-limited to the fix diff.
