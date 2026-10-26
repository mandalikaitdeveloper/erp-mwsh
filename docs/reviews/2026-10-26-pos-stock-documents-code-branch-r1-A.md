# CODE review r1 — POS stock documents plan 1, slice A (branch feature/pos-stock-documents)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only` (user roster choice). Builder: Claude Code (claude-opus-5-5). Reviewed commit: `6de35b0f` (base `297ba6b6`). Slice A: 23 files (`/tmp/pos-stock-documents/sliceA.txt`).

Verdict: REVISE
Summary: [Certain] Ditemukan satu cacat medium pada penanganan UUID dan satu pelanggaran aturan pengujian. Dokumen valid dengan movement_id kapital dapat gagal dengan HTTP 500 dan rollback.

Findings:

- id: F1
  severity: medium
  rule: H02, D14, E01, T07
  path: apps/api/src/lib/stock-ledger.ts:322; packages/shared/src/integration/stock-document/stock-document.schema.ts:44
  evidence: 'z.uuid() menerima huruf kapital tanpa normalisasi. Kirim movement_id "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA" dengan qty -1. PostgreSQL mengembalikan UUID lowercase, sehingga `row.idempotency_key === keyOf(entry)` gagal. Ledger melempar Error dan membatalkan dokumen valid. Pengurutan pada ledger:284 juga memakai casing asli. Dua dokumen dengan pasangan UUID sama, tetapi casing berbeda, dapat mengambil unique-index lock dalam urutan berlawanan.'
  fix: Gunakan bentuk UUID kanonis untuk deduplikasi, pengurutan, dan pembandingan hasil database. Tambahkan tes posting UUID kapital dan race dengan UUID mixed case.

- id: F2
  severity: low
  rule: T04
  path: apps/api/src/test/integration/stock-document/stock-document.service.test.ts:250
  evidence: '`prisma.$transaction = rejectOnce` mengganti Prisma dengan mock, yang dilarang T04. Skenario langsung menolak sebelum callback transaksi berjalan. Assertion tidak adanya header kemudian tidak membuktikan perilaku pool atau rollback sebenarnya.'
  fix: Picu timeout menggunakan database nyata dengan pool terbatas dan koneksi tertahan. Periksa 503 serta header Retry-After melalui app.request().

Coverage: Seluruh 23 file dalam sliceA.txt dibuka, termasuk seluruh tes. Bagian Prisma yang berubah dan model stok terkait diperiksa. Diff lengkap, lima dokumen modul, SOP decisions, seluruh plan, N1–N8, requirement map, ledger, dan kedua catatan security dibaca. Implementasi T1–T5 diperiksa terhadap BR1–BR4, BR7–BR16, BR18, serta acceptance dan abuse cases plan 1 yang terkait. Katalog backend, checklist review/security/auth, dan testing policy diterapkan.

### Coverage (owasp.md)

- Idempotency: not found: replay, konflik payload, unique constraint per client, zero lines, dan parallel replay diperiksa.
- Race conditions: found: F1; casing UUID merusak konsistensi urutan lock. Advisory lock, pemeriksaan replay kedua, dan FG lock diperiksa.
- N+1: not found: pembacaan outlet, FG, dan movement dibatch. Penulisan saldo dibatch; movement memakai satu insert. Tidak ada query per baris.
- A01 Access control / API1 / API5 / API7: not found: API-key authentication, requireScope, dan identitas actor diperiksa. Akses semua outlet merupakan keputusan yang diterima. Tenant isolation n/a, S09.
- A02 Misconfiguration / API8: not found: bodyLimit 512 KB diterapkan sebelum parsing; tidak ada perubahan konfigurasi dalam slice.
- A03 Supply chain: n/a: slice tidak mengubah dependency.
- A04 Cryptography: not found: SHA-256 memakai body tervalidasi dengan canonical key order; tidak ada credential baru.
- A05 Injection: not found: SQL produksi memakai tagged template; identifier tabel berasal dari konstanta.
- A06 Insecure design / API6: not found: scope, rate-limit mounting, authority fields, dan abuse cases plan 1 diperiksa.
- A07 Authentication / API2: not found: tes tanpa key, revoked key, user token, suspended client, dan scope tidak cukup tersedia.
- A08 Data integrity: not found: header, movement, dan saldo berada dalam satu transaksi. Constraint serta ketiadaan endpoint edit/delete dokumen diperiksa.
- A09 Logging and alerting: not found: activity log hanya pada applied; replay tidak menambah log. Logger membatasi pembacaan raw body. Alerting di luar slice.
- A10 Exceptional conditions: found: F1 menghasilkan 500 untuk input valid; F2 melemahkan bukti timeout. Mapping konflik dan batas saldo diperiksa.
- API3 Object properties: not found: wire schema dire-export dari shared; unknown fields dibuang; actor, period, dan posting group ditentukan server.
- API4 Resource consumption: not found: batas baris, string, array, body, dan transaction timeout diperiksa. Kekurangan timeout pool global tetap merupakan gap lama.
- API9 Inventory: n/a: generator OpenAPI dan consumer documentation ditangani slice B; catatan security dan ledger-nya dibaca.
- API10 Third-party APIs: n/a: endpoint ini tidak memanggil layanan eksternal.

Limitations: Tes dan gates tidak dijalankan sesuai instruksi. Hasil eksekusi berasal dari ledger dan catatan security penulis. Frontend, reader BR19, dan sku_count berada dalam slice B; bagian tersebut tidak diberi verdict oleh review ini.
## Dispositions

- F1: accepted, fixed in `46bdbb1e`. Confirmed and wider than reported: the T3 order check also broke an uppercase single-entry key of FG and RM adjust (`context.idempotency.key`). The ledger now compares and sorts keys in lowercase (`keyOf` in `insertMovements`); the shared duplicate check and the service pre-check compare `movement_id` in lowercase. Tests failed first, then pass: ledger "per-entry keys in uppercase…" and "a single-entry adjustment key in uppercase posts"; service "uppercase movement ids apply; a reuse in another case gets 422…"; race "[a, B] versus [b, A]…"; shared duplicate in another case.
- F2: rejected with evidence. A real pool timeout cannot be reached on the request path: `config/prisma.ts:6` builds the `pg` Pool without `connectionTimeoutMillis`, so with every connection held the first replay read waits without end and never reaches the transaction start that answers P2028. The test replaces only the transaction-start boundary to check the error mapping, the same pattern as `outlet-stock.routes.test.ts:184-219`. Reported to the user as a T04 tension.

Verification after the fixes (commit `46bdbb1e`): shared gate 926 pass; `bun run --cwd apps/api gate` 0 error; `bun test --serial src/test/inventory src/test/qc src/test/integration src/test/outlet` 1432 pass, 0 fail; web gate 1779 pass; web UI `integration-client` + `outlet` 8 pass; `check:parity --strict` 0 error.
