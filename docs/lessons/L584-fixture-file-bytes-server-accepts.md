# L584 — A web fixture file has bytes the server accepts

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: fixture, file, jpeg, magic-bytes, DOCUMENT_FILE_INVALID, replay, AB26, L275

## Symptom

Finding F7 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md`: the AB26 hook tests sent files with the content `"x"`.
The server reads every file before the replay lookup (`readDecisionPhotos`) and refuses such a file with `DOCUMENT_FILE_INVALID`.
So the mocked post-replay codes could never come back for that request.

## Cause

The fixture copied the request shape (positions, references) but not the content check of `apps/api/src/lib/document-file.ts`
(magic bytes FF D8 FF for a JPEG). L275 covers keys and units; it named no file content.

## Rule

Give a web fixture file the bytes that the server accepts; the server reads file content before the replay lookup.

## Guard

The tests assert that each file starts with FF D8 FF and that the contents differ, as the API fixture `photoFile` builds them.

## Evidence

The fix commit of CODE fe r2; break-run with one-character files: both AB26 cases fail.
