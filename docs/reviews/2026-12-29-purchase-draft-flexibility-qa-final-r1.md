# QA final review: purchase draft flexibility

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (T74, `.agents/prompt-review.md` → Team mode)
- Branch: `feature/purchase-draft-flexibility`, base `a26f39deb5` (staging); code evidence at `34fd0f9631`
- QA holder: Mikael (claude:opus orchestrator). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `ba3148476a` (round 3)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `4e6682f726` | qa1-A (ledger, coverage, records), qa1-B (citations, claims, missed defects) | REVISE | qa1-A-F1 medium: 8 track self-review rows missing; qa1-B-F1 low: LQ1 status vs BB79; qa1-B-F2 low: report head |
| 2 | `9f1da882da` | qa2 (delta) | REVISE | qa2-F1 medium: QA self-review row without a result; qa2-F2 low: reviewed report SHA not named |
| 3 | `ba3148476a` | qa3 (delta) | APPROVED | – |

All findings were docs-only and were fixed in `9f1da882da` and `ba3148476a`. qa1-B sampled 18 test citations; all resolved.

## Reviewer output (verbatim)

### qa1-A

```text
Verdict: REVISE
Summary: [Certain] Matriks QA memuat AC1–AC21, AC23–AC44, AC46, AB1–AB9, dan BR1–BR27. Ledger belum mencatat self-review untuk semua track BE dan FE.

Findings:
- id: qa1-A-F1
  severity: medium
  rule: docs/team.md → Review rules 1; plan ledger
  path: docs/plans/2026-12-29-purchase-draft-flexibility.md:499
  evidence: Ledger mencatat self-review untuk FE basis dan BE basis, mark, serta read. Saya tidak menemukan baris self-review untuk BE supplier, merge, split, integration; FE supplier, merge, split, marks; atau QA. Beberapa baris dilaporkan dalam instruksi per-task, tetapi itu tidak menggantikan ledger row bernama dengan commit.
  fix: Tambahkan ledger row `self-review BE` dan `self-review FE` untuk setiap track yang hilang, masing-masing dengan commit self-review dan bukti. Tambahkan juga row `self-review QA` dengan commit yang mencatat pemeriksaan QA.

Coverage: Memeriksa ledger dan indeks BB/WB di QA report; seluruh AC yang diwajibkan, AB1–AB9, dan BR1–BR27 hadir. Memeriksa aturan format report dan status review/security. Sampel rujukan test mencakup BE, FE, dan shared.
Limitations: Tidak memeriksa seluruh test title atau setiap rujukan `path:line`; tidak menjalankan test, gate, atau live QA.
```

### qa1-B

```text
Verdict: REVISE  
Summary: [Certain] Sampled test citations resolve to the stated test titles and lines. The QA report contradicts its own BB79 evidence and does not identify the reviewed head commit `4e6682f726`.

Findings:
- id: qa1-B-F1
  severity: low
  rule: docs/qa/README.md; docs/ai-development-flow.md §7
  path: docs/qa/2026-12-29-purchase-draft-flexibility.md:195
  evidence: The LQ1 finding says the live re-check screenshot is pending, but BB79:131 cites two post-fix screenshots and marks the row PASS. This leaves the finding status and live evidence inconsistent.
  fix: Mark the screenshot re-check complete in the finding, or remove the post-fix live PASS claim and classify BB79 accordingly.
- id: qa1-B-F2
  severity: low
  rule: docs/ai-development-flow.md §7; QA evidence traceability
  path: docs/qa/2026-12-29-purchase-draft-flexibility.md:5
  evidence: The report names `34fd0f9631` as its code head, while this review targets `4e6682f726`. The report says later commits are docs-only, but its evidence does not identify or establish that relationship to the reviewed commit.
  fix: Update the report’s head and evidence scope to the reviewed commit, or state the exact docs-only commits that separate them and retain the code evidence commit.

Coverage: Read the QA report, its BB79 and WB1 entries, the LQ1 CODE review, relevant implementation lines, and sampled API/web test citations across supplier change and history. Verified 18 cited test titles at their reported file lines.  
Limitations: Did not run tests or inspect live screenshots because the cited screenshots are outside the repository. Did not verify every citation or the full branch diff.
```

### qa2

```text
Verdict: REVISE  
Summary: Enam track BE dan FE yang hilang kini punya ledger row dengan evidence file berstatus PASS. LQ1 cocok dengan BB79; self-review QA belum tercatat sebagai selesai, dan head report belum menyebut SHA yang ditinjau secara eksplisit.

Findings:
- id: qa2-F1
  severity: medium
  rule: docs/team.md → Review rules 1; plan ledger
  path: docs/plans/2026-12-29-purchase-draft-flexibility.md:592
  evidence: Row `self-review QA` masih berstatus `–` dan menyatakan “QA final review next”. Baris ini tidak mencatat hasil self-review QA pada commit yang ditinjau atau bukti PASS.
  fix: Tambahkan row self-review QA yang mencatat SHA `9f1da882da`, pemeriksaan QA, dan bukti hasil PASS.
- id: qa2-F2
  severity: low
  rule: docs/ai-development-flow.md §7; QA evidence traceability
  path: docs/qa/2026-12-29-purchase-draft-flexibility.md:5
  evidence: “the commit of this report” tidak menyebut SHA report yang ditinjau, `9f1da882da`. Pernyataan scope juga memakai `HEAD`, sehingga pembaca tidak dapat mengaitkan klaim itu secara eksplisit dengan commit review ini.
  fix: Cantumkan `9f1da882da` sebagai head report, lalu nyatakan scope bukti dan commit docs-only yang memisahkannya dari `34fd0f9631`.

Earlier findings: qa1-A-F1: open — baris self-review QA belum mencatat hasil dan bukti PASS. qa1-B-F1: closed — LQ1 menyatakan live re-check PASS dan BB79 mencantumkan dua screenshot. qa1-B-F2: open — head report belum mencantumkan SHA target secara eksplisit.
```

### qa3

```text
Verdict: APPROVED  
Summary: Delta hanya mengubah ledger dan laporan QA. Kedua perubahan menutup finding round 2, dan delta tidak menambahkan cacat.

Findings: None

Earlier findings: qa2-F1: closed — ledger mencatat SHA `9f1da882da`, pemeriksaan QA, dan hasil PASS. qa2-F2: closed — laporan menyebut commit yang ditinjau, `9f1da882da`, serta batas bukti kode dan perubahan docs-only.
```
