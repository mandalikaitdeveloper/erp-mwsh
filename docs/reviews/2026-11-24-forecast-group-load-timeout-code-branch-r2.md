# CODE review r2 (delta): bugfix/forecast-group-load-timeout

- Stage: CODE delta (Bug tier), round 2
- Reviewed commit: `9522beabd` (delta `9c7feb805..9522beabd`; round 1 approved `9c7feb805`)
- Reviewer: codex:gpt-6-luna high, Orca worker `ctx_b98b7f093e7f`, detached review worktree (L274)
- Author: claude:opus-5-5
- Spec: `/tmp/forecast-group-load/review-code-r2.spec.md`; diff `/tmp/forecast-group-load/review-code-delta-r2.diff`

## Verdict

REVISE. "The bug evidence and plan record are consistent with the inspected code and logs. The lesson and skill
generalize the fix beyond rows that can be recreated from schema defaults."

## Findings

| ID | Severity | Path | Finding | Disposition |
|---|---|---|---|---|
| F1 | medium | `.agents/skills/backend-testing/SKILL.md:61`, L279 Rule | The rule tells agents to reset every singleton with `create({ data: {} })`. `PurchaseOrderApprovalPolicy` (`po_approval_enabled`) and `RecommendationReleaseSetting` (`released_at`) have a required field without a default, so the create would fail | Accepted. L279 rule, its index row, its Guard, and the skill bullet now cover only rows whose required fields all have schema defaults. For the other rows, each test file that writes the row sets it up in `beforeEach` or restores it in `finally` |

## Coverage

Reviewer: the delta diff; schema models `ForecastSetting`, `PurchaseOrderApprovalPolicy`, `RecommendationReleaseSetting`;
`sign-off.workflow.test.ts:329-333`; the approval-policy test setup; the lesson skill and template; the writing
standard; `lessons.ts check` (pass, fold threshold warning); the plan Record; the r1 record.

## Limitations

The reviewer ran no tests or gates, as the spec asked. The receipt fixture claims, the timings, and the multi-run
results came from the plan and the logs.
