# Issue 264: unrelated advisory locks fail the reject posting test

Bug: The posting test counted advisory locks across the PostgreSQL cluster.
Root cause: The observer queried every advisory lock and detected unrelated waiting sessions.
Fix: Select sessions blocked by the observer through pg_locks and pg_blocking_pids.
Count advisory locks only for those sessions in the current database.
The observer holds an unrelated transaction advisory lock as the regression fixture.
The transaction releases that lock on rollback.

Test: With the fixture and original count query, the assertion fails: Expected 0, Received 1.
The corrected file passes all 28 tests.
Evidence: /tmp/issue-264/red.log and /tmp/issue-264/green.log.

Verification: Bun pin, Prisma generate/validate, isolated database migrations, API gate, final API typecheck, and parity pass.
The full backend suite passes: 5375 tests across 399 files.
The suite ran before the final pg_stat_activity-to-pg_locks polling adjustment.
The complete affected file passes after that adjustment.
Evidence: /tmp/issue-264/{gate,typecheck,full-test,prisma,parity}.log.
Web and shared gates are inapplicable: no contract or frontend change.
Security scan passes: four changed files, zero production security scopes.

Security: No findings. Reviewed static SQL, bound PID arrays, database isolation, and transaction lock cleanup.
No route, authorization, production SQL, credentials, or dependency change exists.
Review: AGY 1.5.6, gemini-3.8-flash-high, high; independent CODE review APPROVED without findings.
Record: docs/reviews/2026-11-13-flaky-advisory-lock-code-branch-r1.md.
The sandbox probes denied write_file and command; no probe file exists.
Related risks: The existing five-second interactive transaction timeout remains.
Lessons: L153; direct lock observation avoids activity snapshot caching in the polling transaction.
