# RM notes — DESIGN review r3

- Reviewed commit: 051560b0
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice), `--mode plan --sandbox`
- Author: Claude Code (claude-opus-5-5)
- Verdict: APPROVED (0 findings)

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Seluruh perbaikan dari ronde 2 (F1 terkait AC8 dan F2 terkait AC3) telah mendarat dengan tepat pada commit 051560b0, menyelaraskan seluruh dokumen modul (`README.md`, `data.md`, `flow.md`, `api.md`, `ui.md`) dengan arsitektur kode aktual monorepo dan katalog aturan proyek. Desain ini solid, konsisten di seluruh lapisan, bebas dari kontradiksi maupun risiko regresi teknis, dan siap dilanjutkan ke tahap perencanaan (`feature-plan`).

Findings:
(None)

Coverage:
- Dokumen desain yang diperiksa:
  - `docs/modules/forecast/rm-notes/README.md`
  - `docs/modules/forecast/rm-notes/data.md`
  - `docs/modules/forecast/rm-notes/flow.md`
  - `docs/modules/forecast/rm-notes/api.md`
  - `docs/modules/forecast/rm-notes/ui.md`
  - Review r1 & disposisi: `docs/reviews/2026-11-11-rm-notes-design-r1.md`
  - Review r2 & disposisi: `docs/reviews/2026-11-11-rm-notes-design-r2.md`
- Kode & referensi monorepo yang diperiksa:
  - `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`
  - `apps/api/prisma/schema.prisma` (lines 920–945, 1120–1135, 1945–1965)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (lines 200–260, 300–340)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (lines 528–567)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts` (lines 79–115)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (lines 505–525)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (lines 210–262)
  - `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1–50)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts` (lines 48–110, 310–340)
  - `packages/shared/src/forecast/rm/rm-planning.schema.ts` (lines 1–60)
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 1–200)
  - `packages/shared/src/forecast/discontinue/discontinue.schema.ts` (lines 110–210)
  - `packages/shared/src/forecast/rm/work-order.schema.ts` (lines 30–75)
  - `packages/shared/src/rbac/permissions.ts` (lines 85–100)
  - `apps/web/src/features/forecast/rm/components/index.tsx` (lines 210–280)
  - `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (lines 220–250)
  - `apps/web/src/features/forecast/rm/components/columns.tsx` (lines 1–100)
  - `apps/web/src/features/forecast/rm/planning-report.ts` (lines 25–50)
  - `apps/web/src/lib/utils/print-report.ts` (lines 1–60)
  - Katalog aturan: `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `docs/conventions/discovery.md`.

### Coverage (owasp.md)
- Idempotency: not found: checked `PUT /api/app/forecast/rm/notes/:rm_slug`; catatan merupakan anotasi/komentar bebas, bukan mutasi stok, perpindahan uang, atau posting dokumen (S11 n/a untuk `idempotency_key`). Mutasi menerapkan version locking optimistik (D12/BR5) dan no-op idempotency save (BR6: teks sama atau pengosongan tanpa catatan mengembalikan 200 tanpa menulis revisi).
- Race conditions: not found: checked conditional update/delete bersyarat atomik `WHERE version = v` dan constraint `@@unique([rm_id, month, year])` dengan penanganan P2002; skenario dua user menyimpan versi yang sama menghasilkan satu 200 dan satu 409 (AB2, AB3, AC4).
- N+1: not found: checked verifikasi AC8 pada `README.md:79` yang selaras dengan arsitektur pembacaan batch `findMany` di dalam `Promise.all` (`rm-forecast.read.shared.ts:528-567`) dan satu pemanggilan reader pada service Discontinue material (`material.service.ts`). Pembacaan daftar 500 RM aman dari loop query (D09).
- A01 Access control / API1 / API5 / API7: not found: checked otorisasi route dengan `requirePerm("forecast:rm:adjust")` pada PUT dan `requirePerm("forecast:rm:read")` pada GET riwayat dan list. Tenant isolation n/a (S09). SSRF n/a (tidak ada outbound HTTP call / URL user). Scope data catatan bersifat global operasional (S05).
- A02 Misconfiguration / API8: not found: checked deklarasi sub-route di `/api/app/forecast/rm/notes`, konfigurasi `bodyLimit` pada route (`api.md:40`), dan penanganan batas payload 413 (`AB5`). Tidak ada endpoint debug yang terbuka.
- A03 Supply chain: not found: checked dependensi; tidak ada penambahan pustaka/paket npm baru.
- A04 Cryptography: n/a: fitur ini tidak mengelola kredensial, token baru, atau operasi kriptografi khusus.
- A05 Injection: not found: checked Prisma parameterized queries (D04), formula injection sanitization dengan prefix `'` pada ekspor CSV (`S18`/`AB6`/`AC9`), dan HTML escaping pada cetak laporan web via `print-report.ts` (`FS03`/`AB6`/`AC9`).
- A06 Insecure design / API6: not found: checked validasi input teks (0–2000 char, month 1–12, year 2000–2100), klarifikasi AC3 pada `README.md:74` (baris RM tetap tampil dengan sel "—"), dan audit walk kasus abuse AB1–AB7 terpetakan lengkap ke rencana pengujian.
- A07 Authentication / API2: not found: checked middleware `authenticate` dan `requireActive` pada sub-router application; penolakan unauthenticated 401 tercakup.
- A08 Data integrity: not found: checked tabel `rm_planning_note_revisions` append-only tanpa endpoint update/delete (`BR4`, `AB7`, `S17`); mutasi catatan dan revisi berada dalam satu transaksi `prisma.$transaction` (`BR4`, `D03`).
- A09 Logging and alerting: not found: checked pencatatan `logActivity("UPDATE")` pada controller PUT; teks user masuk ke metadata winston tanpa perangkaian string, tidak ada secret/kredensial yang dicatat di log.
- A10 Exceptional conditions: not found: checked penanganan error terpusat melalui subclass `AppError` (404 NOT_FOUND, 409 CONFLICT, 413 PAYLOAD_TOO_LARGE, 422 VALIDATION_ERROR) yang dirender via `errorHandler` tanpa kebocoran internal stack trace.
- API3 Object properties: not found: checked skema Zod request strictly typed menolak field client-set (`created_by`, `updated_by`, `rm_id`) dengan 422 (`AB1`, `S10`); field response dimapping eksplisit tanpa membocorkan atribut internal.
- API4 Resource consumption: not found: checked batas panjang teks catatan 2000 karakter (`BR2`), batas body limit route, pembatasan `take` maksimal 100 pada endpoint riwayat (`D10`, `S22`), dan cap ekspor laporan 50.000 baris.
- API9 Inventory: not found: checked pemetaan rute baru di bawah `/api/app/forecast/rm/notes`.
- API10 Third-party APIs: n/a: modul ini tidak mengonsumsi API pihak ketiga eksternal.

Limitations:
- Review dijalankan tanpa eksekusi shell command (mengikuti NO-SHELL RULE secara ketat).
- Penilaian dilakukan berbasis inspeksi statis berkas rancangan dan kode sumber tanpa menjalankan server lokal atau mengeksekusi suite `bun test`.
