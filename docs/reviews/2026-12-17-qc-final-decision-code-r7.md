# CODE review r7: the fixes of r6

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`)
Reviewed commit: 79320e730 · Delta base: 17bf11441
Verdict: REVISE. F1 and F3 of r6 are closed.

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F6 | high | An item leaves and comes back with another destination during an uncertain save. The next save sends the old destination as a change of QC | Fixed at the cause: a destination that QC did not change follows the stored one, also when a pending attempt ends. UI test |
| F5 | low | The message of a refused destination stays when the stored destination replaces it | Fixed: the message goes away with the value. UI test |

Each test failed before its fix. No other model read these two fixes.
