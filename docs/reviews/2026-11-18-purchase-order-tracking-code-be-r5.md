# Backend CODE round 5 dispositions

Reviewed `68723060fdf88ddb7b1d551b3e5c34b0a7cae50c` against `e0b57325a`. The two static slices returned REVISE. The findings concern tests and evidence. The user approved continuing the review until approval.

| Finding | Disposition |
| --- | --- |
| MEDIUM: Snapshot reader identity still depends on the timing of other sessions. | Use test-only instrumentation to capture the backend PID from the actual reader transaction. Keep the PostgreSQL lock, isolation level, and assertions. |
| MEDIUM: The multi-reader negative case can pass without both readers reaching the lock. | Make the test deterministic or replace it with an assertion that proves the exact reader is selected. Await all started reads before fixture cleanup. |
| MEDIUM: Final clean-head scan output needs a traceable report. | Capture it outside the scanned commit. Include full base and head, command, worktree state, output, and exit. Give the next reviewer that report as input. |
| MEDIUM: Several changed suites still have only precommit evidence. | Run the affected suites in one serial invocation on the committed test source. Record the SHA and output. |

Preserve the production source and the full gate result recorded on `cde5b8707`. The two review outputs are in `/tmp/purchase-tracking/be-code-r5/`.

Verdict: REVISE
