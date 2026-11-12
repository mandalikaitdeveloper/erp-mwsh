# RM notes — DESIGN review r2

- Reviewed commit: a9eff81c
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice), `--mode plan --sandbox`
- Author: Claude Code (claude-opus-5-5)
- Verdict: REVISE (0 high, 1 medium, 1 low). The reviewer confirmed the r1 fixes and accepted both partial rejections.

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Sebagian besar perbaikan dari ronde 1 (F1–F8) telah mendarat dengan baik dan penolakan parsial terjustifikasi oleh bukti teknis, namun kriteria penerimaan AC8 pada `README.md` masih memuat klaim arsitektur lama yang bertentangan dengan perbaikan F4, serta rumusan AC3 ambigu mengenai dampak pengosongan catatan terhadap baris material RM pada tabel.

Findings:
- id: F1
  severity: medium
  rule: D09, T01, T09
  path: docs/modules/forecast/rm-notes/README.md:79
  evidence: Kriteria penerimaan `AC8` pada `README.md:79` menyatakan: "Given notes on a list page of 500 RM. Then the list reads the notes in the same SQL statement as the page, not per row. | service test (query count)". Rumusan ini adalah sisa (leftover) dari draf R1 sebelum temuan F4 diperbaiki. Pada R1, disposisi F4 menyepakati bahwa query scope hanya memfilter dan memaginasikan `rm_id` (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:225-245`), sedangkan data catatan dibaca secara batch via `findMany` di dalam `Promise.all` pada reader RM (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:528-567`), bukan di-join dalam statement SQL paginasi halaman (CTE scope). Penjelasan ini telah diperbarui di `README.md:19`, `README.md:29`, `README.md:101`, dan `flow.md:39-41`, namun `AC8` terlewat diperbarui sehingga tes query count yang menguji `AC8` akan memicu kegagalan atau menuntut arsitektur join yang sudah ditolak.
  fix: Perbarui `AC8` di `README.md:79` agar selaras dengan arsitektur pembacaan batch yang disepakati: "Given notes on a list page of 500 RM. Then the list reads the notes in one batch query for the page (via findMany in Promise.all), not per row."

- id: F2
  severity: low
  rule: -
  path: docs/modules/forecast/rm-notes/README.md:74
  evidence: Kriteria penerimaan `AC3` menyatakan: "Given a note. When the planner saves an empty text. Then the row disappears from the list and the history shows the revision with the old text and an empty after-text." Pada konteks tabel Forecast RM dan Rekomendasi (Master RM, FFO, FP_IMPORT, FP_LOCAL, TESTER, dan Discontinue material), setiap baris tabel merepresentasikan material (RM), bukan catatan. Pengosongan catatan (BR3) menghapus rekaman di tabel database `rm_planning_notes` dan mengosongkan teks catatan (menampilkan "—" pada sel tabel per `ui.md:83`), namun baris RM itu sendiri TIDAK hilang dari daftar tabel. Frasa "the row disappears from the list" berpotensi menimbulkan salah tafsir saat pembuatan UI atau route test seolah-olah material RM terhapus dari tampilan forecast.
  fix: Perjelas `AC3` di `README.md:74`: "Given RM X with a note. When the planner saves an empty text. Then the note column for RM X shows '—' (no note), the record in rm_planning_notes is deleted, and the history shows the revision with the old text and an empty after-text."

Coverage:
- Dokumen desain yang diperiksa:
  - `docs/modules/forecast/rm-notes/README.md`
  - `docs/modules/forecast/rm-notes/data.md`
  - `docs/modules/forecast/rm-notes/flow.md`
  - `docs/modules/forecast/rm-notes/api.md`
  - `docs/modules/forecast/rm-notes/ui.md`
  - Review r1 & disposisi: `docs/reviews/2026-11-11-rm-notes-design-r1.md`
- Kode & referensi monorepo yang diperiksa:
  - `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`
  - `apps/api/prisma/schema.prisma` (lines 920-950, 1120-1140, 1945-1965)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (lines 200-320)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (lines 490-570, 800-860)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts` (lines 75-110)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (lines 50-90, 120-160, 190-250, 500-530)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts` (lines 1-50, 170-210, 240-264)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (lines 1-100, 210-262)
  - `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1-50)
  - `apps/api/src/modules/application/app.routes.ts` (lines 1-35)
  - `apps/api/src/app.ts` (lines 1-150)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts` (lines 1-120, 310-345)
  - `packages/shared/src/forecast/rm/rm-planning.schema.ts` (lines 1-60)
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 1-200)
  - `packages/shared/src/forecast/discontinue/discontinue.schema.ts` (lines 110-210)
  - `packages/shared/src/forecast/rm/work-order.schema.ts` (lines 30-75)
  - `packages/shared/src/rbac/permissions.ts` (lines 85-100)
  - `apps/web/src/features/forecast/rm/components/index.tsx` (lines 1-60, 200-280)
  - `apps/web/src/features/forecast/rm/components/columns.tsx` (lines 1-60)
  - `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (lines 220-245)
  - `apps/web/src/features/forecast/rm/components/column-cells.tsx` (lines 1-60)
  - `apps/web/src/features/forecast/rm/components/work-order-dialog.tsx` (lines 1-90)
  - `apps/web/src/features/forecast/rm/components/work-order-history-dialog.tsx` (lines 1-60)
  - `apps/web/src/features/forecast/rm/planning-report.ts` (lines 20-60)
  - `apps/web/src/features/forecast/discontinue/discontinue.service.ts` (lines 1-39)
  - `apps/web/src/features/forecast/discontinue/components/material-columns.tsx` (lines 1-50)
  - `apps/web/src/lib/utils/print-report.ts` (lines 1-60)
  - Katalog aturan: `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, `docs/conventions/discovery.md`.

