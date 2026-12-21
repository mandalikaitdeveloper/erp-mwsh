# L581 — A printed script test runs in a frame on the jsdom load

Date: 2026-12-19 · Area: frontend · Source: execution · Status: active
Keywords: jsdom, iframe, load, print, script, runScripts, vitest, dispatchEvent, print-report

## Symptom

The first harness of `print-report-photo-load.test.ts` (CODE fe r1 F4) ran the printed script in the test window and called
`dispatchEvent(new Event("load"))`. Every case failed with `expected "Mock" to be called 1 times, but got 2 times`, also in a frame
after its blank load.

## Cause

jsdom fires the load event of a frame window again after the test writes the page into it. A manual dispatch adds a second load,
so the script's handler runs twice. In the shared test window, the handlers of earlier tests also stay registered.

## Rule

Run a printed page script in a jsdom frame on its own load; a manual load dispatch runs it twice.

## Guard

The comment in `open()` of `apps/web/src/test/lib/print-report-photo-load.test.ts`. A case that expects no print also checks the
`photo-missing` class that only the handler sets, so a missing load cannot pass. No skill line yet.

## Evidence

Commit `95604af64`; `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md` → Dispositions F4.
