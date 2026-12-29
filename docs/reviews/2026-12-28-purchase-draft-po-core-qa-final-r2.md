# QA final review r2 — purchase-draft-po-core

- Reviewed commit: `f8ddeebf6e` (QA report after the r1 fixes; last code commit `cde4bdc15b`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; delta slices s1, s2, s4, s5, s6 (s3 APPROVED in r1) in detached review worktrees; `git status --short` empty after each run
- Verdict: APPROVED (only lows: s1, s2, s5 APPROVED; s4 and s6 one low each; a round with only lows counts as APPROVED, `orchestrator` review loop)

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| pu1-qa-s4-r2-F1 (BB38 claims the snapshot stays; the test asserts the version) | low | accepted: BB38 now claims what the tests assert (no write: `version` unchanged; the refused Priority keeps the line price and `version` 1) |
| pu1-qa-s6-r2-F1 (Q3 cites no review record) | low | accepted: Q3 now cites `docs/reviews/2026-12-28-purchase-draft-po-core-code-qafix-r1.md` (slice pu1-qafix-s1, focus `draft-history`) |

Both fixes change report text only; no round 3 (no new evidence to review).

## Reply — pu1-qa-s1-r2

Verdict: APPROVED

Summary: **[Certain]** BB1–BB13 memiliki sitasi yang ada pada commit ini, dan assertion yang dirujuk membuktikan nilai atau teks yang diharapkan. Temuan putaran pertama untuk BB12 sudah ditutup: laporan kini menjelaskan bahwa screenshot menunjukkan dua blocker, sedangkan tes membuktikan tiga.

Findings:
- None.

Coverage: BB1–BB13; tes dan baris sitasi yang dirujuk; perbaikan temuan s1 putaran pertama. Tidak menjalankan tes atau mengubah berkas.

## Reply — pu1-qa-s2-r2

Verdict: APPROVED  
Summary: **[Certain]** BB14–BB26 memiliki sitasi yang ada pada commit ini, dan tes yang dirujuk membuktikan hasil utama tiap baris PASS. Temuan putaran pertama BB14 sudah ditutup: tes kini memeriksa kunci yang hilang secara tepat serta teks penyebab untuk tiap PO gagal.

Findings:
- None.

Coverage: BB14–BB26; tes dan baris sitasi yang dirujuk; QA README; disposisi temuan pu1-qa-s2-F1 putaran pertama. Tidak menjalankan tes atau mengubah berkas.

## Reply — pu1-qa-s4-r2

Verdict: REVISE

Summary: **[Certain]** Temuan round 1 BB46 sudah ditutup: tes baru mengirim `unit_price: ""` dan memeriksa 400, jalur harga, harga master tetap, serta tidak ada PO tersimpan. BB38 masih menyatakan snapshot tetap, tetapi tes replace untuk kunci palsu hanya memeriksa versi draft; assertion itu tidak membuktikan nilai snapshot tetap.

Findings:
- id: pu1-qa-s4-r2-F1
  severity: low
  path: apps/api/src/test/purchase/po/po.draft-core.routes.test.ts:113
  evidence: Tes replace dengan `source`, `before`, `after`, `type`, `created_by`, atau `actor` hanya memastikan status 400 dan versi tidak berubah. BB38 juga mengklaim snapshot tetap, tetapi tes tidak membandingkan snapshot sebelum dan sesudah.
  fix: Simpan snapshot draft sebelum replace, lalu pastikan nilai snapshot tetap sama setelah respons 400; atau hapus klausa “snapshot stays” dari hasil BB38.

Coverage: Temuan BB46 round 1 dan penutupannya; BB38–BB48; tes yang dirujuk pada baris tersebut beserta assertion yang dikutip. Tidak menjalankan tes atau mengubah berkas.

## Reply — pu1-qa-s5-r2

Verdict: APPROVED  
Summary: **[Certain]** Temuan ronde pertama untuk BB70 sudah ditutup: tes rute kini memastikan `focus` dan `line` dihapus dengan `replace: true`, sambil mempertahankan parameter lain. BB49–BB72 memiliki sitasi yang cocok dan tesnya membuktikan hasil yang dilaporkan; tidak ada gap baru pada slice ini.

Findings:
- None.

Coverage: BB49–BB72, sitasi tes dan barisnya, penutupan temuan ronde pertama BB70, serta format QA. Tidak mengubah berkas atau menjalankan tes. `team:whoami` gagal karena `origin/staging` tidak terjangkau.

## Reply — pu1-qa-s6-r2

Verdict: REVISE  
Summary: **[Certain]** Baris WB dan bukti security terbaru cocok, dan temuan ronde pertama slice ini sudah ditutup. Q3 mencantumkan commit perbaikan, tetapi tidak mencantumkan review record yang diwajibkan.

Findings:
- id: pu1-qa-s6-r2-F1
  severity: low
  path: docs/qa/2026-12-28-purchase-draft-po-core.md:214
  evidence: Status Q3 menyebut commit `a3e65a6aba`, tetapi tidak menyebut review record. Review record yang ada harus dicantumkan agar temuan tetap dapat diverifikasi.
  fix: Tambahkan path review record yang mencakup Q3; pastikan berkas itu ada di `docs/reviews/`.

Coverage: White box WB1–WB32 dan sitasi kode/tesnya; Security review dan bukti review yang dirujuk; Findings Q1–Q18; Result dan Sign-off; QA format; ledger final verify; ronde pertama dan perubahan pada commit head.
