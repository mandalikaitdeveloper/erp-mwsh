# PLAN review r3 — rm-supplier-currency

- Reviewed commit: ed3a3389fb33074a3116be1b99ea172dc24cd8d2
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only
- Author: claude-opus-5-5 (orchestrator)

Verdict: REVISE  
Summary: [Certain] Perbaikan r1 dan r2 menutup temuan yang tercatat. Rencana masih melewatkan pembaruan fixture Prisma yang memakai model baru dan menetapkan contract lock sebelum typecheck backend serta frontend lulus.

Findings:
- id: F1
  severity: medium
  rule: D06, H07, L007
  path: docs/plans/2026-11-11-rm-supplier-currency.md:25, 83-84
  evidence: T1 menambah field wajib pada `SupplierMaterial`, tetapi cakupan rencana tidak mencakup `apps/api/prisma/seed.ts:234` atau fixture seperti `apps/api/src/test/reports/forecast-reports.service.test.ts:120`. Pemanggilan `supplierMaterial.upsert/create` tersebut tidak mengirim `currency`, sehingga tipe Prisma baru membuat typecheck gagal. Kepemilikan BE juga tidak mencakup `src/test/reports/`.
  fix: Tambahkan `seed.ts` dan semua fixture yang membuat `SupplierMaterial` ke kepemilikan task yang sesuai. Verifikasi dengan typecheck API dan tes terdampak.

- id: F2
  severity: medium
  rule: docs/ai-development-flow.md §6.2; feature-plan contract-first
  path: docs/plans/2026-11-11-rm-supplier-currency.md:25, 40-42
  evidence: Verifikasi T1 tidak menjalankan typecheck API dan web. Catatan rencana menyatakan typecheck keduanya gagal setelah T1, lalu menugaskan perbaikannya ke T2, T11, dan T12, sementara task frontend bergantung hanya pada T1. §6.2 mensyaratkan typecheck API dan web lulus pada contract lock sebelum frontend mulai.
  fix: Susun ulang batas contract lock dan dependensi agar kedua typecheck lulus sebelum task frontend dimulai, lalu cantumkan perintah dan kriteria lulusnya dalam verifikasi lock.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`, §6–7 `docs/ai-development-flow.md`, aturan `feature-plan`, katalog aturan backend dan frontend, testing policy, lima dokumen modul, seluruh rencana, serta disposisi r1 dan r2. Saya meninjau pemetaan BR1–BR11, AC1–AC13, AB1–AB5, urutan task, kepemilikan, kontrak API, penulis dan pembaca harga, serta integritas dan OWASP. OWASP: Idempotency not found—tidak ada endpoint idempoten baru; race found—T10 mencakup tabel race; N+1 found—T2 menyebut query count dan T3/T8/T9 mencakup reader; A01/API1/API5/API7 not found—tidak ada rute atau scope baru; A02/API8 n/a—tidak ada perubahan konfigurasi; A03 n/a—tidak ada dependency; A04/A07/API2 n/a—tidak ada perubahan autentikasi atau kriptografi; A05 found—SQL dan migrasi tercakup; A06/API6 found—abuse cases dipetakan, dengan kekurangan F1; A08 found—migrasi, pasangan harga-mata uang, dan race tercakup; A09 found—activity log PO dipertahankan, alerting tidak berubah; A10 found—validasi dan jalur error tercakup; API3 found—schema shared dan DTO tercakup; API4 n/a—tidak ada endpoint atau batas resource baru; API9 found—Postman diperbarui; API10 n/a—tidak ada API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak tersedia; penelusuran jalur dilakukan dengan pencarian kode read-only.
## Dispositions

- F1: accepted. About 45 API files plus `prisma/seed.ts` create `SupplierMaterial` without `currency`. Fix: Prisma `currency SupplierCurrency @default(dbgenerated())` (plan N6). Probe 2026-11-11 on a schema copy: `prisma validate` passes; `prisma migrate diff` emits only `ADD COLUMN "currency" "SupplierCurrency" NOT NULL`. The client probe could not resolve `@prisma/client` from `/tmp`; T1's API typecheck proves the optional create input [Likely]. data.md Migration notes updated; no business rule changed.
- F2: accepted. flow §6.2 step 4 requires both typechecks at the lock; 9 web files build these DTOs today. Fix: two-step contract (plan N6). T1 adds `currency` as optional on request and response and runs `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; new T15 (be, after the `fe` merge) makes both required and adds AC3. The final contract equals README H06; BR3 is unchanged in the shipped state.
