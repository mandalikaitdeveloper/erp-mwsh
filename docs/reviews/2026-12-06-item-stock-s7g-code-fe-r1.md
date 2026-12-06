# Review CODE fe r1 (slice a) — item stock S7g

Reviewed SHA: `d034fd0f0` · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE
Summary: **[Certain]** Layar wizard sudah menguji guard izin, tetapi layar detail impor belum memiliki pengujian guard route. Checklist FQ04 mewajibkan pengujian izin untuk setiap layar yang dibatasi.
Findings:
- id: F1
  severity: medium
  rule: FQ04
  path: apps/web/src/app/(application)/outlet/item-stock/sales-import/$slug.tsx:12
  evidence: Route detail memanggil `requirePermission(...itemStockRead)`. Tes `wizard-route.test.ts` hanya menguji guard route `/new`, tanpa menguji guard `$slug` saat pengguna tidak memiliki izin baca, memiliki izin baca, atau belum memuat pengguna.
  fix: Tambahkan tes route untuk `$slug` yang mencakup tiga keadaan izin tersebut.
Coverage: Seluruh diff pada `/tmp/item-stock-outlet-sales/review/review-fe-a.diff` dibaca per bagian 300 baris. Saya juga memeriksa konteks file yang berubah, dokumen S7g, kontrak shared, rencana, aturan FE, dan checklist review.
Limitations: Tes tidak dijalankan sesuai instruksi. Backend route tidak ditinjau karena berada di luar branch ini.

Dispositions: A-F1 accepted, fixed `ae481c734`.