### Coverage (owasp.md)
- Idempotency: not found: checked PUT /forecast/rm/notes/:rm_slug; bukan mutasi stok, uang, atau posting dokumen (S11 n/a untuk idempotency_key). Endpoint menerapkan version locking optimistik (D12/BR5) dan no-op idempotency save (BR6: teks sama mengembalikan 200 tanpa menulis revisi).
- Race conditions: not found: checked penanganan update/delete atomik bersyarat WHERE version = v dan unique constraint @@unique([rm_id, month, year]) dengan penangkapan P2002; skenario race paralel diverifikasi aman (AB2, AB3, AC4).
- N+1: found: F1 (AC8 pada README.md:79 masih menyatakan query join dalam satu SQL statement dengan paginasi scope, bertentangan dengan arsitektur batch findMany dalam Promise.all di rm-forecast.read.shared.ts:528-567). Di luar AC8, hand-review pembacaan batch untuk 500 RM dan material Discontinue aman dari loop query (D09).
- A01 Access control / API1 / API5 / API7: not found: checked requirePerm("forecast:rm:adjust") untuk mutasi PUT dan requirePerm("forecast:rm:read") untuk GET riwayat dan list. Isolasi tenant n/a (S09). SSRF n/a (tidak ada outbound HTTP call / URL user). Scope data catatan bersifat global operasional (S05).
- A02 Misconfiguration / API8: not found: checked konfigurasi route, bodyLimit pada route (api.md:40), dan penanganan batas payload 413 (AB5). Tidak ada route debug yang terekspos.
- A03 Supply chain: not found: checked dependensi; tidak ada penambahan pustaka/paket pihak ketiga baru.
- A04 Cryptography: n/a: modul tidak mengelola kredensial, token baru, atau operasi kriptografi khusus.
- A05 Injection: not found: checked Prisma parameterized queries / tagged templates (D04), formula injection sanitization dengan prefix `'` pada ekspor CSV (S18/AB6/AC9), dan HTML escaping pada cetak laporan web via print-report.ts (FS03/AB6/AC9).
- A06 Insecure design / API6: found: F2 (ambiguitas AC3 yang menyatakan baris RM hilang dari tabel saat catatan dikosongkan). Di luar F2, validasi input (0–2000 char, month 1–12, year 2000–2100) dan audit walk kasus abuse AB1–AB7 tercakup lengkap.
- A07 Authentication / API2: not found: checked middleware authenticate dan requireActive pada sub-router application; penolakan unauthenticated 401 tercakup.
- A08 Data integrity: not found: checked tabel rm_planning_note_revisions append-only tanpa endpoint update/delete (BR4, AB7, S17); mutasi catatan dan revisi berada dalam satu transaksi prisma.$transaction (BR4, D03).
- A09 Logging and alerting: not found: checked pencatatan logActivity("UPDATE") pada controller PUT; teks user masuk ke metadata winston tanpa string concatenation, tidak ada secret/kredensial yang dicatat.
- A10 Exceptional conditions: not found: checked penanganan error terpusat melalui subclass AppError (404 NOT_FOUND, 409 CONFLICT, 413 PAYLOAD_TOO_LARGE, 422 VALIDATION_ERROR) yang dirender via errorHandler tanpa kebocoran internal stack trace.
- API3 Object properties: not found: checked skema Zod request strictly typed menolak field client-set (created_by, updated_by, rm_id) dengan 422 (AB1, S10); field response dimapping eksplisit tanpa membocorkan atribut internal.
- API4 Resource consumption: not found: checked batas panjang teks catatan 2000 karakter (BR2), batas bodyLimit route, pembatasan take maksimal 100 pada endpoint riwayat (D10, S22), dan cap ekspor laporan 50.000 baris.
- API9 Inventory: not found: checked pemetaan rute baru di bawah /api/app/forecast/rm/notes.
- API10 Third-party APIs: n/a: modul tidak mengonsumsi API pihak ketiga eksternal.

Limitations:
- Review dijalankan murni menggunakan pembacaan file statis berdasar NO-SHELL RULE tanpa eksekusi shell command apa pun.
- Verifikasi tidak mengeksekusi test runner bun test atau migrasi database secara riil.

## Dispositions

| Finding | Disposition | Evidence / change |
|---|---|---|
| F1 medium | accepted | AC8 still said "same SQL statement"; the r1 F4 fix missed it. AC8 now names the batch `findMany` in the reader `Promise.all` and one reader call for Discontinue. A grep for "same SQL", "one SQL", and "joins" over the folder finds no other leftover |
| F2 low | accepted | AC3 now says that the RM row stays and the "Catatan" cell shows "—" |
