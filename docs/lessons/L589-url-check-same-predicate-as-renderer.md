# L589 — Check a URL with the predicate of the code that uses it

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: url, isSafeFileUrl, regex, parser, https, print, renderer, img

## Symptom

Finding S2-02 (medium) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: `https:/files.example.com/a.jpg` passed `isSafeFileUrl`, which parses the URL.
The renderer needs the literal `https://` prefix, so it printed a paste box, and the BA printed without that photo.

## Cause

Two predicates judged one URL. The service check used the URL parser; the renderer used a prefix regex.

## Rule

Refuse a URL with the predicate of the code that renders it; a URL parser and a prefix regex disagree.

## Guard

The service also refuses a link that `isPrintableImage` refuses, and the load script counts the images against `data-photos`.
Tests in `incoming-decision.service.test.ts` and `print-report-photo-load.test.ts`.

## Evidence

The fix commit of CODE branch r1; RED before the fix.
