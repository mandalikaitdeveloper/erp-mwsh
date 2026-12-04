# QA final review r1 — item purchase csv (S2B)

Reviewed SHA: f033c0372 · Reviewer: codex-cli 0.172.0, gpt-6-luna, effort medium, `-s read-only` · QA holder: Mikael · Date: 2026-11-29

```text
Verdict: REVISE
Summary: [Certain] Ada temuan medium pada ledger self-review, bukti tes QA, dan format bukti security FE. CODE branch r2 berstatus APPROVED, tetapi syarat review QA belum seluruhnya terpenuhi.

Findings:
- id: F1
  severity: medium
  rule: Review rules 1
  path: docs/plans/2026-11-29-item-purchase-csv.md:147
  evidence: Ledger memuat self-review BE, FE, dan QA, tetapi tidak memuat baris `self-review SA` atau `self-review ARC` dengan commit bernama.
  fix: Tambahkan kedua baris self-review beserta commit dan bukti pemeriksaannya.

- id: F2
  severity: medium
  rule: docs/qa/README.md — White box testing
  path: docs/qa/2026-11-29-item-purchase-csv.md:46
  evidence: BB28 merujuk “O7 baseline backend-verify”, bukan file tes. WB1–WB17 juga mencantumkan label AC/AB, tetapi tidak menyebut file tes; contohnya WB1 hanya menulis `AC1, AC2`.
  fix: Cantumkan file tes nyata dan judul tes berlabel AC/BR pada bukti BB28 dan setiap baris WB.

- id: F3
  severity: medium
  rule: Security evidence format — Status
  path: docs/reviews/2026-11-29-item-purchase-csv-fe-security.md:86
  evidence: File FE berakhir dengan `- Dependencies: none changed.` Baris `Status: PASS` ada di bagian awal, bukan sebagai satu baris terakhir.
  fix: Pindahkan satu baris `Status: PASS` ke akhir file.

Coverage: Saya memeriksa AGENTS.md, aturan QA dan team, laporan QA, README modul (AC1–AC28, BR1–BR16, AB1–AB7), bagian ledger plan, semua 12 file review branch, serta judul tes yang dirujuk. Security BE berakhir dengan `Status: PASS`; CODE branch r2 ditutup APPROVED; laporan tidak menunjukkan password, token, atau cookie. Diff stat berisi tiga file yang dinyatakan. `team:whoami` gagal karena `origin/staging` tidak terjangkau.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review ini terbatas pada commit dan artefak yang diminta.```

## Dispositions (fix commit 98432b87e)

- F1 (medium): partly rejected with evidence. The rows `self-review SA` (plan line 114, e0cc54d52 → 9628a8747) and `self-review ARC` (line 118) exist. Accepted part: the ARC and QA rows named no SHA; they now name `5c41f99c6` and `f033c0372`.
- F2 (medium): accepted. Every WB row and BB28 now name real test files with their AC labels.
- F3 (medium): accepted. The fe evidence now ends with its one `Status: PASS` line. `check:security` rerun: `security-quality: PASS (77 changed files, 2 security scope(s))`.
