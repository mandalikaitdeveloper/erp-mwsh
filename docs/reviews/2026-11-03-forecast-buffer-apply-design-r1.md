# DESIGN review r1 — forecast-buffer apply

- Reviewed commit: `f7bdf012`
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Author: claude-code:claude-opus-5-5
- Fix commit: `ba0bae25`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain memiliki celah arsitektur pada jalur baca di mana `applyRmPlanning` akan menimpa Total Need dan Rekomendasi dengan nilai unbuffered dari `sourceMonthly`. Terdapat pula kontradiksi langsung antara `README.md` dan `apply.md` mengenai cakupan mode forecast. Dokumen desain perlu diperbaiki sebelum masuk ke tahap pembuatan plan.

Findings:
- id: F1
  severity: high
  rule: A04
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:538-546
  evidence: [Certain] Di `rm-forecast.read.shared.ts:538-546` dan `getForecastRmDetail:696-704`, `sourceMonthly` dibentuk langsung dari data baris DB mentah (`row.final_forecast`). Rekomendasi di `apply.md:113` menyatakan helper buffer dijalankan sebelum `applyRmPlanning`. Jika `sourceMonthly` tetap membaca baris DB mentah, `applyRmPlanning` (`rm-planning.read.shared.ts:189-195`) menghitung `calc` secara unbuffered, lalu menimpa `response.total_need` dan `response.recommendation_quantity` dengan nilai unbuffered (melanggar BA6). Selain itu, `readMonths` berukuran `Math.max(horizon, 2)`, sehingga saat horizon bernilai 1, M2 tidak ada pada `monthly_data`.
  fix: Perbarui `apply.md` (Codebase findings dan BA6) untuk menetapkan bahwa `sourceMonthly` harus dibangun dari nilai forecast yang sudah diberi buffer sepanjang `readMonths` sebelum diteruskan ke `applyRmPlanning`.

- id: F2
  severity: high
  rule: -
  path: docs/modules/forecast/buffer/README.md:57-59
  evidence: [Certain] Paragraf di `README.md:57-59` menyatakan: "the active buffer adds to Final Forecast as one more ratio term, in both modes (`RM_ENGINE` and `FG_BOM`), live at read time". Hal ini bertentangan langsung dengan keputusan user 2026-11-03 serta BA1 dan BA2 di `apply.md:119-122`, yang menetapkan bahwa buffer HANYA berlaku saat Forecast FG non-aktif dan HANYA untuk mode `RM_ENGINE`.
  fix: Perbarui teks `README.md:57-59` agar selaras dengan keputusan user 2026-11-03 dan aturan BA1–BA2 di `apply.md`.

- id: F3
  severity: medium
  rule: -
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:519
  evidence: [Certain] Pada `getForecastRm` (`rm-forecast.read.shared.ts:519`), `applyRmPlanning` dilewati untuk Others RM (`useDirectIssuance = true`). `buildForecastRmResponse` (`rm-forecast.mapper.utils.ts:109-134`) mengkalkulasi `total_forecast`, `total_need`, `need_produce`, `need_buy`, dan `recommendation_quantity` dari data mentah unbuffered. Jika helper di `apply.md:113` hanya memodifikasi `monthly_data`, maka seluruh field ringkasan level-atas untuk Others RM akan tetap bernilai unbuffered.
  fix: Jelaskan secara eksplisit pada rekomendasi dan BA6/BA7 di `apply.md` bahwa untuk Others RM, read helper bertanggung jawab langsung mengkalkulasi ulang `total_forecast`, `total_need`, `total_demand`, `need_produce`, `recommendation_quantity`, dan `need_buy`.

- id: F4
  severity: medium
  rule: -
  path: docs/modules/forecast/buffer/apply.md:117-128
  evidence: [Certain] Field `buffer_quantity` dipakai pada `api.md:24`, `ui.md:52-58`, kriteria `AA1`/`AA2`, dan SOP decisions. Namun, tidak ada klausul aturan bisnis BA1–BA9 di `apply.md` yang menetapkan formula perhitungannya, pembulatannya (`roundForecastQuantity`), serta perilakunya saat `base M` bernilai 0.
  fix: Tambahkan aturan bisnis di `apply.md` (pada BA3 atau BA tersendiri) yang merinci formula `buffer_quantity`, pembulatan, dan penanganan saat base bernilai 0.

