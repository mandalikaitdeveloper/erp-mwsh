# QA final review r1 — purchase-draft-po-core

- Reviewed commit: `ef7d5f4689` (QA report `docs/qa/2026-12-28-purchase-draft-po-core.md`; last code commit `95f3040cdf`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; six slices (s1 BB1–BB13, s2 BB14–BB26, s3 BB27–BB37, s4 BB38–BB48, s5 BB49–BB72, s6 WB, Security, Findings, Result) in detached review worktrees; `git status --short` empty after each run
- Verdict: REVISE (5 low findings, 0 high, 0 medium); s3 APPROVED

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| pu1-qa-s1-F1 (BB12 screenshot shows 2 blockers) | low | accepted: the row now says the screenshots show 2 blockers and the tests prove 3 (QA report fix) |
| pu1-qa-s2-F1 (AC14 missing keys not exact; dialog cause texts) | low | accepted: test fix dispatched (ctx_6276b1937882) |
| pu1-qa-s4-F1 (BB46 empty price case) | low | accepted: test fix dispatched (ctx_6276b1937882) |
| pu1-qa-s5-F1 (BB70 URL clear not asserted) | low | accepted: route test dispatched (ctx_6276b1937882) |
| pu1-qa-s6-F1 (Q15/Q18 severity and owner; Result and sign-off) | low | accepted: Q15 and Q18 are low with an owner; the Result and sign-off are set after the final round |


## Reply — pu1-qa-s1

Verdict: REVISE

Summary: **[Certain]** BB1–BB13’s cited tests exist, and their assertions support the expected values. BB12 also cites a screenshot showing two blockers while its expected result says three.

Findings:
- id: pu1-qa-s1-F1
  severity: low
  path: docs/qa/2026-12-28-purchase-draft-po-core.md:77
  evidence: BB12 expects three blockers, but the cited `33-detail-blocker.png` is described as showing two. The component test does assert three blockers, so the PASS has test support; the screenshot citation conflicts with the row.
  fix: Remove that screenshot from BB12’s evidence or replace it with a screenshot showing all three blockers.

Coverage: BB1–BB13; cited test names and lines, expected-value assertions, and BB12’s reported screenshot contents.

## Reply — pu1-qa-s2

Verdict: REVISE  
Summary: BB14 tidak membuktikan kunci persyaratan yang hilang untuk kedua PO gagal. Tes layanan hanya memastikan daftar `missing` tidak kosong, sedangkan tes komponen hanya memastikan satu ID PO tampil.

Findings:
- id: pu1-qa-s2-F1
  severity: low
  path: apps/api/src/test/purchase/po/po.bulk-submit.service.test.ts:40
  evidence: Tes AC14 memeriksa `missing.length > 0`, bukan kunci yang hilang untuk masing-masing draft. Tes dialog yang dirujuk memeriksa `po-2`, tetapi tidak memeriksa teks penyebabnya.
  fix: Tegaskan daftar kunci yang diharapkan untuk kedua draft gagal di tes layanan, lalu tegaskan teks penyebab untuk setiap PO di tes dialog.

Coverage: QA README; QA report, termasuk Environment dan BB14–BB26; README modul dalam beberapa bagian; ui.md; plan dan ledger dalam beberapa bagian; tes dan sitasi yang dirujuk BB14–BB26. Tidak menjalankan tes atau mengubah berkas.

## Reply — pu1-qa-s3

Verdict: **APPROVED**

Summary: [Certain] BB27–BB37 punya bukti dengan test dan judul yang ada pada commit ini. Assertion yang dirujuk membuktikan hasil utama setiap AC, termasuk nilai, status, jumlah, atau teks yang disebutkan.

Findings:
- None.

Coverage: QA format; README dan `ui.md` modul Draft PO; baris BB27–BB37; seluruh test dan screenshot yang dirujuk pada baris tersebut.

## Reply — pu1-qa-s4

Verdict: REVISE  
Summary: [Certain] BB38–BB45 dan BB47–BB48 didukung tes yang cocok dengan kondisi dan hasil yang dilaporkan. BB46 menyebut harga kosong, tetapi tes yang dikutip mencakup `null`, `0`, dan `undefined`, bukan string kosong.

Findings:
- id: pu1-qa-s4-F1
  severity: low
  path: apps/api/src/test/purchase/po/po.draft-core.service.test.ts:171
  evidence: Tes `test.each` mencakup `null`, `0`, dan `undefined`; tidak mengirim `unit_price: ""`. Tes rute yang dikutip untuk BB46 hanya mengirim `null`, sehingga bukti belum mencakup seluruh Given BB46.
  fix: Tambahkan kasus `unit_price: ""` dengan `sync_master_price: true`, lalu pastikan respons 400 dan harga master tidak berubah; atau persempit Given BB46 agar sesuai dengan kasus yang diuji.

Coverage: QA report BB38–BB48; tes yang dirujuk pada baris tersebut; kutipan yang diklaim ada dan sesuai pada commit `ef7d5f4689`.

## Reply — pu1-qa-s5

Verdict: REVISE

Summary: **[Certain]** BB49–BB69 and BB71–BB72 have existing citations whose assertions support the reported results. BB70 passes for the link and focus behavior, but its cited test does not verify that `focus=` is cleared.

Findings:
- id: pu1-qa-s5-F1
  severity: low
  path: apps/web/src/test/purchase/po/components/po-form-page.test.tsx:464
  evidence: The test asserts that `onFocusHandled` runs once. It does not assert that the route removes `focus` from the URL; the cited browser screenshot shows focus, not URL cleanup.
  fix: Add a route test that asserts `focus` and `line` are removed after focus handling, then cite that assertion. Otherwise, remove the URL-clearing clause from BB70’s expected result.

Coverage: BB49–BB72; cited tests and assertion lines; applicable QA format, module BR/AC and UI details, and plan ledger. No files edited; no tests run. `team:whoami` could not verify team mode because `origin/staging` was unreachable.

## Reply — pu1-qa-s6

Verdict: REVISE  
Summary: [Certain] Baris WB, bukti security terbaru, review records, dan angka verify Q5 cocok dengan ledger final. Laporan masih `PENDING` meski verify hijau, dan Q15/Q18 tidak memenuhi format severity serta owner.

Findings:
- id: pu1-qa-s6-F1
  severity: low
  path: docs/qa/2026-12-28-purchase-draft-po-core.md:226
  evidence: Q15 dan Q18 memakai severity `note` serta owner `–`, padahal format QA menetapkan severity high/medium/low dan tiap finding harus memiliki owner. Baris sign-off 240 masih belum dicentang; Result tetap PENDING walau Q5 menyatakan semua verify exit 0.
  fix: Tetapkan severity dan owner untuk Q15/Q18, atau pindahkan catatan non-finding keluar dari tabel Findings. Cocokkan Result dan sign-off dengan verify hijau di Q5.

Coverage: White box WB1–WB32, Security review, Findings, Result dan Sign-off, prefix path Environment, `docs/qa/README.md`, serta ledger `verify | final` di plan. Tidak menjalankan tes atau mengubah berkas.
