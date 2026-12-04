Reviewed SHA: ea634106e · Reviewer: codex:gpt-6-luna (effort medium, codex exec -s read-only) · Stage: PLAN (combined DESIGN+PLAN) · Round 1

Verdict: REVISE
Summary: [Certain] Ada cakupan yang belum memverifikasi jendela dengan campuran MODEL dan PERCENTAGE, serta satu tes CSV di luar pemilik tugas yang masih mengunci label lama. Perhitungan contoh yang diperiksa sesuai dengan `allocateStock`.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-04-forecast-safety-all-months.md: T7–T9
  evidence: BR24 mengizinkan penambahan pada setiap bulan PERCENTAGE. Namun AC25 dan Example 4 hanya memeriksa M1 PERCENTAGE, M2 tanpa baris, dan M3 MODEL; tidak ada verifikasi untuk M1 MODEL lalu M2 PERCENTAGE, atau MODEL dan PERCENTAGE dalam satu jendela. N2 juga mengharuskan sort Need Produce tetap memakai aturan M1.
  fix: Tambahkan verifikasi mapper, list/detail, BOM, dan Need Produce sort untuk jendela campuran MODEL/PERCENTAGE. Pastikan hanya bulan PERCENTAGE yang mendapat penambahan, dan sort tetap menghitung M1.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-12-04-forecast-safety-all-months.md: T7–T9
  evidence: Clarifications menetapkan bahwa jendela yang mulai setelah awal run memakai nilai Toko dan Gudang dari bulan sebelum awal jendela. Tidak ada verifikasi untuk kasus ini; cakupan baca yang direncanakan hanya menguji horizon reguler dan FINALIZED.
  fix: Tambahkan kasus jendela yang dimulai setelah awal run, lalu verifikasi sumber nilai Toko/Gudang, bulan PERCENTAGE yang menerima penambahan, dan hasil proyeksi BOM.
- id: F3
  severity: medium
  rule: -
  path: apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts:185
  evidence: Tes “Forecast FG reads M−1 Outlet SS consistently…” mengharapkan CSV memuat `SS TOKO (DI M1)` pada baris 185. T10 mengubah label menjadi `SS TOKO (PER BULAN)`, tetapi file tes ini tidak tercantum dalam file T10 atau tugas lain.
  fix: Masukkan tes tersebut ke T10 dan perbarui ekspektasi header sesuai label baru.

Coverage: AGENTS.md, docs/product-context.md, diff yang diberikan, rencana lengkap, delta ui.md, flow.md dan api.md, mapper, rentang forecast.read.shared.ts yang diminta, recipe-bom.shared.ts, forecast.stock-allocation.utils.ts, forecast-report.ts, forecast-month-cell.tsx, caller `resolveFgSafetyAddition`/`buildForecastResponse`, serta pencarian tes terkait.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa implementasi di luar sumber dan cakupan yang diminta.
## Dispositions (author: claude:opus)

- F1 accepted: AC29 (M1 MODEL, M2 PERCENTAGE) added to README; T7, T8 (list and Need Produce sort), T9 (BOM) verify it. Numbers checked with allocateStock.
- F2 accepted: AC30 (window starts at run month 2, Gudang from the month before the window) added; T8 and T9 verify it.
- F3 accepted: apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts added to T10 files and the be ownership row.

Candidate lessons: none new (F3 is the L055 grep rule; the grep missed the outlet test folder because it searched forecast tests only for the label).
