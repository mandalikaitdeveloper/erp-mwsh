# Transfer UI design and plan review — round 2

Reviewed commit: `0bbc1caf0`. Reviewer: Claude Sonnet, medium, Orca. Verdict: CHANGES REQUESTED.

Accepted: specify prepared quantity and existing ledger at send; save and intermediate action boundaries; 422 field error envelope; no-reservation concurrency; partial edit validation; Decimal boundaries and missing balance; scope, replay, races, stale frontend data, and send error tests. Current-month balance semantics must agree with item options; implementation reuse must not constrain validation to search results.

The user asked to reject saving when stock is insufficient. The revised draft validates every edit, including note-only edits. Existing scope and idempotency precede the check. A new shared error schema is not assumed: the existing validation-error envelope supports field paths.

Execution mode, isolated environments, contract-lock executor, and backend reviewer remain execution gates. They are not required to be finalized before the plan is reviewed. User choice for backend reviewer is pending.
