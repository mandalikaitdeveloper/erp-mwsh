# CODE review be r1 — rm-supplier-currency

- Reviewed commit: 9a16f0e9270cc8256c137913c6d53aafe05bfe8a (feature/supplier-material-currency-be; diff 25c9e3d9..9a16f0e9)
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only, new session
- Builder: claude:opus

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: update RM mengunci pemasok sebelum pemeriksaan akses fragrance. Transaksi membatalkan perubahan jika pemeriksaan menolak, tetapi kunci tetap ditahan sampai rollback; pola respons berbeda untuk pemasok tidak dikenal dan pemasok fragrance juga membocorkan keberadaan pemasok.

Findings:
- id: F1
  severity: medium
  rule: S05, A01
  path: apps/api/src/modules/application/inventory/rm/rm.service.ts:203
  evidence: `update` memanggil `resolveSuppliers` sebelum `assertFragranceMaterialWrite`. `resolveSuppliers` mencari slug dan mengambil `FOR KEY SHARE` di `rm-write.shared.ts:35-39, 79-84`; untuk entri inline, ia juga memanggil `getOrCreateSupplier` di `rm-write.shared.ts:63-72`. Jika pemeriksaan akses berikutnya menolak, transaksi me-rollback perubahan pemasok inline, tetapi lookup dan kunci sudah terjadi. Respons 404 untuk slug tak dikenal dan 403 untuk pemasok fragrance dapat membedakan keberadaan pemasok. Ini cacat urutan otorisasi; tidak ada perubahan persisten sebelum penolakan karena transaksi dibatalkan.
  fix: Periksa akses fragrance sebelum lookup, pembuatan inline, atau penguncian pemasok. Pertahankan urutan kunci pemasok → RM setelah pemeriksaan akses.

Coverage: Membaca AGENTS.md, CLAUDE.md, docs/product-context.md, seluruh dokumen modul RM supplier currency, seluruh plan, testing policy, checklist backend code review, backend security review, backend auth, katalog OWASP, aturan security yang relevan, diff dalam bagian maksimal 150 baris, dan file perubahan backend yang dirujuk selama review. Memeriksa kontrak opsional hingga T15 sesuai N6; alur otorisasi, log aktivitas route yang tidak berubah, tes 401/403 yang ada, AB1–AB5, AC1–AC13 melalui peta plan, skenario idempotensi T08, race D12–D14/T07, serta N+1 D09/T09.

- Idempotency: not found: penambahan memakai alur key, scope, hash, dan replay yang sudah ada; tes kandidat menguji penggabungan serta konflik mata uang. Tidak ada efek stok atau uang baru.
- Race conditions: found F1; tes held-lock mencakup race tabel flow, termasuk urutan form dan PO. Saya tidak menjalankan tes.
- N+1: not found: `syncSuppliers` membatch lookup dan upsert; `findMergeDrafts` memakai satu query; pembaca menambah field pada query yang ada.
- A01 Access control / API1 / API5 / API7: found F1; scope fragrance pada update dijalankan setelah resolusi dan lock pemasok. Tidak ada endpoint atau fetch URL baru; isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi, CORS, atau header.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi, token, atau secret.
- A05 Injection: not found: SQL baru memakai tagged template atau `Prisma.sql` dengan parameter terikat; tidak ada pemanggilan unsafe yang terlihat.
- A06 Insecure design / API6: not found: perubahan sinkronisasi harga PO mengikuti BR7; abuse cases tercakup dalam plan dan tes yang diubah.
- A07 Authentication / API2: n/a: jalur autentikasi tidak berubah.
- A08 Data integrity: not found: harga dan mata uang ditulis bersama; import menjaga mata uang link lama; sinkronisasi PO memakai mata uang PO. Race test disediakan, tidak dijalankan.
- A09 Logging and alerting: not found: perubahan route tidak terlihat; pencatatan activity log tetap pada handler yang ada. Tidak ada perubahan alerting.
- A10 Exceptional conditions: found F1: permintaan yang akhirnya ditolak tetap melakukan lookup dan mengambil lock sebelum rollback.
- API3 Object properties: not found: respons menambah mata uang link; mata uang pemasok tetap terpisah. Tidak ada field kredensial baru.
- API4 Resource consumption: found F1: lock sebelum otorisasi memungkinkan permintaan ditolak menahan lock selama transaksi.
- API9 Inventory: n/a: tidak ada route ditambah atau dihapus.
- API10 Third-party APIs: n/a: tidak ada pemanggilan API eksternal baru.
- BR/AC/AB: peta plan mengaitkan aturan dengan task dan tes backend; AC3 memang ditunda ke T15 sesuai N6. FE diperiksa terpisah, sesuai instruksi.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review race, query, dan coverage bersifat inspeksi statis; saya tidak dapat memastikan hasil runtime.
## Dispositions

- F1: accepted. Fix dispatch to the be owner; fixed in 2d5bbc41 (fragrance check before resolveSuppliers in update, second check under the RM lock; route test 403 and held-lock test). create already checked first.
