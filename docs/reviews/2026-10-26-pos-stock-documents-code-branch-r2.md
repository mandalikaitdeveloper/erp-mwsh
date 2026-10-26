# CODE review r2 — POS stock documents plan 1, scope-limited fix round (branch feature/pos-stock-documents)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `ccb9348d` (fix diff `6de35b0f..46bdbb1e`, 17 files, `/tmp/pos-stock-documents/sliceR2.txt`). Later commit `c93a24ab` adds lessons and a ledger row only.

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan high/medium yang masih terbuka atau regresi baru dari diff perbaikan. Empat temuan ditutup; A-F2 tetap terbuka dengan severity low.

Findings:
- id: F1
  severity: low
  rule: T04
  path: apps/api/src/test/integration/stock-document/stock-document.service.test.ts:263
  evidence: '[Certain] Temuan lama A-F2 tetap berlaku: `prisma.$transaction = rejectOnce` mengganti Prisma dengan mock. Callback transaksi tidak berjalan, sehingga assertion header kosong tidak membuktikan rollback. config/prisma.ts:6 memang tidak menetapkan connectionTimeoutMillis. outlet-stock.routes.test.ts juga memakai pola tersebut. Kedua fakta ini benar, tetapi tidak memberikan pengecualian terhadap larangan mock Prisma dalam T04.'
  fix: 'Ganti mock Prisma dengan pengujian mapper error sebagai fungsi murni. Gunakan transaksi database nyata untuk membuktikan timeout atau rollback.'

Round-1 dispositions:
- A-F1 -> closed: UUID dinormalisasi untuk deduplikasi, pengurutan insert, dan pencocokan hasil PostgreSQL. Secara statis, tes uppercase dan duplikasi mixed case gagal tanpa perbaikan terkait.
- A-F2 -> open: bukti konfigurasi pool dan contoh tes benar. Pelanggaran T04 serta keterbatasan pembuktian rollback tetap ada.
- B-F1 -> closed: schema bertanda diterapkan pada GOOD, physical, dan available di respons FG serta outlet. REJECT dan input tetap nonnegatif. Tes shared dan frontend negatif gagal dengan schema sebelumnya.
- B-F2 -> closed: `EndpointHeadingProps` sudah dideklarasikan dan digunakan. Perubahan tipe props tidak memerlukan tes perilaku baru.
- B-F3 -> closed: panduan menjelaskan bahwa hanya baris nonzero mencadangkan movement_id. Pernyataan tersebut sesuai filter pada service.

Coverage: Seluruh diff perbaikan dan bagian terkait dalam semua 17 berkas sliceR2.txt dibuka. Dokumen modul, plan, dan kedua review sebelumnya diperiksa. Dampak postStockEntries ditelusuri pada FG/RM adjust, reject/reverse, QC incoming, issue, dan handover. Pengguna kedua schema saldo diperiksa, termasuk kontrak reject dan stock-condition. Parser respons, kolom saldo, ringkasan bulanan, kartu outlet, serta formatter web diperiksa untuk memastikan nilai negatif tetap ditampilkan. Tidak ditemukan perubahan guard stok, tambahan query per baris, atau regresi pemetaan movement dari diff ini.

Limitations: Tes, gates, git, dan browser tidak dijalankan sesuai instruksi. Kegagalan tes tanpa perbaikan dinilai secara statis; hasil eksekusi berasal dari catatan penulis. Review dibatasi pada disposisi putaran pertama dan dampak diff 6de35b0f..46bdbb1e untuk target ccb9348d.
## Dispositions

- F1 (= r1 A-F2, low, T04): kept open for the user. The test stays: it is the only check that P2028 maps to 503 `INTEGRATION_BUSY` on this endpoint, and the repo has no real way to reach P2028 on the request path (pool without a queue timeout). The same pattern exists in `outlet-stock.routes.test.ts:184-219`. A T04 clarification for fault injection at the transaction-start boundary belongs to a separate `docs/` change with its own review.

## Approval table

| Slice | Round | Reviewed commit | Verdict | Later changes |
|---|---|---|---|---|
| A | 1 | `6de35b0f` | REVISE | fixed in `46bdbb1e` |
| B | 1 | `6de35b0f` | REVISE | fixed in `46bdbb1e` |
| A+B fixes | 2 | `ccb9348d` | APPROVED (one low open) | `c93a24ab`: lessons and ledger only |
