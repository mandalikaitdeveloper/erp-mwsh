# Forecast history backend security review

Scope: apps/api/src/modules/application/forecast and changed forecast history tests; pending diff against e83e9c77.
Skills: backend-security-review, backend-code-review, backend-testing, backend-export-csv; binding SOP catalog and architecture/Prisma review references inspected.
Findings: No unresolved blocking security finding in the reviewed backend diff. Review found missing capture size limits; those limits are now enforced before publication. Invalid stored payload/provenance and inconsistent idempotent context fail closed. A proposed cross-scope detail concern was withdrawn after verifying the existing live detail contract is General-only; archived Others resolves by captured slug.
Remediation: FG capture rejects more than 50,000 requested monthly cells; RM capture rejects more than 50,000 materials; the coordinator rechecks the captured count before creating an archive or finalizing engine rows. Readers map invalid stored data to FORECAST_HISTORY_UNAVAILABLE/409. Idempotent Finalize validates archive identity, supported versions, anchor, horizon/PO window and actor/time. Original exports delegate finalized anchors to captured data and validate selected RM membership against captured filters. Spreadsheet text prefixes are escaped and numeric cells remain integers.
Re-review: Inspected final route/controller/service boundaries, persistent transaction gates, capture/read/export paths, delayed run-chunk writers, reset/delete/WO/override/visibility guards, supplier deletion filtering and captured provenance. Every history route has an explicit read permission; controllers additionally enforce archive scope before returning rows or exports. Finalize routes bind scope server-side and use canonical shared validation. Mutating HTTP handlers retain authenticated actor identity and activity logging. Prisma queries and raw SQL use parameters; sort/ID/window inputs are validated. Capture uses a Serializable transaction with bounded retries, ordered gates and atomic publication. Stored rows have no dependency on current master membership; historical exports do not read current globals. No new upload, outbound network call, secret storage or logging of credentials was introduced. All guarded writer paths acquire a period gate before changing engine/period facts; global master settings remain editable because saved results use captured context. The capture cap rollback regression was observed failing before wiring the limits; final DB execution and broad quality gates remain owned by the root runner and are recorded in its verification ledger, not claimed by this read-only review.
Status: PASS

## Code Review Summary

✅ No unresolved blocking issues found after remediation in this review scope.

## Verification boundaries

This evidence records code/security review, not a replacement for integration tests, typecheck, build or browser verification. The reviewer ran no database/Redis runner. Root owns exclusive test-resource execution and final verification evidence. Browser verification remains excluded by the user's instruction.
