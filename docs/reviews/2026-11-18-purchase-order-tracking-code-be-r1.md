# Backend CODE round 1 dispositions

Reviewed head `f402d9dc11d959e3214f7f867dca746c8bfc8bd4` from fork `317b3a7e0`. Builder Claude Code Sonnet. Reviewer Codex CLI `gpt-6.2-sol` with high effort. All three slices return REVISE.

| Finding | Disposition |
| --- | --- |
| Service 1, HIGH. Scoped parent and child reads span snapshots in `tracking.service.ts:148`. | Accept. Use one repeatable-read snapshot per tracking read. Pass its Prisma client through the scoped lookup, counts, children and receipt coverage. Cover an authorization or status transition with a separate connection at the read boundary. |
| Service 2, MEDIUM. Removed allocations bypass the reason check in `tracking.service.ts:478`. | Accept. Check previous and next confirmed item IDs. Require a reason when a changed resulting confirmed total still exceeds net ordered quantity. |
| Service 3, MEDIUM. An allocation bound also caps computed totals in `tracking.service.ts:494`. | Accept. Preserve the shared per-allocation bound. Remove the separate total cap and retain decimal arithmetic and reason enforcement. |
| Service 4, MEDIUM. Journal snapshots lack the affected entity slug in `tracking.shared.ts:255`. | Accept. Save the PO Item slug or shipment slug with audit snapshots. Preserve existing event IDs and support older snapshots. Coordinate display with FE. |
| Service 5, LOW. Missing shipments can return a reason error in `tracking.service.ts:596`. | Accept. Resolve a child within the PO before asking for a correction reason. Preserve lifecycle and replay behavior. |
| Service 6, LOW. Audit mapping substitutes labels for unknown persisted values in `tracking.shared.ts:340`. | Accept. Validate stored event types and use a data-integrity error when an event type is invalid. |
| Routing 1, MEDIUM. Tracking JSON reaches the global logger through `request.logger.ts:23`. | Accept. Omit tracking mutation bodies from accepted and rejected request logs. Retain request metadata. |
| Routing 2, MEDIUM. JSON parsing precedes a byte limit in `tracking.route.ts:60`. | Accept. Reuse bodyLimit after both permission checks and before JSON parsing. Set a limit that permits the maximum shared JSON payload. Verify requests with and without a declared length. |
| Routing 3, MEDIUM. Registration discards Hono RPC types in `tracking.route.ts:31` and the Purchase mounts. | Accept. Preserve the typed tracking registrations through AppType. Compile-check all eight methods and preserve sibling routes. |
| Routing 4, LOW. The create shipment API row omits replay status in `api.md:15`. | Accept in ARC task T18. Document 201 for creation and 200 for replay. Both return the same shipment DTO. |
| Tests M1. AB6 uses a QC count correction as evidence in `tracking.read.test.ts:114`. | Accept. Exercise an actual posted receipt reversal and observe its coverage and lifecycle effects. Keep QC correction evidence separate. |
| Tests M2. AB7 can finish without observing the intended lock waiter in `tracking.write.test.ts:424`. | Accept. Observe the exact holder and waiter. Release in finally and await both operations. Assert no shipment or journal row. |
| Tests M3. AB2 accepts any conflict in `tracking.write.test.ts:126` and `tracking.write.test.ts:521`. | Accept. Assert the specific stale-revision code, stored winner and single journal entry with two authorized actors. |
| Tests M4. Tracking tests omit rollback after a journal insert failure in `tracking.write.test.ts:289`. | Accept. Exercise one real transaction failure after the resource write. A synthetic actor with a longer ID can hit the journal ID width while retaining a valid audit email. |
| Tests M5. AB4 omits scope-before-page proof in `tracking.routes.test.ts:158`. | Accept. Put the newer inaccessible PO first and request a single result. Check the accessible row, totals and count. |
| Tests M6. AB5 only checks part of the existing Purchase response envelope in `tracking.routes.test.ts:417`. | Accept. Check the seeded raw list, detail and line responses for tracking fields. Record the actual coverage of exports and integration. |
| Tests M7. F6 omits correction reason and rejection from activity assertions in `tracking.routes.test.ts:239`. | Accept. Assert minimal descriptions and actor. Verify no extra event after replay or rejection. Keep request-logger verification separate. |
| Tests M8. Tracking cleanup affects shared fixtures in `tracking.fixture.ts:41`. | Accept. Limit cleanup to tracking-owned identifiers. Include relevant activity events and preserve child-first cleanup. |
| Tests L1–L4. Middleware ordering, GET status, replay and journal tie coverage. | Accept. Cover authorization before validation, raw response exclusions, replay DTO equality and deterministic ordering. |
| Tests L5–L8. Migration catalog, query shape, acceptance proxies and OWASP mapping. | Accept. Tighten catalog assertions, record the limits of structural tests, distinguish proxy evidence and align the security record with its checklist. |

The worker reported 98 tracking passes and a green API gate before this review. The reviewer used static evidence. ARC reran parity with zero errors and warnings.

Verdict: REVISE
