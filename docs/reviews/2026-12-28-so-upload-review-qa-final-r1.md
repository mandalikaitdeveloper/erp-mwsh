# QA final review r1 — so upload review

- Stage: CODE — QA final review (team mode), round 1, commit `5e1ee95d6a`
- Reviewer: codex:gpt-6-luna medium (cli, read-only)
- Spec: /tmp/so-upload-review/qa1.txt

## Reply (verbatim)

Verdict: REVISE  
Summary: **[Certain]** Laporan belum memenuhi aturan bukti white-box: beberapa sitasi tidak punya path lengkap atau judul tes dikutip dengan elipsis. **[Certain]** Diff yang diberikan juga tidak cocok dengan commit yang disebut laporan sebagai commit yang diuji; jadi hasil QA belum terikat jelas ke target review.

Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — White box testing
  path: docs/qa/2026-12-28-so-upload-review.md:44
  evidence: WB1, WB2, WB3, WB4, WB5, WB6, WB7, dan WB8 memakai path tes relatif atau nama tes tanpa path lengkap. Aturan meminta nama file tes dan judul tes persis, tanpa elipsis. WB10 juga mengutip judul dengan elipsis. WB9 tidak mencantumkan path kode `path:line`.
  fix: Cantumkan path tes dan judul tes lengkap untuk setiap baris. Tambahkan sitasi `path:line` pada WB9.
- id: F2
  severity: medium
  rule: -
  path: docs/qa/2026-12-28-so-upload-review.md:6
  evidence: Laporan menyatakan Head commit `324e634033`, tetapi diff yang disediakan berakhir pada `5e1ee95d6a`. Karena pemeriksaan dibatasi pada diff itu, bukti laporan tidak memastikan QA menguji commit target.
  fix: Ikat laporan ke commit yang ditinjau atau sertakan bukti bahwa `324e634033` dan `5e1ee95d6a` memiliki isi relevan yang sama.

Coverage: docs/qa/2026-12-28-so-upload-review.md; docs/qa/README.md; docs/qa/template.md; docs/plans/2026-12-28-so-upload-review.md; docs/reviews/2026-12-28-so-upload-review-be-security.md; docs/reviews/2026-12-28-so-upload-review-fe-security.md; docs/reviews/2026-12-28-so-upload-review-code-branch-r1.md (output terpotong); docs/modules/warehouse/stock-opname/README.md (output terpotong); /tmp/so-upload-review/review-5e1ee95d6a.diff (output terpotong)

Limitations: Belum dapat memverifikasi setiap sitasi baris kode dan keberadaan judul tes karena berkas sumber tidak dibuka langsung. Output review record, module README, dan diff terpotong. Review file plan-r1/r2 tidak dibuka.

## Disposition

- F1 accepted: every WB row now cites the full test path, line, and exact title; WB9 cites `upload-preview-table.tsx:18` and `:24`; WB10 drops the ellipsis.
- F2 accepted: the report names head `155174e44a` and states that the delta after the black box run changes only a test fixture.
