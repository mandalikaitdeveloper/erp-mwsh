# Purchase flow code review, round 5

- Stage: CODE, post-QA T25 delta
- Reviewer: AGY CLI 1.5.12, Gemini Hydrogen High
- Effort: high
- Author: Claude Code, Claude Sonnet Medium
- Reviewed commit: `4ed5c687d`
- Delta: `a658bf7a0..4ed5c687d`
- First attempt: no verdict; AGY print timed out after five minutes.
- Retry: completed with exit 0 and verdict `APPROVED`.

## Verdict

`APPROVED`. The review found no critical or medium issues. Browser QA must still confirm the sticky header geometry, section anchors, and mobile document width.

## Review findings

### Low 1: Shared Stepper callers may need their own containing block

- Evidence: `apps/web/src/features/purchase/po/components/form/po-wizard-chrome.tsx:12` makes the Purchase wrapper `relative`. Other `Stepper` callers may use horizontal overflow without that wrapper.
- Reviewer suggestion: position the shared StepLabel so its absolute screen reader label stays inside its own component.
- Disposition: accepted risk. T25 fixes the Purchase wizard only. A global primitive change could affect other modules and needs separate validation. The module scope stays limited to Purchase.

### Low 2: Unit tests do not measure the header observer or anchor margin

- Evidence: `apps/web/src/test/purchase/po/components/po-detail.test.tsx:805-808` checks the responsive sticky classes. It does not measure `ResizeObserver` or `scrollMarginTop`.
- Reviewer suggestion: mock `ResizeObserver` and assert the measured height and section margin.
- Disposition: accepted. `docs/conventions/testing-policy.md` assigns layout verification to browser evidence. The coordinator will verify the measured geometry and anchor positions at desktop and 390px widths.

## Accepted risk

The negative sticky inset depends on the shell padding and browser scroll behavior. `apps/web/src/app/(application)/route.tsx:147` sets `p-4 md:p-6` on the scroll container. Other browser engines may position sticky content differently. The current browser retest targets Chrome, which reproduced the original defect. T25 avoids a cross-module shell change. Revisit this risk if the supported browser matrix includes different sticky behavior.

## Verification evidence

- FE worker gate on source commit `9e13151fe`: 2,917 logic tests and 2,073 UI tests passed. Convention and architecture checks passed. Strict parity passed. Security scan passed for 121 files and one scope.
- FE comment-only commit `4ed5c687d`: `git diff --check` passed.
- Coordinator rerun on `4ed5c687d`: `bun run test:ui src/test/purchase/po/components/po-detail.test.tsx`; 52 tests passed.
- Browser QA on `4ed5c687d`: pending at review time. See `docs/qa/2026-11-19-purchase-flow-simplify.md` findings Q2 and Q3.

## Candidate lessons

- Check sticky positions in the actual padded scroll container. Unit tests cannot detect this geometry.
- Keep absolutely positioned screen reader labels inside the intended horizontal scroll container.
