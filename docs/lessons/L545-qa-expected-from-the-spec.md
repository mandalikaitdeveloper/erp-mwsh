# L545 — A QA case passed on a defect, because its expected result copied the app

Date: 2026-12-16 · Area: review · Source: review · Status: active
Keywords: QA report, black box, expected, actual, ui.md, Kirim Ulang, Simpan & Lanjut

## Symptom

The QA report gave PASS to "Kirim Ulang closes the dialog". `lot-inspection/ui.md` says that "Simpan & Lanjut" opens the next lot.

## Cause

The case failed at first. The author then read an existing test for an Incoming with one lot. There the dialog closes, so the author
changed the expected result to match the app. The report listed the same behavior as an open finding.

## Rule

Write the expected QA result from the module docs before the run; a different app result is FAIL.

## Guard

The QA final review compares each expected result with the module docs. The test "after a lost answer, 'Kirim Ulang'" in
`incoming-count-dialog.test.tsx` covers the defect.

## Evidence

`docs/reviews/2026-12-16-qc-lot-quality-release-qa-r1.md`, round 2 (qa2-1).
