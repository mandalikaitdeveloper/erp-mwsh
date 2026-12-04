# QA final review r1 — item UI revisions

Reviewed commit: f9d363cb3 · Reviewer: codex gpt-6-luna, effort medium, `codex exec -s read-only` · QA: claude-opus-5-5 for the QA holder Mikael

Verdict: REVISE  
Summary: BB1–BB38 mencakup AC1–AC38, dan ledger mencatat self-review SA, ARC, BE, FE, serta QA pada commit bernama. Namun, BB42 menyatakan PASS untuk hasil 429 yang laporan akui tidak dijalankan; tes wiring limiter tidak membuktikan respons 429.

Findings:
- id: F1
  severity: low
  rule: S15
  path: docs/qa/2026-11-30-item-ui-revisions.md:59
  evidence: BB42 mencatat “not run” karena limiter melewati `NODE_ENV=test`, tetapi hasilnya tetap “PASS”; bukti yang disebut hanya tes wiring kedua limiter.
  fix: Tandai BB42 sebagai tidak dijalankan atau belum terverifikasi, atau sertakan bukti runtime yang membuktikan 429.

Coverage: QA report, termasuk tabel Black box, White box, Security review, Findings, dan Sign-off; plan bagian Execution Context dan Ledger; README Business rules, Acceptance criteria, dan Abuse cases; security evidence BE dan FE; CODE review r1–r3. Spot-check tes AC12, AC15, AC19, AC35, dan AC37: semuanya ada dan sesuai dengan klaim yang diperiksa.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Tes AC lain tidak diperiksa satu per satu; pemeriksaan cakupan menggunakan pemetaan ID pada QA report.

## Disposition

- F1 (low): accepted and fixed. BB42 now holds a live run against the dev API, where the limiter is active: calls 1–30 answered 200 and calls 31–32 answered 429 (2026-11-30). A round with only a low finding counts as APPROVED (review-loop step 6).
