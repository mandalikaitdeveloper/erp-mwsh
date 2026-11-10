# Forecast FG safety stock — DESIGN review r1

Date: 2026-11-10
Stage: DESIGN
Reviewed commit: 27243978 (branch `feature/forecast-fg-safety-stock`, base `362d4246`)
Author: Claude Code (`claude:opus` doc author, `claude-fable-5-2` orchestrator)
Reviewer: AGY CLI 1.5.4, `gemini-3.8-flash-high`, effort high, `agy --mode plan --sandbox` (user choice 2026-11-10)

Reviewer probe (AGY 1.5.4, this repo, scratch worktree, throwaway branch, 2026-11-10): **pass**.
`command` and `write_file` were auto-denied in two runs; no file left (L070).

Note: the user chose on 2026-11-10 to skip the DESIGN and PLAN review loops. This round was
already running and finished; the orchestrator keeps it as a record. The verdict binds to
`27243978` only. The later docs commit with the user decisions on the anchor RM, the MODEL
method, Others FG, and the help-text source is not covered by this review.

## Reply (verbatim)

```text
Verdict: APPROVED
Summary: [Certain] Dokumentasi modul `forecast/fg-safety-stock/` (README.md, data.md, flow.md, api.md, ui.md) dan pembaruan `forecast/README.md` konsisten, memenuhi seluruh intent pengguna R1–R5 dan D1–D11 tanpa kontradiksi, serta seluruh aritmetika pada acceptance criteria (AC1–AC18) telah diverifikasi akurat terhadap kode aktual. Tidak ada temuan severity high atau medium.

Findings:
- id: F1
  severity: low
  rule: "-"
  path: docs/modules/forecast/fg-safety-stock/ui.md:156
  evidence: "Kolom deskripsi baris R7 memuat placeholder yang belum tuntas: 'The RM_ENGINE formula is outside this design: TBD <!-- verify -->'."
  fix: "Hapus komentar 'TBD <!-- verify -->' dan nyatakan secara eksplisit bahwa teks formula untuk baris RM_ENGINE tetap tidak berubah karena berada di luar lingkup fitur ini (sesuai batasan BR11)."

- id: F2
  severity: low
  rule: "-"
  path: docs/modules/forecast/fg-safety-stock/README.md:25
  evidence: "Sitasi 'forecast.percentage.engine.ts:128,233-243' tidak menyertakan folder modul penuh, berbeda dengan sitasi lain di sekitarnya yang mencantumkan path lengkap."
  fix: "Ubah path menjadi 'apps/api/src/modules/application/forecast/forecast.percentage.engine.ts:128,233-243' agar seragam dan mudah ditelusuri."

Coverage:
- Dokumen target:
  - `docs/modules/forecast/README.md` (baris tabel status fitur dan entri Decisions)
  - `docs/modules/forecast/fg-safety-stock/README.md` (Purpose, Codebase findings, Actors & permissions, Scope, Business rules BR1–BR19, Acceptance criteria AC1–AC18, Abuse cases AB1–AB8, SOP decisions, Decisions D1–D11, Open questions & assumptions)
  - `docs/modules/forecast/fg-safety-stock/data.md` (ERD, Models, Normalization, Delete strategy, Data rules)
  - `docs/modules/forecast/fg-safety-stock/flow.md` (Forecast M1 on read, BOM safety source per mode, RM planning sequence, Need Produce sort, Settings change, Sales History display filter, Jobs table)
  - `docs/modules/forecast/fg-safety-stock/api.md` (Changed endpoints, Contract changes, Report columns, Consumers of removed RM fields)
  - `docs/modules/forecast/fg-safety-stock/ui.md` (Screens, Wireframes, Help text popovers F1–F14, S6–S8, R1–R7, Code differences, List loading mode, List state in URL, Forms, Reports, States)
- User intent checked:
  - R1 (Sales History filter terpisah, default 3, localStorage, label perhitungan)
  - R2 (Safety Stock Gudang formula ROUND(Sales M-1 x p / 100), opsi 0..70 step 10, default deploy 0)
  - R3 (Toko & Gudang ditambahkan ke M1 gross sebelum alokasi stok, live on read, tampil tanpa hover)
  - R4 (MoM antar bulan Sales History dengan token panah/warna)
  - R5 (Kolom Safety Stock FG murni FC Safety, teks popover '?' sesuai formula kode)
  - D1 (Toko & Gudang ke RM via M1 x BOM, SS Outlet x BOM dihapus)
  - D2 (Sales M-1 jangkar periode opened, sumber fg_issuances)
  - D7 + D11 (BOM safety line aktif = FC Safety x BOM; inaktif = rata-rata issuance N bulan x %Safety x BOM, N = safety_window_months, fixed 3 bulan dihapus tanpa setting baru)
  - D8 (Anggota anchor group tidak mendapat Toko dan Gudang di RM)
  - D9 (Sort sortBy=need_produce mengikuti nilai Need Produce yang tampil)
  - D10 (Layar RM, Recipe BOM, materials, CSV, dan print hanya menampilkan 1 kolom Safety Stock)
- Kode aktual yang diverifikasi silang terhadap klaim dokumen:
  - `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:55-85,112-162`
  - `apps/api/src/lib/planning/forecast.stock-allocation.utils.ts:22-50`
  - `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts:175-195,440-460,575-608`
  - `apps/api/src/modules/application/forecast/forecast.percentage.engine.ts:220-249`
  - `apps/api/src/modules/application/forecast/internal/forecast.outlet-safety-stock.shared.ts:16-40`
  - `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts:118-121,179-203,266-292,339,371-396`
  - `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:20-119`
  - `apps/api/src/lib/planning/recipe-bom.utils.ts:20-110,150-170`
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:110-155,300-325`
  - `apps/api/src/modules/application/forecast/recipe/recipe.service.ts:35-80,290-305`
  - `packages/shared/src/forecast/settings/settings.schema.ts:1-40`
  - `apps/api/prisma/schema.prisma:495-520`
  - `packages/shared/src/forecast/forecast.schema.ts:45-70,130-150,230-284`
  - `packages/shared/src/forecast/forecast-report.ts:1-75`
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts:120-140`
  - `packages/shared/src/forecast/rm/rm-planning.schema.ts:20-35`
  - `apps/web/src/features/forecast/components/columns.tsx:205-225,310-365`
  - `apps/web/src/features/forecast/rm/components/columns.tsx:215-255,300-330`
  - `apps/web/src/features/forecast/components/forecast-print.ts:230-255`
  - `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx:20-70`
  - `apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts:1-37`

Limitations:
- Review dibatasi pada tahap DESIGN menggunakan tool pembacaan berkas statis (no-shell rule); tidak menjalankan script test, migrasi database, atau gate verifikasi CLI.
```

## Dispositions

- F1 (low): accepted. `ui.md:156` must say that the `RM_ENGINE` help text does not change (BR11),
  without the `TBD` marker. Fix owner: doc author, with the next docs commit.
- F2 (low): accepted. `README.md:25` gets the full path
  `apps/api/src/modules/application/forecast/forecast.percentage.engine.ts`. Fix owner: doc
  author, with the next docs commit.
