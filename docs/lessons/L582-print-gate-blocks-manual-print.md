# L582 — A print gate also blocks the manual print

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: print, gate, button, disabled, window.print, photo, load, print-report, manual

## Symptom

Finding F4 (medium) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md`: the r1 fix stopped only the automatic print.
The "Cetak / Simpan PDF" button and the browser print still worked before the photo check. A BA could print with a broken photo.

## Cause

The fix guarded the one path that the finding named (`window.print()` on load). From its first HTML, the page offered two
more paths: the toolbar button and the browser print.

## Rule

A gate on an automatic print must block the manual print from the first HTML until its check passes.

## Guard

A test in `print-report-photo-load.test.ts` clicks the print button before the photo check and expects no print. The page starts
as `photo-pending` with the button disabled.

## Evidence

The fix commit of CODE fe r2; break-run with the r1 renderer: 2 tests fail.
