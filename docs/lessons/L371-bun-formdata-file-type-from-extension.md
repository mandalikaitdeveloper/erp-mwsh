# L371 — Probe runtime File.type first

Date: 2026-12-02 · Area: backend · Source: execution · Status: active
Keywords: formData, File.type, mime, upload, bun, vnd.ms-excel, GetUploadedFile

## Symptom

T8 could not make AC6 fail first. A `.csv` part sent as `application/vnd.ms-excel` arrived in `GetUploadedFile` as `text/csv`. The discovery claim that the MIME list blocked Excel uploads was labeled [Likely] and did not hold on this runtime.

## Cause

Bun 1.4.5 `Request.formData()` sets `File.type` from the file extension and ignores the part `Content-Type`. Discovery took browser behavior from web sources and did not probe the server runtime.

## Rule

Probe the runtime multipart File.type before an upload design trusts it; Bun sets it from the extension.

## Guard

`apps/api/src/test/lib/get.file.test.ts` → "accepts a .csv sent as application/vnd.ms-excel and returns its bytes (AC6)" pins the behavior. ADR 0024 Context records the correction. No skill line yet.

## Evidence

Commit f607634f2 (T8), worker question and orchestrator answer in the plan ledger row T8 of `docs/plans/2026-12-02-csv-excel-sheets-compat.md`.
