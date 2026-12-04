Reviewed SHA: 906033817 · Reviewer: codex:gpt-6-luna (effort medium, codex exec -s read-only) · Stage: CODE branch · Round 1 · 5 slices of at most 5 files

## Slice 1

Files: apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts packages/shared/src/forecast/forecast-report.ts apps/api/src/test/forecast/forecast.mapper.test.ts 

Verdict: REVISE
Summary: [Certain] Perhitungan pada slice mengikuti BR24–BR26, termasuk Need Produce yang tetap memakai M1. Ada dua komentar yang masih menjelaskan perilaku lama dan dapat menyesatkan pemeliharaan berikutnya.

Findings:
- id: F1
  severity: low
  rule: G — readable code
  path: apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:47
  evidence: Komentar menyebut Toko dan Gudang “are added to gross M1”, padahal `buildForecastResponse` kini menambahkan nilai ke setiap baris PERCENTAGE di jendela.
  fix: Ubah komentar agar menyebut setiap bulan PERCENTAGE yang memiliki baris forecast.
- id: F2
  severity: low
  rule: G — readable code
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:161-162
  evidence: Komentar menyebut hanya baris PERCENTAGE M1 yang menerima tambahan, sedangkan kode di baris 172 memeriksa seluruh `fgForecasts` dan mapper menerapkannya per bulan.
  fix: Perbarui komentar agar menjelaskan pengecualian anggota anchor serta cakupan setiap bulan PERCENTAGE.

Coverage: Checked the five slice files, diff, README BR24–BR27 and AC23–AC30, UI section “Safety Stock Toko and Gudang in every month”, flow section “Toko and Gudang per month”, plan T7–T13 and N1–N4, backend/frontend rule catalogs, and testing policy. Idempotency: not found—this slice changes read paths only. Race conditions: not found—no writes were added or changed. N+1: not found—the changed callers use window-scoped/batched reads; no per-row query was introduced.
Limitations: Tests and gates were not run, as instructed. I did not inspect files outside this slice except the cited rule, plan, and module documentation.
## Slice 2

Files: apps/api/src/test/forecast/forecast.safety-addition.test.ts apps/api/src/test/forecast/forecast.routes.test.ts apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts apps/api/src/test/forecast/rm/rm-planning.read.test.ts apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts 

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan pada slice 2. Ekspektasi angka dan skenario uji yang ditambahkan selaras dengan BR24–BR27 serta AC23–AC30; Need Produce tetap memakai M1.

Findings:
- none

Coverage: `code-s2.diff`; lima file uji yang ditentukan; README BR24–BR27 dan AC23–AC30; `ui.md` bagian “Safety Stock Toko and Gudang in every month” dan “Text changes”; `flow.md` bagian “Toko and Gudang per month”; plan T7–T13 dan N1–N4; katalog aturan backend dan `docs/conventions/testing-policy.md`. Idempotency: tidak relevan pada perubahan uji ini; race: tidak ditemukan operasi perubahan produksi baru untuk diperiksa; N+1: tidak ditemukan query produksi baru pada slice ini.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini terbatas pada slice 2, bukan seluruh branch atau implementasi produksi di slice lain.
## Slice 3

Files: apps/api/src/test/forecast/recipe/recipe-bom.paired-gross.test.ts apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts packages/shared/src/forecast/forecast-report.test.ts apps/web/src/features/forecast/components/forecast-print.ts apps/web/src/features/forecast/components/forecast-safety-hints.ts 

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada lima file slice ini. Perubahan label dan keterangan cocok dengan UI docs; ekspektasi BOM yang diperbarui mengikuti AC23.

Findings:
- Tidak ada.

Coverage: Lima file slice pada commit `906033817`; README BR24–BR27 dan AC23–AC30; UI section “Safety Stock Toko and Gudang in every month” termasuk “Text changes”; flow section “Toko and Gudang per month”; plan T7–T13 dan N1–N4; katalog aturan backend, frontend, desain UI, dan kebijakan tes. Idempotency dan race: tidak berlaku pada perubahan slice ini; tidak ada jalur mutasi yang ditambahkan atau diubah. N+1: tidak ada query baru pada slice ini.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review dibatasi pada file dan bagian yang disebut; klaim perilaku implementasi di luar slice tidak diverifikasi.
## Slice 4

Files: apps/web/src/features/forecast/components/columns.tsx apps/web/src/features/forecast/components/forecast-month-cell.tsx apps/web/src/features/forecast/components/forecast-periods-header.tsx apps/web/src/features/forecast/settings/components/operational-settings-section.tsx apps/web/src/test/forecast/components/forecast-components.test.tsx 

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan bug atau penyimpangan dalam lima berkas slice ini terhadap BR24–BR27 dan AC23–AC30 yang relevan. Need Produce tetap M1, dan tes baru memeriksa teks sumber Gudang M1 pada sel berikutnya.

Findings:
- Tidak ada.

Coverage: `columns.tsx`, `forecast-month-cell.tsx`, `forecast-periods-header.tsx`, `operational-settings-section.tsx`, dan `forecast-components.test.tsx`; dokumen BR24–BR27, AC23–AC30, bagian UI “Safety Stock Toko and Gudang in every month” dan “Text changes”, bagian flow “Toko and Gudang per month”, tugas T7–T13 dan catatan N1–N4, katalog aturan frontend, `DESIGN.md`, serta kebijakan tes. Pemeriksaan idempotency dan race tidak relevan untuk perubahan tampilan ini; N+1 tidak ditemukan karena tidak ada query atau pemanggilan API baru.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Temuan terbatas pada slice 4; perilaku kalkulasi backend dan integrasi lintas branch tidak diverifikasi di sini.
## Slice 5

Files: apps/web/src/test/forecast/components/columns.test.tsx apps/web/src/test/forecast/components/forecast-print.test.ts apps/web/src/test/forecast/components/forecast-safety-hints.test.ts apps/web/src/test/forecast/components/index.test.tsx apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx 

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan pada slice ini. Assertion yang berubah sesuai teks `ui.md`, dan pengujian render M2 memeriksa label Toko serta Gudang pada bulan terkait.

Findings:
- None.

Coverage: AGENTS.md; BR24–BR27 dan AC23–AC30 di README; bagian terkait `ui.md` dan `flow.md`; catatan N1–N4 dan tugas T7–T13 di plan; diff slice; lima file tes yang ditentukan. Idempotency/race/N+1: not found; slice hanya berisi tes frontend, tanpa operasi tulis atau query.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review ini terbatas pada file tes dalam slice 5; perilaku produksi dan hasil eksekusi tidak diverifikasi.
## Dispositions (orchestrator claude:opus)

- S1 F1 (low) accepted: stale comment at forecast.mapper.utils.ts:47; fix dispatch to be.
- S1 F2 (low) accepted: stale comment at recipe-bom.shared.ts:161-162; fix dispatch to be.
- Round result: only low findings → counts as APPROVED (review-loop step 6). The two comment fixes get a delta round 2 because they change code after the reviewed SHA.
