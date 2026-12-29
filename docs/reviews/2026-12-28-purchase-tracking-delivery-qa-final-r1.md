# QA final review r1 — purchase-tracking-delivery

- Reviewed commit: `52fda104d7` (QA report commit `38e262c66f` plus the self-review rows)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high, `CODEX_HOME=~/.codex`; three slices in a detached review worktree; `git status --short` empty after the run
- Verdict: REVISE (s1: 1 medium; s2: 1 low; s3: APPROVED)
- Dispositions: pu4-qa-s1-F1 accepted, fixed as Q7 (`9c1f14d608`); pu4-qa-s2-F1 accepted, fixed as Q6 (BB25 rewritten with the API read of the revised clone PO)

## Reply — pu4-qa-s1

Verdict: REVISE  
Summary: [Certain] BB6’s PASS row does not prove the AC’s “minta pengganti” outcome. The cited test reopens the PO through a count correction, so the replacement decision’s effect remains unverified.  
Findings:
- id: pu4-qa-s1-F1
  severity: medium
  path: apps/api/src/test/purchase/tracking/tracking.open-list.test.ts:166
  evidence: The AC6 test seeds a receipt, applies `seedItemCountCorrection(..., 9_500)`, then checks `PARTIALLY_RECEIVED` and outstanding 500. It does not perform the PENDING follow-up’s “minta pengganti” decision.
  fix: Add a test that decides the PENDING follow-up as “minta pengganti” and asserts `PARTIALLY_RECEIVED` plus outstanding 500; cite that test in BB6.
Coverage: README AC1–AC18; QA format and plan; BB1–BB18; cited tests inspected for the reported gap, including `tracking.open-list.test.ts` and `tracking.shipment-packing-list.test.ts`. No files edited; no tests run.
## Reply — pu4-qa-s2

Verdict: REVISE  
Summary: [Certain] BB25 kurang bukti untuk nilai cetak setelah ETA direvisi. Bagian Environment tidak mencatat layar cetak atau nilai yang diamati, dan tes cetak yang dikutip memakai fixture terpisah.

Findings:
- id: pu4-qa-s2-F1
  severity: low
  path: docs/qa/2026-12-28-purchase-tracking-delivery.md:77
  evidence: BB25 menyatakan layar cetak diamati lewat browser, tetapi langkah browser di Environment tidak mencakup layar cetak. Tes `po-print.test.ts:185` memeriksa tanggal dari fixture statis; tes itu tidak menghubungkan revisi ETA pada PO ke nilai cetaknya.
  fix: Catat layar cetak dan nilai yang terlihat pada browser run, atau ubah BB25 agar hanya mengklaim hasil yang dibuktikan tes.

Coverage: Membaca BB19–BB53, Environment, format QA, serta aturan AC/BR/AB yang relevan. Mengecek kutipan tes dan asersi terkait BB25 pada commit `52fda104d7`; tidak menjalankan tes atau mengubah berkas.
## Reply — pu4-qa-s3

Verdict: APPROVED  
Summary: [Certain] WB1–WB34 cite matching code paths and tests at the reviewed commit. Findings, ledger rows, six security records, CODE reviews, Result, and sign-off agree.  
Findings:
- None.
Coverage: QA report WB1–WB34, findings and sign-off; module BR/AC/AB tables; plan ledger and final verify row; six security evidence files; three requested CODE review records; QA format.
