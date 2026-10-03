# Changelog

## Unreleased

### Fixed

- FG Builder cancels the Next button's native click default before asynchronous
  validation, preventing an unintended product submission when navigation
  changes the button to Save. Added a regression test.
- Stabilized the PO unpay regression's activity ordering for timestamp ties;
  assertions remain intact.
- Stabilized the PO candidates error-state test by awaiting query notifications
  and cleaning up its client; added retry-success verification.
- Synchronized the lockfile's trusted dependencies with the existing manifest,
  restoring Bun 1.3.14 frozen installation without package-version changes.
- FG Builder now displays recipe-array validation errors and includes extra
  recipe materials in pairing-only Review. Paired quantities show the FG unit.

### Changed

- Reconciled FG Builder specification and plan status with committed backend
  and frontend implementation. Verification reports distinguish historical
  evidence, current read-only browser results and verified isolated Save/grouping,
  paired RM/supplier persistence and issuance-to-forecast acceptance. Recorded
  forecast fixture prerequisites, whole-branch review closure and frozen-install
  diagnosis/fix; current PR CI remains a separate delivery gate.
