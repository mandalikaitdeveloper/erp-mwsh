# Forecast PERCENTAGE configuration activation

Scope: apps/web/src/features/forecast/settings/components/engine-settings-section.tsx and its existing GlobalSettingsPanel tests.
Skills: using-superpowers, start-feature, frontend-ui-design, frontend-testing, frontend-security-review, frontend-code-review, verification-before-completion.
Base: `fe7f37241a81c1e262316bb5e2cccef861d2b902` (`main`).
Branch: `feature/forecast-percentages`.
Authority: User explicitly requested activation without a specification or plan.
Execution: Inline, scoped configuration activation.

Findings: No security or code-quality findings in the production diff.
Remediation: Removed the hardcoded PERCENTAGE lock. Both engine buttons still
respect `canWrite`; existing Save/Growth controls retain their permission gates.
Re-review: Inspected the full working diff, existing method-change handler,
settings sidebar selection and persisted-mode initialization, shared setting
schema, backend settings mutation permission and FG runner setting lookup.
No credential, storage, redirect, HTML rendering, environment, schema, endpoint,
transaction or permission changes. Backend remains the authorization boundary.
Status: PASS

## Behavior and limits

Users with `forecast:settings` can select PERCENTAGE, exposing the existing
monthly Growth inputs and FG Grouping/Growth sidebar sections. Selecting a mode
changes the form draft; persistence still requires **Simpan Pengaturan**. No
database setting was changed during this task. Read-only users cannot switch
engines or save. Shared settings validation and service already accept
`MODEL | PERCENTAGE`, so API documentation needs no contract update.

The FG runner currently does not consume `forecast_method` or monthly Growth
values. Configuration availability is not proof of a percentage calculation
engine. That business implementation remains future Forecast discussion.
Historical specifications describing a disabled button describe their original
release; this activation supersedes that UI restriction only.

## TODO / delivery checklist

- [x] Create Forecast Percentages branch from current main.
- [x] Enable existing PERCENTAGE configuration controls.
- [x] Update existing tests and changelog.
- [x] Review production diff for frontend security and SOP compliance.
- [x] Record frontend check, test runs and build results with their limitations.
- [ ] Discuss and implement percentage calculation behavior separately.

## Verification

Baseline: GlobalSettingsPanel and SettingsPage tests, 29/29 PASS.
RED: Updated activation expectations failed twice against the hardcoded lock.
GREEN: GlobalSettingsPanel, SettingsPage and PercentageGrid, 48/48 PASS.
Frontend `bun run check`: PASS, conventions 0 errors/warnings, architecture
9/9 PASS and typecheck exit 0. Frontend `bun run build`: PASS, exit 0.
Working-tree security scan/evidence helpers: 0 findings, 0 evidence errors.
First full test run: 1549 PASS, 1 failure waiting for FG Edit group auto-select;
isolated rerun of that file: 16/16 PASS. Architecture also exceeded its 30-second
limit under concurrent workload but passed separately in 11.54 seconds.
A second default-worker suite reproduced these timing failures and was stopped.
Full-suite rerun with `--maxWorkers=2`: stopped with SIGINT (exit 130) after
the user questioned the excessive verification duration; no failures had been
reported by that run. Full-suite clean exit is not claimed. Scoped activation
tests, isolated FG tests, check/typecheck and build passed as recorded above.
Test timeouts and repository configuration were not changed.
Browser verification: skipped — user explicitly answered `no`.
TestSprite: skipped — not requested.
Rendered browser behavior and real persistence were not verified.
