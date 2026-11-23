# CODE review r4 — bugfix/po-list-infinite-autoload (plan mini 4)

- Reviewed commit: 42b67d426; delta `git diff 61782c027..42b67d426 -- apps/web`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort medium, `codex exec -s read-only`
- Scope: plan mini 4 (`docs/plans/2026-11-23-po-wizard-field-errors.md`), QA findings Q1/Q2

Verdict: REVISE

## Findings and dispositions

- r4-F1 (medium, FF01): `use-revalidate-field-errors.ts:16` re-validates only the changed path, so a form-level
  `superRefine` error on another path stays stale. **Accepted for the duplicate-RM case:** the issue sits on the later
  duplicate (`po.form.schema.ts:66`); changing the earlier line's RM leaves the later line's error shown. **Not
  reproduced for the exchange-rate pair:** each issue depends only on its own field, so fixing that field clears it.
  Fix: on a value change while any error is shown, re-validate every path that currently shows an error; add a
  regression test for the duplicate RM resolved from the first line.

## Candidate lessons

- A field-level re-validation must also cover errors that a form-level refinement puts on other paths (to confirm
  with the fix).

## Raw reply

Verdict: REVISE
Summary: [Certain] Field-level revalidation addresses the reported stale errors for ordinary fields, and the added tests exercise those reported symptoms. [Likely] It leaves form-level `superRefine` errors stale when a related field changes, because the hook triggers only the changed path.

Findings:
- id: F1
  severity: medium
  rule: FF01
  path: apps/web/src/features/purchase/po/components/form/use-revalidate-field-errors.ts:16
  evidence: `form.trigger(name)` revalidates only the changed field. `PurchaseOrderFormSchema` adds a duplicate RM issue to each `items.<index>.rm_slug` path and adds exchange-rate issues to `exchange_rate` or `exchange_rate_date`. For duplicate RM values, correcting one RM can leave the error on the other RM path; correcting an exchange rate date can leave its related rate error stale. The added tests cover simple required errors, but not these cross-field cases.
  fix: When a changed field has an error, revalidate the related form-level paths together, or validate the whole form while limiting updates to errors already displayed. Add regression cases for duplicate RM and the exchange-rate pair.

Coverage: Read all six delta files in full, the combobox error rendering, the plan’s Design and Ledger sections, QA rows BB10/BB12 and findings Q1/Q2, prior review r3, and the relevant frontend rules, forms skill, and testing policy. Checked test coverage against the reported required-message and stale-error symptoms, subscription cleanup, field-array paths, `setValue` notifications, custom error handling, and unchanged shared/server contract.

Limitations: Did not run tests or gates, as instructed. Did not run Git or inspect files outside the stated review scope, except the cited references.