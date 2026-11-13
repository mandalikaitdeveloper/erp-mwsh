# CODE review branch r1 — tester-recommendation-rounding

Reviewed commit: 3d1c696a
Reviewer: codex exec -s read-only, model gpt-6-luna, effort high
Builder: Claude Code (claude-opus-5-5)
Inputs: /tmp/tester-rounding/review-3d1c696a-branch.diff, /tmp/tester-rounding/branch-files.txt, /tmp/tester-rounding/parity-strict.log

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Kontrak API dan web konsisten untuk Base, Final, dan kolom `recommendation_base` pada jalur list/detail dan empat jalur laporan. Ada satu temuan medium: tooltip dapat menampilkan perhitungan yang tidak cocok untuk yield pecahan.

Findings:
- id: F1
  severity: medium
  rule: BR19, AC18
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:52-54
  evidence: Tooltip memformat yield dan Final dengan `formatRmQuantity`, yang membatasi tampilan hingga dua desimal. Untuk Base 1 dan yield 1.234567, server menghasilkan 1 sheet dan Final 1.24 (AC16; `anchor-group.calc.utils.ts:87-89`). Tooltip menampilkan `1 × 1,23 = 1,24`, yang tidak menunjukkan yield sebenarnya atau tahap pembulatan Final ke skala Work Order.
  fix: Tampilkan yield dengan presisi tersimpan, tampilkan hasil perkalian sebelum pembulatan, lalu jelaskan pembulatan ke atas hingga dua desimal.

Coverage: Saya membaca seluruh diff dan daftar 25 file, source backend dan web yang berubah, kontrak shared, tes yang berubah, log parity, rekam review sebelumnya, serta plan dan ledger. Saya mencocokkan BR19, AC16–AC18, AB8, H06, Addendum A4, M2, blok UI, dan UIT U-11–U-13 dengan implementasi. Saya meninjau dampak pada tab lain, layar Master RM dan ekspornya, dialog Work Order, tab Planning, serta checklist backend dan frontend, termasuk kontrak dan laporan.  
### Coverage (owasp.md)
- Idempotency: n/a — perubahan menambah data baca saja; tidak ada efek POST baru.
- Race conditions: n/a — tidak ada penulisan atau transisi status baru.
- N+1: not found — pembulatan memakai data baris yang sudah dimuat; tidak ada kueri atau panggilan per baris baru.
- A01 Access control / API1 / API5 / API7: not found — tidak ada perubahan route atau scope; tenant n/a (S09); tidak ada URL eksternal baru.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, header, atau batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan rahasia atau token.
- A05 Injection: not found — tidak ada SQL baru; nilai tooltip dirender sebagai teks React dan kolom CSV tetap melalui escaping yang tersedia.
- A06 Insecure design / API6: found — F1: tooltip dapat menyajikan yield dan perkalian yang tidak sesuai dengan Final tersimpan pada yield pecahan.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi.
- A08 Data integrity: found — F1: rincian tooltip dapat berbeda dari nilai Final yang dihitung server.
- A09 Logging and alerting: not found — tidak ada perubahan logging; aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — overflow Final tetap ditolak dengan 400 dan nama grup.
- API3 Object properties: not found — field baru berisi angka perencanaan; tidak ada field kredensial.
- API4 Resource consumption: not found — tidak ada kueri baru; batas report tetap berlaku.
- API9 Inventory: not found — tidak ada route baru.
- API10 Third-party APIs: n/a — tidak ada panggilan pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memverifikasi tree commit terhadap hash karena `git` dilarang; saya memakai diff, file, dan log parity yang diberikan. Saya tidak melakukan verifikasi visual browser.

## Dispositions

- F1 (medium): accepted. Checked: `formatRmQuantity` cuts to 2 decimals, so yield 1.234567 showed as 1,23. Fixed test-first in e810f1e1: the tooltip formats the yield with up to 6 decimals and, for a decimal yield, names the round-up to 2 decimals; no web arithmetic on business values. ui.md updated. No lesson: one-off presentation edge of this change.
