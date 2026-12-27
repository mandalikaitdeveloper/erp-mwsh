# CODE review r1 — purchase-payment be-reminder

- Reviewed commit: `1dd74b60b8` (diff `207bbd2262..1dd74b60b8`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca worker)

## Reply — pu5-berem-c1-s1

Verdict: APPROVED  
Summary: No high or medium findings remain. The reminder job uses a repeatable schedule, retries, a Redis `SET NX` lock released in `finally`, and database uniqueness for repeat and parallel runs.

Findings:
- None.

Coverage: Read the required instructions, purchase payment module docs, full plan including Ownership and T18–T22, the supplied diff, and the listed changed files. Checked the queue, worker registration, candidate paging, reminder stages, recipient permissions, transactional writes, migration constraints, reset ordering, and tests. Integrity scenarios: idempotency (same-day and parallel runs); race conditions (parallel run and unique-key backstop); N+1 (paged candidate reads, per-category recipient queries, chunked inserts). OWASP coverage: idempotency—found and covered; race conditions—found and covered; N+1—checked, none; A01—checked, none; A02—n/a, no route or security configuration change; A03—n/a, no dependency change; A04—n/a; A05—checked, none; A06—checked, none; A07—n/a; A08—checked, none; A09—checked, none; A10—checked, none; API1–API3—n/a, no route; API4—checked, none open; API5—n/a, no route; API6—n/a; API7—n/a; API8—n/a; API9—n/a; API10—n/a. Checked the backend-jobs and backend-auth checklists and the testing policy. No tests or gates were run, as requested.

Limitations: Runtime behavior and test results were not independently verified because the review instructions prohibited running tests or gates.

## Reply — pu5-berem-c1-s2

Verdict: APPROVED  
Summary: [Certain] I found no open high or medium findings in the be-reminder track. The reminder job, recipient fan-out, reset ordering, tests, and worker registration match the reviewed plan and applicable rules.

Findings:
- None.

Coverage: Read AGENTS.md, CLAUDE.md, docs/product-context.md, the purchase/payment module docs, the full plan including Ownership and be-reminder ledger rows, the full saved diff, and every listed changed file. Reviewed backend rules and the backend-code-review, backend-security-review, backend-auth, and testing-policy checklists. Checked the requested integrity scenarios: repeated and concurrent runs for idempotency; parallel runs and unique constraints for races; paged candidate reads and batched recipient queries for N+1.

### Coverage (owasp.md)
- Idempotency: found, covered by reminder and notification unique keys, `ON CONFLICT DO NOTHING`, `skipDuplicates`, and repeat/parallel tests.
- Race conditions: found, covered by parallel service and fan-out tests plus database uniqueness constraints.
- N+1: not found; reviewed keyset paging, per-page transactions, and batched recipient queries.
- A01 Access control / API1 / API5 / API7: n/a for routes and object input; checked explicit recipient keys and absence of user-supplied URLs.
- A02 Misconfiguration / API8: n/a; no route, CORS, or security-header changes.
- A03 Supply chain: n/a; no dependency changes.
- A04 Cryptography: n/a; no credential or cryptographic changes.
- A05 Injection: not found; reviewed tagged SQL, bound parameters, and absence of user text in SQL or logs.
- A06 Insecure design / API6: not found; checked server-derived reminder values, constraints, and the abuse-case coverage applicable to a job.
- A07 Authentication / API2: n/a; no authentication path changed.
- A08 Data integrity: not found; reminder events and notifications are written in one transaction, and reset deletion order respects foreign keys.
- A09 Logging and alerting: not found; checked worker failure logging and the service’s count-only log entry. Alerting remains outside this change.
- A10 Exceptional conditions: not found; checked strict payload parsing, bounded retries, transaction rollback behavior, and lock release in `finally`.
- API3 Object properties: n/a; no request or response contract changed in this track.
- API4 Resource consumption: found, bounded by 500-row pages and batched fan-out; no open finding identified.
- API9 Inventory: n/a; no route or integration surface changed.
- API10 Third-party APIs: n/a; no outbound API call changed.

Limitations: Did not run tests or gates, as instructed. I did not verify production-scale query plans or volume; those require the plan’s separate rehearsal evidence.

## Dispositions

No findings. Track be-reminder settled.
