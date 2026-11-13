# CODE review be r1 — tester-recommendation-rounding

Reviewed commit: d28d2bbc
Reviewer: codex exec -s read-only, model gpt-6-luna, effort high
Builder: Claude Code (claude-opus-5-5)
Inputs: /tmp/tester-rounding/review-d28d2bbc-be.diff, /tmp/tester-rounding/review-d28d2bbc-web-t1.diff

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan satu masalah medium pada yield dengan lebih dari dua angka desimal. Nilai Final hasil API dapat berubah saat Work Order diusulkan dan disimpan.

Findings:
- id: F1
  severity: medium
  rule: D07, H06
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.calc.utils.ts:85
  evidence: Yield hingga 6 angka desimal diterima di `packages/shared/src/forecast/rm/anchor-group.schema.ts:13-17`. Dengan yield `1.234567` dan Base `1`, helper menghasilkan Final `1.234567`. Dialog Work Order membulatkan nilai usulan ke dua desimal (`apps/web/src/features/forecast/rm/components/work-order-dialog.tsx:40`); kontrak simpan membatasi kuantitas ke dua desimal (`packages/shared/src/forecast/rm/work-order.schema.ts:14-17`), dan kolom DB memakai `Decimal(18,2)` (`apps/api/prisma/schema.prisma:896`). Akibatnya, Work Order menyimpan `1.23`, bukan satu unit anchor (`1.234567`).
  fix: Pertahankan presisi yield sampai usulan dan penyimpanan Work Order, termasuk kontrak dan skala DB; atau batasi presisi yield yang valid ke skala yang dapat disimpan.

Coverage: Saya membaca kedua diff, file kontrak dan test shared, helper kalkulasi, seluruh `rm-planning.read.shared.ts`, `rm-planning.utils.ts`, `rm-planning.report.shared.ts`, bagian yang diminta dari `rm-forecast.service.ts`, test backend yang berubah, serta tiga file web T1. Saya juga memeriksa BR19, AC16–AC18, AB8, keputusan H06, Addendum A4, langkah M2, tugas T1–T3, catatan N1–N6, dan ledger. Kasus Base 0, kelipatan tepat, yield desimal, noise angka, overflow, baris anchor, mode RM_ENGINE, override anggota, label report per grup, serta integritas dan konsumen `recommendation_quantity` telah ditinjau.

### Coverage (owasp.md)
- Idempotency: n/a — perubahan tidak menambah efek POST; nilai baru bersifat baca-saja.
- Race conditions: n/a — tidak ada penulisan atau transisi status baru.
- N+1: not found — pembulatan murni per baris; tidak menambah kueri atau panggilan dalam loop.
- A01 Access control / API1 / API5 / API7: not found — tidak ada rute atau perubahan scope; tenant n/a (S09); tidak ada URL eksternal baru.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, header, atau batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan rahasia atau token.
- A05 Injection: not found — tidak ada SQL baru; nilai CSV baru berupa angka atau kosong dan melewati jalur escaping yang ada.
- A06 Insecure design / API6: found — F1: Final dapat kehilangan presisi pada alur Work Order untuk yield enam desimal.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F1: Work Order tersimpan dapat berbeda dari Final yang dihitung.
- A09 Logging and alerting: not found — tidak ada perubahan logging; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — overflow Final menghasilkan 400 dengan nama grup melalui `BadRequestError`.
- API3 Object properties: not found — field tambahan hanya memuat angka perencanaan; tidak mengekspos kredensial.
- API4 Resource consumption: not found — tidak ada kueri baru; batas report tetap berlaku.
- API9 Inventory: not found — tidak ada rute baru.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. T4 frontend berada di luar cakupan review ini; saya hanya memakai baris Work Order yang sudah ada sebagai bukti dampak konsumen.

## Dispositions

- F1 (medium): accepted. Checked: `anchor-group.schema.ts:13-17` allows 6 decimals; `work-order.schema.ts` and `Decimal(18,2)` keep 2. Fixed test-first in 9f8ca830: Final rounds up to 2 decimals (`ROUND_UP`), so it stays at or above the whole sheets and the Work Order stores it exactly. BR19 and AC16 updated. The other option (limit the yield to 2 decimals) needs a contract change and a CHECK migration that existing rows could fail. No lesson: a one-off edge of this change, not a habit.
