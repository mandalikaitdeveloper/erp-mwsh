# CODE review — stock-import-template — whole branch, round 1

Reviewed commit: 4539194f (range `9e049868..4539194f`, 33 files; split into `review-4539194f-be.diff` and `review-4539194f-fe.diff`)
Reviewer: AGY CLI (`agy --mode plan --add-dir /tmp/stock-import-wide`), model `gemini-3.8-flash-high` (user roster)
Builders: `claude:sonnet` workers (be T1–T2, fe T3–T4); orchestrator `claude-code:claude-opus-5-5` (merges, docs T5)
Stage: CODE, Standard tier, plan `docs/plans/2026-11-03-stock-import-template.md`
Spec: `/tmp/stock-import-wide/spec-tpl-r1.md` (`.agents/prompt-review.md` CODE template + leading no-shell rule, L068)

Author verification on 4539194f: apps/api gate exit 0; apps/web gate exit 0 (2088 logic); apps/web test:ui 1306 passed;
check:parity --strict 0 error; check:security PASS (40 files, 2 scopes); full apps/api test 4388 pass, 1 fail —
the fail is `N1: files in src/modules/** use an approved suffix` timing out at 138 s while test:ui ran in parallel;
`bun run --cwd apps/api check:arch` alone → 23 pass, 0 fail.

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: Implementasi fitur unduh template CSV stock opname pada modul FG dan RM memenuhi seluruh spesifikasi plan, catatan N1–N4, serta konvensi backend dan frontend **[Certain]**. Sanitasi formula injection dan round-trip unescape pada preview berfungsi dengan benar tanpa regresi terhadap format upload yang ada **[Certain]**. Tidak ditemukan temuan berbobot high maupun medium **[Certain]**.

Findings:
(None)

Coverage:
- Memeriksa 33 file yang berubah pada rentang commit `9e049868..4539194f`:
  - Rencana kerja: [2026-11-03-stock-import-template.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-03-stock-import-template.md)
  - Bukti review keamanan: [2026-11-03-stock-import-template-be-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-03-stock-import-template-be-security.md) dan [2026-11-03-stock-import-template-fe-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-03-stock-import-template-fe-security.md)
  - Backend FG: [`import.controller.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/inventory/fg/stock/import/import.controller.ts), [`import.route.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/inventory/fg/stock/import/import.route.ts), [`import.service.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts), [`route.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/inventory/fg/stock/import/route.test.ts), [`service.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/inventory/fg/stock/import/service.test.ts), [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/docs/application/inventory/fg/stock/README.md), [frontend-integration.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/docs/application/inventory/fg/stock/frontend-integration.md)
  - Backend RM: [`import.controller.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/inventory/rm/stock/import/import.controller.ts), [`import.route.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/inventory/rm/stock/import/import.route.ts), [`import.service.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts), [`route.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/inventory/rm/stock/import/route.test.ts), [`service.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/inventory/rm/stock/import/service.test.ts), [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/docs/application/inventory/rm/stock/README.md), [frontend-integration.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/docs/application/inventory/rm/stock/frontend-integration.md)
  - Postman & UIT: [erp-flamboyan.postman_collection.json](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/docs/postman/erp-flamboyan.postman_collection.json), [inventory-stock-condition-fe-uit.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/testing/inventory-stock-condition-fe-uit.md)
  - Frontend FG: [`index.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/fg/stock/import/components/index.tsx), [`upload.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/fg/stock/import/components/steps/upload.tsx), [`import.service.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/fg/stock/import/import.service.ts), [`use.import.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/fg/stock/import/use.import.ts), [`components.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/inventory/fg/stock/import/components.test.tsx), [`import.service.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/inventory/fg/stock/import/import.service.test.ts), [`use.import.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/inventory/fg/stock/import/use.import.test.tsx)
  - Frontend RM: [`index.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/rm/stock/import/components/index.tsx), [`upload.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/rm/stock/import/components/steps/upload.tsx), [`import.service.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/rm/stock/import/import.service.ts), [`use.import.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/inventory/rm/stock/import/use.import.ts), [`components.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/inventory/rm/stock/import/components.test.tsx), [`import.service.test.ts`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/inventory/rm/stock/import/import.service.test.ts), [`use.import.test.tsx`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/inventory/rm/stock/import/use.import.test.tsx)
