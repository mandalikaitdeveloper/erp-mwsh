# CODE review, track fe, round 6

scope: fix-only

- Reviewed SHA: `724d9ca6f` (delta `178b78203..724d9ca6f`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: APPROVED
Summary: [Certain] I reviewed the closing FE delta 178b78203..724d9ca6f. R5-1 is fixed, R4-1 stays fixed, and I found no new defect in the delta. Other cancellation paths that can return cached reports remain a separate follow-up.

Round 5: R5-1 fixed / incoming/use.ba-hold-print.ts:43-49,66-72, penyerahan/use.penyerahan.ts:35-43, tests/penyerahan/penyerahan-ready.test.tsx:164-192. After a successful report primes the cache, a BA 403 or 404 rejects the pending report read with revert disabled. Neither print emits HTML, even after the delayed response arrives. A later successful GET prints again.
R4-1 stays fixed / incoming/use.incoming-decision-recovery.ts:52-68,101, incoming/components/incoming-detail.tsx:395-415, tests/incoming/incoming-detail-ba.test.tsx:315-385. The hook awaits cancellation before setting the refusal and schedules the recheck after notification. A 429 after 403 or a 503 after 404 keeps the detail hidden. A 200 restores access to the same pending file without resending it.

Findings:
- No issues found.

Coverage: The supplied diff matched Git byte for byte. I read all three changed files, all BA openers, both report paths, the print host, scoped queries, loader, observers and post-save refresh. Paths start at apps/web/src/features/qc/ and tests/ means apps/web/src/test/qc/. Checked BR24, T18–T25, SOP decisions, FA06, FD05–06, FS01, FS06, FS08, FS12, FQ01–03 and DS-M01/M07. The FE security record says PASS. The author recorded scoped logic and UI passes, typecheck, architecture, conventions with three warnings, and clean design greps at 689a00ce5. Only security evidence changed afterward.

### Coverage (owasp.md)
- Idempotency: not found. The pending upload survives recovery without another send.
- Race conditions: not found. Checked overlapping prints, earlier page reads, delayed answers and immediate recheck failures.
- N+1: not found. Checked detail call counts and conditional invalidation. No per-row request added.
- A01 Access control / API1 / API5 / API7: not found. Checked exact slug and session scope, permission gates, refusal handling and fixed request targets. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No credential change.
- A05 Injection: not found. The rejected read cannot reach the HTML sender. No new rendering sink.
- A06 Insecure design / API6: not found. Checked refusal during a pending report and recovery after a successful read.
- A07 Authentication / API2: not found. Checked session scope before and after the read.
- A08 Data integrity: not found. Cancellation changes no record or upload payload.
- A09 Logging and alerting: not found. No new logging of document data or credentials.
- A10 Exceptional conditions: not found. Checked cancellation rejection, error handling by callers, temporary failures and later success.
- API3 Object properties: not found. Checked shared response parsing. No fields added.
- API4 Resource consumption: not found. Checked retry policy, scoped cancellation and bounded rechecks.
- API9 Inventory: n/a. No route change.
- API10 Third-party APIs: n/a. No third-party call added.

Limitations: Static review only. I inspected TanStack Query 5.104.0 in tuskfish-fe, including queryClient.ts:441-453 and query.ts:730-738,778-809. No tests, builds, installs, browser checks or Git writes. Full verification and backend integration remain pending. Account changes, post-save refresh and page departure still use default cancellation outside this delta. team:whoami could not reach origin/main. HEAD remained 724d9ca6f and the worktree was clean.
