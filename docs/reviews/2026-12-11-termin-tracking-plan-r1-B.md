# PLAN review r1 — slice B — termin-tracking S1

- Reviewed SHA: 62d774e58
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Spec: /tmp/purchase-termin-tracking/spec-plan-B-r1.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] T13 depends on the contract hand-off, and the named Vitest scripts cover the stated logic and UI test locations. T15 does not enumerate tests for every displayed field or preserve the removed tests’ proven rules; the QA rows also need clause-level coverage to satisfy the requested checklist.

Findings:
- id: F1
  severity: medium
  rule: L234
  path: docs/plans/2026-12-11-termin-tracking-s1.md:55
  evidence: T15 removes pay-term-dialog.test.tsx but does not state which rules it proved or identify replacement tests; the task’s coverage list names card labels, summary, history, permissions, and amend locking only.
  fix: List each removed test’s proved rules and name its replacement test, or retain the test when no replacement exists.
- id: F2
  severity: medium
  rule: L217
  path: docs/plans/2026-12-11-termin-tracking-s1.md:55
  evidence: ui.md:53 lists amount_idr for non-IDR POs, created_by, cancelled_by, and cancelled_at, but T15’s UI test cases only call out cancelled status and note, with no asserted rendered cases for these fields or the conditional IDR amount.
  fix: Add explicit rendered-value cases for every ui.md Elements field, including non-IDR amount_idr and actor/timestamp fields, or document why a listed value is not rendered.
- id: F3
  severity: medium
  rule: L268
  path: docs/plans/2026-12-11-termin-tracking-s1.md:61
  evidence: T21 requires one BB case per AC1–AC15, while several S1 ACs contain multiple clauses; for example ui.md:82 says AC1 covers default-today date, editable date, and rejection of future dates. The plan does not require a separate case for each clause.
  fix: Require a distinct BB case for each clause of each multi-clause AC, and enumerate the expected cases for AC1–AC15.

Coverage: AGENTS.md; .agents/prompt-review.md; .agents/skills/feature-plan/SKILL.md and references/plan-checks.md; docs/plans/2026-12-11-termin-tracking-s1.md; docs/modules/purchase/termin-tracking/README.md, ui.md, api.md, data.md, flow.md; requested PO frontend source paths; apps/web/package.json, vitest.logic.config.ts, vitest.ui.config.ts; named purchase PO tests; docs/qa/README.md.
Limitations: Read-only review only; no tests run as instructed.```

## Dispositions

- F1 (medium) — accepted. Note N7 lists the rules of the removed `pay-term-dialog.test.tsx` (document step
  only with the category `document` key, lines 24 and 33) and moves both cases to T14; the old API route
  cases map to T10.
- F2 (medium) — accepted. T15 now names a rendered-value case for every history field, `amount_idr` only on
  a non-IDR PO, and the empty text.
- F3 (medium) — accepted. T21 requires one BB case per AC clause (L268), with AC1 and AC7 written out.
