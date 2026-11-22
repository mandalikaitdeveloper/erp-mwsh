# Backend CODE round 2 dispositions

Reviewed head `100e7aec088763e149f1c0557f899bf726c31071` against `f402d9dc1`. Builder Claude Code Sonnet. Independent reviewer Codex CLI with high effort. All four slices returned REVISE.

| Finding | Disposition |
| --- | --- |
| Routing: RPC responses lose DTO and status inference. | Superseded. The approved API design requires typed route registration through the existing RPC entry. R1 already covers all eight methods. H04 requires mapped DTOs. H05 requires the standard response helper and correct HTTP status. Keep the standard helper and runtime response checks. The frontend uses `apiFetch` and `@erp/shared`. |
| Routing: body limit missing from API records. | Fix in ARC T18. Record 256 KiB and 413 on all three mutations. Record 201 creation and 200 replay. |
| Logic: database can accept an invalid journal target and operation pair. | Defer database hardening. The three application write paths use valid pairs. The read guard reports invalid stored data through a generic integrity error. A database constraint needs a separate migration and existing-data check. Keep that work outside this locked contract. |
| Tests: snapshot synchronization accepts unrelated lock waiters. | Fix in BE. Match the holder PID and expected child query before releasing the lock. |
| Tests and evidence: declared and streamed body paths are not distinguished. | Fix in BE. Assert header presence and byte count on one request. Assert absence on the stream request. Update evidence after both pass. |
| Tests: AB7 uses create and readiness can hang if the holder fails. | Fix in BE. Reject readiness on holder failure and guarantee cleanup. Test shipment PATCH and verify revision, allocation, and journal stay unchanged after denial. |
| Tests and evidence: raw PO-only checks omit lines and use a tracking writer. | Fix in BE. Check raw list, detail, and lines with the PO-only token. Match the evidence to the assertions. |
| Tests: activity assertions can miss unexpected records. | Fix in BE. Capture the actor's baseline activity ID and inspect all later actor records. |
| Tests: fixture cleanup can remove shared sequences and lose retry state. | Fix in BE. Preserve shared sequences. Remove registry IDs after successful cleanup. |
| Tests: rejection logger cases can miss the body path. | Fix in BE. Set Content-Length and assert metadata remains without the body. |
| Tests: inventory ignores all ALL registrations. | Fix in BE. Exclude only the expected middleware entries. |
| Evidence: security result lacks the scanned commit and worktree status. | Fix in BE. Record the scan head, clean worktree, and output reference. Identify the source commit for each verification run. |
| Evidence: summary marks ARC work as complete. | Fix in BE. Report the backend fixes and leave ARC T18 pending. |

Raw outputs are in `/tmp/purchase-tracking/be-code-r2/`. The review was static. Builder evidence reports an API gate pass, 138 tracking and logger tests, 12 migration regressions, and a security scan pass. Integrated parity and QA remain pending.

Verdict: REVISE
