# CODE review be r1 w2 — forecast discontinue

- Reviewed commit: `687df379`; diff `0d8b1623..687df379` (w2 slice)
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort medium, `codex exec -s read-only`
- Author: Claude Code worker (claude:opus)

## Reply

Verdict: REVISE  
Summary: [Certain] Uji mencakup BR1–BR12 dan Verification T2–T8. Satu test melanggar T04 dengan mengganti hasil Prisma; bukti N+1 juga menghitung pemanggilan metode, bukan pernyataan SQL.

Findings:
- id: F4
  severity: medium
  rule: T04
  path: apps/api/src/test/forecast/discontinue/material-report.service.test.ts:22
  evidence: `withCandidateCount` mengganti `rawMaterial.count` dengan nilai buatan. Test batas 50.000/50.001 di baris 69–80 karena itu tidak memakai hasil count dari Postgres nyata.
  fix: Uji batas dengan fixture Postgres nyata yang menghasilkan jumlah baris di sekitar batas, tanpa mengganti delegate Prisma.
- id: F5
  severity: low
  rule: T09
  path: apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts:143
  evidence: Helper menghitung pemanggilan fungsi melalui Proxy. Assertion kesamaan hitungan di `material.service.test.ts:128–149` tidak mengukur SQL aktual; implementasi list dan detail yang saya periksa tidak menunjukkan query di dalam loop.
  fix: Sebut metrik ini sebagai hitungan pemanggilan Prisma dan catat pemeriksaan D09 manual sebagai bukti N+1.

Coverage: Berkas slice w2 yang diperiksa: delapan test `forecast/discontinue`, tiga test `forecast/rm`, fixture `prodev.seed.ts`, test `projection.service.test.ts`, test `discontinue-source.test.ts`, dan bukti keamanan. Konteks: AGENTS.md, CLAUDE.md, product-context.md, README forecast, serta salinan plan eksternal lengkap termasuk D1–D6, BR1–BR12, T2–T8, dan N1–N9. Checklist: backend-dev-flow, backend-code-review, backend-security-review, backend-auth, testing-policy, serta rules `data.md`, `api.md`, `testing.md`, dan `owasp.md`.

- Pemetaan BR: BR1 `lists Discontinue FG paged…`; BR2–BR3 `applies the FG size and the anchor-group factor…`; BR4 `upserts one anchor…`; BR5 `worked example…` dan `an anchor whose RM left the recipe is invalid…`; BR6–BR7 `rows per RM…` serta test IDR/USD/harga hilang; BR8 `sums the needs of two FG…`; BR9 test create/update/skip/delete/finalized/allocation; BR10 test `BR10 (Discontinue)…` dan test PO gap; BR11 test source/correction/approval; BR12 test CSV ALL/SELECTED.
- Pemetaan Verification: T2 test jalur General terhadap baris Discontinue; T3 `discontinue candidate source`; T4 perhitungan, layanan anchor/loss, lock, dan batch-read; T5 route FG/anchor/loss; T6 material list, paging, sorting, pencarian, dan batch-read; T7 race dan lock Work Order; T8 route save, idempotensi replay, autentikasi, CSV, batas baris, body limit, dan activity log. Saya tidak menemukan butir BR atau T2–T8 tanpa test.
- Integritas: idempotensi diuji dengan replay, konflik payload, panggilan paralel, dan cakupan actor; race diuji melalui lock periode dan save paralel; N+1 ditinjau pada jalur list/loss/material, dengan keterbatasan pengukuran F5.
- OWASP: Idempotency found; Race conditions found; N+1 found, dengan keterbatasan F5. A01/API1/API5/API7 not found; A02/API8 not found; A03 n/a; A04 n/a; A05 not found; A06/API6 not found; A07/API2 n/a; A08 not found; A09 not found; A10 not found; API3 not found; API4 found, dengan risiko yang sudah diterima F1–F3 tidak dinilai ulang; API9 not found; API10 n/a. Pemetaan ini mengikuti bukti keamanan dan cakupan test yang diperiksa.
- Otorisasi dan 401/403 diuji pada route forecast Discontinue; test kandidat memakai route approval dan suite route terkait. Saya tidak menemukan assertion yang dilemahkan atau mock pada unit yang diuji.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. F1–F3 pada review keamanan sebelumnya tidak diangkat ulang karena disposisinya telah diterima.
## Dispositions

- F4 (medium): **accepted.** T04 forbids a mocked Prisma delegate. The precedent `apps/api/src/test/reports/master-reports.service.test.ts:31` builds 50,001 real rows; the cap test follows it.
- F5 (low): **accepted.** The helper counts Prisma calls; the test name and the evidence say so, and the manual D09 check of the list and detail reads is recorded.
