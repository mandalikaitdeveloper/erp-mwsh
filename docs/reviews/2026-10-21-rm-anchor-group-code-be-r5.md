# CODE review r5 — track be — forecast anchor groups

- Reviewed commit: `13893eca17c58a362af0573a8557eb88318aeab6`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: claude:sonnet

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] C4 teratasi pada SHA `13893eca17c58a362af0573a8557eb88318aeab6`: safety sumber, outlet, dan gabungan diperiksa khusus RM grup valid sebelum serialisasi. C17 tetap terjaga. Tidak ditemukan high/medium baru pada fix diff ronde 5.

Findings:
- Tidak ada temuan terbuka dalam scope ronde 5.

Coverage:

- Seluruh 29 file full-track dibaca, termasuk tes:
  - `apps/api/package.json`, migration permission, backfill.
  - Enam file `anchor-group`: schema, service, controller, route, read shared, calc utils.
  - Tujuh internal forecast/planning: db, forecast read, open PO, planning read, scope, source, utils.
  - `rm-forecast.route.ts`.
  - Lima tes anchor-group; planning anchor/utils; migration permission; backfill; setup/reset.
  - Security evidence BE.
- Dibaca: AGENTS.md, CLAUDE.md, product context, module docs, plan T5–T12/N1–N4/map BR, fix diff, laporan/disposition ronde 1–4.
- Diperiksa: BR1–BR13 termasuk BR5b/BR6a, AC/AB, kedua mode, urutan coverage stok/PO, satuan, double counting, override satu arah, TESTER eligibility, snapshot, layering, permission, activity log, SQL, dan batching.
- Kedua migration diperiksa: CHECK role/yield/bounds, unique RM, partial unique anchor, Cascade/Restrict, grant bersyarat dan idempotent pada `roles.permissions`.
- C4: `rm-planning.read.shared.ts:113–118` menolak `5e15 + 5e15`, meskipun stok membuat rekomendasi 0. List/detail meneruskan metadata grup valid ke guard tersebut.
- C17: tanpa `ctx.anchor`, guard baru dilewati dan `calculatePlanning` tetap memakai perilaku lama.

OWASP report block:

- Idempotency: n/a — CRUD konfigurasi; tanpa posting stok, uang, atau dokumen.
- Race conditions: not found — transaksi, lock grup/RM, advisory cap, constraints, guarded backfill, tes paralel diperiksa.
- N+1: not found — query batch; loop database memakai chunk. Helper statement-count T09 belum tersedia.
- A01 Access control / API1 / API5 / API7: not found — tujuh endpoint anchor memiliki permission eksplisit dan tes 401/403. Tenant n/a, S09; tanpa outbound URL.
- A02 Misconfiguration / API8: not found baru — tanpa perubahan CORS, header, atau public surface.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — credential/crypto tidak berubah.
- A05 Injection: not found — tagged SQL, parameter terikat, sort tetap, `Prisma.raw` konstanta.
- A06 Insecure design / API6: not found baru — C4 tertutup; abuse cases diperiksa.
- A07 Authentication / API2: not found baru — autentikasi aplikasi tetap; token negatif memakai `is_system=false`.
- A08 Data integrity: not found baru — activity log mutasi tersedia; projection tidak menulis override/Work Order.
- A09 Logging and alerting: not found baru — activity log diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: not found baru — overflow safety grup melempar `BadRequestError`.
- API3 Object properties: not found — body strict, actor dari token, DTO tanpa credential.
- API4 Resource consumption: not found baru — cap grup/member/take dan batching diperiksa; risiko M2/L3 mengikuti disposition.
- API9 Inventory: tanpa public/integration surface baru; finalisasi docs/Postman dan dokumentasi lookup masih T16.
- API10 Third-party APIs: n/a — tanpa outbound API baru.

Limitations: Review statis; tidak menjalankan tes, gate, migration, atau benchmark. Typecheck/conventions hijau dan 345 tes pass merupakan evidence orchestrator. Regresi safety baru menguji `applyRmPlanning` langsung; skenario gabungan belum diuji melalui list/detail kedua mode. Seluruh file berubah berhasil dibaca. `RTK.md` tidak tersedia. Approval ini untuk CODE pada SHA tersebut; verifikasi penuh dan T16 belum dinyatakan selesai.