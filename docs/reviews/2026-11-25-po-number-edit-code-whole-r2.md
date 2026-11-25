# CODE review r2 (whole branch, delta) — po-number-edit

- Reviewed SHA: 3561118c0 (`git diff 41cdd1f1b..3561118c0 -- apps packages`)
- Reviewer: codex:gpt-6-luna, effort high, Orca worker (dispatch ctx_0b3972ac940b)
- Verdict: REVISE (r1 F1 fixed; new F2 medium)

## Reply (received in Indonesian; recorded in English, same content)

```text
Verdict: REVISE
Summary: [Certain] F1 is fixed: the shared lock query dedupes, sorts the RM ids, and adds ORDER BY id, so all three callers use one order. The test sets the holder on the lowest RM, has bounds, and cleans up the client; but the global wait detection can see another transaction and let the test pass before the amend itself waits.

Earlier findings:
- F1: fixed — po.service.ts:1333-1343 dedupes, sorts, and orders by id before FOR UPDATE. Draft-save callers po.service.ts:1512 and :1913; amend caller amend.service.ts:76. All use the same helper.

Findings:
- id: F2
  severity: medium
  rule: T07
  path: apps/api/src/test/purchase/po/amend/amend.number.test.ts:461
  evidence: waitForLockWaiter looks for any backend of the database with wait_event_type = Lock. It does not check that the backend is blocked by the holder on RM A, so an unrelated wait can satisfy it before the amend reaches the RM lock.
  fix: Read the holder pid with pg_backend_pid() and wait only for a backend whose pg_blocking_pids(pid) contains it. Keep the retry bound and timeouts.

Coverage: r2 delta, the helper and its three callers, the full lock-order test (B before A, holder on A, lock_timeout 2s, 5s promise bound, 15s test bound, finally ROLLBACK + end() + await the amend). No deterministic lock or connection leak found.
Limitations: tests, gates, and security scan not run.
```

## Dispositions

- F2 accepted (tests only). Fix: correlate the waiter with the holder pid through `pg_blocking_pids`; prove RED again
  on the old helper. Sent to the be worker (dispatch ctx_b3b9fbebd3b6).
