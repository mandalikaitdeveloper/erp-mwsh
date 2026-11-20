# L204 — A multipart endpoint states its total body limit

Date: 2026-11-20 · Area: backend · Source: review · Status: active
Keywords: multipart, bodyLimit, S06, S22, upload, files, total size, api.md

## Symptom

DESIGN review r1 of `arrival-sj-document` (F2): `api.md` allowed 5 files of 50 MB each and named no total limit.

## Cause

The author copied the per-file limit of the single-file upload. Five files multiply it.

## Rule

When an endpoint takes several files, write the file count, the per-file limit, the total limit, and the `bodyLimit` in `api.md`.

## Guard

None yet. Candidate line for `file-upload` at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-design-r1.md`.
