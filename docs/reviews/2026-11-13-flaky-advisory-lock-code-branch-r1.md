# CODE review: reject advisory lock assertion

Reviewed commit: f7a8d68d07b1b8468c2c74de14447c3631f3ad71
Builder: Codex
Reviewer: AGY 1.5.6, gemini-3.8-flash-high, high
Round: 1
Verdict: APPROVED
Findings: None.

The user selected the reviewer. The reviewer ran read-only with `--mode plan --sandbox`.
Separate safety probes denied command and write_file. Neither probe created a file.
Raw reviewer output: /tmp/issue-264/review.log.

## Review summary

The database and blocked-session filters isolate posting locks from unrelated cluster activity.
The observer advisory lock reproduces the original assertion failure and remains excluded after the fix.
Direct pg_locks polling avoids transaction activity snapshot caching.
Polling remains bounded. Rollback and connection closure release the observer locks.

The reviewer inspected the complete diff, changed files, rule catalogs, bug report, and verification logs.
No production endpoint, authorization, contract, or dependency changes exist.
The reviewer accepted the documented full-suite timing and final affected-file verification.
Security scan passes: four changed files, zero production security scopes.

Limitations: The reviewer used file-view tools to inspect evidence and did not execute tests.
Dispositions: None required.
Lessons: L152.
