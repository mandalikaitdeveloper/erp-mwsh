# Backend CODE round 3 dispositions

Reviewed `cde5b8707f69769682b143aa455e195b926ffbae` against `100e7aec0`. Claude Sonnet built the track. Two independent Codex slices returned REVISE. The findings concern test coverage and evidence.

| Finding | Disposition |
| --- | --- |
| MEDIUM: Snapshot waiter can match another reader of the child table. | Accept. Bind each test to its actual reader or use an explicit test seam. Preserve the real database snapshot check. |
| MEDIUM: Partial fixture cleanup can lose IDs needed for retry. | Accept. Keep all needed IDs until cleanup succeeds, or make cleanup atomic. Preserve shared sequences. |
| MEDIUM: Activity filtering misses extra events under the wrong actor. | Accept. Check records after the global baseline that match either the actor or the fixture PO identifiers. |
| MEDIUM: Scan evidence omits the full base, head, and worktree state. | Accept. Bind each reported scan to its clean source and recorded output. |
| LOW: Logger test does not require metadata for each rejection. | Accept with the test batch. Match all three expected method, path, and status combinations. Assert that each omits the body. |
| LOW: Readiness fault assertion accepts any error. | Accept with the test batch. Assert the injected fault reaches the caller. |
| LOW: Evidence overstates DTO assertions and closure of ARC work. | Accept. Describe representative DTO checks. Keep ARC T18 pending. |

Typed RPC response inference remains superseded. The database constraint remains deferred. The coordinator observed gate exit 0 on `cde5b8707`, with 31 architecture passes and clean typecheck. Raw review outputs are in `/tmp/purchase-tracking/be-code-r3/`.

Verdict: REVISE
