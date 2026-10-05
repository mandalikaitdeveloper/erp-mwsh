# Forecast monthly Growth display — review evidence

Scope: apps/web/src/features/forecast/components/{index,columns,forecast-month-cell}.tsx and apps/web/src/features/forecast/use.forecast-growth.ts.
Skill: frontend-security-review
Findings: No security issues found in the changed scope.
Remediation: None required.
Re-review: Completed against the working changes based on 7a03f7f3.
Status: PASS

## Security review

- Reuses `settingsQueries.percentages` and the existing Zod-validated Settings
  service through `apiFetch`. The backend endpoint remains gated by
  `forecast:read`; no new route, write action, or permission is introduced.
- Values render as React text. No HTML injection, redirect, credential storage,
  environment variable, or external connection is added.
- Queries run only for the visible years while active FG Forecast uses the
  Percentage method. Failed requests do not turn missing Growth into zero.
- The label identifies current Growth settings; it does not claim that these
  values were persisted with an older forecast run.

## Code Review

No issues found. F001/F005/F007 and FS1/FL1-FL3 are satisfied: strict inferred
types, no contract mirrors or coercion, existing query factory reuse, and
components consuming a read hook. Changed component files stay below 400 lines.

## Verification

- Baseline: 52 existing forecast component tests passed.
- RED: three new display/data-loading tests failed because Growth was absent.
- GREEN: 56 forecast component tests passed, including visible-year deduplication,
  positive/negative/zero values, missing values, MODEL gating, and request errors.
- `bun run check` in apps/web: conventions (0 errors/warnings), architecture
  (9 tests), and TypeScript passed.
- Full frontend suites: `bun run test:logic` passed 806 tests across 119 files;
  `bun run test:ui` passed 770 tests across 109 files.
- Security scanner plus evidence validation against the explicit changed-file
  set (including untracked source): no findings or evidence errors.
- `bun run build` in apps/web: passed; log at
  `/private/tmp/erp-growth-display-build.log`.
- Browser verification: skipped — user explicitly answered `no`.
- TestSprite: skipped — not requested.

Presentation refinement: the percentage now sits directly below the month and
above the forecast quantity, without a visible `Growth` prefix. The source
explanation remains in its title. After this refinement, the 56 focused
forecast component tests and `bun run check` passed again. The full-suite and
build results above precede this presentation-only refinement.

Visual parity with the legacy UI has not been verified in a browser.