- id: F5
  severity: low
  rule: -
  path: docs/modules/forecast/README.md:15-16
  evidence: [Certain] Format tabel markdown pada baris 15 dan 16 tidak simetris dengan header 3-kolom. Baris 15 kehilangan link target di kolom ketiga, dan baris 16 memiliki 4 kolom (`| ... | designed | [`buffer/apply.md`](buffer/apply.md) | [`buffer/`](buffer/README.md) |`).
  fix: Perbaiki baris tabel di `docs/modules/forecast/README.md` agar baris 15 mengarah ke `buffer/README.md` dan baris 16 mengarah ke `buffer/apply.md`.

- id: F6
  severity: low
  rule: -
  path: docs/modules/forecast/buffer/apply.md:143
  evidence: [Certain] Pada `ui.md:52`, marker sel memakai `"B +10%"` untuk membedakannya dari additional ratio manual. Pada `apply.md:143` (AA11), tertulis `"+10%"` buffer marker. Selain itu, wireframe popover di `ui.md:53` menampilkan nama `(Normal)`, padahal `buffer_percentage_snapshot` hanya menyimpan angka persentase tanpa nama buffer untuk bulan yang telah difinalisasi.
  fix: Selaraskan teks kriteria AA11 di `apply.md` agar menggunakan format `"B +10%"`, dan sesuaikan wireframe popover di `ui.md:53` dengan format AA11 (`Forecast 1.200 + Buffer 10% (100) = 1.300`).

Coverage:
- Diff `/tmp/forecast-buffer/review-f7bdf012-apply-design.diff` dan folder dokumen modul `/Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/` (`README.md`, `data.md`, `flow.md`, `api.md`, `ui.md`, `apply.md`).
- Kode baca dan mapper backend: `rm-forecast.read.shared.ts` (lines 230–360, 440–620, 660–750), `rm-forecast.mapper.utils.ts` (lines 50–173), `rm-planning.read.shared.ts` (lines 1–225), `rm-planning.utils.ts` (lines 1–100), `rm-planning.scope.shared.ts` (lines 1–100), `rm-planning.report.shared.ts` (lines 30–70), `rm-forecast.service.ts` (lines 20–140, 200–260, 500–550), `rm-forecast.route.ts` (lines 1–120, 230–262).
- Mutasi dan formula: `rm-forecast.mutation.shared.ts` (lines 1–300, 410–470), `rm-forecast.run.shared.ts` (lines 420–445), `forecast.formula.utils.ts` (lines 50–89).
- Kontrak dan frontend: `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 60–160), `rm.service.ts` (lines 1–120), `apps/web/src/features/forecast/rm/components/index.tsx` (lines 90–140, 210–320), `forecast-month-cell.tsx` (lines 1–183), `add-ratio-popover.tsx` (lines 1–104).
- Rule catalogs: `backend-dev-flow` rules (A, D, H, S, G, C) dan `frontend-dev-flow` rules (FA, FT, FD, FF, FU, FS).

Limitations:
- Review dibatasi hanya pada pembacaan file secara statis sesuai aturan no-shell; tidak ada command shell, git CLI, test runner, atau linter/compiler yang dijalankan.


## Dispositions

| ID | Severity | Disposition | Evidence / fix |
|---|---|---|---|
| F1 | high | accepted | `rm-planning.read.shared.ts:189-201` overwrites totals from `sourceMonthly`; `rm-forecast.read.shared.ts:538-546` reads raw `final_forecast`. apply.md: buffer applied at the source by one pure function; `sourceMonthly` buffered over all `readMonths` (BA6) |
| F2 | high | accepted | README "both modes" note replaced by the apply.md summary (BA1, BA2); decision note updated |
| F3 | medium | accepted | `rm-forecast.read.shared.ts:517-519` skips the overlay for the Others list. The mapper receives the resolver, so Others totals are buffered (BA6, BA7) |
| F4 | medium | accepted | BA3 defines `buffer_quantity` = buffered final − final, rounding, base 0, and the no-buffer values |
| F5 | low | accepted | `docs/modules/forecast/README.md` rows fixed (3 columns each) |
| F6 | low | accepted | AA11 uses "B +10%"; ui.md popover matches AA11 (no buffer name) |

Business rules touched: BA3, BA6, BA7 clarified (no decision changed); README note aligned with the user decision of 2026-11-03.
