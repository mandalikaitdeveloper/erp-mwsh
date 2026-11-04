# DESIGN review r2 — forecast-buffer

- Reviewed commit: `8e7ef59c`
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Author: claude-code:claude-opus-5-5
- Previous round: `2026-11-03-forecast-buffer-design-r1.md`

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Desain modul Forecast RM Buffer pada commit `8e7ef59c` telah menutup seluruh temuan review r1 (F1–F8) secara tuntas dan konsisten terhadap katalog aturan backend, frontend, serta konvensi database. Penanganan invariant "one active" via partial unique index Prisma, kontrak query URL FD04, pembatasan otorisasi RBAC, dan urutan registrasi rute statis sebelum parameter telah tervalidasi aman untuk masuk ke fase perencanaan.

Findings:
(tidak ada temuan terbuka / zero findings)

Coverage:
- Verifikasi perbaikan r1 pada berkas target:
  - F1: [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md#L29) & [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md#L48) — deklarasi `@@unique([is_active], where: raw("is_active = true"), map: "rm_forecast_buffers_one_active")` langsung di model Prisma.
  - F2: [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md#L54-L67) — sinkronisasi URL search params (`section`, `search`, `is_active`, `page`, `take`) dengan skema query `@erp/shared` dan ekstensi `ForecastSettingsSearchSchema`.
  - F3: [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md#L42) — tautan "Kelola buffer" dibungkus `<Can perm={PERMISSIONS.forecast.read}>` sesuai route guard `/forecast/settings`.
  - F4: [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L81) — AB3 menegaskan transaksi kalah race selalu mengembalikan 409 tanpa retry.
  - F5: [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md#L46) — query dialog chip eksplisit memanggil `GET /buffers` dengan `take: 100` (cap BR6).
  - F6: [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md#L29) — presisi kolom desimal `percentage @db.Decimal(5, 2)` (D07).
  - F7: [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md#L29) — penghapusan indeks mati `@@index([updated_at])` (D02).
  - F8: [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L38) & [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md#L11) — penegasan batas fungsional dialog chip hanya untuk pemilihan buffer aktif tanpa form CRUD inline.
- Seluruh dokumen modul target ditinjau ulang:
  - [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md) (Tujuan, Scope, BR1–BR7, AC1–AC8, AB1–AB5, SOP decisions, Keputusan user 2026-11-03).
  - [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md) (ERD Mermaid, Model `RmForecastBuffer`, BCNF, Hard delete D11, Constraint & Index).
  - [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md) (State lifecycle v2, Transisi tabel, Sequence diagram aktivasi satu transaksi, P2002 → 409).
  - [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md) (5 endpoint CRUD & Active, urutan rute statis, query params, error matrix, mitigasi breaking change H06).
  - [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md) (Wireframe Settings & Dialog & Chip, Mode paged FD04, Form matrix, Error mapping, UI states).
- Sampel `## Codebase findings` dan integrasi kode diverifikasi pada source code aktual:
  - [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L4) (`previewFeatures = ["partialIndexes"]`), [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L259) (`UserSignature`), [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L518) (`RmRecommendationSetting`), [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L528-L541) (`ForecastGroup`), [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L1834) (`RmAnchorGroupItem`).
  - [permissions.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.ts#L88-L97) (`forecastRm.read`, `adjust`, `horizonSettings`, `anchorGroups`).
  - [forecast.formula.utils.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts#L57-L79) (`effectiveRatio`, `resolveFinalForecast`).
  - [rm-forecast.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts#L536-L546) (Mode `RM_ENGINE` dan `FG_BOM`).
  - [use.settings.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/use.settings.ts#L60-L103) (`FORECAST_SETTINGS_SECTION_VALUES`, `ForecastSettingsSearchSchema`).
  - [settings-sidebar.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/settings-sidebar.tsx#L14-L20) dan [settings-page.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/components/settings-page.tsx#L36-L55) (panel routing dan sidebar).
  - [rm/components/index.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/components/index.tsx#L214-L243) (Header bar tempat mounting chip).
  - Neighbor module [anchor-group.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.route.ts) & [anchor-group.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts#L313-L332) (pola `requireAnyPerm`, advisory lock cap, transaksi P2002 mapping) serta [rm-forecast.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts#L57-L60) (urutan registrasi rute sebelum `/:rm_slug` di baris 250).

Limitations:
- Review dibatasi pada tahap DESIGN dokumen modul; tidak ada dokumen rencana kerja (`feature-plan`) atau kode implementasi yang diuji.
- Tidak ada perintah shell, kompilasi, test runner, query database langsung, atau interaksi browser yang dijalankan (sesuai no-shell rule).
- Tidak ada file yang dibuat, diubah, atau dihapus selama proses review.


## Dispositions

No findings. Loop closed at r2 (cap 5).
