# QA final review r2 — item S3b-1 RM Recommendation

- Reviewed commit: 5e760324e (delta 49c8e8a98..5e760324e: QA report fix and the r1 record)
- Reviewer: Codex CLI, gpt-6-luna, effort medium, `codex exec -s read-only`
- Previous round: docs/reviews/2026-12-09-item-s3b1-rm-recommendation-qa-r1.md
- Result: REVISE (1 medium). Review cap 2 of the task reached; the finding goes to the orchestrator.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] F1 dari ronde pertama belum terselesaikan. BR8 secara eksplisit mensyaratkan satu kolom “Stok”, sedangkan bukti live S1(c) mencatat tidak ada header “Stok” dan dua header terkait stok.

Findings:
- id: F1
  severity: medium
  rule: BR8
  path: docs/qa/2026-12-09-item-s3b1-rm-recommendation.md:68
  evidence: BR8 di `docs/modules/forecast/rm-items/README.md:159` mensyaratkan satu kolom “Stok”. `screens.md` S1(c) mencatat header “NET STOCK” dan “STOK + OPEN PO”, tanpa header “Stok”; laporan mengakui bukti itu, tetapi menyebutnya ekspektasi skrip yang keliru. Bukti yang dikutip tidak membuktikan syarat satu kolom terpenuhi pada layar FFO.
  fix: Jangan tutup F1 sebagai kesalahan skrip. Catat ketidaksesuaian terhadap BR8 sebagai temuan, lalu selaraskan implementasi atau aturan dan bukti QA sebelum menetapkan PASS.

Coverage: Laporan QA dan delta ronde 2; disposisi F1–F3 pada review ronde 1; BR8, AC10, dan `ui.md`; `planning-navigation.ts:6`; tes `item-identity.test.tsx:114`; `rm-forecast.read.shared.ts:253-254`; `rm-planning.schema.ts:21-26`; ringkasan `git diff af3e2dae0..0ce3b1e58`; bukti layar `screens.md`.  
Limitations: `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau. Saya tidak menjalankan tes atau gate, sesuai instruksi.
## Dispositions (QA)

- F1 (medium, BR8 "One 'Stok' column") — accepted as an open finding. BR8 (`docs/modules/forecast/rm-items/README.md:159`) and the `ui.md` wireframes name a "Stok" column; the group tables have none. QA's reading (one Stok value in the Net Stock cell, AC10 passes) is an interpretation of a business rule, which belongs to SA/ARC, not QA. The report now holds Q1 as medium, open, with Result FAIL and the sign-off pending. Resolution options: (a) FE adds a "Stok" column to the group tables; (b) SA/ARC reword BR8 and `ui.md`. QA then reruns BB2, BB11, BB15 and the QA final review on the new head.
- r1 F2 and F3: fixed in 5e760324e; r2 reports no remaining issue for them.

Candidate lessons: when a BR names a column, the QA script and the UI test both assert the header text; a "one value" test does not prove "one column" (Q1).
