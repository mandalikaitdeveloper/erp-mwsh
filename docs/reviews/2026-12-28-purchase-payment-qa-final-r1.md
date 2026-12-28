# QA final review r1 — purchase-payment (T49)

- Reviewed commit: `606ab87e0c` (code `618c30eb39`; later commits docs only)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; three narrow slices (s1 AC1–AC18, s2 AC19–AC36 + AB1–AB6 + BB63, s3 BR1–BR24 + findings + records), each in its own detached review worktree; `git status --short` empty after each run
- Verdict: REVISE (2 medium, 3 low)
- Round: 1

## Slice s1

Verdict: REVISE  
Summary: [Certain] BB2 dan BB3 berstatus PASS, tetapi tes yang dirujuk tidak memeriksa seluruh nilai yang diharapkan. BB1 dan BB4–BB18 yang saya periksa membuktikan hasil yang dicantumkan.

Findings:
- id: pu5-qa-s1-F1
  severity: medium
  path: docs/qa/2026-12-28-purchase-payment.md:36
  evidence: Tes shared AC2 memeriksa status saja (`payment-term-status.test.ts:15-20`). Rujukan service `payment.service.test.ts:278-284` adalah setup AC26; baris `:163` memeriksa total kartu, bukan sisa Rp40.000.000 pada term 2.
  fix: Tambahkan assertion pada hasil `listTerms` untuk PO-A pada 15 Jan yang memeriksa term 2 `DUE_TODAY` dengan `remaining_amount: 40_000_000`, lalu rujuk assertion tersebut.

- id: pu5-qa-s1-F2
  severity: low
  path: docs/qa/2026-12-28-purchase-payment.md:37
  evidence: Tes AC3 memeriksa status `OVERDUE` dan `UPCOMING` (`payment.service.test.ts:267-276`), tetapi tidak memeriksa `days_to_due` term 3 sebesar 7. Rujukan `payment.service.test.ts:122-124` menguji 6 hari pada 9 Jan.
  fix: Tambahkan assertion `days_to_due: 7` pada hasil list tanggal 23 Jan dan rujuk assertion itu.

Coverage: Membaca BB1–BB18 pada laporan, AC1–AC18 pada README modul, format QA, dan semua tes yang dirujuk untuk BB1–BB18. Tidak menjalankan tes atau mengubah berkas.

## Slice s2

Verdict: REVISE  
Summary: **[Certain]** BB20 merujuk baris dari test AC10, sehingga sitasinya tidak membuktikan hasil yang dinyatakan. BB63 mengklaim bukti browser untuk tampilan, tetapi kolom Evidence tidak menyebut layar dan nilai yang diamati.

Findings:
- id: pu5-qa-s2-F1
  severity: low
  path: docs/qa/2026-12-28-purchase-payment.md:54
  evidence: BB20 menunjuk `payment.service.test.ts:322-335` dan mengaitkan assertion ke baris 332–334. Rentang itu berisi test AC10, bukan AC20; test AC20 berada di baris 344–357.
  fix: Ubah sitasi BB20 ke `payment.service.test.ts:344-357`, dengan assertion status pada baris 354–355 dan jumlah perubahan pada baris 356.
- id: pu5-qa-s2-F2
  severity: low
  path: docs/qa/2026-12-28-purchase-payment.md:97
  evidence: BB63 menyatakan hasil “live”, tetapi Evidence hanya mencantumkan test service dan job. Test tersebut membuktikan hasil API, bukan observasi tab, kartu, forecast, atau daftar supplier di browser.
  fix: Tambahkan bukti browser di kolom Evidence yang menyebut layar atau tab dan nilai yang diamati untuk PO lama, atau batasi klausa Expected dan Actual pada hal yang dibuktikan test.

Coverage: Membaca format QA, README modul purchase/payment, rencana dan ledger, serta BB19–BB42 dan BB63 beserta test yang dirujuk. Tidak menjalankan test dan tidak mengubah file.

## Slice s3

Verdict: REVISE  
Summary: **[Certain]** Q1 dan Q2 tercatat dengan commit yang sesuai, keenam bukti security berstatus PASS, lima self-review tercatat, dan CODE r2 APPROVED. Cakupan WB belum memenuhi syarat karena beberapa rujukan kode dan tes tidak membuktikan aturan pada commit target.

Findings:
- id: pu5-qa-s3-F1
  severity: medium
  path: docs/qa/2026-12-28-purchase-payment.md:101
  evidence: Catatan menyebut semua lokasi kode berasal dari `0a83ade9fb`. Pada WB1, `purchase-order.shared.ts:27` menunjuk daftar status, sedangkan filter Q2 ada di baris 41; tes WB1 juga tidak mencantumkan kasus Q2 yang menguji filter tersebut. Pada WB2, `payment.service.ts:182-183` menunjuk derivasi status, bukan perhitungan sisa yang kini ada di baris 187-188. Catatan WB2 juga menyatakan tes sisa pembayaran parsial belum ada, padahal tes AC26 memeriksa `remaining_amount` pada baris 279-298.
  fix: Perbarui lokasi kode WB1–WB24 agar menunjuk implementasi pada commit target. Untuk WB1, tambahkan rujukan ke filter Q2 dan tes yang mengujinya; untuk WB2, tambahkan tes AC26 dan hapus catatan yang sudah kedaluwarsa.

Coverage: Membaca QA report s3, README modul pembayaran, plan dan ledger, format QA, kode serta tes yang dirujuk, enam berkas security, dan catatan CODE r1/r2 pada `606ab87e0c`. Tidak menjalankan tes.

## Disposition

| Finding | Severity | Disposition |
|---|---|---|
| pu5-qa-s1-F1 | medium | Accepted. New AC2 test (term 2 `DUE_TODAY`, remaining 40.000.000; term 3 `SCHEDULED`, 15 days) in `fe23f745fc`, merged `556a4ec351`; BB2 cites it (`4ae7ec8bf4`) |
| pu5-qa-s1-F2 | low | Accepted. New AC3 test (term 2 `OVERDUE`, `days_to_due` -8; term 3 `UPCOMING`, 7) in `fe23f745fc`; BB3 cites it and says `days_to_due` is signed |
| pu5-qa-s2-F1 | low | Accepted. BB20 cites the AC20 test lines (`4ae7ec8bf4`) |
| pu5-qa-s2-F2 | low | Accepted. BB63 Expected and Actual state only what the tests prove; the live check is named as an API check, not a browser observation (`4ae7ec8bf4`) |
| pu5-qa-s3-F1 | medium | Accepted. Every WB and BB citation refreshed to `556a4ec351` and checked by script (each `file:line` exists; each cited test title sits on its line); WB1 cites the Q2 filter and tests; WB2 cites `remainingOf` and the AC26 test (`4ae7ec8bf4`) |
