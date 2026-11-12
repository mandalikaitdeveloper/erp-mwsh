# PLAN review r2 — po-draft-idempotency

- Reviewed commit: d5821a6cbb57180eb9772451d341268e0c1731c6
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE  
Summary: **[Certain]** F1 dan F2 dari r1 sudah tertutup. Masih ada satu keputusan yang mengizinkan duplikasi logika lock, serta satu verifikasi T1 yang tidak dapat dibuktikan oleh test yang disebut.

Findings:
- id: F3
  severity: medium
  rule: -
  path: docs/plans/2026-11-12-po-draft-idempotency.md:50-55
  evidence: N2 mengizinkan lock lokal di `po.service.ts`, padahal Add To PO sudah mengambil advisory lock untuk request key di `candidates.service.ts:458-477`. AGENTS.md:62-66 meminta pola yang muncul kedua kali dipindah ke tempat bersama.
  fix: Jadikan ekstraksi lock request key ke `purchase/internal/` sebagai bagian wajib T2, lalu arahkan Add To PO dan create manual untuk memakai helper itu.
- id: F4
  severity: low
  rule: -
  path: docs/plans/2026-11-12-po-draft-idempotency.md:26
  evidence: Verifikasi T1 meminta `po.schema.test.ts` membuktikan replace dan cancel tidak mengambil key. File itu hanya menguji `RequestPurchaseOrderSchema`; pemilihan field create, replace, dan cancel ada di schema lokal `po.route.ts:46-81`.
  fix: Hapus klaim tersebut dari verifikasi T1 atau pindahkan pemeriksaannya ke verifikasi T3 yang mencakup route.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, seluruh dokumen modul target, indeks modul, r1, seluruh plan, katalog backend dan frontend, `docs/DESIGN.md` bagian Screen Patterns dan DS-W03, testing policy, model Prisma, kontrak bersama dan test-nya, route/controller/service PO, Add To PO service, helper idempotency, hook dan editor frontend, serta script API dan konfigurasi glob Vitest. BR1–BR11, AC1–AC10, AB1–AB4, SOP decisions, ownership, urutan dependensi, path test, dan codebase findings diperiksa. F1 dan F2 tertutup: gate security dan bukti tercantum di paragraf Gates; T2 memeriksa hash body tanpa key.

Coverage (owasp.md):
- Idempotency: not found pada alur replay/conflict/hash; diuji lewat skenario body sama dengan key sama, body berubah, body sama dengan key baru, dan replay setelah draft diubah. F3 menyangkut pemakaian ulang helper lock.
- Race conditions: not found; T2 menguji dua request paralel dan satu PO, sementara BR7 mensyaratkan lock dan constraint unik.
- N+1: not found; perubahan hanya menambah lookup replay per request, tanpa query per baris atau loop.
- A01 Access control / API1 / API5 / API7: not found; route mempertahankan permission, AC7 menguji replay tanpa izin baca, dan tidak ada URL outbound baru.
- A02 Misconfiguration / API8: n/a; tidak ada perubahan konfigurasi, CORS, header, atau route dokumentasi.
- A03 Supply chain: n/a; tidak ada dependensi baru.
- A04 Cryptography: not found; hash menggunakan helper SHA-256 yang ada, tanpa secret atau token baru.
- A05 Injection: not found; lock direncanakan memakai pola advisory lock Add To PO; tidak ada SQL dinamis atau rendering HTML baru.
- A06 Insecure design / API6: not found; abuse cases mencakup submit ganda, reuse key dengan payload berbeda, scope actor, dan izin baca.
- A07 Authentication / API2: not found; autentikasi tidak berubah, dan T3 mempertahankan pemeriksaan 401.
- A08 Data integrity: not found; key ditulis dalam transaksi PO, replay tidak membuat activity log kedua, dan tidak ada perubahan posted record.
- A09 Logging and alerting: not found; AC2 memeriksa satu activity `CREATE`; cakupan alerting tidak berubah.
- A10 Exceptional conditions: not found; verifikasi mencakup konflik, kegagalan transaksi, 400, dan 403.
- API3 Object properties: not found; validasi memakai schema bersama, tanpa authority baru dari client.
- API4 Resource consumption: not found; batas array yang ada tetap berlaku dan tidak ada pekerjaan besar baru.
- API9 Inventory: not found; T6 memperbarui request Postman dan menjalankan validator koleksi.
- API10 Third-party APIs: n/a; tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan menilai kelengkapan dan kecocokan rencana dengan sumber yang dibaca, bukan hasil implementasi.

## Dispositions

- F3: accepted. N2 and T2 now require the request-key lock helper in `purchase/internal/`, used by Add To PO and the manual create.
- F4: accepted. T1 checks only the base schema; T3 checks that replace and cancel ignore the key and write no key row (`RequestPurchaseOrderSchema` is not strict, `po.schema.ts:169-225`, so a pick strips the field).
