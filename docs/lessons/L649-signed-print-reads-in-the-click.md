# L649 — Read the data of a signed print in the click

Date: 2026-12-22 · Area: frontend · Source: review · Status: active
Keywords: print, signed, Berita Acara, stale cache, retry, print-host, 403, 404, FS01

## Symptom

CODE review rounds 2 and 3 of the fe track: "Unduh BA" printed the texts of the loaded detail after another save. After the first fix, a 404 waited for the app retry in a hidden tab. A 403 left the old detail on the page.

## Cause

The print took its data from the query cache. TanStack Query pauses a retry while the page is hidden, and the print tab hides the page. The print read used its own query key, so its refusal did not reach the page.

## Rule

Read a signed print in its click, without retry; on 403 or 404 read the open page again.

## Guard

`apps/web/src/test/qc/incoming/use.ba-hold-print.test.tsx` and `incoming-detail-ba.test.tsx` cover the fresh read, one request per click, and the refresh after 403 and 404.

## Evidence

Findings `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r2.md` R2-1 and `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r3.md` R3-1, R3-2; fixes `9af6befa1` and `2fa627ca6`.
