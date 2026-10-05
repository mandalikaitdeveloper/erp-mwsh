# Changelog

## Unreleased

### Added

- Finished Goods supports `DISCONTINUE` and `NEW_LAUNCHING` statuses across
  forms, status changes, filters, badges, CSV and print. Deploy the additive
  PostgreSQL enum migration before using these values.
- FG Create/Edit can create forecast groups inline and select the returned
  group immediately, preserving product drafts. Existing Settings permissions
  and validation apply; group creation blocks competing product saves and
  explains that groups persist independently until the product is saved.
- Edit FG supports searchable forecast group and mirror-source controls with
  versioned attach, role/source changes, moves and detachment. Product and
  grouping changes save atomically; stale versions, mirror cycles and removing
  sources still used by other members are rejected.
- Finished Goods category/type and size filters use category slug and actual
  numeric size, persist in URL query parameters, and apply consistently to
  list totals, CSV and print rows. Existing ID filters remain compatible.

### Fixed

- Destructive API test setup rejects non-test/development PostgreSQL targets and
  shared development Redis databases before reset/FLUSHDB. Test launchers must
  set `NODE_ENV=test` before Bun loads environment files.
- Percentage forecast consumers no longer deduct stock twice in FG Need
  Produce, print and CSV. Accuracy error remains null. Runs persist atomically
  across chunks and report retryable concurrent changes; inactive Percentage
  fallback explains MODEL execution.
- Seed percentage repair now previews all parameter/group changes, respects
  current lifecycle status and user-owned groups, applies one verified
  transaction, and preserves timestamps on repeated no-op application.
- Restored whole-group ACUAN diagnostics while retaining per-role EDAR checks.
  Run dialogs refresh settings on opening; Growth drafts cannot save values
  into a different year while that year's query is pending or failed. Clearing
  an edited Growth month now saves null without modifying untouched months.
- FG list toolbar now bounds search width, places result count beside it,
  separates actions without a 2xl-only breakpoint, and consolidates secondary
  tools into one Aksi menu. Reduced spacing brings the table closer to filters.
  Print/export retain column pickers and accessible compact mobile labels.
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

- Forecast FG UI consumes the Percentage method from saved settings: run dialogs
  omit statistical model selection and explain group recalculation and draft
  replacement. FG/RM model choices use the statistical subset. Persisted
  Percentage rows expose gross/net meanings and prevent manual forecast/ratio
  and additional-safety edits; completed runs can display optional skip reasons.
  Percentage selection requires active FG Forecast, with visible validation
  errors when disabling FG while Percentage is selected.
- Forecast group bootstrap now reads bottle roles from the FG code first: codes
  starting `PP`, `PW` or `PU` are Main Bottles and codes starting `V` are
  Vials, each Vial mirroring the Main Bottle with the same family letter
  (`E`/`P`). Category is only a fallback, and `ext`, `parfume` and
  `perfume-intense` are now recognised bottle categories. The seed previously
  produced no Main Bottle or Vial at all (everything fell to Single); it now
  yields 37 Main Bottles and 41 Vials. Four vials (`V2E-MRF`, `V2P-MRF`,
  `V2E-THE`, `V2P-THE`) have no Main Bottle in their group and are flagged as
  ambiguous suggestions.
- **Breaking:** Forecast group member roles are renamed: `ANCHOR` is now
  `MAIN_BOTTLE`, `MIRROR` is `VIAL`, `FULL_ATOM` is `ATOMIZER`, and
  `INDEPENDENT` is `SINGLE`. UI labels are Main Bottle, Vial, Atomizer and
  Single, from one `FORECAST_ROLE_LABEL` map in `@erp/shared`. The migration
  `20261004000000_rename_forecast_roles` renames the Postgres enum values in
  place and rewrites role names inside stored `ForecastConfigHistory` snapshots
  so existing assignments and audit history stay valid. API clients sending the
  old names now receive a 422. Diagnostic code `NO_ANCHOR` and the
  `mirror_source_fg_slug` field keep their names; the source is now accepted only
  for `VIAL`.
- FG Create and Edit now share product fields, planning fields, dialog framing,
  and save controls. Create grouping occupies its own section, matching Edit.
  Product identity fields sit side by side on wider screens; required-field and
  code hints clarify entry. The form body scrolls separately from its header and
  footer, keeping actions accessible in the bounded dialog. Edit headers display
  product identifiers in uppercase.
- FG forecast-group and mirror-source selectors now reuse searchable selection
  dropdowns. Group search stays debounced/server-backed, pagination preserves
  the selected assignment, and mirror options search by FG code/name.

- Reconciled FG Builder specification and plan status with committed backend
  and frontend implementation. Verification reports distinguish historical
  evidence, current read-only browser results and verified isolated Save/grouping,
  paired RM/supplier persistence and issuance-to-forecast acceptance. Recorded
  forecast fixture prerequisites, whole-branch review closure and frozen-install
  diagnosis/fix; current PR CI remains a separate delivery gate.
