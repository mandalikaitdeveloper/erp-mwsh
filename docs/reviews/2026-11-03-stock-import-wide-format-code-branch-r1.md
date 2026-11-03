# CODE review — stock-import-wide-format — round 1

Reviewed commit: a31ad0d5 (diff `main..a31ad0d5`, 17 files: fix c0573ae8 + docs a31ad0d5)
Reviewer: AGY CLI (`agy --mode plan --add-dir /tmp/stock-import-wide`), model `gemini-3.8-flash-high` (user choice; no "max" variant exists)
Builder: Claude Code (claude-opus-5-5)
Stage: CODE, Bug tier, `Plan: -`
Spec: `/tmp/stock-import-wide/spec-r1c.md` (`.agents/prompt-review.md` CODE template + bug report + a leading no-shell tool rule, L068)

Earlier attempts (no review produced, not counted as rounds):
- `gemini-4-argon-high`: 429 RESOURCE_EXHAUSTED, quota reset in about 58 h.
- `gemini-3.8-flash-high` without the tool rule: headless run auto-denied a shell command, no output (L068).

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: **[Certain]** Perubahan commit `a31ad0d5` secara akurat mengembalikan format template stock opname berbasis kolom lokasi (wide format) untuk RM dan FG, serta mengunci nilai kondisi menjadi `GOOD` secara otoritatif di sisi server. Pengujian unit, integrasi route/service, dan worker memverifikasi bahwa format lama ditolak, header lokasi divalidasi ketat, dan saldo `HOLD`/`REJECT` tidak berubah.

Findings: none

Coverage:
- Berkas yang diperiksa secara penuh:
  - `apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts`
  - `apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts`
  - `apps/api/src/test/inventory/fg/stock/import/route.test.ts`
  - `apps/api/src/test/inventory/fg/stock/import/service.test.ts`
  - `apps/api/src/test/inventory/fg/stock/import/worker.test.ts`
  - `apps/api/src/test/inventory/rm/stock/import/route.test.ts`
  - `apps/api/src/test/inventory/rm/stock/import/service.test.ts`
  - `apps/api/src/test/inventory/rm/stock/import/worker.test.ts`
  - `apps/web/src/features/inventory/fg/stock/import/components/steps/upload.tsx`
  - `apps/web/src/features/inventory/rm/stock/import/components/steps/upload.tsx`
  - `apps/api/docs/application/inventory/fg/stock/README.md`
  - `apps/api/docs/application/inventory/fg/stock/frontend-integration.md`
  - `apps/api/docs/application/inventory/rm/stock/README.md`
  - `apps/api/docs/application/inventory/rm/stock/frontend-integration.md`
  - `docs/lessons/L067-local-gate-typecheck-heap.md`
  - `docs/lessons/README.md`
  - `docs/reviews/2026-11-03-stock-import-wide-format-security.md`
  - Berkas terkait yang tidak berubah: `rm-stock-import.worker.ts`, `fg-stock-import.worker.ts`, `bulk.upsert.ts` (RM & FG), `import.schema.ts` (`@erp/shared`), dan `preview.tsx` (web).
- Persyaratan dan aturan bisnis:
  - Verifikasi resolusi header kolom gudang/outlet: pemeriksaan slug/code, case-insensitivity, deteksi ambiguitas, dan penolakan kolom duplikat atau header tidak dikenal dengan status 400.
  - Validasi bahwa format long/condition (`BARCODE,LOCATION,CONDITION,QTY` dsb.) ditolak dengan status 400.
  - Penetapan kondisi `GOOD` secara server-side dan pembuktian melalui test worker bahwa saldo `HOLD` dan `REJECT` tidak tersentuh.
  - Perilaku sel kosong dilewati, sedangkan eksplisit `0` mengubah saldo menjadi 0.
  - Penolakan sel untuk gudang dengan `stock_role: "QC_INCOMING"`.
  - Verifikasi tiga kelas integritas:
    - Idempotensi (S11, T08, FS10): `execute` dilindungi Redis `SET NX` lock per `import_id`, `upsert` pada balance period bersifat idempoten.
    - Race conditions (D12–D14, T07): pengujian race kondisi perubahan `stock_role` gudang menjadi `QC_INCOMING` saat impor berjalan tertahan oleh lock transaksi.
    - N+1 (D09, T09, FD06, FQ07): verifikasi bahwa `preview` melakukan query batch tunggal untuk warehouse, outlet, dan master item tanpa query dalam loop.

### Coverage (owasp.md)
- Idempotency: not found: checked preview cache save and execute Redis SET NX lock; bulk upsert is idempotent on target month balance
- Race conditions: not found: checked warehouse stock_role concurrency locks (`lockStockWarehouse`) and execute lock
- N+1: not found: checked preview batched reads (1 warehouse/outlet read, 1 master item read) and worker prefetching
- A01 Access control / API1 / API5 / API7: not found: checked requirePerm on preview/execute routes (`inventory:rm-stock:write`, `inventory:fg-stock:write`), cache scoped to owner email; tenant isolation n/a (S09); no user-supplied URL (SSRF n/a)
- A02 Misconfiguration / API8: not found: checked MAX_ROWS 5000 bound, CSV allowlist and 10MB payload size limit
- A03 Supply chain: n/a: tidak ada dependensi eksternal yang diubah
- A04 Cryptography: not found: checked importId UUID v4 dan token autentikasi PASETO
- A05 Injection: not found: checked header CSV hanya dicocokkan ke whitelist database (Set/Map) dan tidak diinterpolasi ke SQL mentah; teks UI dievaluasi statis
- A06 Insecure design / API6: not found: checked server memaksakan condition=GOOD sehingga client tidak bisa memanipulasi saldo HOLD/REJECT lewat template opname
- A07 Authentication / API2: not found: checked autentikasi Bearer token PASETO dan 401 guard
- A08 Data integrity: not found: checked SEC-BE-07 di worker yang mem-parse ulang row cache sebelum masuk ke bulk upsert; stockMovement dicatat untuk setiap mutasi
- A09 Logging and alerting: not found: checked tidak ada logging data sensitif atau kredensial
- A10 Exceptional conditions: not found: checked AppError (BadRequestError, PayloadTooLargeError) dilempar konsisten dengan error handler terstandarisasi
- API3 Object properties: not found: checked DTO preview dan execute tetap strict dan condition di-set di server
- API4 Resource consumption: not found: checked dataRows dibatasi MAX_ROWS 5000 sebelum parsing sel kolom
- API9 Inventory: not found: checked endpoint routing tetap terdaftar di app router
- API10 Third-party APIs: n/a: import stock tidak memanggil API eksternal pihak ketiga

Limitations: Verifikasi dilakukan murni berbasis pembacaan kode, analisis statis, dan bukti eksekusi test/gate dari author karena lingkungan eksekusi reviewer berstatus headless tanpa izin eksekusi shell/command tool.

## Dispositions

Findings: none, so no disposition is needed. Verdict APPROVED on a31ad0d5. Gate closed.
