# CODE review r3 — track be — forecast anchor groups

- Reviewed commit: `8c7a51494de373ee7944502d8677053f46a6dc29`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: claude:sonnet

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pada SHA `8c7a51494de373ee7944502d8677053f46a6dc29`, C4 masih memiliki celah ketika override menutupi kebutuhan sumber. Guard agregat juga mengubah perilaku RM luar grup. C14, C15, dan C16 teratasi melalui pemeriksaan statis.

Findings:

- id: C4
  severity: medium
  rule: BR12, AB6, S12, D07
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:200
  evidence: Guard memeriksa `monthly` setelah override, bukan `own.monthly` yang tetap dikirim sebagai `source_need`. Forecast FG `1e10`, multiplier resep `1e6`, yield `1e6`, stok/safety 0, serta override anggota 0 menghasilkan sumber `1e16`. Guard memeriksa 0; uncovered need dan sheets juga 0. `memberEntry` mempertahankan sumber `1e16`; list/detail mengonversinya melalui `toNumber()` dan mengembalikannya dengan 200. `calculatePlanning` hanya memeriksa nilai efektif 0. BR12 mengharuskan penolakan angka sumber di atas batas.
  fix: Guard kebutuhan sumber anggota sebelum menerapkan override, lalu guard nilai efektif dan agregat. Tambahkan regresi list/detail dengan sumber overflow dan override 0; wajib 400 tanpa respons parsial.

- id: C17
  severity: medium
  rule: AC8, H06, scope non-goals
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.utils.ts:38
  evidence: `calculatePlanning` dipakai seluruh RM reguler, termasuk RM_ENGINE di luar grup. Dua `RMForecast.final_forecast` tersimpan masing-masing `5e15` masih muat dalam `Decimal(18,2)`. Dengan horizon 2 dan stok/safety/PO 0, sebelumnya hasil agregat `1e16` dikembalikan; sekarang fungsi melempar 400. Tidak perlu grup anchor untuk memicu perubahan ini. List, detail, dan report luar grup ikut berubah, bertentangan dengan batas scope yang mempertahankan jalur lama.
  fix: Terapkan guard BR12 khusus konteks RM grup valid. Pertahankan perilaku kalkulasi luar grup. Tambahkan regresi RM_ENGINE tanpa grup untuk membuktikan perilaku sebelum/sesudah tetap sama.

Coverage:

- Seluruh **29 file** full-track diff dibaca, termasuk tes:
  - `apps/api/package.json`, migration permission, `scripts/backfill-paired-rm.ts`.
  - Enam file `anchor-group`: calc utils, controller, read shared, route, schema, service.
  - Tujuh file internal: `rm-forecast.db.shared.ts`, `rm-forecast.read.shared.ts`, `rm-open-po.shared.ts`, `rm-planning.read.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.source.shared.ts`, `rm-planning.utils.ts`.
  - `rm-forecast.route.ts`.
  - Lima tes `anchor-group`; `rm-planning.anchor.test.ts`; `rm-planning.utils.test.ts`; migration permission test; backfill test; `setup.reset.test.ts`; `setup.ts`.
  - Security evidence BE.
- Dibaca: AGENTS.md, CLAUDE.md, product context, seluruh module docs, plan T5–T12/N1–N4/map BR, seluruh fix diff, serta laporan/disposition ronde 1–2.
- Diperiksa: BR1–BR13 termasuk BR5b/BR6a, AC dan AB; kedua mode; coverage stock/PO; penghapusan anchor recipe anggota; tambahan non-member; override satu arah; TESTER eligibility; scope/search/sort/pagination/report; snapshot; locking; SQL; layering; permission; activity log.
- C14: entry nol beserta metadata tersedia untuk anggota DISCONTINUE; regresi mencakup list tanpa filter, detail, dan sort.
- C15: spy fungsi produksi dihapus; tes memakai koneksi PostgreSQL kedua dan lock tabel.
- C16: batas 100 ms diganti hitungan pembacaan field.
- Backfill: dry-run default, pelaporan ambiguous/unmatched, lock, dan guarded update diperiksa.
- Kedua migration diperiksa: CHECK bounds/role/yield, unique RM, partial unique anchor, FK Cascade/Restrict, serta grant idempotent pada `roles.permissions`.

OWASP report block:

- Idempotency: n/a — CRUD konfigurasi; tidak memposting stok, uang, atau dokumen.
- Race conditions: not found — transaksi, lock grup/RM, advisory cap, unique constraints, guarded backfill, dan tes paralel diperiksa.
- N+1: not found — query dibatch; loop database memakai chunk 1.000 baris. T09 statement-count helper belum tersedia.
- A01 Access control / API1 / API5 / API7: not found — tujuh endpoint anchor memiliki permission eksplisit dan tes 401/403. Tenant isolation n/a, S09; konfigurasi global.
- A02 Misconfiguration / API8: not found — tidak memperluas CORS, header, atau public surface.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — credential/crypto tidak berubah.
- A05 Injection: not found — SQL terparameterisasi, sort tetap, `Prisma.raw` konstanta.
- A06 Insecure design / API6: found — C4 dan C17.
- A07 Authentication / API2: not found — autentikasi aplikasi tetap; token negatif memakai `is_system=false`.
- A08 Data integrity: not found baru — mutasi konfigurasi memiliki activity log; override/Work Order tidak ditulis oleh projection.
- A09 Logging and alerting: not found baru — activity log diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: found — C4 melewati penolakan; C17 memperluas penolakan ke luar scope.
- API3 Object properties: not found — body strict, actor dari token, DTO tanpa credential.
- API4 Resource consumption: not found baru — cap grup/member/take dan batching diperiksa; risiko availability M2 serta L3 mengikuti disposition.
- API9 Inventory: n/a untuk public/integration surface baru. Finalisasi docs/Postman masih T16; lookup belum tercantum di `api.md`.
- API10 Third-party APIs: n/a — tidak menambah outbound call.

Limitations: Tidak menjalankan tes, gate, migration, atau benchmark. Hasil typecheck/conventions dan 342 tes berasal dari orchestrator. Skenario temuan ditelusuri statis. Semua file berubah berhasil dibaca; `RTK.md` tidak ditemukan. Memori hanya dipakai sebagai pedoman review; temuan berasal dari kode saat ini.


## Dispositions

C4, C17 accepted; be fix dispatch.

## Fix result (be, head 6fe108a1c999927b946e4fdccf6ef04d5eb5fbdb)

C4 `e8772723`; C17 `6fe108a1`. Orchestrator check: apps/api typecheck 0 error; check:conventions 0; worker forecast/rm suite 345 pass.
