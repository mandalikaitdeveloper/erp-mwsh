# Review r8 — wo-signature (BR20 delta)

- Reviewed SHA: 4d91a81dec254d0b5320055db1ae3e88343ca244 (delta from 509426476e4ce96ea75222aa319f498ad1f82a8c)
- Reviewer: codex:gpt-6-luna, effort high, read-only, 2 slices
- Date: 2026-11-24

## Slice c1

Verdict: APPROVED
Summary: Tidak ditemukan temuan high atau medium pada delta yang ditinjau. Pemetaan kategori, ringkasan tanda tangan, akses baca, dan tampilan layar/cetak sesuai BR20.

Findings:
- None.

Coverage: Seluruh 12 file delta; kontrak `ResponseApproversSchema`; helper `viewSignOff`; route dan izin baca; komponen tanda tangan; jalur cetak; serta test AC36, AC37, pemetaan FFO/FP_LOCAL/FP_IMPORT, dan validasi skema. Meninjau aturan backend dan frontend yang relevan, termasuk otorisasi, sanitasi URL cetak, reuse, dan cakupan test.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi hasil runtime.

## Slice c2

Verdict: REVISE  
Summary: [Certain] BR20 is marked `planned` despite the recorded implementation and QA pass. The QA report also claims AC37 coverage without testing its stated import scenario, and has no white-box row for BR20.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/wo-signature/README.md:134
  evidence: BR20 ends with status `planned`, while the plan ledger records the API and UI fixes and QA pass at lines 220–222, and the QA report records R2-BR20 as PASS.
  fix: Change BR20’s status to `implemented`.
- id: F2
  severity: medium
  rule: -
  path: docs/qa/2026-11-23-wo-recommendation-signature.md:105
  evidence: R2-BR20 claims coverage of AC36 and AC37, but its scenarios use local candidates for both months. AC37 specifies unsigned or stale FP_IMPORT candidates.
  fix: Exercise the import scenario and record its result, or correct the claimed AC37 black-box coverage.
- id: F3
  severity: medium
  rule: -
  path: docs/qa/2026-11-23-wo-recommendation-signature.md:109
  evidence: The white-box table lists WB1–WB19, then moves to abuse cases at line 131. README line 179 requires white-box coverage through BR20.
  fix: Add a WB20 row with the code location and test evidence, or update the stated QA scope if white-box coverage is intentionally omitted.

Coverage: Compared the BR20 and AC36–AC37 wording in README, the API and UI design, candidates service and screen/print code, QA rows R2-BR20 and Q11, plan ledger entries, and lesson L273 against the lesson template.  
Limitations: Did not run tests or gates, as instructed. I checked recorded QA evidence, not the browser session itself.

## Dispositions

- c1: no findings (APPROVED).
- c2 F1 (medium): accepted. BR20 status set to implemented.
- c2 F2 (medium): accepted. R2-BR20 now states that AC37 ran live on the unsigned local path, and the import scenario is covered by the named route tests (no QA account holds an import key).
- c2 F3 (medium): accepted. WB20 added with the code location and the tests.
