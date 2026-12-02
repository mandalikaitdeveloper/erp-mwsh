# L404 — bodyLimit on every upload route

Date: 2026-12-02 · Area: security · Source: security · Status: active
Keywords: bodyLimit, GetUploadedFile, formData, multipart, S06, chunked, upload, import

## Symptom

The be security review T11 found F-01 (medium): the supplier, fragrance, FG, and RM import preview routes had no `bodyLimit`. A chunked multipart body without `Content-Length` is read in full before the 10 MB check.

## Cause

`GetUploadedFile` checks `Content-Length` and then the file size, but `c.req.formData()` buffers the body first. Only the issuance and stock opname routes had a route `bodyLimit` (S06).

## Rule

Put bodyLimit on every route that calls GetUploadedFile; formData buffers the whole body before its size check.

## Guard

413 route tests on each preview route (T11 continuation, commit 31425cc42). No arch test yet for a `GetUploadedFile` caller without `bodyLimit`.

## Evidence

`docs/reviews/2026-12-02-csv-compat-be-security.md` F-01, commits 31425cc42 and f7b6adb21.