- Verifikasi tiga kelas integritas:
  - **Idempotency**: Skenario unduh berulang adalah operasi baca (GET) idempoten; tombol UI mendisabel klik saat unduhan pending.
  - **Race conditions**: Skenario eksekusi paralel membaca snapshot Postgres melalui dua query `findMany` terisolasi; tidak ada state mutation atau lock contention.
  - **N+1**: Memastikan backend hanya mengeksekusi tepat 2 query batch via `Promise.all` dan frontend hanya memanggil satu request `apiFetchBlob`.
- Aturan SOP & konvensi:
  - Backend: A01, A04, D09, S01, S02, S18, H05, G01, G08, G14, T01, T02.
  - Frontend: FA02, FT01, FT09, FD10, FF04, FU01, FU02, FU04, FU08, FS01, FS02, FQ01, FQ07.
  - Export CSV: BOM UTF-8 (`\uFEFF`), format CRLF (`\r\n`), RFC 4180 quoting, penanganan awalan formula (`^[=+\-@\t\r]`).

### Coverage (owasp.md)
- Idempotency: not found: checked endpoint template download bersifat read-only (GET); button UI mendisabel klik ganda saat pending.
- Race conditions: not found: checked dua query SELECT independen dalam Promise.all tanpa mutasi atau lock dependency.
- N+1: not found: checked query batch Prisma (2 query via Promise.all) di backend dan pemanggilan tunggal apiFetchBlob di frontend.
- A01 Access control / API1 / API5 / API7: not found: checked requirePerm("inventory:fg-stock:write") dan requirePerm("inventory:rm-stock:write") pada route; 401 dan 403 teruji; hanya gudang non-QC aktif dan item aktif yang diekspos; tidak ada URL eksternal (SSRF n/a); isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: not found: checked mounting route /template sebelum route berparameter; respons attachment fixed via csvResponse; tidak ada endpoint debug/doc publik; gap header CSP web dicatat sesuai konvensi.
- A03 Supply chain: n/a: tidak ada penambahan atau perubahan dependensi package.json/bun.lock.
- A04 Cryptography: not found: checked transport auth menggunakan PASETO bearer token yang ada; tidak ada operasi kriptografi baru.
- A05 Injection: not found: checked formula injection escaping (prefix apostrof untuk karakter =,+,-,@,\t,\r) dan round-trip unescape di preview; Prisma object query bebas SQL injection; tidak ada XSS/dangerouslySetInnerHTML di UI.
- A06 Insecure design / API6: not found: checked otorisasi write untuk unduh template; data master derived dari server; rate limiting tertutup middleware global.
- A07 Authentication / API2: not found: checked endpoint dilindungi autentikasi dan terverifikasi dengan test 401.
- A08 Data integrity: not found: checked endpoint read-only tanpa perubahan database; logActivity tidak diperlukan untuk query GET (S02).
- A09 Logging and alerting: not found: checked tidak ada credential/secret yang dicatat; penanganan error mengikuti logger global.
- A10 Exceptional conditions: not found: checked penanganan error HTTP diteruskan ke errorHandler terpusat di backend dan ke errorAtom/FetchError di frontend.
- API3 Object properties: not found: checked baris CSV hanya mengekspos CODE/BARCODE dan kode gudang; tidak ada field sensitif yang bocor.
- API4 Resource consumption: not found: checked query Prisma dibatasi kolom spesifik (slug/code/barcode); ukuran katalog bounded; timeout 60 detik Hono aktif.
- API9 Inventory: not found: checked route baru tercatat di dokumentasi modul README, frontend-integration, dan Postman collection.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga pada fitur template ini.

Limitations:
- Review berjalan secara headless dan read-only tanpa akses shell; verifikasi eksekusi test suite, linter, dan gate compiler mengacu pada hasil verifikasi autor pada commit `4539194f` dan catatan ledger yang disertakan.

## Dispositions

Findings: none. Verdict APPROVED on 4539194f. Code review gate closed (Standard tier, round 1 of cap 5).
