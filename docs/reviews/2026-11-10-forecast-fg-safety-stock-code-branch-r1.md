# Forecast FG safety stock — CODE review r1 (whole branch, three slices)

Date: 2026-11-10
Stage: CODE
Reviewed commit: f6966ba4 (branch `feature/forecast-fg-safety-stock`, base `362d4246`; merged to `main` as `385dd09b` before this review)
Author: Claude Code (`claude-fable-5-2`), inline build without a plan (user instruction 2026-11-10)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only`

Reviewer choice: the roster named `agy:gemini-3.8-flash-high`. AGY 1.5.4 answered
`RESOURCE_EXHAUSTED (code 429): Individual quota reached` on all three slices (exit 3, no review).
The orchestrator then launched Codex `gpt-6-luna` (another model family than the author) without
a new question to the user; the user was told in the same turn.

Order: the user merged PR #227 before this review ran. The review is therefore a post-merge
check of `f6966ba4`, not the pre-merge gate of `POLICY.md` → Manual merge rule.

Slices (saved diffs of `git diff 362d4246..f6966ba4`): `be` = `packages/shared/src`, `apps/api/prisma`,
`apps/api/src/modules`, `apps/api/src/lib` without tests (17 files); `fe` = `apps/web/src/features`
(22 files); `tests` = `apps/api/src/test`, `apps/web/src/test`, shared tests (31 files).

The working tree held three follow-up commits on `feature/forecast-fg-safety-followup` during the
run; the reviewer read the saved diffs and `f6966ba4`. Those follow-up commits (Sales History
column width, Recipe BOM whole units and caption, two tests) are not covered by this review.

## Slice be — reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada kode backend dan shared yang diperiksa. Perhitungan safety, alokasi M1, batas pengurutan, dan kontrak yang berubah sesuai aturan serta implementation record.

Findings:
- Tidak ada.

Coverage: Diff tersimpan dan isi commit `f6966ba4` untuk migration, Prisma schema, forecast formula/mapper/read/report, recipe BOM/materials, settings service, serta schema dan report helper di `packages/shared`. Memeriksa aturan backend/shared, aturan frontend, `docs/DESIGN.md`, kebijakan tes, dan implementation record modul.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi.
```

## Slice fe — reply (verbatim)

```text
Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada kode web yang ditinjau. Tampilan, laporan, dan teks rumus yang berubah selaras dengan catatan implementasi serta aturan yang diberikan.

Findings:
- Tidak ada.

Coverage: `apps/web/src/features/forecast/components/{columns.tsx,forecast-month-cell.tsx,forecast-periods-header.tsx,forecast-print.ts,forecast-sales-history.tsx,index.tsx}`; `apps/web/src/features/forecast/others/components/{columns.tsx,index.tsx}`; `apps/web/src/features/forecast/recipe/{bom-safety-text.ts,components/recipe-bom-columns.tsx,components/recipe-material-details.tsx,materials/components/material-allocations.tsx,materials/components/material-summary.tsx,use.recipe-report.ts}`; `apps/web/src/features/forecast/rm/components/{columns.tsx,planning-columns.tsx,recommendation-columns.tsx}`; `apps/web/src/features/forecast/{sales-history-view.ts,use.sales-history-view.ts}`; komponen pengaturan Forecast yang berubah; pemanggil terkait dan helper kontrak laporan; aturan FE, BE/shared, desain, dan kebijakan tes yang diminta; aturan bisnis dalam catatan implementasi.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. ⚠️ `git status` menunjukkan tiga file web/API yang berubah setelah commit; tinjauan ini memakai commit `f6966ba4` seperti diminta, bukan perubahan lanjutan pada working tree.
```

## Slice tests — reply (verbatim)

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan terbuka pada slice tests. Asersi yang ditambahkan selaras dengan aturan bisnis dan implementasi pada commit `f6966ba4`.

Findings:
- Tidak ada.

Coverage: Seluruh 31 file test pada diff; katalog backend dan frontend, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, serta Implementation record di `docs/modules/forecast/fg-safety-stock/README.md`. Memeriksa aturan BR1–BR18 yang terkait, termasuk aritmetika, sumber data M−1, alokasi stok, BOM, sort, kontrak, akses, dan tampilan.

Limitations: Tidak menjalankan tests atau gates sesuai instruksi. Semakan ini terbatas pada slice tests dan bukti kode yang dibaca; perilaku runtime tidak diverifikasi.
```

## Dispositions

No finding in any slice; nothing to disposition. Verdict of the round: APPROVED (0 high, 0 medium, 0 low).
