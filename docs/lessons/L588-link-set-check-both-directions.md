# L588 — Check a link list against the printed set both ways

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: set, equality, extra, missing, links, print, BA, photos, integrity

## Symptom

Finding S2-01 (medium) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`: the BA print checked only for missing and doubled links.
A request for one photo with three links in the answer still printed.

## Cause

The check compared the answer size with itself and looked up each printed photo. Nothing compared the answer with the printed set.

## Rule

Compare a server list with the expected set both ways; a check of missing items alone lets extra items pass.

## Guard

`use.ba-hold-print.test.tsx` → "stops the print on an extra link". The hook compares the sizes of the answer, the link map, and
the printed set.

## Evidence

The fix commit of CODE branch r1; RED before the fix.
